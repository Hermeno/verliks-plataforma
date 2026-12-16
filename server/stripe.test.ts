// Rodar: node --test server/stripe.test.ts (sem emuladores; a Stripe é simulada).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Timestamp } from 'firebase-admin/firestore';
import { billingOfRoot, planStatusFromStripe, trialEndFor } from './billing.ts';
import { startFakeStripe } from './fixtures/fakeStripe.ts';
import { PRICE_LOOKUP_KEYS, STRIPE_API_VERSION, STRIPE_APP, stripeForm, verifyStripeSignature } from './stripe.ts';

const root = (fields: Record<string, unknown>) => ({ get: (field: string) => fields[field] });
const HOUR = 60 * 60 * 1000;

test('stripeForm: objetos viram a[b], listas a[0], e nulos somem', () => {
  const form = stripeForm({
    mode: 'subscription',
    quantity: 1,
    enabled: true,
    skip: undefined,
    none: null,
    line_items: [{ price: 'price_1', quantity: 1 }],
    lookup_keys: ['a', 'b'],
    subscription_data: { metadata: { app: 'x' }, trial_end: undefined },
  });
  assert.deepEqual([...form], [
    ['mode', 'subscription'],
    ['quantity', '1'],
    ['enabled', 'true'],
    ['line_items[0][price]', 'price_1'],
    ['line_items[0][quantity]', '1'],
    ['lookup_keys[0]', 'a'],
    ['lookup_keys[1]', 'b'],
    ['subscription_data[metadata][app]', 'x'],
  ]);
});

test('assinatura do webhook: só passa a da Stripe, com o corpo intacto e dentro de 5 minutos', () => {
  const secret = 'whsec_teste';
  const body = Buffer.from('{"type":"customer.subscription.updated"}');
  const now = 1_800_000_000;
  const sign = (t: number, payload = body, key = secret) =>
    crypto.createHmac('sha256', key).update(`${t}.`).update(payload).digest('hex');

  assert.equal(verifyStripeSignature(body, `t=${now},v1=${sign(now)}`, secret, now), true);
  // Várias assinaturas (troca de segredo na Stripe): basta uma valer.
  assert.equal(verifyStripeSignature(body, `t=${now},v1=${'0'.repeat(64)},v1=${sign(now)},v0=abc`, secret, now), true);
  assert.equal(verifyStripeSignature(body, `t=${now - 300},v1=${sign(now - 300)}`, secret, now), true);

  assert.equal(verifyStripeSignature(body, `t=${now},v1=${sign(now, body, 'outro')}`, secret, now), false, 'outro segredo');
  assert.equal(verifyStripeSignature(Buffer.from('{"type":"x"}'), `t=${now},v1=${sign(now)}`, secret, now), false, 'corpo trocado');
  assert.equal(verifyStripeSignature(body, `t=${now - 301},v1=${sign(now - 301)}`, secret, now), false, 'velho');
  assert.equal(verifyStripeSignature(body, `t=${now + 301},v1=${sign(now + 301)}`, secret, now), false, 'do futuro');
  assert.equal(verifyStripeSignature(body, `v1=${sign(now)}`, secret, now), false, 'sem t');
  assert.equal(verifyStripeSignature(body, `t=${now}`, secret, now), false, 'sem v1');
  assert.equal(verifyStripeSignature(body, `t=${now},v1=${sign(now).slice(2)}`, secret, now), false, 'v1 curto');
  assert.equal(verifyStripeSignature(body, `t=1e9,v1=${sign(now)}`, secret, now), false, 't não numérico');
  assert.equal(verifyStripeSignature(body, `t=${now},v1=${sign(now, body, '')}`, '', now), false, 'segredo vazio');
  assert.equal(verifyStripeSignature(body, undefined, secret, now), false, 'sem cabeçalho');
});

test('status da Stripe: trialing, active e past_due têm acesso; o resto vira canceled', () => {
  for (const status of ['trialing', 'active', 'past_due']) assert.equal(planStatusFromStripe(status), status);
  for (const status of ['canceled', 'unpaid', 'paused', 'incomplete', 'incomplete_expired', 'qualquer']) {
    assert.equal(planStatusFromStripe(status), 'canceled', status);
  }
});

test('1ª cobrança no fim do teste do app; nunca antes de 49 h; sem segundo teste', () => {
  const now = Date.UTC(2026, 11, 16, 12);
  const trial = (ms: number) => Timestamp.fromMillis(ms);
  const tenDays = now + 10 * 24 * HOUR + 1;
  assert.equal(trialEndFor(root({ planStatus: 'trialing', trialEndsAt: trial(tenDays) }), now), Math.ceil(tenDays / 1000));
  // Faltando 10 h, a Stripe exige 48 h: a cobrança vai para daqui a 49 h.
  assert.equal(trialEndFor(root({ planStatus: 'trialing', trialEndsAt: trial(now + 10 * HOUR) }), now), (now + 49 * HOUR) / 1000);
  assert.equal(trialEndFor(root({ planStatus: 'trialing', trialEndsAt: trial(now) }), now), null, 'acabou agora');
  assert.equal(trialEndFor(root({ planStatus: 'trialing', trialEndsAt: null }), now), null, 'sem data');
  assert.equal(trialEndFor(root({ planStatus: 'active', trialEndsAt: trial(tenDays) }), now), null, 'cortesia');
  assert.equal(
    trialEndFor(root({ planStatus: 'trialing', trialEndsAt: trial(tenDays), stripeSubscriptionId: 'sub_1' }), now),
    null,
    'já assinou antes'
  );
});

