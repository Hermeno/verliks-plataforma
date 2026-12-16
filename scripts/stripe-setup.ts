// Cria na conta Stripe o que faltar do catálogo desta plataforma: 2 produtos, 2 preços mensais, o Portal do
// Cliente e, com --webhook-url, o webhook. Rodar de novo não duplica nada, e nada de outro app da conta é tocado.
// Uso: STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup.ts [--webhook-url https://www.verliks.net/api/billing/webhook]
// O modo (teste ou real) é o da chave. Use a chave secreta da conta: a restrita do servidor não cria produtos.

import {
  createStripeClient,
  portalParams,
  priceParams,
  PRICE_LOOKUP_KEYS,
  productParams,
  STRIPE_APP,
  webhookParams,
} from '../server/stripe.ts';
import type { PlanId } from '../shared/plans.ts';

const key = (process.env.STRIPE_SECRET_KEY || '').trim();
if (!key) {
  console.error('Defina STRIPE_SECRET_KEY (sk_test_... para o modo de teste).');
  process.exit(1);
}
const flag = process.argv.indexOf('--webhook-url');
const webhookUrl = flag > 0 ? process.argv[flag + 1] : '';
const stripe = createStripeClient(key);
const PLANS: PlanId[] = ['inicial', 'pro'];
type Item = { id: string; metadata?: Record<string, string>; url?: string; is_default?: boolean };

async function listAll(path: string, params: Record<string, unknown> = {}): Promise<Item[]> {
  const items: Item[] = [];
  for (let after: string | undefined; ; ) {
    const page = await stripe<{ data: Item[]; has_more: boolean }>('GET', path, { ...params, limit: 100, starting_after: after });
    items.push(...page.data);
    if (!page.has_more || !page.data.length) return items;
    after = page.data[page.data.length - 1].id;
  }
}

const ours = (item: Item) => item.metadata?.app === STRIPE_APP;
const plans: Array<{ product: string; price: string }> = [];
const products = (await listAll('/v1/products', { active: true })).filter(ours);
const prices = await stripe<{ data: Array<{ id: string; lookup_key: string; product: string }> }>('GET', '/v1/prices', {
  lookup_keys: PLANS.map((plan) => PRICE_LOOKUP_KEYS[plan]),
  active: true,
});

for (const plan of PLANS) {
  let product = products.find((p) => p.metadata?.plan === plan)?.id;
  if (!product) {
    product = (await stripe<Item>('POST', '/v1/products', productParams(plan))).id;
    console.log(`produto ${plan}: criado ${product}`);
  } else console.log(`produto ${plan}: já existe ${product}`);

  let price = prices.data.find((p) => p.lookup_key === PRICE_LOOKUP_KEYS[plan]);
  if (price && price.product !== product) {
    throw new Error(`A chave ${PRICE_LOOKUP_KEYS[plan]} aponta para outro produto (${price.product}); confira no painel.`);
  }
  if (!price) {
    price = await stripe('POST', '/v1/prices', priceParams(plan, product));
    console.log(`preço ${plan}: criado ${price!.id}`);
  } else console.log(`preço ${plan}: já existe ${price.id}`);
  plans.push({ product, price: price!.id });
}

const portal = (await listAll('/v1/billing_portal/configurations', { active: true })).find(ours);
if (portal) console.log(`portal: já existe ${portal.id}`);
else {
  const returnUrl = webhookUrl ? new URL('/?billing=portal', webhookUrl).toString() : 'https://www.verliks.net/?billing=portal';
  const created = await stripe<Item>('POST', '/v1/billing_portal/configurations', portalParams(plans, returnUrl));
  // Se virasse a padrão da conta, o portal do marketplace passaria a mostrar estes planos.
  if (created.is_default) console.error(`ATENÇÃO: o portal ${created.id} virou o padrão da conta; confira no painel.`);
  console.log(`portal: criado ${created.id}`);
}

if (webhookUrl) {
  const hook = (await listAll('/v1/webhook_endpoints')).find((w) => ours(w) && w.url === webhookUrl);
  if (hook) console.log(`webhook: já existe ${hook.id} (o segredo fica no painel: Desenvolvedores > Webhooks)`);
  else {
    const created = await stripe<Item & { secret: string }>('POST', '/v1/webhook_endpoints', webhookParams(webhookUrl));
    console.log(`webhook: criado ${created.id}\nSTRIPE_WEBHOOK_SECRET=${created.secret}`);
  }
}
