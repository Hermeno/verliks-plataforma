import test from 'node:test';
import assert from 'node:assert/strict';
import {
  effectivePlanStatus,
  featuresFor,
  hasFeature,
  isPlanId,
  PAST_DUE_GRACE_MS,
  PLAN_FEATURES,
  PLAN_LIMITS,
} from './plans.ts';

test('cada plano libera os recursos dele quando está ativo ou em teste', () => {
  assert.deepEqual(featuresFor('inicial', 'active'), [...PLAN_FEATURES.inicial]);
  assert.deepEqual(featuresFor('pro', 'trialing'), [...PLAN_FEATURES.pro]);
  assert.equal(hasFeature('pro', 'active', 'automations'), true);
  assert.equal(hasFeature('inicial', 'active', 'automations'), false);
});

test('pagamento atrasado mantém o acesso; cancelado perde tudo', () => {
  assert.deepEqual(featuresFor('pro', 'past_due'), [...PLAN_FEATURES.pro]);
  assert.deepEqual(featuresFor('pro', 'canceled'), []);
});

test('plano ou status desconhecido não libera nada', () => {
  for (const [plan, status] of [
    ['premium', 'active'],
    [undefined, 'active'],
    ['pro', 'paused'],
    ['pro', undefined],
    ['__proto__', 'active'],
    ['toString', 'active'],
  ]) {
    assert.deepEqual(featuresFor(plan, status), [], `${String(plan)} / ${String(status)}`);
  }
  assert.equal(isPlanId('constructor'), false);
});

test('o Pro tem mais usuárias e mais IA que o Inicial', () => {
  assert.ok(PLAN_LIMITS.pro.members > PLAN_LIMITS.inicial.members);
  assert.ok(PLAN_LIMITS.pro.aiActionsPerMonth > PLAN_LIMITS.inicial.aiActionsPerMonth);
});

test('teste grátis do app vencido sem assinatura vira canceled; com assinatura vale o que a Stripe disse', () => {
  const now = Date.UTC(2026, 11, 16);
  const day = 86_400_000;
  assert.equal(effectivePlanStatus('trialing', now + day, false, now), 'trialing');
  assert.equal(effectivePlanStatus('trialing', now - 1, false, now), 'canceled');
  assert.equal(effectivePlanStatus('trialing', now, false, now), 'canceled');
  assert.equal(effectivePlanStatus('trialing', null, false, now), 'canceled', 'teste sem data de fim nega');
  assert.equal(effectivePlanStatus('trialing', now - day, true, now), 'trialing', 'a Stripe ainda não avisou o fim do teste');
  assert.equal(effectivePlanStatus('active', now - day, false, now), 'active', 'cortesia (Dany) não vence');
  assert.equal(effectivePlanStatus('past_due', null, true, now), 'past_due');
  assert.deepEqual(featuresFor('inicial', effectivePlanStatus('trialing', now - 1, false, now)), []);
});

test('pagamento pendente tem folga de 21 dias; depois perde o acesso mesmo que a Stripe não cancele', () => {
  const now = Date.UTC(2026, 11, 16);
  const day = 24 * 60 * 60 * 1000;
  assert.equal(effectivePlanStatus('past_due', null, true, now, now - 20 * day), 'past_due');
  assert.equal(effectivePlanStatus('past_due', null, true, now, now - PAST_DUE_GRACE_MS), 'past_due', 'no limite ainda vale');
  assert.equal(effectivePlanStatus('past_due', null, true, now, now - PAST_DUE_GRACE_MS - 1), 'canceled');
  assert.equal(effectivePlanStatus('active', null, true, now, now - 60 * day), 'active', 'só vale para past_due');
  assert.deepEqual(featuresFor('pro', effectivePlanStatus('past_due', null, true, now, now - 30 * day)), []);
});
