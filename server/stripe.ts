// Cliente mínimo da API da Stripe (fetch, sem SDK) e o catálogo desta plataforma na conta.
// A conta Stripe é dividida com outros apps (o marketplace Verliks, em verliks.com): tudo desta plataforma
// leva metadata.app = STRIPE_APP e chaves de busca próprias, e o servidor ignora clientes, produtos e
// configurações que não sejam dela. Os nomes dos metadados (app, workspaceId, plan) não podem ser userId,
// planId nem type: o webhook do marketplace age sobre esses.

import crypto from 'node:crypto';
import { PLAN_LABELS, PLAN_MONTHLY_PRICE_USD, type PlanId } from '../shared/plans.ts';
import { PLATFORM_NAME } from '../shared/brand.ts';

/** Versão fixa: o formato das respostas não muda quando alguém troca a versão padrão da conta. */
export const STRIPE_API_VERSION = '2026-11-18.endive';
/** Marca de tudo desta plataforma na conta compartilhada. */
export const STRIPE_APP = 'verliks-plataforma';

export const PRICE_LOOKUP_KEYS: Record<PlanId, string> = {
  inicial: 'verliks_plataforma_inicial_mensal',
  pro: 'verliks_plataforma_pro_mensal',
};

/** O webhook só precisa do cliente: o estado vem sempre da Stripe, relido na hora. */
export const WEBHOOK_EVENTS: readonly string[] = [
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.subscription.paused',
  'customer.subscription.resumed',
];

/** Só os campos usados (versão endive: o fim do período fica em cada item). */
export interface StripeSubscription {
  id: string;
  status: string;
  trial_end: number | null;
  cancel_at: number | null;
  cancel_at_period_end?: boolean;
  items: { data: Array<{ current_period_end?: number; price: { id: string; product: string | { id: string } } }> };
}

export class StripeApiError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type Params = { [key: string]: unknown };

/** Corpo ou query no formato da Stripe: a[b]=c e listas como a[0]=c. */
export function stripeForm(params: Params, prefix = '', out = new URLSearchParams()): URLSearchParams {
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    const name = prefix ? `${prefix}[${key}]` : key;
    if (Array.isArray(value)) {
      value.forEach((item, i) => {
        if (item !== null && typeof item === 'object') stripeForm(item as Params, `${name}[${i}]`, out);
        else out.append(`${name}[${i}]`, String(item));
      });
    } else if (typeof value === 'object') {
      stripeForm(value as Params, name, out);
    } else {
      out.append(name, String(value));
    }
  }
  return out;
}

export type StripeClient = <T = any>(method: 'GET' | 'POST', path: string, params?: Params) => Promise<T>;

export function createStripeClient(secretKey: string): StripeClient {
  // Testes apontam para uma Stripe simulada (como o TWILIO_API_BASE_URL).
  const base = (process.env.STRIPE_API_BASE_URL || 'https://api.stripe.com').replace(/\/+$/, '');
  return async (method, path, params = {}) => {
    const form = stripeForm(params).toString();
    const response = await fetch(method === 'GET' && form ? `${base}${path}?${form}` : `${base}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Stripe-Version': STRIPE_API_VERSION,
        ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      },
      body: method === 'POST' ? form : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: { message?: unknown; code?: unknown } };
    if (!response.ok) {
      const message = typeof body.error?.message === 'string' ? body.error.message : `HTTP ${response.status}`;
      throw new StripeApiError(response.status, message, typeof body.error?.code === 'string' ? body.error.code : undefined);
    }
    return body as any;
  };
}

/** Confere o cabeçalho Stripe-Signature: HMAC-SHA256 de "t.corpo", com 5 minutos de tolerância. */
export function verifyStripeSignature(
  payload: Buffer,
  header: unknown,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): boolean {
  if (!secret || typeof header !== 'string') return false;
  let timestamp = '';
  const signatures: Buffer[] = [];
  for (const part of header.split(',')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === 't') timestamp = value;
    else if (key === 'v1' && /^[0-9a-f]{64}$/i.test(value)) signatures.push(Buffer.from(value, 'hex'));
  }
  if (!/^\d{1,12}$/.test(timestamp) || Math.abs(nowSeconds - Number(timestamp)) > 300) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${timestamp}.`).update(payload).digest();
  return signatures.some((signature) => crypto.timingSafeEqual(signature, expected));
}

// ---- Catálogo (scripts/stripe-setup.ts cria; o servidor acha pelas chaves de busca e pelo metadata) ----

export function productParams(plan: PlanId) {
  return {
    name: `${PLATFORM_NAME} Plataforma ${PLAN_LABELS[plan]}`,
    description: `Assinatura mensal da plataforma ${PLATFORM_NAME} para empresas de limpeza (www.verliks.net).`,
    // É o que aparece na fatura do cartão (no lugar do nome da conta); a Stripe junta o aviso de fim de teste.
    statement_descriptor: PLATFORM_NAME.toUpperCase(),
    metadata: { app: STRIPE_APP, plan },
  };
}

/** Centavos de dólar do plano, o mesmo valor que a tela mostra. */
export const unitAmount = (plan: PlanId) => Math.round(PLAN_MONTHLY_PRICE_USD[plan] * 100);

export function priceParams(plan: PlanId, product: string) {
  return {
    product,
    currency: 'usd',
    unit_amount: unitAmount(plan),
    recurring: { interval: 'month' },
    lookup_key: PRICE_LOOKUP_KEYS[plan],
    nickname: `${PLAN_LABELS[plan]} mensal`,
    metadata: { app: STRIPE_APP, plan },
  };
}

/** Portal do Cliente só com os planos desta plataforma: o padrão da conta (do marketplace) nunca é usado. */
export function portalParams(plans: Array<{ product: string; price: string }>, returnUrl: string) {
  return {
    name: `${PLATFORM_NAME} Plataforma`,
    business_profile: { headline: `${PLATFORM_NAME}: assinatura da sua empresa` },
    default_return_url: returnUrl,
    features: {
      customer_update: { enabled: true, allowed_updates: ['email', 'address'] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: {
        enabled: true,
        mode: 'at_period_end',
        cancellation_reason: {
          enabled: true,
          options: ['too_expensive', 'missing_features', 'switched_service', 'unused', 'other'],
        },
      },
      subscription_update: {
        enabled: true,
        default_allowed_updates: ['price'],
        // Um plano por empresa: sem isto a Stripe deixa o cliente mudar a quantidade (pagar 2x, 3x).
        products: plans.map(({ product, price }) => ({ product, prices: [price], adjustable_quantity: { enabled: false } })),
        proration_behavior: 'create_prorations',
        // Trocar de plano no teste mantém o teste; descer de plano vale no fim do período já pago.
        trial_update_behavior: 'continue_trial',
        schedule_at_period_end: { conditions: [{ type: 'decreasing_item_amount' }] },
      },
    },
    metadata: { app: STRIPE_APP },
  };
}

export function webhookParams(url: string) {
  return {
    url,
    enabled_events: [...WEBHOOK_EVENTS],
    api_version: STRIPE_API_VERSION,
    description: `${PLATFORM_NAME} Plataforma: assinaturas das empresas (server/billing.ts)`,
    metadata: { app: STRIPE_APP },
  };
}
