// Cobrança por assinatura: Stripe Checkout para assinar, Portal do Cliente para trocar de plano, cartão e
// cancelar, e um webhook que relê a assinatura na Stripe e grava plano e status na raiz da empresa.
// Só o servidor grava o plano. Plano de cobrança: docs/plataforma/PLANO.md §5.

import type { Request, Response } from 'express';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { PLATFORM_NAME } from '../shared/brand.ts';
import { isPlanId, type PlanId, type PlanStatus } from '../shared/plans.ts';
import {
  createStripeClient,
  PRICE_LOOKUP_KEYS,
  STRIPE_APP,
  StripeApiError,
  unitAmount,
  verifyStripeSignature,
  WEBHOOK_EVENTS,
  type StripeClient,
  type StripeSubscription,
} from './stripe.ts';
import type { TenantRequest } from './tenancy.ts';
import { perWorkspace } from './workspaceContext.ts';

// A Stripe só aceita trial_end com 48 h de folga.
const MIN_TRIAL_MS = 49 * 60 * 60 * 1000;
const WITH_ACCESS = ['trialing', 'active', 'past_due'];
// Nunca chegaram a valer (pagamento inicial não feito) ou já acabaram.
const NOT_STARTED = ['incomplete', 'incomplete_expired'];
// Teto de pedidos de cada empresa às rotas de cobrança (sobra para o uso normal).
const CALLS_PER_WINDOW = 10;
const WINDOW_MS = 10 * 60 * 1000;

/** unpaid (cobranças esgotadas), paused e canceled ficam sem acesso. */
export function planStatusFromStripe(status: string): PlanStatus {
  return status === 'trialing' || status === 'active' || status === 'past_due' ? status : 'canceled';
}

/** Há assinatura viva na Stripe (inclui unpaid e paused, que se resolvem no portal, não num Checkout novo). */
export function hasLiveSubscription(root: { get(field: string): unknown }): boolean {
  const status = root.get('stripeStatus');
  return Boolean(root.get('stripeSubscriptionId')) && status !== 'canceled' && status !== 'incomplete_expired';
}

function iso(value: unknown): string | null {
  return value instanceof Timestamp ? value.toDate().toISOString() : null;
}

/** O que o /api/me mostra da assinatura. */
export function billingOfRoot(root: { get(field: string): unknown }) {
  return {
    subscribed: hasLiveSubscription(root),
    cancelAt: iso(root.get('cancelAt')),
    currentPeriodEnd: iso(root.get('currentPeriodEnd')),
  };
}

/** Teste do app ainda correndo: a 1ª cobrança fica para quando ele acabaria. Quem já assinou antes não ganha outro. */
export function trialEndFor(root: { get(field: string): unknown }, nowMs: number): number | null {
  const end = root.get('trialEndsAt') as { toMillis?: () => number } | null | undefined;
  const endMs = typeof end?.toMillis === 'function' ? end.toMillis() : 0;
  if (root.get('stripeSubscriptionId') || root.get('planStatus') !== 'trialing' || endMs <= nowMs) return null;
  return Math.ceil(Math.max(endMs, nowMs + MIN_TRIAL_MS) / 1000);
}

function fail(res: Response, status: number, code: string, error: string) {
  return res.status(status).json({ error, code });
}

function stripeFail(res: Response, err: unknown) {
  if (err instanceof StripeApiError) {
    console.error(`Cobrança: a Stripe respondeu ${err.status}${err.code ? ` (${err.code})` : ''}: ${err.message}`);
    return fail(res, 502, 'stripe_error', 'A Stripe não respondeu como esperado. Tente de novo em instantes.');
  }
  console.error('Cobrança: erro:', err instanceof Error ? err.message : err);
  return fail(res, 503, 'unavailable', 'Não consegui falar com a Stripe agora. Tente de novo em instantes.');
}

