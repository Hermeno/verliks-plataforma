import test from 'node:test';
import assert from 'node:assert/strict';
import { featuresFor, hasFeature, isPlanId, PLAN_FEATURES, PLAN_LIMITS } from './plans.ts';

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
