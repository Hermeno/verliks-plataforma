// Assinatura da empresa na Stripe: o servidor cria a Checkout e o Portal do Cliente; aqui só pedimos a URL.
import type { PlanId } from '../../shared/plans';
import { apiFetch } from './apiClient';

const GENERIC_ERROR = 'Não foi possível abrir o pagamento agora. Confira a internet e tente de novo.';

/** Erro das rotas de cobrança: mensagem pronta para a tela e o código do servidor (ex.: already_subscribed). */
export class BillingError extends Error {
  code: string | null;
  constructor(message = GENERIC_ERROR, code: string | null = null) {
    super(message);
    this.code = code;
  }
}

async function postBilling(path: string, body?: { plan: PlanId }): Promise<{ url?: unknown }> {
  let response: Response;
  let data: { url?: unknown; error?: unknown; code?: unknown };
  try {
    response = await apiFetch(
      path,
      body
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
        : { method: 'POST' }
    );
    data = await response.json().catch(() => ({}));
  } catch {
    throw new BillingError();
  }
  if (!response.ok) {
    throw new BillingError(
      typeof data.error === 'string' && data.error ? data.error : GENERIC_ERROR,
      typeof data.code === 'string' ? data.code : null
    );
  }
  return data;
}

async function stripeUrl(path: string, body?: { plan: PlanId }): Promise<string> {
  const { url } = await postBilling(path, body);
  // Só segue para página https (a da Stripe): outra coisa é resposta quebrada.
  if (typeof url !== 'string' || !url.startsWith('https://')) throw new BillingError();
  return url;
}

/** URL da Stripe Checkout para assinar o plano. 409 already_subscribed: já tem assinatura, use o portal. */
export function startCheckout(plan: PlanId): Promise<string> {
  return stripeUrl('/api/billing/checkout', { plan });
}

/** URL do Portal do Cliente da Stripe: trocar de plano, cartão, faturas, cancelar. */
export function openBillingPortal(): Promise<string> {
  return stripeUrl('/api/billing/portal');
}

/** Relê a assinatura na Stripe e grava na empresa; depois disso, recarregue o /api/me. */
export async function syncBilling(): Promise<void> {
  await postBilling('/api/billing/sync');
}
