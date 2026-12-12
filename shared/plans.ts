// Planos e recursos da plataforma: um lugar só, usado pelo servidor e pelo cliente.
// Sem imports, para rodar nos dois lados e nos testes do node.

export type PlanId = 'inicial' | 'pro';
export type PlanStatus = 'trialing' | 'active' | 'past_due' | 'canceled';
export type Feature = 'ai' | 'leadIntake' | 'calendar' | 'team' | 'automations' | 'sms';

// Nomes comerciais ainda por decidir (docs/plataforma/PLANO.md): trocar só aqui.
export const PLAN_LABELS: Record<PlanId, string> = {
  inicial: 'Inicial',
  pro: 'Pro',
};

export const PLAN_FEATURES: Record<PlanId, readonly Feature[]> = {
  inicial: ['ai', 'leadIntake'],
  pro: ['ai', 'leadIntake', 'calendar', 'team', 'automations', 'sms'],
};

export const PLAN_LIMITS: Record<PlanId, { members: number; aiActionsPerMonth: number }> = {
  inicial: { members: 1, aiActionsPerMonth: 100 },
  pro: { members: 5, aiActionsPerMonth: 600 },
};

// past_due mantém o acesso enquanto a Stripe tenta cobrar de novo; depois vira canceled.
const STATUS_WITH_ACCESS: readonly string[] = ['trialing', 'active', 'past_due'];

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PLAN_FEATURES, value);
}

/** Falha fechado: plano desconhecido, status desconhecido ou cancelado não recebe recurso nenhum. */
export function featuresFor(plan: unknown, status: unknown): Feature[] {
  if (!isPlanId(plan) || typeof status !== 'string' || !STATUS_WITH_ACCESS.includes(status)) return [];
  return [...PLAN_FEATURES[plan]];
}

export function hasFeature(plan: unknown, status: unknown, feature: Feature): boolean {
  return featuresFor(plan, status).includes(feature);
}
