// Duas empresas no mesmo servidor (P1-07 e P1-08): A é a empresa nº 1 (dany_clean_pro), B uma empresa nova.
// Rodar: npm run test:server-emu (emuladores de Auth e Firestore em portas próprias). Twilio e Google são simulados aqui.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { deleteApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { FacebookLeadDto } from './facebookLeads.ts';

// Só contra os emuladores: sem eles o import do servidor apontaria para o projeto real.
assert.ok(
  process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST,
  'Rode com npm run test:server-emu.'
);

const ROOT = path.join(import.meta.dirname, '..');
const LEGACY = 'dany_clean_pro';
const TWILIO_NUMBER = '+12035550000';
const CLIENT_OF_A = '+12035550200';

// Twilio simulada (TWILIO_API_BASE_URL): só a empresa nº 1 tem Twilio, a do ambiente.
const twilioCalls: string[] = [];
const twilio = http.createServer((req, res) => {
  twilioCalls.push(req.url || '');
  res.setHeader('Content-Type', 'application/json');
  res.end(
    JSON.stringify({
      messages: [
        { sid: 'SMa1', from: CLIENT_OF_A, to: TWILIO_NUMBER, body: 'Oi, cliente da A', direction: 'inbound', status: 'received', date_sent: new Date().toUTCString(), date_created: null, error_code: null },
      ],
    })
  );
});
twilio.listen(0, '127.0.0.1');
await once(twilio, 'listening');

const secretsKey = crypto.randomBytes(32);
Object.assign(process.env, {
  TWILIO_API_BASE_URL: `http://127.0.0.1:${(twilio.address() as AddressInfo).port}`,
  TWILIO_ACCOUNT_SID: `AC${'0'.repeat(32)}`,
  TWILIO_AUTH_TOKEN: 'token-de-teste',
  TWILIO_PHONE_NUMBER: TWILIO_NUMBER,
  GOOGLE_OAUTH_CLIENT_ID: 'cliente-de-teste',
  GOOGLE_OAUTH_CLIENT_SECRET: 'segredo-de-teste',
  TENANT_SECRETS_KEY: secretsKey.toString('base64'),
});

// Google simulado: o código "codigo-a" conecta a agenda de A; o refresh token de cada empresa renova só o acesso dela.
const realFetch = globalThis.fetch;
const googleRefreshTokens: string[] = [];
let googleSeq = 0;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!url.startsWith('https://oauth2.googleapis.com/')) return realFetch(input, init);
  const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  if (url.endsWith('/revoke')) return json({});
  const form = new URLSearchParams(String(init?.body || ''));
  if (form.get('grant_type') === 'authorization_code') {
    const who = (form.get('code') || '').replace('codigo-', '');
    return json({
      access_token: `acesso-${who}-${++googleSeq}`,
      refresh_token: `refresh-${who}`,
      expires_in: 3600,
      scope: CALENDAR_SCOPES.join(' '),
      id_token: `x.${Buffer.from(JSON.stringify({ email: `agenda-${who}@teste.dev` })).toString('base64url')}.y`,
    });
  }
  const refresh = form.get('refresh_token') || '';
  googleRefreshTokens.push(refresh);
  await new Promise((r) => setTimeout(r, 20)); // as renovações de A e B se sobrepõem
  return json({ access_token: `acesso-${refresh.replace('refresh-', '')}-${++googleSeq}`, expires_in: 3600 });
}) as typeof fetch;

const { app, getDb } = await import('../server.ts');
const { currentWorkspace } = await import('./workspaceContext.ts');
const { clearSiteLeadsCache } = await import('./siteLeads.ts');
const { CALENDAR_SCOPES } = await import('./googleCalendarOAuth.ts');
const { runAutopilotTick } = await import('./autopilot.ts');
const { createAutopilotStore } = await import('./autopilotStore.ts');
const { createMemoryStore, runLeadAlertCheck } = await import('./leadAlerts.ts');
const { createMemoryResponseStore, runNoReplyCheck } = await import('./leadResponses.ts');

const db = getDb()!;
const PASSWORD = 'senha-de-teste-123';
const RUN = Date.now().toString(36);
type User = { uid: string; email: string; token: string };

