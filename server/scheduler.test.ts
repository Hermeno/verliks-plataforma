// Agendador único com lease por empresa (P1-10). Rodar: npm run test:server-emu. A Twilio é simulada aqui.
// Só este arquivo liga automationsEnabled; cada teste desliga as próprias empresas no fim.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { deleteApp, getApps } from 'firebase-admin/app';

// Só contra os emuladores: sem eles o import do servidor apontaria para o projeto real.
assert.ok(
  process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST,
  'Rode com npm run test:server-emu.'
);

const twilioCalls: string[] = [];
const twilio = http.createServer((req, res) => {
  twilioCalls.push(req.url || '');
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ messages: [] }));
});
twilio.listen(0, '127.0.0.1');
await once(twilio, 'listening');

const CRON_SECRET = 'segredo-do-agendador-de-teste';
Object.assign(process.env, {
  TWILIO_API_BASE_URL: `http://127.0.0.1:${(twilio.address() as AddressInfo).port}`,
  TENANT_SECRETS_KEY: crypto.randomBytes(32).toString('base64'),
  CRON_SECRET,
  // A rodada só chama o atendimento com a IA ligada; sem conversas, nada vai para o Claude.
  ANTHROPIC_API_KEY: 'chave-de-teste',
});

const { app, getDb } = await import('../server.ts');
const { createScheduler, LEASE_MS } = await import('./scheduler.ts');
const { currentWorkspace } = await import('./workspaceContext.ts');
const { encrypt } = await import('./googleCalendarOAuth.ts');

const db = getDb()!;
const RUN = Date.now().toString(36);
const NOTHING = { workspaces: 0, ran: 0, busy: 0, notAllowed: 0, failed: 0, timedOut: 0, deferred: 0 };

async function workspace(name: string, data: Record<string, unknown> = {}): Promise<string> {
  const id = `${name}-${RUN}`;
  await db.doc(`workspaces/${id}`).set({ workspaceId: id, plan: 'pro', planStatus: 'active', automationsEnabled: true, ...data });
  return id;
}
const turnOff = (...ids: string[]) => Promise.all(ids.map((id) => db.doc(`workspaces/${id}`).update({ automationsEnabled: false })));
const lease = (id: string) => db.doc(`workspaces/${id}/private/lease_tick`).get();
/** Grava quem rodou, no contexto de cada empresa. */
function recorder(extra: () => Promise<void> = async () => undefined) {
  const ran: string[] = [];
  return { ran, runRound: async () => (ran.push(currentWorkspace().id), extra()) };
}

let server: Server;
let base = '';

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  for (const s of [server, twilio]) {
    s.close();
    s.closeAllConnections();
  }
  await Promise.all(getApps().map((a) => deleteApp(a)));
});

test('duas rodadas sobrepostas: a segunda pula a empresa com lease ativo', async () => {
  const a = await workspace('sobreposta');
  let open!: () => void;
  const gate = new Promise<void>((r) => (open = r));
  let started!: () => void;
  const running = new Promise<void>((r) => (started = r));
  const { ran, runRound } = recorder(() => (started(), gate));
  const tick = createScheduler({ getDb, runRound });
  try {
    const first = tick();
    await running;
    assert.deepEqual(await tick(), { ...NOTHING, workspaces: 1, busy: 1 });
    open();
    assert.deepEqual(await first, { ...NOTHING, workspaces: 1, ran: 1 });
    assert.deepEqual(ran, [a]);
    assert.equal((await lease(a)).exists, false, 'a rodada soltou o lease');
  } finally {
    open();
    await turnOff(a);
  }
});

test('lease vencido é assumido; o que ainda vale, de outra rodada, fica', async () => {
  const expired = await workspace('vencido');
  const held = await workspace('valendo');
  await db.doc(`workspaces/${expired}/private/lease_tick`).set({ holder: 'outra', expiresAt: Date.now() - 1000 });
  await db.doc(`workspaces/${held}/private/lease_tick`).set({ holder: 'outra', expiresAt: Date.now() + LEASE_MS });
  const { ran, runRound } = recorder();
  try {
    assert.deepEqual(await createScheduler({ getDb, runRound })(), { ...NOTHING, workspaces: 2, ran: 1, busy: 1 });
    assert.deepEqual(ran, [expired]);
    assert.equal((await lease(expired)).exists, false);
    assert.equal((await lease(held)).get('holder'), 'outra');
  } finally {
    await turnOff(expired, held);
  }
});

