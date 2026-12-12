// Integrações por empresa (P1-09): a nº 1 usa as do ambiente; uma empresa nova não tem nenhuma e nunca chama
// a Twilio, a Meta nem o site. Rodar: npm run test:server-emu. Twilio, Meta e o feed do site são simulados aqui.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { deleteApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

// Só contra os emuladores: sem eles o import do servidor apontaria para o projeto real.
assert.ok(
  process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST,
  'Rode com npm run test:server-emu.'
);

const ROOT = path.join(import.meta.dirname, '..');
const LEGACY = 'dany_clean_pro';
const TWILIO_NUMBER = '+12035550000';
const TWILIO_TOKEN = 'token-de-teste';
const CAMPAIGN_KEY = 'chave-do-relatorio-da-agencia';

/** Serviço simulado que guarda o caminho de cada chamada. */
async function fakeService(body: unknown) {
  const calls: string[] = [];
  const server = http.createServer((req, res) => {
    calls.push(req.url || '');
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { calls, server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}
const twilio = await fakeService({ messages: [] });
const meta = await fakeService({ data: [], id: '1234567', name: 'Página da A' });
const site = await fakeService({ leads: [] });
const outsideCalls = () => twilio.calls.length + meta.calls.length + site.calls.length;

Object.assign(process.env, {
  TWILIO_API_BASE_URL: twilio.url,
  TWILIO_ACCOUNT_SID: `AC${'1'.repeat(32)}`,
  TWILIO_AUTH_TOKEN: TWILIO_TOKEN,
  TWILIO_PHONE_NUMBER: TWILIO_NUMBER,
  META_GRAPH_API_BASE_URL: meta.url,
  META_PAGE_ACCESS_TOKEN: 'token-da-meta',
  SITE_LEADS_FEED_URL: `${site.url}/api/leads-feed`,
  SITE_LEADS_FEED_KEY: 'chave-do-feed',
  LEAD_ALERT_PHONES: '2035551234',
  LEAD_ALERT_KEY: 'chave-antiga-dos-avisos',
  CAMPAIGN_REPORT_KEY: CAMPAIGN_KEY,
  GOOGLE_OAUTH_CLIENT_ID: 'cliente-de-teste',
  GOOGLE_OAUTH_CLIENT_SECRET: 'segredo-de-teste',
  TENANT_SECRETS_KEY: crypto.randomBytes(32).toString('base64'),
});

const { app, getDb } = await import('../server.ts');
const { integrationsFor, legacyIntegrations } = await import('./integrations.ts');
const { encrypt } = await import('./googleCalendarOAuth.ts');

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
  for (const s of [server, twilio.server, meta.server, site.server]) {
    s.close();
    s.closeAllConnections();
  }
  await Promise.all(getApps().map((a) => deleteApp(a)));
});

test('empresa nova sem integrações: tudo "não configurado" e nenhuma chamada para a Twilio, a Meta ou o site', async () => {
  const before = outsideCalls();
  const get = (p: string) => call('GET', p, B());
  const post = (p: string, body: unknown = {}) => call('POST', p, { ...B(), body });

  const sms = await get('/api/sms/status');
  assert.deepEqual([sms.status, sms.json.twilioConfigured, sms.json.phoneLast4], [200, false, '']);
  assert.equal((await get('/api/facebook-leads/status')).json.configured, false);
  assert.equal((await get('/api/gmail/status')).json.configured, false);
  assert.equal((await get('/api/vapi/status')).json.configured, false);
  assert.equal((await get('/api/meta-crm/status')).json.configured, false);

  // As rotas que antes davam 403 agora respondem com os dados (vazios) da própria empresa.
  assert.deepEqual((await get('/api/sms/threads')).json, { configured: false, missing: sms.json.missing, threads: [] });
  assert.deepEqual((await get('/api/facebook-leads?refresh=1')).json.leads, []);
  assert.equal((await get('/api/messenger/threads')).json.configured, false);
  assert.match((await get('/api/autopilot/state')).json.problem, /SMS não configurado/);
  assert.match((await post('/api/autopilot/tick-app')).json.skipped, /SMS não configurado/);
  assert.equal((await post('/api/lead-responses/tick')).json.ok, true);
  assert.equal((await get('/api/lead-responses/summary')).status, 200);
  assert.equal((await post('/api/lead-responses/test-lead', { leadId: `teste-${RUN}` })).json.skipped, 'aviso por SMS não configurado');
  assert.equal((await post('/api/autopilot/new-leads', { leads: [{ leadId: 'l1', phone: '2035551299', text: 'Hi' }] })).json.skipped, 'SMS não configurado');
  assert.equal((await post('/api/sms/send', { to: '2035551299', body: 'Oi', humanConfirmed: true })).status, 503);
  assert.equal((await post('/api/messenger/send', { psid: '123456', text: 'Oi', humanConfirmed: true })).status, 503);
  assert.equal((await post('/api/meta-crm/test')).status, 503);
  assert.match((await post('/api/vapi/key', { apiKey: crypto.randomUUID() })).json.error, /não está disponível/);
  assert.match((await post('/api/gmail/connect', { code: 'codigo-b' })).json.error, /não está disponível/);

  assert.equal(outsideCalls(), before, 'a empresa nova não chamou a Twilio, a Meta nem o site');
});

test('a empresa nº 1 continua com as integrações do ambiente', async () => {
  const sms = await call('GET', '/api/sms/status', A());
  assert.deepEqual([sms.json.twilioConfigured, sms.json.phoneLast4], [true, '0000']);
  assert.equal((await call('GET', '/api/facebook-leads/status', A())).json.configured, true);
  assert.equal((await call('GET', '/api/gmail/status', A())).json.configured, true);
  assert.equal((await call('GET', '/api/vapi/status', A())).json.configured, true);

  const before = twilio.calls.length;
  assert.equal((await call('GET', '/api/sms/threads', A())).json.configured, true);
  const made = twilio.calls.slice(before);
  assert.ok(made.length > 0 && made.every((u) => u.includes(`/Accounts/${process.env.TWILIO_ACCOUNT_SID}/`)), 'com a conta do ambiente');

  // O feed do site não cai mais na LEAD_ALERT_KEY.
  const feedKey = process.env.SITE_LEADS_FEED_KEY;
  delete process.env.SITE_LEADS_FEED_KEY;
  try {
    assert.equal(legacyIntegrations().siteFeed.key, '');
  } finally {
    process.env.SITE_LEADS_FEED_KEY = feedKey;
  }
});

test('webhook do SMS: número desconhecido 404, assinatura inválida 403; a válida mexe só na empresa do número', async () => {
  const sign = (url: string, params: Record<string, string>) =>
    crypto
      .createHmac('sha1', TWILIO_TOKEN)
      .update(Object.keys(params).sort().reduce((acc, k) => acc + k + params[k], url))
      .digest('base64');
  const post = (params: Record<string, string>, signature: string) =>
    fetch(`${base}/api/sms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': signature },
      body: new URLSearchParams(params),
    });
  const fromClient = { From: '+12035551299', Body: 'Oi' };
  const toOther = { ...fromClient, To: '+12035559999' };
  assert.equal((await post(toOther, sign(`${base}/api/sms`, toOther))).status, 404);
  const toA = { ...fromClient, To: TWILIO_NUMBER };
  assert.equal((await post(toA, 'assinatura-errada')).status, 403);
  assert.equal((await post(toA, sign(`${base}/api/sms`, toA))).status, 200);

  assert.ok((await call('GET', '/api/sms/status', A())).json.lastWebhookAt);
  assert.equal((await call('GET', '/api/sms/status', B())).json.lastWebhookAt, null);
});

test('relatório da agência só com a chave própria (CAMPAIGN_REPORT_KEY)', async () => {
  const get = (headers: Record<string, string>) => fetch(`${base}/api/campaign/daily`, { headers });
  const none = await get({});
  assert.deepEqual([none.status, ((await none.json()) as any).code], [401, 'unauthenticated']);
  assert.equal((await get({ 'x-lead-alert-key': process.env.LEAD_ALERT_KEY! })).status, 401, 'a chave antiga não vale mais');
  const ok = await get({ 'x-campaign-report-key': CAMPAIGN_KEY });
  assert.equal(ok.status, 200);
  const body = (await ok.json()) as any;
  assert.equal(body.days.length, 2);
  assert.ok(body.sealed.data, 'vai trancado');
});

test('outra empresa lê private/integrations cifrado; campo estranho ou chave trocada não entram', async () => {
  const stored = encrypt(JSON.stringify({ twilio: { accountSid: 'AC123', phoneNumber: '+12035550111', authToken: 7 }, gmail: true, extra: 'x' }));
  await db.doc(`workspaces/cifrada-${RUN}/private/integrations`).set(stored);
  const got = await integrationsFor(`cifrada-${RUN}`);
  assert.deepEqual(
    [got.twilio.accountSid, got.twilio.phoneNumber, got.twilio.authToken, got.gmail, got.meta.pageAccessToken, 'extra' in got],
    ['AC123', '+12035550111', '', true, '', false]
  );
  await db.doc(`workspaces/outra-chave-${RUN}/private/integrations`).set({ ...stored, keyId: 'outra' });
  const other = await integrationsFor(`outra-chave-${RUN}`);
  assert.deepEqual([other.twilio.accountSid, other.gmail], ['', false]);
});

test('os padrões da Dany só existem no mapeamento do ambiente da nº 1', () => {
  const files = ['server.ts', 'start.ts', ...fs.readdirSync(path.join(ROOT, 'server'), { recursive: true }).map((f) => `server/${f}`)].filter(
    (f) => /\.(ts|js)$/.test(f) && !f.endsWith('.test.ts') && !f.startsWith('server/generated/') && f !== 'server/integrations.ts'
  );
  for (const file of files) {
    assert.doesNotMatch(
      fs.readFileSync(path.join(ROOT, file), 'utf8'),
      /12183575938|466854713179419|1096937758561129|c7d33dd4-3da6-4ef9-8297-45034e513fd7|ae7807db-40ab-4bfa-ab82-aeb7929da19e|danycleanpro\.com/,
      file
    );
  }
});
