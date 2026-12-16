// Rodar: npm run test:server-emu (emuladores de Auth e Firestore em portas próprias, projeto demo).
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { deleteApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { featuresFor } from '../shared/plans.ts';

// Só contra os emuladores: sem eles o import do servidor apontaria para o projeto real.
assert.ok(
  process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST,
  'Rode com npm run test:server-emu.'
);
const { app, getDb } = await import('../server.ts');
const { createTenancy } = await import('./tenancy.ts');
const { currentWorkspace } = await import('./workspaceContext.ts');

const db = getDb()!;
const PASSWORD = 'senha-de-teste-123';
const RUN = Date.now().toString(36);
type User = { uid: string; email: string; token: string };

async function newUser(name: string, emailVerified = true): Promise<User> {
  const email = `${name}-${RUN}@teste.dev`;
  const { uid } = await getAuth().createUser({ email, password: PASSWORD, emailVerified });
  const r = await fetch(
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }),
    }
  );
  const { idToken } = (await r.json()) as { idToken: string };
  assert.ok(idToken, `sem token para ${email}`);
  return { uid, email, token: idToken };
}

async function call(base: string, method: string, path: string, opts: { user?: User; token?: string; ws?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  const token = opts.token ?? opts.user?.token;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (opts.ws) headers['X-Workspace-Id'] = opts.ws;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(base + path, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await r.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: r.status, json, contentType: r.headers.get('content-type') || '' };
}

async function listen(handler: express.Express): Promise<{ server: Server; base: string }> {
  const server = handler.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

const VALID = { businessName: 'Limpeza da Ana', senderName: 'Ana', state: 'ct', timezone: 'America/New_York', zip: '06901' };

let server: Server;
let base = '';
let ownerA: User, ownerB: User, staffA: User, outsider: User, unverified: User;
let wsA = '';
let wsB = '';

before(async () => {
  ({ server, base } = await listen(app));
  [ownerA, ownerB, staffA, outsider, unverified] = await Promise.all([
    newUser('dona-a'),
    newUser('dona-b'),
    newUser('equipe-a'),
    newUser('sem-empresa'),
    newUser('nao-verificada', false),
  ]);
});

after(async () => {
  server.close();
  server.closeAllConnections();
  await Promise.all(getApps().map((a) => deleteApp(a)));
});

test('P1-05: /api desconhecida dá 404 em JSON, não o index.html', async () => {
  const r = await call(base, 'GET', '/api/nao-existe');
  assert.equal(r.status, 404);
  assert.match(r.contentType, /application\/json/);
  assert.equal(r.json.code, 'not_found');
});

test('P1-05: em produção sem credencial do Firestore o processo sai com erro', () => {
  const r = spawnSync(process.execPath, ['start.ts'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'production',
      PORT: '0',
      FIRESTORE_EMULATOR_HOST: '',
      GOOGLE_APPLICATION_CREDENTIALS: '',
      FIREBASE_SERVICE_ACCOUNT_JSON: '',
    },
    encoding: 'utf8',
    timeout: 60_000,
  });
  assert.equal(typeof r.status, 'number', 'o processo não terminou sozinho');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /Firestore sem credencial em produção/);
});

test('sem token ou com token inválido, 401', async () => {
  for (const path of ['/api/me', '/api/maps/config']) {
    const none = await call(base, 'GET', path, { ws: 'qualquer' });
    assert.equal(none.status, 401, path);
    assert.equal(none.json.code, 'unauthenticated');
    assert.equal((await call(base, 'GET', path, { token: 'lixo', ws: 'qualquer' })).status, 401, path);
  }
  assert.equal((await call(base, 'POST', '/api/workspaces', { body: VALID })).status, 401);
});

test('e-mail não verificado, 403 email_not_verified', async () => {
  for (const [method, path] of [
    ['GET', '/api/me'],
    ['POST', '/api/workspaces'],
    ['GET', '/api/maps/config'],
  ]) {
    const r = await call(base, method, path, { user: unverified, ws: 'qualquer', body: method === 'POST' ? VALID : undefined });
    assert.equal(r.status, 403, path);
    assert.equal(r.json.code, 'email_not_verified', path);
  }
  assert.equal((await db.doc(`users/${unverified.uid}`).get()).exists, false);
});