test('empresa sem automações ligadas não é lida; plano sem o recurso é pulado', async () => {
  const off = await workspace('desligada', { automationsEnabled: false });
  const canceled = await workspace('cancelada', { planStatus: 'canceled' });
  const essential = await workspace('inicial', { plan: 'inicial', planStatus: 'trialing' });
  const { ran, runRound } = recorder();
  try {
    assert.deepEqual(await createScheduler({ getDb, runRound })(), { ...NOTHING, workspaces: 2, notAllowed: 2 });
    assert.deepEqual(ran, []);
  } finally {
    await turnOff(off, canceled, essential);
  }
});

test('rodada com erro conta como falha e solta o lease; passou do orçamento, a seguinte fica para depois', async () => {
  const broken = await workspace('a-quebrada');
  try {
    const failing = createScheduler({ getDb, runRound: async () => assert.fail('de propósito') });
    assert.deepEqual(await failing(), { ...NOTHING, workspaces: 1, failed: 1 });
    assert.equal((await lease(broken)).exists, false);
  } finally {
    await turnOff(broken);
  }

  // O id decide a ordem da leitura: a lenta vem antes da seguinte.
  const slow = await workspace('b-lenta');
  const next = await workspace('c-seguinte');
  let open!: () => void;
  const gate = new Promise<void>((r) => (open = r));
  const { ran, runRound } = recorder(() => gate);
  try {
    assert.deepEqual(await createScheduler({ getDb, runRound, budgetMs: 300 })(), { ...NOTHING, workspaces: 2, timedOut: 1, deferred: 1 });
    assert.deepEqual(ran, [slow]);
    assert.equal((await lease(slow)).exists, true, 'a rodada lenta ainda segura o lease');
    open();
    for (let i = 0; i < 50 && (await lease(slow)).exists; i++) await new Promise((r) => setTimeout(r, 20));
    assert.equal((await lease(slow)).exists, false, 'e solta quando termina');
  } finally {
    open();
    await turnOff(slow, next);
  }
});

test('POST /api/cron/tick: segredo errado 401; a rodada de A não toca nas lojas de B; resposta só com contagens', async () => {
  const post = (secret?: string) =>
    fetch(`${base}/api/cron/tick`, { method: 'POST', headers: secret ? { 'x-cron-secret': secret } : {} });
  for (const wrong of [undefined, 'segredo-errado-do-agendador']) {
    const r = await post(wrong);
    assert.deepEqual([r.status, ((await r.json()) as any).code], [401, 'unauthenticated']);
  }

  // A tem a Twilio dela (private/integrations, cifrado); B não tem nenhuma integração.
  const sidA = `AC${'a'.repeat(32)}`;
  const a = await workspace('com-twilio');
  const b = await workspace('sem-twilio');
  await db.doc(`workspaces/${a}/private/integrations`).set(
    encrypt(JSON.stringify({ twilio: { accountSid: sidA, authToken: 'token-a', phoneNumber: '+12035550000' }, alertPhones: '2035551234' }))
  );
  try {
    const r = await post(CRON_SECRET);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true, ...NOTHING, workspaces: 2, ran: 2 });

    const autopilot = async (id: string) => (await db.doc(`workspaces/${id}/private/autopilot`).get()).data();
    assert.ok((await autopilot(a))?.lastTickAt, 'A rodou o atendimento automático');
    assert.equal(await autopilot(b), undefined, 'nada do atendimento de A foi parar em B');
    assert.ok(twilioCalls.length > 0, 'A leu as conversas na Twilio');
    assert.ok(twilioCalls.every((u) => u.includes(`/Accounts/${sidA}/`)), 'só com a conta de A');
  } finally {
    await turnOff(a, b);
  }
});

test('as rotas antigas do agendador saíram', async () => {
  for (const p of ['/api/autopilot/tick', '/api/lead-alerts/check']) {
    const r = await fetch(base + p, { method: 'POST', headers: { 'x-lead-alert-key': 'qualquer-chave-antiga' } });
    assert.deepEqual([r.status, ((await r.json()) as any).code], [404, 'not_found'], p);
  }
});