async function newUser(name: string): Promise<User> {
  const email = `${name}-${RUN}@teste.dev`;
  const { uid } = await getAuth().createUser({ email, password: PASSWORD, emailVerified: true });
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

async function call(method: string, path: string, opts: { user: User; ws?: string; body?: unknown }) {
  const headers: Record<string, string> = { Authorization: `Bearer ${opts.user.token}` };
  if (opts.ws) headers['X-Workspace-Id'] = opts.ws;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(base + path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  return { status: r.status, json: (await r.json()) as any };
}

let server: Server;
let base = '';
let ownerA: User, ownerB: User;
let wsB = '';
const A = () => ({ user: ownerA, ws: LEGACY });
const B = () => ({ user: ownerB, ws: wsB });

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  [ownerA, ownerB] = await Promise.all([newUser('dona-a'), newUser('dona-b')]);
  // A: a empresa nº 1 como o importador vai deixá-la (Pro ativo).
  await db.doc(`workspaces/${LEGACY}`).set({ workspaceId: LEGACY, plan: 'pro', planStatus: 'active' });
  await db.doc(`workspaces/${LEGACY}/members/${ownerA.uid}`).set({ uid: ownerA.uid, role: 'owner' });
  const created = await call('POST', '/api/workspaces', {
    user: ownerB,
    body: { businessName: 'Brilho B', senderName: 'Bia', state: 'FL', timezone: 'America/New_York' },
  });
  assert.equal(created.status, 201);
  wsB = created.json.workspace.id;
  await db.doc(`workspaces/${wsB}`).update({ plan: 'pro', planStatus: 'active' });
});

after(async () => {
  globalThis.fetch = realFetch;
  for (const s of [server, twilio]) {
    s.close();
    s.closeAllConnections();
  }
  await Promise.all(getApps().map((a) => deleteApp(a)));
});

test('fora de um pedido, a empresa e os caches dela lançam erro', () => {
  assert.throws(() => currentWorkspace(), /fora do contexto/);
  assert.throws(() => clearSiteLeadsCache(), /fora do contexto/);
});

