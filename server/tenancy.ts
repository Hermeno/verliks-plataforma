// Autenticação por empresa: quem é a usuária (token), de que empresa é membro, com que papel e plano.
// Contrato em docs/plataforma/FASE1-TAREFAS.md (P1-06). Toda dúvida nega o acesso.

import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Auth } from 'firebase-admin/auth';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { featuresFor, type Feature } from '../shared/plans.ts';
import { billingOfRoot } from './billing.ts';
import { planOfRoot, runInWorkspace, type WorkspaceContext } from './workspaceContext.ts';

export interface TenantRequest extends Request {
  authenticatedUser?: { uid: string; email: string };
  workspace?: WorkspaceContext;
}

type Middleware = (req: TenantRequest, res: Response, next: NextFunction) => unknown;

// Empresa nº 1: só ela usa as integrações do ambiente (server/integrations.ts).
export const LEGACY_WORKSPACE_ID = 'dany_clean_pro';

// Contexto da empresa nº 1 para o que não vem de um usuário e só serve a ela (webhook do número do
// ambiente, relatório da agência).
export const LEGACY_CONTEXT: WorkspaceContext = {
  id: LEGACY_WORKSPACE_ID,
  role: 'owner',
  plan: 'pro',
  planStatus: 'active',
  features: featuresFor('pro', 'active'),
};

export const inLegacyWorkspace: Middleware = (_req, _res, next) => runInWorkspace(LEGACY_CONTEXT, next);

const TRIAL_MS = 14 * 24 * 60 * 60 * 1000;
// Ids aleatórios do Firestore e o dany_clean_pro; barra ou ponto mudariam o caminho do documento.
const WORKSPACE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const IANA_TIME_ZONE = /^[A-Za-z]+(?:\/[A-Za-z0-9_+-]+){1,2}$/;
const US_STATES = new Set(
  'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(
    ' '
  )
);

function fail(res: Response, status: number, code: string, error: string, extra: Record<string, unknown> = {}) {
  res.status(status).json({ error, code, ...extra });
}

const NO_BILLING: ReturnType<typeof billingOfRoot> = { subscribed: false, cancelAt: null, currentPeriodEnd: null };

function meBody(
  ws: WorkspaceContext,
  profile: { businessName?: unknown; senderName?: unknown },
  trialEndsAt: unknown,
  billing = NO_BILLING
) {
  return {
    needsOnboarding: false,
    workspace: {
      id: ws.id,
      businessName: typeof profile.businessName === 'string' ? profile.businessName : '',
      senderName: typeof profile.senderName === 'string' ? profile.senderName : '',
      plan: ws.plan,
      planStatus: ws.planStatus,
      trialEndsAt: trialEndsAt instanceof Timestamp ? trialEndsAt.toDate().toISOString() : null,
      billing,
    },
    role: ws.role,
    features: ws.features,
  };
}

function cleanText(value: unknown, min: number, max: number): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  // Sem caracteres de controle: o nome vai para telas, prompts e mensagens.
  if (text.length < min || text.length > max || /[\u0000-\u001f\u007f]/.test(text)) return null;
  return text;
}

