// Rodar: npm run test:server-emu (emuladores de Auth e Firestore; a Stripe é simulada em server/fixtures/fakeStripe.ts).
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { deleteApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { Timestamp } from 'firebase-admin/firestore';
import { featuresFor } from '../shared/plans.ts';
import { startFakeStripe } from './fixtures/fakeStripe.ts';
import { PRICE_LOOKUP_KEYS, STRIPE_API_VERSION, STRIPE_APP } from './stripe.ts';

assert.ok(
  process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST,
  'Rode com npm run test:server-emu.'
);

const fake = await startFakeStripe();
const WEBHOOK_SECRET = 'whsec_teste_cobranca';
Object.assign(process.env, {
  STRIPE_API_BASE_URL: fake.url,
  STRIPE_SECRET_KEY: 'sk_test_simulada',
  STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
});
const { app, getDb } = await import('../server.ts');
const db = getDb()!;

// O catálogo desta plataforma (o que scripts/stripe-setup.ts cria) e o do marketplace, na mesma conta.
const OURS = { app: STRIPE_APP };
fake.state.products.push(
  { id: 'prod_inicial', metadata: { ...OURS, plan: 'inicial' } },
  { id: 'prod_pro', metadata: { ...OURS, plan: 'pro' } },
  { id: 'prod_marketplace', metadata: { planId: 'pro' } }
);
const MONTHLY = { currency: 'usd', recurring: { interval: 'month', interval_count: 1 } };
fake.state.prices.push(
  { id: 'price_inicial', product: 'prod_inicial', lookup_key: PRICE_LOOKUP_KEYS.inicial, unit_amount: 3900, ...MONTHLY },
  { id: 'price_pro', product: 'prod_pro', lookup_key: PRICE_LOOKUP_KEYS.pro, unit_amount: 7999, ...MONTHLY }
);
fake.state.portals.push(
  { id: 'bpc_marketplace', metadata: {}, is_default: true },
  { id: 'bpc_ours', metadata: OURS, is_default: false }
);

const DAY = 24 * 60 * 60;
const nowS = () => Math.floor(Date.now() / 1000);
const PERIOD_END = nowS() + 30 * DAY;
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
const FORBIDDEN_METADATA = /metadata\]?\[(userId|planId|type)\]/;

function sub(id: string, status: string, product: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    status,
    trial_end: null,
    cancel_at: null,
    cancel_at_period_end: false,
    items: { data: [{ current_period_end: PERIOD_END, price: { id: `price_de_${product}`, product } }] },
    ...extra,
  };
}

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

let server: Server;
let base = '';

async function call(method: string, path: string, opts: { user: User; ws?: string; body?: unknown }) {
  const headers: Record<string, string> = { Authorization: `Bearer ${opts.user.token}` };
  if (opts.ws) headers['X-Workspace-Id'] = opts.ws;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(base + path, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  return { status: r.status, json: (await r.json()) as any };
}

/** Evento como a Stripe manda: corpo cru e Stripe-Signature com HMAC de "t.corpo". */
async function sendEvent(type: string, customer: unknown, opts: { secret?: string; raw?: string } = {}) {
  const body = opts.raw ?? JSON.stringify({ id: `evt_${crypto.randomUUID()}`, type, data: { object: { customer } } });
  const t = nowS();
  const v1 = crypto.createHmac('sha256', opts.secret ?? WEBHOOK_SECRET).update(`${t}.${body}`).digest('hex');
  const r = await fetch(`${base}/api/billing/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${t},v1=${v1}` },
    body,
  });
  return { status: r.status, json: (await r.json()) as any };
}

const sessionParams = () => fake.calls.filter((c) => c.method === 'POST' && c.path === '/v1/checkout/sessions').at(-1)!.params;
const root = (ws: string) => db.doc(`workspaces/${ws}`).get();