test('servidor sem serverOnly e sem o id da empresa nº 1 fora do LEGACY_WORKSPACE_ID', () => {
  const files = ['server.ts', ...fs.readdirSync(path.join(ROOT, 'server'), { recursive: true }).map((f) => `server/${f}`)].filter(
    (f) => /\.(ts|js)$/.test(f) && !f.endsWith('.test.ts')
  );
  assert.ok(files.length > 20, 'não achei os arquivos do servidor');
  for (const file of files) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.doesNotMatch(src, /collection\(\s*['"`]serverOnly|['"`]serverOnly\//, file);
    if (file !== 'server/tenancy.ts' && !file.startsWith('server/generated/')) assert.doesNotMatch(src, /dany_clean_pro/, file);
  }
});

test('P1-11: empresa nova começa sem promoções (nada da geladeira da nº 1)', async () => {
  const fresh = await call('GET', '/api/promotions', B());
  assert.equal(fresh.status, 200);
  assert.deepEqual([fresh.json.promotions, fresh.json.isDefault], [[], true]);
});

test('P1-07: promoções salvas em A não aparecem em B', async () => {
  const fresh = await call('GET', '/api/promotions', B());
  assert.equal(fresh.status, 200);
  assert.equal(fresh.json.isDefault, true, 'B começa sem nada salvo');

  const promo = (id: string) => ({ promotions: [{ id, name: id, active: true, type: 'percent', percent: 10 }] });
  assert.equal((await call('PUT', '/api/promotions', { ...A(), body: promo('promo-a') })).status, 200);
  assert.equal((await call('PUT', '/api/promotions', { ...B(), body: promo('promo-b') })).status, 200);
  const [a, b] = await Promise.all([call('GET', '/api/promotions', A()), call('GET', '/api/promotions', B())]);
  assert.deepEqual([a.json.promotions.map((p: any) => p.id), a.json.updatedBy], [['promo-a'], ownerA.email]);
  assert.deepEqual([b.json.promotions.map((p: any) => p.id), b.json.updatedBy], [['promo-b'], ownerB.email]);

  const [docA, docB] = await db.getAll(db.doc(`workspaces/${LEGACY}/private/promotions`), db.doc(`workspaces/${wsB}/private/promotions`));
  assert.deepEqual(docA.get('items').map((p: any) => p.id), ['promo-a']);
  assert.deepEqual(docB.get('items').map((p: any) => p.id), ['promo-b']);
});

test('P1-07: atendimento automático, contexto e quoteConfig ficam separados por empresa', async () => {
  const a = await call('POST', '/api/autopilot/settings', { ...A(), body: { smsMode: 'auto_delay' } });
  assert.equal(a.status, 200);
  const b = await call('POST', '/api/autopilot/settings', { ...B(), body: { paused: true } });
  assert.deepEqual([b.json.settings.smsMode, b.json.settings.paused], ['approve', true]);
  const a2 = await call('POST', '/api/autopilot/settings', { ...A(), body: {} });
  assert.deepEqual([a2.json.settings.smsMode, a2.json.settings.paused], ['auto_delay', false]);

  const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/tenant1/defaults.json'), 'utf8')).pricingConfig;
  const saved = await call('POST', '/api/autopilot/quote-config', { ...A(), body: { config } });
  assert.equal(saved.status, 200);
  const [qa, qb] = await Promise.all([call('GET', '/api/autopilot/quote-config', A()), call('GET', '/api/autopilot/quote-config', B())]);
  assert.deepEqual([qa.json.saved, qa.json.updatedAt], [true, saved.json.updatedAt]);
  assert.deepEqual([qb.json.saved, qb.json.updatedAt], [false, null]);

  const ctx = await call('POST', '/api/autopilot/context', {
    ...A(),
    body: { shared: { companyFacts: 'Fatos da A.' }, leads: [{ phone: CLIENT_OF_A, leadId: 'lead-a', body: { city: 'Stamford' } }] },
  });
  assert.deepEqual(ctx.json, { ok: true, leads: 1 });

  const doc = async (ws: string, name: string) => (await db.doc(`workspaces/${ws}/private/${name}`).get()).data();
  assert.equal((await doc(LEGACY, 'autopilot'))?.settings.smsMode, 'auto_delay');
  assert.equal((await doc(wsB, 'autopilot'))?.settings.smsMode, 'approve');
  assert.ok(await doc(LEGACY, 'quoteConfig'));
  assert.equal(await doc(wsB, 'quoteConfig'), undefined);
  assert.equal((await doc(LEGACY, 'autopilotContext'))?.leads[CLIENT_OF_A].leadId, 'lead-a');
  assert.equal(await doc(wsB, 'autopilotContext'), undefined);
});

test('P1-08: pedidos intercalados de A e B recebem cada um a própria tabela, promoções e conversas', async () => {
  const paths = ['/api/promotions', '/api/autopilot/quote-config', '/api/sms/threads'];
  const asks = Array.from({ length: 24 }, (_, i) => ({ isA: i % 2 === 0, path: paths[Math.floor(i / 2) % paths.length] }));
  const answers = await Promise.all(asks.map((q) => call('GET', q.path, q.isA ? A() : B())));
  answers.forEach((r, i) => {
    const { isA, path: p } = asks[i];
    const label = `${isA ? 'A' : 'B'} ${p}`;
    if (p === '/api/promotions') assert.deepEqual(r.json.promotions.map((x: any) => x.id), [isA ? 'promo-a' : 'promo-b'], label);
    if (p === '/api/autopilot/quote-config') assert.equal(r.json.saved, isA, label);
    if (p === '/api/sms/threads') {
      // B não tem Twilio: vê "não configurado" e nunca recebe as conversas da Twilio de A.
      if (isA) assert.deepEqual(r.json.threads.map((t: any) => t.phone), [CLIENT_OF_A], label);
      else assert.deepEqual([r.status, r.json.configured, r.json.threads], [200, false, []], label);
    }
  });
  assert.ok(twilioCalls.length > 0, 'as conversas de A vieram da Twilio simulada');
});

test('P1-08: o token da Agenda de A nunca é entregue a B', async () => {
  const connectA = await call('POST', '/api/calendar/connect', { ...A(), body: { code: 'codigo-a' } });
  assert.equal(connectA.status, 200);
  assert.match(connectA.json.accessToken, /^acesso-a-/);
  const tokenB = await call('POST', '/api/calendar/token', B());
  assert.deepEqual([tokenB.status, tokenB.json.reconnect, tokenB.json.accessToken], [409, true, undefined]);
  assert.equal((await call('GET', '/api/calendar/status', B())).json.connected, false);

  // Cifrado com a TENANT_SECRETS_KEY (keyId), só no private de A.
  const grant = (await db.doc(`workspaces/${LEGACY}/private/googleCalendar`).get()).data();
  assert.equal(grant?.keyId, crypto.createHash('sha256').update(secretsKey).digest('hex').slice(0, 16));
  assert.doesNotMatch(JSON.stringify(grant), /refresh-a/);
  assert.equal((await db.doc(`workspaces/${wsB}/private/googleCalendar`).get()).exists, false);

  assert.equal((await call('POST', '/api/calendar/connect', { ...B(), body: { code: 'codigo-b' } })).status, 200);
  // Renovações forçadas e leituras do cache, intercaladas.
  const asks = Array.from({ length: 12 }, (_, i) => ({ who: i % 2 ? 'b' : 'a', force: i % 4 < 2 }));
  const answers = await Promise.all(
    asks.map((q) => call('POST', '/api/calendar/token', { ...(q.who === 'a' ? A() : B()), body: { force: q.force } }))
  );
  answers.forEach((r, i) => {
    assert.equal(r.status, 200);
    assert.match(r.json.accessToken, new RegExp(`^acesso-${asks[i].who}-`), `pedido ${i}`);
    assert.equal(r.json.calendarEmail, `agenda-${asks[i].who}@teste.dev`);
  });
  assert.deepEqual([...new Set(googleRefreshTokens)].sort(), ['refresh-a', 'refresh-b']);
});

/** Resolve sem esperar a rodada presa da outra empresa; senão, falha em vez de travar o teste. */
async function settlesAlone<T>(p: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stuck = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('esperou a rodada da outra empresa')), 2000);
  });
  try {
    return await Promise.race([p, stuck]);
  } finally {
    clearTimeout(timer);
  }
}