function isTimeZone(value: string): boolean {
  if (!IANA_TIME_ZONE.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

type WorkspaceInput = { businessName: string; senderName: string; state: string; timezone: string; zip?: string };

export function parseWorkspaceInput(body: unknown): { value: WorkspaceInput } | { field: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const businessName = cleanText(b.businessName, 2, 80);
  if (!businessName) return { field: 'businessName' };
  const senderName = cleanText(b.senderName, 1, 40);
  if (!senderName) return { field: 'senderName' };
  const state = typeof b.state === 'string' ? b.state.trim().toUpperCase() : '';
  if (!US_STATES.has(state)) return { field: 'state' };
  const timezone = typeof b.timezone === 'string' ? b.timezone.trim() : '';
  if (!isTimeZone(timezone)) return { field: 'timezone' };
  if (b.zip === undefined || b.zip === null || b.zip === '') return { value: { businessName, senderName, state, timezone } };
  const zip = typeof b.zip === 'string' ? b.zip.trim() : '';
  if (!/^\d{5}$/.test(zip)) return { field: 'zip' };
  return { value: { businessName, senderName, state, timezone, zip } };
}

export const requireOwner: Middleware = (req, res, next) => {
  if (req.workspace?.role !== 'owner') return fail(res, 403, 'owner_only', 'Só a dona da empresa pode fazer isso.');
  next();
};

export function requireFeature(feature: Feature): Middleware {
  return (req, res, next) => {
    if (!req.workspace?.features.includes(feature)) {
      return fail(res, 402, 'plan_required', 'Este recurso não faz parte do plano da sua empresa.', { feature });
    }
    next();
  };
}

/** Chave das chamadas de máquina (agendador, relatório da agência): 16+ caracteres, comparada em tempo constante. */
export function isValidSecret(expected: string, received: unknown): boolean {
  if (expected.length < 16 || typeof received !== 'string' || !received) return false;
  const a = crypto.createHash('sha256').update(expected).digest();
  const b = crypto.createHash('sha256').update(received.trim()).digest();
  return crypto.timingSafeEqual(a, b);
}

class AlreadyHasWorkspace extends Error {}

export function createTenancy(auth: Auth, getDb: () => Firestore | null) {
  /** Confere o token e o e-mail verificado. Se falhar, já respondeu e devolve null. */
  async function verifyUser(req: TenantRequest, res: Response): Promise<{ uid: string; email: string } | null> {
    const header = req.headers.authorization;
    const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) {
      fail(res, 401, 'unauthenticated', 'Entre na sua conta para continuar.');
      return null;
    }
    let decoded;
    try {
      decoded = await auth.verifyIdToken(token);
    } catch {
      fail(res, 401, 'unauthenticated', 'Sessão expirada ou inválida. Entre de novo.');
      return null;
    }
    const email = (decoded.email || '').trim().toLowerCase();
    if (!email || decoded.email_verified !== true) {
      fail(res, 403, 'email_not_verified', 'Confirme o seu e-mail antes de continuar.');
      return null;
    }
    req.authenticatedUser = { uid: decoded.uid, email };
    return req.authenticatedUser;
  }

  function dbOrFail(res: Response): Firestore | null {
    const db = getDb();
    if (!db) fail(res, 503, 'unavailable', 'Banco de dados indisponível no servidor.');
    return db;
  }

  /** Raiz e members/{uid} (e o perfil, se pedido). null se não for membro com papel válido. */
  async function readMembership(db: Firestore, id: string, uid: string, withProfile = false) {
    if (!WORKSPACE_ID.test(id)) return null;
    const root = db.collection('workspaces').doc(id);
    const refs = [root, root.collection('members').doc(uid)];
    if (withProfile) refs.push(root.collection('settings').doc('profile'));
    const [rootSnap, memberSnap, profileSnap] = await db.getAll(...refs);
    const role = memberSnap.get('role');
    if (!rootSnap.exists || !memberSnap.exists || (role !== 'owner' && role !== 'staff')) return null;
    const workspace: WorkspaceContext = { id, role, ...planOfRoot(rootSnap) };
    return { workspace, rootSnap, profileSnap };
  }

  const requireUser: Middleware = async (req, res, next) => {
    if (await verifyUser(req, res)) next();
  };

  const requireWorkspace: Middleware = async (req, res, next) => {
    const user = await verifyUser(req, res);
    if (!user) return;
    const id = (req.get('x-workspace-id') || '').trim();
    if (!id) return fail(res, 400, 'workspace_required', 'Empresa não informada no pedido.');
    const db = dbOrFail(res);
    if (!db) return;
    let found;
    try {
      found = await readMembership(db, id, user.uid);
    } catch (err) {
      console.error('Empresa: erro ao conferir a associação:', err instanceof Error ? err.message : err);
      return fail(res, 503, 'unavailable', 'Não consegui conferir a sua empresa agora.');
    }
    if (!found) return fail(res, 403, 'not_a_member', 'Você não faz parte desta empresa.');
    req.workspace = found.workspace;
    runInWorkspace(found.workspace, next);
  };

  /** Convite pendente (invites/{email}) vira associação uma vez só. Devolve o id da empresa ou null. */
  async function redeemInvite(db: Firestore, uid: string, email: string): Promise<string | null> {
    const inviteRef = db.collection('invites').doc(email);
    const userRef = db.collection('users').doc(uid);
    return db.runTransaction(async (tx) => {
      const [userSnap, inviteSnap] = await tx.getAll(userRef, inviteRef);
      if (userSnap.exists) return String(userSnap.get('workspaceId') ?? '');
      const workspaceId = inviteSnap.get('workspaceId');
      const role = inviteSnap.get('role');
      if (typeof workspaceId !== 'string' || !WORKSPACE_ID.test(workspaceId)) return null;
      if (role !== 'owner' && role !== 'staff') return null;
      const root = db.collection('workspaces').doc(workspaceId);
      if (!(await tx.get(root)).exists) return null;
      const now = FieldValue.serverTimestamp();
      tx.set(root.collection('members').doc(uid), { uid, email, role, createdAt: now });
      tx.create(userRef, { uid, email, workspaceId, createdAt: now });
      tx.delete(inviteRef);
      return workspaceId;
    });
  }

  const getMe: Middleware = async (req, res) => {
    const { uid, email } = req.authenticatedUser!;
    const db = dbOrFail(res);
    if (!db) return;
    try {
      const userSnap = await db.collection('users').doc(uid).get();
      const id = userSnap.exists ? String(userSnap.get('workspaceId') ?? '') : await redeemInvite(db, uid, email);
      if (id === null) return res.json({ needsOnboarding: true, email });
      const found = await readMembership(db, id, uid, true);
      if (!found) return fail(res, 403, 'not_a_member', 'Você não faz parte desta empresa.');
      return res.json(
        meBody(found.workspace, found.profileSnap?.data() || {}, found.rootSnap.get('trialEndsAt'), billingOfRoot(found.rootSnap))
      );
    } catch (err) {
      console.error('Empresa: erro em /api/me:', err instanceof Error ? err.message : err);
      return fail(res, 503, 'unavailable', 'Não consegui carregar a sua empresa agora.');
    }
  };

  const createWorkspace: Middleware = async (req, res) => {
    const { uid, email } = req.authenticatedUser!;
    const parsed = parseWorkspaceInput(req.body);
    if ('field' in parsed) return fail(res, 400, 'invalid', 'Confira os dados da empresa.', { field: parsed.field });
    const db = dbOrFail(res);
    if (!db) return;
    const userRef = db.collection('users').doc(uid);
    const root = db.collection('workspaces').doc();
    const trialEndsAt = Timestamp.fromMillis(Date.now() + TRIAL_MS);
    try {
      await db.runTransaction(async (tx) => {
        if ((await tx.get(userRef)).exists) throw new AlreadyHasWorkspace();
        const now = FieldValue.serverTimestamp();
        tx.create(root, {
          workspaceId: root.id,
          ownerUid: uid,
          plan: 'inicial',
          planStatus: 'trialing',
          trialEndsAt,
          automationsEnabled: false,
          createdAt: now,
        });
        tx.create(root.collection('members').doc(uid), { uid, email, role: 'owner', createdAt: now });
        tx.create(userRef, { uid, email, workspaceId: root.id, createdAt: now });
        tx.create(root.collection('settings').doc('profile'), { workspaceId: root.id, ...parsed.value, updatedAt: now });
      });
    } catch (err) {
      // 6 = ALREADY_EXISTS: dois cadastros da mesma conta ao mesmo tempo; só um cria o users/{uid}.
      if (err instanceof AlreadyHasWorkspace || (err as { code?: unknown })?.code === 6) {
        return fail(res, 409, 'already_has_workspace', 'Esta conta já tem uma empresa.');
      }
      console.error('Empresa: erro ao cadastrar:', err instanceof Error ? err.message : err);
      return fail(res, 503, 'unavailable', 'Não consegui cadastrar a empresa agora.');
    }
    const plan = 'inicial';
    const planStatus = 'trialing';
    const workspace: WorkspaceContext = { id: root.id, role: 'owner', plan, planStatus, features: featuresFor(plan, planStatus) };
    return res.status(201).json(meBody(workspace, parsed.value, trialEndsAt));
  };

  return { verifyUser, requireUser, requireWorkspace, getMe, createWorkspace };
}