test('o /api/me mostra assinatura viva, cancelamento marcado e fim do período', () => {
  const end = Timestamp.fromMillis(Date.UTC(2027, 0, 16));
  assert.deepEqual(billingOfRoot(root({})), { subscribed: false, cancelAt: null, currentPeriodEnd: null });
  assert.deepEqual(
    billingOfRoot(root({ stripeSubscriptionId: 'sub_1', stripeStatus: 'active', cancelAt: end, currentPeriodEnd: end })),
    { subscribed: true, cancelAt: '2027-01-16T00:00:00.000Z', currentPeriodEnd: '2027-01-16T00:00:00.000Z' }
  );
  for (const stripeStatus of ['unpaid', 'paused', 'past_due']) {
    assert.equal(billingOfRoot(root({ stripeSubscriptionId: 'sub_1', stripeStatus })).subscribed, true, stripeStatus);
  }
  for (const stripeStatus of ['canceled', 'incomplete_expired']) {
    assert.equal(billingOfRoot(root({ stripeSubscriptionId: 'sub_1', stripeStatus })).subscribed, false, stripeStatus);
  }
});

const run = promisify(execFile);
const SETUP = fileURLToPath(new URL('../scripts/stripe-setup.ts', import.meta.url));
const WEBHOOK_URL = 'https://www.verliks.net/api/billing/webhook';

async function setup(url: string) {
  return run(process.execPath, [SETUP, '--webhook-url', WEBHOOK_URL], {
    env: { PATH: process.env.PATH, STRIPE_SECRET_KEY: 'sk_test_simulada', STRIPE_API_BASE_URL: url },
  });
}

test('stripe-setup cria o catálogo desta plataforma uma vez e não toca no dos outros apps', async () => {
  const fake = await startFakeStripe();
  try {
    // O que o marketplace já tem na conta: produto, portal padrão e webhook dele.
    fake.state.products.push({ id: 'prod_marketplace', metadata: { planId: 'pro' }, active: true });
    fake.state.portals.push({ id: 'bpc_marketplace', metadata: {}, is_default: true });
    fake.state.webhooks.push({ id: 'we_marketplace', metadata: {}, url: 'https://verliks.com/api/stripe/webhook' });

    const first = await setup(fake.url);
    const posts = fake.calls.filter((c) => c.method === 'POST');
    assert.deepEqual(posts.map((c) => c.path), [
      '/v1/products',
      '/v1/prices',
      '/v1/products',
      '/v1/prices',
      '/v1/billing_portal/configurations',
      '/v1/webhook_endpoints',
    ]);
    assert.ok(fake.calls.every((c) => c.version === STRIPE_API_VERSION));
    for (const c of posts) {
      assert.equal(c.params['metadata[app]'], STRIPE_APP, c.path);
      // Chaves que o webhook do marketplace usa: nenhum objeto desta plataforma pode tê-las.
      assert.ok(!Object.keys(c.params).some((k) => /metadata\]?\[(userId|planId|type)\]/.test(k)), c.path);
    }

    const [inicial, pro] = fake.state.products.filter((p) => (p.metadata as Record<string, string>).app === STRIPE_APP);
    assert.deepEqual([inicial.name, pro.name], ['Verliks Plataforma Essential', 'Verliks Plataforma Professional']);
    const [priceInicial, pricePro] = posts.filter((c) => c.path === '/v1/prices').map((c) => c.params);
    assert.deepEqual(
      [priceInicial.product, priceInicial.unit_amount, priceInicial.currency, priceInicial['recurring[interval]'], priceInicial.lookup_key],
      [inicial.id, '3900', 'usd', 'month', PRICE_LOOKUP_KEYS.inicial]
    );
    assert.deepEqual([pricePro.product, pricePro.unit_amount, pricePro.lookup_key], [pro.id, '7999', PRICE_LOOKUP_KEYS.pro]);

    const portal = posts.find((c) => c.path === '/v1/billing_portal/configurations')!.params;
    assert.equal(portal['features[subscription_update][products][0][product]'], inicial.id);
    assert.equal(portal['features[subscription_update][products][1][product]'], pro.id);
    assert.equal(portal['features[subscription_update][products][1][prices][0]'], fake.state.prices[1].id);
    assert.equal(portal['features[subscription_cancel][mode]'], 'at_period_end');
    assert.equal(portal.default_return_url, 'https://www.verliks.net/?billing=portal');

    const hook = posts.find((c) => c.path === '/v1/webhook_endpoints')!.params;
    assert.deepEqual([hook.url, hook.api_version], [WEBHOOK_URL, STRIPE_API_VERSION]);
    assert.match(first.stdout, /STRIPE_WEBHOOK_SECRET=whsec_do_teste/);

    // Rodar de novo só confere: nada novo é criado.
    fake.calls.length = 0;
    const second = await setup(fake.url);
    assert.deepEqual(fake.calls.filter((c) => c.method === 'POST'), []);
    assert.match(second.stdout, /portal: já existe/);
    assert.deepEqual(
      [fake.state.products.length, fake.state.prices.length, fake.state.portals.length, fake.state.webhooks.length],
      [3, 2, 2, 2]
    );
  } finally {
    fake.close();
  }
});

test('stripe-setup para se a chave de busca do preço já aponta para outro produto', async () => {
  const fake = await startFakeStripe();
  try {
    fake.state.prices.push({ id: 'price_alheio', product: 'prod_alheio', lookup_key: PRICE_LOOKUP_KEYS.inicial, active: true });
    await assert.rejects(setup(fake.url), (err: { code?: number; stderr?: string }) => {
      assert.notEqual(err.code, 0);
      assert.match(String(err.stderr), /aponta para outro produto/);
      return true;
    });
    assert.deepEqual(fake.calls.filter((c) => c.path === '/v1/prices' && c.method === 'POST'), []);
  } finally {
    fake.close();
  }
});