test('conta nova cadastra a empresa em teste grátis; segundo cadastro, 409', async () => {
  const before = await call(base, 'GET', '/api/me', { user: ownerA });
  assert.deepEqual(before.json, { needsOnboarding: true, email: ownerA.email });

  for (const [field, patch] of [
    ['businessName', { businessName: 'A' }],
    ['senderName', { senderName: 'Ana\nDany' }],
    ['state', { state: 'XX' }],
    ['timezone', { timezone: 'Hora/Errada' }],
    ['zip', { zip: '123' }],
  ] as const) {
    const r = await call(base, 'POST', '/api/workspaces', { user: ownerA, body: { ...VALID, ...patch } });
    assert.equal(r.status, 400, field);
    assert.deepEqual([r.json.code, r.json.field], ['invalid', field]);
  }
  assert.equal((await db.doc(`users/${ownerA.uid}`).get()).exists, false, 'dado inválido não grava nada');

  const t0 = Date.now();
  const created = await call(base, 'POST', '/api/workspaces', { user: ownerA, body: VALID });
  assert.equal(created.status, 201);
  wsA = created.json.workspace.id;
  assert.match(wsA, /^[A-Za-z0-9]{20}$/);
  assert.deepEqual(created.json, {
    needsOnboarding: false,
    workspace: {
      id: wsA,
      businessName: 'Limpeza da Ana',
      senderName: 'Ana',
      plan: 'inicial',
      planStatus: 'trialing',
      trialEndsAt: created.json.workspace.trialEndsAt,
      billing: { subscribed: false, cancelAt: null, currentPeriodEnd: null },
    },
    role: 'owner',
    features: featuresFor('inicial', 'trialing'),
  });
  const trialDays = (Date.parse(created.json.workspace.trialEndsAt) - t0) / 86_400_000;
  assert.ok(trialDays > 13.99 && trialDays < 14.01, `teste de ${trialDays} dias`);

  const [root, member, user, profile] = await db.getAll(
    db.doc(`workspaces/${wsA}`),
    db.doc(`workspaces/${wsA}/members/${ownerA.uid}`),
    db.doc(`users/${ownerA.uid}`),
    db.doc(`workspaces/${wsA}/settings/profile`)
  );
  assert.deepEqual(
    { ...root.data(), trialEndsAt: null, createdAt: null },
    { workspaceId: wsA, ownerUid: ownerA.uid, plan: 'inicial', planStatus: 'trialing', automationsEnabled: false, trialEndsAt: null, createdAt: null }
  );
  assert.equal(member.get('role'), 'owner');
  assert.equal(user.get('workspaceId'), wsA);
  assert.deepEqual(
    { ...profile.data(), updatedAt: null },
    { workspaceId: wsA, businessName: 'Limpeza da Ana', senderName: 'Ana', state: 'CT', timezone: 'America/New_York', zip: '06901', updatedAt: null }
  );

  const me = await call(base, 'GET', '/api/me', { user: ownerA });
  assert.deepEqual(me.json, created.json);

  const again = await call(base, 'POST', '/api/workspaces', { user: ownerA, body: { ...VALID, businessName: 'Outra' } });
  assert.equal(again.status, 409);
  assert.equal(again.json.code, 'already_has_workspace');

  const b = await call(base, 'POST', '/api/workspaces', {
    user: ownerB,
    body: { businessName: 'Brilho B', senderName: 'Bia', state: 'FL', timezone: 'America/New_York' },
  });
  assert.equal(b.status, 201);
  wsB = b.json.workspace.id;
  assert.equal((await db.doc(`workspaces/${wsB}/settings/profile`).get()).get('zip'), undefined);
});

test('sem cabeçalho, 400; empresa alheia, 403; membro, 200', async () => {
  const noHeader = await call(base, 'GET', '/api/maps/config', { user: ownerA });
  assert.equal(noHeader.status, 400);
  assert.equal(noHeader.json.code, 'workspace_required');

  for (const [user, ws] of [
    [ownerA, wsB],
    [outsider, wsA],
    [ownerA, `${wsB}/members/${ownerA.uid}`],
    [ownerA, 'nao-existe'],
  ] as const) {
    const r = await call(base, 'GET', '/api/maps/config', { user, ws });
    assert.equal(r.status, 403, ws);
    assert.equal(r.json.code, 'not_a_member', ws);
  }

  assert.equal((await call(base, 'GET', '/api/maps/config', { user: ownerA, ws: wsA })).status, 200);
});

test('convite vira associação com o papel dele e é apagado', async () => {
  await db.doc(`invites/${staffA.email}`).set({ workspaceId: wsA, role: 'staff' });
  const me = await call(base, 'GET', '/api/me', { user: staffA });
  assert.equal(me.status, 200);
  assert.equal(me.json.workspace.id, wsA);
  assert.equal(me.json.workspace.businessName, 'Limpeza da Ana');
  assert.equal(me.json.role, 'staff');
  assert.equal((await db.doc(`invites/${staffA.email}`).get()).exists, false);
  assert.equal((await db.doc(`workspaces/${wsA}/members/${staffA.uid}`).get()).get('role'), 'staff');
  assert.equal((await call(base, 'GET', '/api/maps/config', { user: staffA, ws: wsA })).status, 200);

  // Convite para empresa que não existe não cria nada.
  await db.doc(`invites/${outsider.email}`).set({ workspaceId: 'empresa_apagada', role: 'owner' });
  assert.equal((await call(base, 'GET', '/api/me', { user: outsider })).json.needsOnboarding, true);
  assert.equal((await db.doc(`users/${outsider.uid}`).get()).exists, false);
  await db.doc(`invites/${outsider.email}`).delete();
});