const VALID = { businessName: 'Limpeza da Ana', senderName: 'Ana', state: 'ct', timezone: 'America/New_York', zip: '06901' };
let ownerA: User, ownerB: User, ownerC: User, staffA: User;
let wsA = '';
let wsB = '';
let wsC = '';
let customerA = '';
let customerB = '';

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  [ownerA, ownerB, ownerC, staffA] = await Promise.all([
    newUser('cobranca-dona-a'),
    newUser('cobranca-dona-b'),
    newUser('cobranca-dona-c'),
    newUser('cobranca-equipe-a'),
  ]);
  wsA = (await call('POST', '/api/workspaces', { user: ownerA, body: VALID })).json.workspace.id;
  wsB = (await call('POST', '/api/workspaces', { user: ownerB, body: { ...VALID, businessName: 'Brilho da Bia', senderName: 'Bia' } })).json
    .workspace.id;
  wsC = (await call('POST', '/api/workspaces', { user: ownerC, body: { ...VALID, businessName: 'Casa da Cris', senderName: 'Cris' } })).json
    .workspace.id;
  assert.ok(wsA && wsB && wsC);
  await db.doc(`invites/${staffA.email}`).set({ workspaceId: wsA, role: 'staff' });
  assert.equal((await call('GET', '/api/me', { user: staffA })).json.role, 'staff');
});

after(async () => {
  server.close();
  server.closeAllConnections();
  fake.close();
  await Promise.all(getApps().map((a) => deleteApp(a)));
});

test('sem as chaves da Stripe a cobrança responde 503 e não chama a Stripe', async () => {
  const saved = { ...process.env };
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_WEBHOOK_SECRET;
  try {
    for (const path of ['/api/billing/checkout', '/api/billing/portal', '/api/billing/sync']) {
      const r = await call('POST', path, { user: ownerA, ws: wsA, body: { plan: 'pro' } });
      assert.deepEqual([r.status, r.json.code], [503, 'billing_unavailable'], path);
    }
    const hook = await sendEvent('customer.subscription.updated', 'cus_qualquer');
    assert.deepEqual([hook.status, hook.json.code], [503, 'billing_unavailable']);
  } finally {
    Object.assign(process.env, { STRIPE_SECRET_KEY: saved.STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET: saved.STRIPE_WEBHOOK_SECRET });
  }
  assert.deepEqual(fake.calls, []);
});

test('só a dona mexe na assinatura; plano inválido é 400', async () => {
  for (const path of ['/api/billing/checkout', '/api/billing/portal', '/api/billing/sync']) {
    const r = await call('POST', path, { user: staffA, ws: wsA, body: { plan: 'pro' } });
    assert.deepEqual([r.status, r.json.code], [403, 'owner_only'], path);
  }
  for (const plan of ['gold', 'PRO', '', null]) {
    const r = await call('POST', '/api/billing/checkout', { user: ownerA, ws: wsA, body: { plan } });
    assert.deepEqual([r.status, r.json.code], [400, 'invalid_plan'], String(plan));
  }
  assert.deepEqual(fake.calls, []);
});