test('P1-08: uma rodada de A em andamento não faz a de B pular', async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));

  const tickDeps = (wid: string, loadThreads: () => Promise<never[]>) => ({
    workspaceId: wid,
    senderName: 'Bia',
    store: createAutopilotStore(() => null, wid),
    loadThreads,
    leadNameFor: async () => '',
    draftReply: async () => assert.fail('sem conversa, sem rascunho'),
    draftFollowUp: async () => null,
    sendSms: async () => assert.fail('não envia'),
    alertOwners: async () => undefined,
    dayOf: (d: Date) => d.toISOString().slice(0, 10),
  });
  const tickA = runAutopilotTick(tickDeps('rodada-a', () => gate.then(() => [])));
  const tickA2 = runAutopilotTick(tickDeps('rodada-a', async () => []));
  assert.equal((await settlesAlone(runAutopilotTick(tickDeps('rodada-b', async () => [])))).skipped, undefined);

  const alertDeps = (wid: string, loadLeads: () => Promise<FacebookLeadDto[]>) => ({
    workspaceId: wid,
    phones: [],
    loadLeads,
    sendSms: async () => undefined,
    store: createMemoryStore(),
  });
  const alertA = runLeadAlertCheck(alertDeps('rodada-a', () => gate.then(() => [])));
  assert.deepEqual(await settlesAlone(runLeadAlertCheck(alertDeps('rodada-b', async () => []))), { checked: 0, newLeads: 0, smsSent: 0, smsFailed: 0 });

  const noReplyDeps = (wid: string, store: ReturnType<typeof createMemoryResponseStore>) => ({
    workspaceId: wid,
    store,
    phones: [],
    sendSms: async () => undefined,
    nameFor: () => '',
  });
  const noReplyA = runNoReplyCheck(noReplyDeps('rodada-a', { ...createMemoryResponseStore(), load: () => gate.then(() => ({})) }));
  assert.deepEqual(await settlesAlone(runNoReplyCheck(noReplyDeps('rodada-b', createMemoryResponseStore()))), { sent: 0, failed: 0 });

  release();
  assert.equal((await tickA).skipped, undefined);
  assert.equal((await tickA2).skipped, 'rodada já em andamento', 'dentro da mesma empresa a trava continua');
  assert.equal((await alertA).checked, 0);
  assert.deepEqual(await noReplyA, { sent: 0, failed: 0 });
});

test('P1-07: em produção sem TENANT_SECRETS_KEY o servidor não sobe', () => {
  const r = spawnSync(process.execPath, ['start.ts'], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, NODE_ENV: 'production', PORT: '0', FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST },
    encoding: 'utf8',
    timeout: 60_000,
  });
  assert.equal(typeof r.status, 'number', 'o processo não terminou sozinho');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /TENANT_SECRETS_KEY ausente ou inválida/);
});