export function createBilling(getDb: () => Firestore | null) {
  // Lidas a cada pedido: sem as chaves o app funciona e só a cobrança responde 503.
  const secretKey = () => (process.env.STRIPE_SECRET_KEY || '').trim();
  const webhookSecret = () => (process.env.STRIPE_WEBHOOK_SECRET || '').trim();

  // shortcut: plano de cada produto e id do portal em memória (mudam quase nunca); reiniciar relê.
  const planByProduct = new Map<string, PlanId | null>();
  let portalConfigurationId = '';

  // Um sincronismo por empresa de cada vez: o último a gravar é sempre o que leu a Stripe por último.
  // shortcut: vale para 1 instância (a do DO); com várias, trocar por um lease no Firestore.
  const queues = perWorkspace((): { tail: Promise<unknown> } => ({ tail: Promise.resolve() }));
  function serialize<T>(wid: string, fn: () => Promise<T>): Promise<T> {
    const queue = queues(wid);
    const run = queue.tail.then(fn);
    queue.tail = run.catch(() => undefined);
    return run;
  }

  // O limite de pedidos da conta Stripe é dividido com o marketplace: uma empresa não pode gastá-lo sozinha.
  // shortcut: contagem em memória (1 instância, como a fila acima); com várias, mover para o Firestore.
  const recentCalls = perWorkspace((): number[] => []);
  function throttled(res: Response, wid: string, now = Date.now()): boolean {
    const calls = recentCalls(wid);
    while (calls.length && now - calls[0] >= WINDOW_MS) calls.shift();
    if (calls.length < CALLS_PER_WINDOW) {
      calls.push(now);
      return false;
    }
    fail(res, 429, 'too_many_requests', 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.');
    return true;
  }

  async function planOfProduct(stripe: StripeClient, productId: string): Promise<PlanId | null> {
    if (!planByProduct.has(productId)) {
      const product = await stripe<{ metadata?: Record<string, string> }>('GET', `/v1/products/${encodeURIComponent(productId)}`);
      const plan = product.metadata?.app === STRIPE_APP ? product.metadata.plan : null;
      planByProduct.set(productId, isPlanId(plan) ? plan : null);
    }
    return planByProduct.get(productId) ?? null;
  }

  /** Relê as assinaturas do cliente na Stripe e grava a que vale na raiz da empresa. */
  async function syncWorkspace(db: Firestore, stripe: StripeClient, wid: string, customer: string): Promise<boolean> {
    const list = await stripe<{ data: StripeSubscription[] }>('GET', '/v1/subscriptions', {
      customer,
      status: 'all',
      limit: 20,
    });
    // A Stripe lista da mais nova para a mais antiga: vale a mais nova com acesso; sem nenhuma, a mais nova.
    const ours: Array<{ sub: StripeSubscription; plan: PlanId }> = [];
    for (const sub of list.data) {
      if (NOT_STARTED.includes(sub.status)) continue;
      const product = sub.items?.data?.[0]?.price?.product;
      const plan = product ? await planOfProduct(stripe, typeof product === 'string' ? product : product.id) : null;
      if (plan) ours.push({ sub, plan });
    }
    const live = ours.filter(({ sub }) => WITH_ACCESS.includes(sub.status));
    if (live.length > 1) console.error(`Cobrança: a empresa ${wid} tem ${live.length} assinaturas com acesso; confira na Stripe.`);
    const current = live[0] ?? ours[0];
    if (!current) return false;

    const { sub, plan } = current;
    const periodEnd = sub.items.data[0]?.current_period_end ?? null;
    const cancelAt = sub.cancel_at ?? (sub.cancel_at_period_end ? periodEnd : null);
    const at = (seconds: number | null) => (seconds ? Timestamp.fromMillis(seconds * 1000) : null);
    const ref = db.collection('workspaces').doc(wid);
    // Desde quando o pagamento está pendente (a folga fica em shared/plans.ts); some quando sai de past_due.
    const pastDueSince = sub.status === 'past_due' ? ((await ref.get()).get('pastDueSince') ?? Timestamp.now()) : null;
    await ref.update({
      plan,
      planStatus: planStatusFromStripe(sub.status),
      stripeSubscriptionId: sub.id,
      stripeStatus: sub.status,
      currentPeriodEnd: at(periodEnd),
      cancelAt: sub.status === 'canceled' ? null : at(cancelAt),
      pastDueSince,
      ...(sub.trial_end ? { trialEndsAt: at(sub.trial_end) } : {}),
      billingUpdatedAt: FieldValue.serverTimestamp(),
    });
    return true;
  }

  /** Configuração do portal desta plataforma (metadata.app); a padrão da conta é do marketplace. */
  async function portalConfiguration(stripe: StripeClient): Promise<string> {
    if (!portalConfigurationId) {
      const list = await stripe<{ data: Array<{ id: string; metadata?: Record<string, string> }> }>(
        'GET',
        '/v1/billing_portal/configurations',
        { active: true, limit: 100 }
      );
      portalConfigurationId = list.data.find((c) => c.metadata?.app === STRIPE_APP)?.id ?? '';
    }
    return portalConfigurationId;
  }

  function ready(res: Response): { db: Firestore; stripe: StripeClient } | null {
    const key = secretKey();
    const db = getDb();
    if (!key || !db) {
      fail(res, 503, 'billing_unavailable', 'A cobrança ainda não está configurada no servidor.');
      return null;
    }
    return { db, stripe: createStripeClient(key) };
  }

  const origin = (req: Request) => `${req.protocol}://${req.get('host')}`;

  /** POST /api/billing/checkout { plan }: devolve a URL da Stripe Checkout. Só a dona. */
  async function checkout(req: TenantRequest, res: Response) {
    const plan = (req.body as { plan?: unknown } | undefined)?.plan;
    if (!isPlanId(plan)) return fail(res, 400, 'invalid_plan', 'Escolha um plano válido.');
    const deps = ready(res);
    if (!deps) return;
    const { db, stripe } = deps;
    const wid = req.workspace!.id;
    if (throttled(res, wid)) return;
    try {
      // Na fila da empresa: dois cliques não criam dois clientes na Stripe.
      return await serialize(wid, async () => {
        const root = db.collection('workspaces').doc(wid);
        const [first, profile] = await db.getAll(root, root.collection('settings').doc('profile'));
        let snap = first;
        let customer = snap.get('stripeCustomerId');
        if (typeof customer === 'string' && customer) {
          // Checkout aberto continua pagável por 24 h: pagar um antigo depois de assinar criaria uma 2ª assinatura.
          // Fecha antes de conferir a assinatura: um pago no meio do caminho aparece na conferência (409).
          const open = await stripe<{ data: Array<{ id: string; metadata?: Record<string, string> }> }>(
            'GET',
            '/v1/checkout/sessions',
            { customer, status: 'open', limit: 100 }
          );
          for (const { id, metadata } of open.data) {
            // Só os desta plataforma, mesmo no cliente dela.
            if (metadata?.app === STRIPE_APP) await stripe('POST', `/v1/checkout/sessions/${encodeURIComponent(id)}/expire`);
          }
        }
        // O webhook pode não ter chegado ainda: confere na Stripe antes de abrir outro Checkout (cobrança dobrada).
        if (!hasLiveSubscription(snap) && typeof customer === 'string' && customer) {
          if (await syncWorkspace(db, stripe, wid, customer)) snap = await root.get();
        }
        if (hasLiveSubscription(snap)) {
          return fail(res, 409, 'already_subscribed', 'A empresa já tem assinatura. Use Gerenciar assinatura para trocar de plano.');
        }
        const prices = await stripe<{
          data: Array<{ id: string; unit_amount: number | null; currency: string; recurring: { interval: string; interval_count: number } | null }>;
        }>('GET', '/v1/prices', {
          lookup_keys: [PRICE_LOOKUP_KEYS[plan]],
          active: true,
          limit: 1,
        });
        const found = prices.data[0];
        if (!found) return fail(res, 503, 'billing_unavailable', 'Os planos ainda não estão cadastrados na Stripe.');
        // Nunca cobrar diferente do que a tela mostra, "US$ X por mês" (shared/plans.ts mudou e a Stripe não, ou o contrário).
        const { unit_amount, currency, recurring } = found;
        if (unit_amount !== unitAmount(plan) || currency !== 'usd' || recurring?.interval !== 'month' || recurring.interval_count !== 1) {
          console.error(
            `Cobrança: o preço ${found.id} (${found.unit_amount}) não bate com o plano ${plan} (${unitAmount(plan)}). ` +
              'Crie um preço novo com a mesma chave (transfer_lookup_key) e troque-o no portal.'
          );
          return fail(res, 503, 'billing_unavailable', 'O preço deste plano está sendo atualizado. Tente de novo mais tarde.');
        }
        const price = found.id;

        if (typeof customer !== 'string' || !customer) {
          const businessName = profile.get('businessName');
          customer = (
            await stripe<{ id: string }>('POST', '/v1/customers', {
              email: req.authenticatedUser!.email,
              name: typeof businessName === 'string' && businessName ? businessName : undefined,
              metadata: { app: STRIPE_APP, workspaceId: wid },
            })
          ).id;
          // Gravado antes do Checkout: o webhook acha a empresa por este id e ignora clientes de outros apps.
          await root.update({ stripeCustomerId: customer });
        }

        const trialEnd = trialEndFor(snap, Date.now());
        const metadata = { app: STRIPE_APP, workspaceId: wid };
        const session = await stripe<{ url: string }>('POST', '/v1/checkout/sessions', {
          mode: 'subscription',
          customer,
          client_reference_id: wid,
          line_items: [{ price, quantity: 1 }],
          success_url: `${origin(req)}/?billing=success`,
          cancel_url: `${origin(req)}/?billing=cancel`,
          locale: 'pt-BR',
          // A conta é dividida com outros apps: no topo do Checkout aparece o nome da plataforma.
          branding_settings: { display_name: PLATFORM_NAME },
          metadata,
          subscription_data: { metadata, ...(trialEnd ? { trial_end: trialEnd } : {}) },
        });
        return res.json({ url: session.url });
      });
    } catch (err) {
      return stripeFail(res, err);
    }
  }

  /** POST /api/billing/portal: devolve a URL do Portal do Cliente. Só a dona. */
  async function portal(req: TenantRequest, res: Response) {
    const deps = ready(res);
    if (!deps) return;
    const { db, stripe } = deps;
    if (throttled(res, req.workspace!.id)) return;
    try {
      const customer = (await db.collection('workspaces').doc(req.workspace!.id).get()).get('stripeCustomerId');
      if (typeof customer !== 'string' || !customer) {
        return fail(res, 409, 'no_customer', 'A empresa ainda não tem assinatura. Escolha um plano para assinar.');
      }
      const configuration = await portalConfiguration(stripe);
      if (!configuration) return fail(res, 503, 'billing_unavailable', 'O portal de assinatura ainda não está configurado na Stripe.');
      const session = await stripe<{ url: string }>('POST', '/v1/billing_portal/sessions', {
        customer,
        configuration,
        return_url: `${origin(req)}/?billing=portal`,
        locale: 'pt-BR',
      });
      return res.json({ url: session.url });
    } catch (err) {
      return stripeFail(res, err);
    }
  }

  /** POST /api/billing/sync: na volta da Stripe, não espera o webhook para mostrar a assinatura. Só a dona. */
  async function sync(req: TenantRequest, res: Response) {
    const deps = ready(res);
    if (!deps) return;
    const { db, stripe } = deps;
    const wid = req.workspace!.id;
    if (throttled(res, wid)) return;
    try {
      const customer = (await db.collection('workspaces').doc(wid).get()).get('stripeCustomerId');
      if (typeof customer !== 'string' || !customer) return res.json({ ok: true, changed: false });
      const changed = await serialize(wid, () => syncWorkspace(db, stripe, wid, customer));
      return res.json({ ok: true, changed });
    } catch (err) {
      return stripeFail(res, err);
    }
  }

  /** POST /api/billing/webhook: corpo cru (express.raw), assinatura conferida antes de tudo. */
  async function webhook(req: Request, res: Response) {
    const secret = webhookSecret();
    if (!secret) return fail(res, 503, 'billing_unavailable', 'Webhook da Stripe não configurado.');
    const deps = ready(res);
    if (!deps) return;
    const payload = req.body;
    if (!Buffer.isBuffer(payload) || !verifyStripeSignature(payload, req.get('stripe-signature'), secret)) {
      return fail(res, 400, 'bad_signature', 'Assinatura do webhook inválida.');
    }
    let event: { type?: unknown; data?: { object?: { customer?: unknown } } };
    try {
      event = JSON.parse(payload.toString('utf8'));
    } catch {
      return fail(res, 400, 'bad_payload', 'Evento ilegível.');
    }
    const customer = event.data?.object?.customer;
    if (typeof event.type !== 'string' || !WEBHOOK_EVENTS.includes(event.type) || typeof customer !== 'string') {
      return res.json({ received: true });
    }
    const { db, stripe } = deps;
    try {
      const found = await db.collection('workspaces').where('stripeCustomerId', '==', customer).limit(2).get();
      // Cliente de outro app da mesma conta Stripe (o marketplace): não é desta plataforma.
      if (found.size !== 1) {
        if (found.size > 1) console.error(`Cobrança: o cliente ${customer} está em mais de uma empresa; nada foi gravado.`);
        return res.json({ received: true });
      }
      const wid = found.docs[0].id;
      await serialize(wid, () => syncWorkspace(db, stripe, wid, customer));
      return res.json({ received: true });
    } catch (err) {
      // 500: a Stripe tenta de novo mais tarde.
      console.error('Cobrança: erro no webhook:', err instanceof StripeApiError ? `${err.status} ${err.message}` : err instanceof Error ? err.message : err);
      return fail(res, 500, 'webhook_failed', 'Não consegui processar o evento agora.');
    }
  }

  return { checkout, portal, sync, webhook };
}