test('Checkout: dois cliques criam um cliente só, com a marca desta plataforma, e a 1ª cobrança fica no fim do teste do app', async () => {
  const [a, b] = await Promise.all(
    [1, 2].map(() => call('POST', '/api/billing/checkout', { user: ownerA, ws: wsA, body: { plan: 'pro' } }))
  );
  assert.deepEqual([a.status, b.status], [200, 200]);
  assert.match(a.json.url, /^https:\/\/checkout\.stripe\.test\//);

  const customers = fake.calls.filter((c) => c.method === 'POST' && c.path === '/v1/customers');
  assert.equal(customers.length, 1);
  assert.deepEqual(customers[0].params, {
    email: ownerA.email,
    name: 'Limpeza da Ana',
    'metadata[app]': STRIPE_APP,
    'metadata[workspaceId]': wsA,
  });
  const snap = await root(wsA);
  customerA = snap.get('stripeCustomerId');
  assert.equal(customerA, fake.state.customers[0].id);
  // O 2º clique já achou o cliente e conferiu na Stripe se a assinatura não tinha saído (cobrança dobrada).
  assert.equal(fake.calls.filter((c) => c.path === '/v1/subscriptions').length, 1);
  // E fechou o 1º Checkout: só o último pode virar assinatura.
  assert.deepEqual(fake.state.sessions.map((s) => s.status), ['expired', 'open']);
  assert.ok(fake.calls.some((c) => c.method === 'POST' && c.path === `/v1/checkout/sessions/${fake.state.sessions[0].id}/expire`));

  assert.deepEqual(sessionParams(), {
    mode: 'subscription',
    customer: customerA,
    client_reference_id: wsA,
    'line_items[0][price]': 'price_pro',
    'line_items[0][quantity]': '1',
    success_url: `${base}/?billing=success`,
    cancel_url: `${base}/?billing=cancel`,
    locale: 'pt-BR',
    'branding_settings[display_name]': 'Verliks',
    'metadata[app]': STRIPE_APP,
    'metadata[workspaceId]': wsA,
    'subscription_data[metadata][app]': STRIPE_APP,
    'subscription_data[metadata][workspaceId]': wsA,
    'subscription_data[trial_end]': String(Math.ceil((snap.get('trialEndsAt') as Timestamp).toMillis() / 1000)),
  });
  assert.ok(fake.calls.every((c) => c.version === STRIPE_API_VERSION));
  // Chaves que o webhook do marketplace usa: nada desta plataforma pode tê-las.
  assert.ok(fake.calls.every((c) => !Object.keys(c.params).some((k) => FORBIDDEN_METADATA.test(k))));
});

test('webhook: assinatura errada ou corpo ilegível é 400; cliente de outro app e evento de outro tipo são ignorados', async () => {
  fake.calls.length = 0;
  const bad = await sendEvent('customer.subscription.created', customerA, { secret: 'whsec_errado' });
  assert.deepEqual([bad.status, bad.json.code], [400, 'bad_signature']);
  const garbage = await sendEvent('', null, { raw: '{"type":' });
  assert.deepEqual([garbage.status, garbage.json.code], [400, 'bad_payload']);

  fake.state.subscriptions.set('cus_marketplace', [sub('sub_marketplace', 'active', 'prod_marketplace')]);
  for (const [type, customer] of [
    ['customer.subscription.updated', 'cus_marketplace'],
    ['invoice.paid', customerA],
    ['customer.subscription.updated', undefined],
  ]) {
    const r = await sendEvent(String(type), customer);
    assert.deepEqual([r.status, r.json], [200, { received: true }], `${type} ${customer}`);
  }
  assert.deepEqual(fake.calls, [], 'nada foi lido na Stripe');
  assert.equal((await root(wsA)).get('stripeSubscriptionId'), undefined);
});

test('webhook grava o plano que a Stripe diz; o /api/me mostra; outro Checkout é 409', async () => {
  const trialEnd = nowS() + 10 * DAY;
  fake.state.subscriptions.set(customerA, [sub('sub_a1', 'trialing', 'prod_pro', { trial_end: trialEnd })]);
  const r = await sendEvent('customer.subscription.created', customerA);
  assert.deepEqual([r.status, r.json], [200, { received: true }]);

  const snap = await root(wsA);
  assert.deepEqual(
    ['plan', 'planStatus', 'stripeSubscriptionId', 'stripeStatus', 'cancelAt'].map((f) => snap.get(f)),
    ['pro', 'trialing', 'sub_a1', 'trialing', null]
  );
  assert.equal(snap.get('trialEndsAt').toMillis(), trialEnd * 1000);
  assert.equal(snap.get('currentPeriodEnd').toMillis(), PERIOD_END * 1000);

  const me = await call('GET', '/api/me', { user: ownerA });
  assert.deepEqual(me.json.workspace.billing, { subscribed: true, cancelAt: null, currentPeriodEnd: iso(PERIOD_END) });
  assert.deepEqual([me.json.workspace.plan, me.json.workspace.planStatus], ['pro', 'trialing']);
  assert.deepEqual(me.json.features, featuresFor('pro', 'trialing'));
  // O plano é da empresa: a equipe ganha junto.
  assert.deepEqual((await call('GET', '/api/me', { user: staffA })).json.features, featuresFor('pro', 'trialing'));

  const again = await call('POST', '/api/billing/checkout', { user: ownerA, ws: wsA, body: { plan: 'inicial' } });
  assert.deepEqual([again.status, again.json.code], [409, 'already_subscribed']);
  assert.ok(fake.state.sessions.every((s) => s.status !== 'open'), 'o 409 também fecha o Checkout que sobrou aberto');
});

test('portal: sempre com a configuração desta plataforma, nunca a padrão da conta', async () => {
  fake.calls.length = 0;
  const r = await call('POST', '/api/billing/portal', { user: ownerA, ws: wsA });
  assert.equal(r.status, 200);
  assert.match(r.json.url, /^https:\/\/billing\.stripe\.test\//);
  assert.deepEqual(fake.calls.find((c) => c.path === '/v1/billing_portal/sessions')!.params, {
    customer: customerA,
    configuration: 'bpc_ours',
    return_url: `${base}/?billing=portal`,
    locale: 'pt-BR',
  });

  // Empresa que nunca assinou: sem portal, e o sync não tem o que ler.
  const none = await call('POST', '/api/billing/portal', { user: ownerB, ws: wsB });
  assert.deepEqual([none.status, none.json.code], [409, 'no_customer']);
  assert.deepEqual((await call('POST', '/api/billing/sync', { user: ownerB, ws: wsB })).json, { ok: true, changed: false });
});

test('cancelar no portal: fica marcado até o fim do período; depois perde os recursos e assina de novo sem outro teste', async () => {
  // Formato antigo (só cancel_at_period_end) e novo (cancel_at) dão a mesma data.
  fake.state.subscriptions.set(customerA, [sub('sub_a1', 'active', 'prod_pro', { cancel_at_period_end: true })]);
  assert.equal((await sendEvent('customer.subscription.updated', customerA)).status, 200);
  let me = await call('GET', '/api/me', { user: ownerA });
  assert.equal(me.json.workspace.planStatus, 'active');
  assert.deepEqual(me.json.workspace.billing, { subscribed: true, cancelAt: iso(PERIOD_END), currentPeriodEnd: iso(PERIOD_END) });

  fake.state.subscriptions.set(customerA, [sub('sub_a1', 'canceled', 'prod_pro', { cancel_at: PERIOD_END })]);
  assert.equal((await sendEvent('customer.subscription.deleted', customerA)).status, 200);
  me = await call('GET', '/api/me', { user: ownerA });
  assert.deepEqual([me.json.workspace.planStatus, me.json.features], ['canceled', []]);
  assert.deepEqual(me.json.workspace.billing, { subscribed: false, cancelAt: null, currentPeriodEnd: iso(PERIOD_END) });
  const ai = await call('POST', '/api/parse-lead', { user: ownerA, ws: wsA, body: {} });
  assert.deepEqual([ai.status, ai.json.code], [402, 'plan_required']);

  fake.calls.length = 0;
  const back = await call('POST', '/api/billing/checkout', { user: ownerA, ws: wsA, body: { plan: 'inicial' } });
  assert.equal(back.status, 200);
  assert.equal(sessionParams()['line_items[0][price]'], 'price_inicial');
  assert.equal(sessionParams()['subscription_data[trial_end]'], undefined);
  assert.equal(fake.calls.filter((c) => c.path === '/v1/customers').length, 0, 'o mesmo cliente');
});

test('assinatura de outro app no mesmo cliente não dá acesso; a incompleta não conta', async () => {
  fake.calls.length = 0;
  // Da mais nova para a mais antiga, como a Stripe lista.
  fake.state.subscriptions.set(customerA, [
    sub('sub_a3', 'incomplete', 'prod_pro'),
    sub('sub_marketplace_a', 'active', 'prod_marketplace'),
    sub('sub_a2', 'active', 'prod_inicial'),
    sub('sub_a1', 'canceled', 'prod_pro'),
  ]);
  assert.equal((await sendEvent('checkout.session.completed', customerA)).status, 200);
  let snap = await root(wsA);
  assert.deepEqual(['plan', 'planStatus', 'stripeSubscriptionId'].map((f) => snap.get(f)), ['inicial', 'active', 'sub_a2']);

  fake.state.subscriptions.set(customerA, [sub('sub_marketplace_a', 'active', 'prod_marketplace'), sub('sub_a2', 'canceled', 'prod_inicial')]);
  assert.equal((await sendEvent('customer.subscription.deleted', customerA)).status, 200);
  snap = await root(wsA);
  assert.deepEqual(['plan', 'planStatus', 'stripeSubscriptionId'].map((f) => snap.get(f)), ['inicial', 'canceled', 'sub_a2']);
  // O produto de cada assinatura é lido uma vez só.
  assert.equal(fake.calls.filter((c) => c.path === '/v1/products/prod_marketplace').length, 1);
});

test('teste do app vencido sem assinatura: perde os recursos e ainda pode assinar, sem teste novo', async () => {
  await db.doc(`workspaces/${wsB}`).update({ trialEndsAt: Timestamp.fromMillis(Date.now() - 60_000) });
  const me = await call('GET', '/api/me', { user: ownerB });
  assert.deepEqual([me.json.workspace.planStatus, me.json.features], ['canceled', []]);
  const ai = await call('POST', '/api/parse-lead', { user: ownerB, ws: wsB, body: {} });
  assert.deepEqual([ai.status, ai.json.code, ai.json.feature], [402, 'plan_required', 'ai']);

  fake.calls.length = 0;
  const r = await call('POST', '/api/billing/checkout', { user: ownerB, ws: wsB, body: { plan: 'inicial' } });
  assert.equal(r.status, 200);
  assert.equal(sessionParams()['subscription_data[trial_end]'], undefined);
  customerB = (await root(wsB)).get('stripeCustomerId');
  assert.ok(customerB && customerB !== customerA);
});

test('antes do webhook chegar: outro Checkout é barrado e o sync grava o que a Stripe diz', async () => {
  fake.state.subscriptions.set(customerB, [sub('sub_b1', 'active', 'prod_inicial')]);
  const second = await call('POST', '/api/billing/checkout', { user: ownerB, ws: wsB, body: { plan: 'pro' } });
  assert.deepEqual([second.status, second.json.code], [409, 'already_subscribed']);
  let snap = await root(wsB);
  assert.deepEqual(['plan', 'planStatus', 'stripeSubscriptionId'].map((f) => snap.get(f)), ['inicial', 'active', 'sub_b1']);

  // Cartão recusado na renovação: past_due mantém o acesso enquanto a Stripe tenta de novo.
  fake.state.subscriptions.set(customerB, [sub('sub_b1', 'past_due', 'prod_inicial')]);
  assert.deepEqual((await call('POST', '/api/billing/sync', { user: ownerB, ws: wsB })).json, { ok: true, changed: true });
  snap = await root(wsB);
  assert.equal(snap.get('planStatus'), 'past_due');
  assert.ok(snap.get('pastDueSince'), 'guarda desde quando está pendente');
  assert.deepEqual((await call('GET', '/api/me', { user: ownerB })).json.features, featuresFor('inicial', 'past_due'));

  // Mesmo que a conta Stripe deixe a assinatura em past_due para sempre, o acesso acaba depois da folga.
  await db.doc(`workspaces/${wsB}`).update({ pastDueSince: Timestamp.fromMillis(Date.now() - 22 * DAY * 1000) });
  let me = await call('GET', '/api/me', { user: ownerB });
  assert.deepEqual([me.json.workspace.planStatus, me.json.features, me.json.workspace.billing.subscribed], ['canceled', [], true]);
  // Um novo sync de past_due não reinicia a contagem.
  assert.equal((await call('POST', '/api/billing/sync', { user: ownerB, ws: wsB })).status, 200);
  assert.equal((await call('GET', '/api/me', { user: ownerB })).json.workspace.planStatus, 'canceled');

  // Cartão novo no portal, a Stripe cobra: volta o acesso e a contagem some.
  fake.state.subscriptions.set(customerB, [sub('sub_b1', 'active', 'prod_inicial')]);
  assert.equal((await sendEvent('invoice.paid', customerB)).status, 200, 'evento que não assinamos: ignorado');
  assert.equal((await sendEvent('customer.subscription.updated', customerB)).status, 200);
  snap = await root(wsB);
  assert.deepEqual([snap.get('planStatus'), snap.get('pastDueSince')], ['active', null]);
  me = await call('GET', '/api/me', { user: ownerB });
  assert.deepEqual(me.json.features, featuresFor('inicial', 'active'));
});

test('erro da Stripe: 502 para a dona, 500 no webhook para a Stripe tentar de novo, 503 sem os preços', async () => {
  fake.state.fail.set('POST /v1/billing_portal/sessions', 500);
  const portal = await call('POST', '/api/billing/portal', { user: ownerA, ws: wsA });
  assert.deepEqual([portal.status, portal.json.code], [502, 'stripe_error']);

  fake.state.fail.set('GET /v1/subscriptions', 500);
  const hook = await sendEvent('customer.subscription.updated', customerB);
  assert.deepEqual([hook.status, hook.json.code], [500, 'webhook_failed']);
  assert.equal((await sendEvent('customer.subscription.updated', customerB)).status, 200, 'na nova tentativa, passa');

  const prices = fake.state.prices.splice(0);
  try {
    const r = await call('POST', '/api/billing/checkout', { user: ownerA, ws: wsA, body: { plan: 'pro' } });
    assert.deepEqual([r.status, r.json.code], [503, 'billing_unavailable']);
  } finally {
    fake.state.prices.push(...prices);
  }

  // Preço na Stripe diferente do que a tela mostra (valor ou "por mês"): não abre o Checkout.
  const pro = fake.state.prices.find((p) => p.id === 'price_pro')!;
  for (const change of [{ unit_amount: 8999 }, { recurring: { interval: 'year', interval_count: 1 } }]) {
    const saved = { unit_amount: pro.unit_amount, recurring: pro.recurring };
    Object.assign(pro, change);
    try {
      const r = await call('POST', '/api/billing/checkout', { user: ownerA, ws: wsA, body: { plan: 'pro' } });
      assert.deepEqual([r.status, r.json.code], [503, 'billing_unavailable'], JSON.stringify(change));
    } finally {
      Object.assign(pro, saved);
    }
  }
});

test('muitos pedidos seguidos da mesma empresa: 429, sem gastar o limite da conta Stripe dividida', async () => {
  fake.calls.length = 0;
  for (let i = 1; i <= 10; i++) {
    assert.equal((await call('POST', '/api/billing/sync', { user: ownerC, ws: wsC })).status, 200, `pedido ${i}`);
  }
  for (const path of ['/api/billing/sync', '/api/billing/portal', '/api/billing/checkout']) {
    const r = await call('POST', path, { user: ownerC, ws: wsC, body: { plan: 'pro' } });
    assert.deepEqual([r.status, r.json.code], [429, 'too_many_requests'], path);
  }
  assert.deepEqual(fake.calls, []);
  // O teto é de cada empresa: as outras seguem normais.
  assert.equal((await call('POST', '/api/billing/sync', { user: ownerB, ws: wsB })).status, 200);
});