test('staff em rota de dona, 403 owner_only', async () => {
  for (const [method, path] of [
    ['PUT', '/api/promotions'],
    ['POST', '/api/calendar/disconnect'],
    ['POST', '/api/autopilot/quote-config'],
  ]) {
    const r = await call(base, method, path, { user: staffA, ws: wsA, body: {} });
    assert.equal(r.status, 403, path);
    assert.equal(r.json.code, 'owner_only', path);
  }
});

test('recurso fora do plano, 402 plan_required; o plano é lido a cada pedido', async () => {
  const sms = await call(base, 'GET', '/api/sms/status', { user: ownerA, ws: wsA });
  assert.equal(sms.status, 402);
  assert.deepEqual([sms.json.code, sms.json.feature], ['plan_required', 'automations']);
  const agenda = await call(base, 'GET', '/api/calendar/status', { user: ownerA, ws: wsA });
  assert.deepEqual([agenda.status, agenda.json.code, agenda.json.feature], [402, 'plan_required', 'calendar']);
  const leads = await call(base, 'GET', '/api/facebook-leads', { user: ownerA, ws: wsA });
  assert.deepEqual([leads.status, leads.json.code, leads.json.feature], [402, 'plan_required', 'leadIntake']);

  await db.doc(`workspaces/${wsA}`).update({ planStatus: 'canceled' });
  try {
    const ai = await call(base, 'POST', '/api/parse-lead', { user: ownerA, ws: wsA, body: {} });
    assert.equal(ai.status, 402);
    assert.deepEqual([ai.json.code, ai.json.feature], ['plan_required', 'ai']);
    const me = await call(base, 'GET', '/api/me', { user: ownerA });
    assert.deepEqual([me.json.workspace.planStatus, me.json.features], ['canceled', []]);
  } finally {
    await db.doc(`workspaces/${wsA}`).update({ planStatus: 'trialing' });
  }
});

test('JSON malformado, 400 em JSON; cabeçalhos de segurança e sem X-Powered-By', async () => {
  const r = await fetch(base + '/api/workspaces', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"mal' });
  assert.equal(r.status, 400);
  assert.deepEqual(await r.json(), { error: 'JSON inválido.', code: 'invalid_json' });
  assert.equal(r.headers.get('x-powered-by'), null);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
});

test('integrações do ambiente ficam só com a empresa nº 1, mesmo no Pro', async () => {
  await db.doc(`workspaces/${wsB}`).update({ plan: 'pro', planStatus: 'active' });
  const other = await call(base, 'GET', '/api/sms/status', { user: ownerB, ws: wsB });
  assert.equal(other.status, 200);
  assert.deepEqual([other.json.twilioConfigured, other.json.phoneLast4], [false, '']);

  await db.doc('workspaces/dany_clean_pro').set({ workspaceId: 'dany_clean_pro', plan: 'pro', planStatus: 'active' });
  await db.doc(`workspaces/dany_clean_pro/members/${outsider.uid}`).set({ uid: outsider.uid, role: 'owner' });
  const legacy = await call(base, 'GET', '/api/sms/status', { user: outsider, ws: 'dany_clean_pro' });
  assert.equal(legacy.status, 200);
  assert.equal(typeof legacy.json.twilioConfigured, 'boolean');
  assert.notEqual(legacy.json.phoneLast4, '', 'o número do ambiente é o da nº 1');
});

test('contexto da empresa: fora do pedido lança erro; pedidos intercalados de A e B não se misturam', async () => {
  assert.throws(() => currentWorkspace(), /fora do contexto/);
  const mini = express();
  const { requireWorkspace } = createTenancy(getAuth(), getDb);
  mini.get('/x', requireWorkspace, async (_req, res) => {
    await new Promise((r) => setTimeout(r, Math.random() * 30));
    res.json(currentWorkspace());
  });
  const { server: miniServer, base: miniBase } = await listen(mini);
  try {
    const asks = Array.from({ length: 12 }, (_, i) => (i % 2 ? { user: ownerB, ws: wsB } : { user: ownerA, ws: wsA }));
    const answers = await Promise.all(asks.map((a) => call(miniBase, 'GET', '/x', a)));
    answers.forEach((r, i) => {
      assert.equal(r.status, 200);
      assert.equal(r.json.id, asks[i].ws);
      assert.equal(r.json.plan, asks[i].ws === wsB ? 'pro' : 'inicial');
    });
  } finally {
    miniServer.close();
    miniServer.closeAllConnections();
  }
});

test('um convite só pode ser usado uma vez', async () => {
  // A equipe sai da empresa; o convite antigo já foi gasto e não a traz de volta.
  await db.doc(`workspaces/${wsA}/members/${staffA.uid}`).delete();
  await db.doc(`users/${staffA.uid}`).delete();
  const me = await call(base, 'GET', '/api/me', { user: staffA });
  assert.deepEqual(me.json, { needsOnboarding: true, email: staffA.email });
  assert.equal((await call(base, 'GET', '/api/maps/config', { user: staffA, ws: wsA })).status, 403);
});
