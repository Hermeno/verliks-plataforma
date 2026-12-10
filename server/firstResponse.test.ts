// Rodar: node --test server/firstResponse.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { respondedFromSignals, phoneKey } from './firstResponse.ts';
import { createMemoryResponseStore } from './leadResponses.ts';

const now = Date.parse('2026-12-10T18:00:00Z');
const lead = { id: 'L1', createdAt: '2026-12-09T15:00:00Z', phone: '(203) 555-1234', email: 'Ann@Mail.com', adName: 'AN-06.1.1 · C1 Sem julgamento' };

test('telefone casa em qualquer formato', () => {
  assert.equal(phoneKey('+12035551234'), phoneKey('(203) 555-1234'));
});

test('SMS depois da chegada vira 1ª resposta, sem gravar telefone', () => {
  const patch = respondedFromSignals([lead], [{ phone: '+12035551234', at: '2026-12-09T15:02:00Z', via: 'sms' }], {}, now);
  assert.equal(patch.L1.respondedAt, '2026-12-09T15:02:00.000Z');
  assert.equal(patch.L1.respondedVia, 'sms');
  assert.equal(patch.L1.adName, lead.adName);
  assert.ok(!JSON.stringify(patch).includes('555'));
  assert.ok(!JSON.stringify(patch).toLowerCase().includes('ann@'));
});

test('vale o envio mais cedo; envio antigo (antes do lead) não conta', () => {
  const signals = [
    { phone: '2035551234', at: '2026-12-01T10:00:00Z', via: 'sms' as const },
    { email: 'ann@mail.com', at: '2026-12-09T15:05:00Z', via: 'email' as const },
    { phone: '2035551234', at: '2026-12-09T15:10:00Z', via: 'calculadora' as const },
  ];
  const patch = respondedFromSignals([lead], signals, {}, now);
  assert.equal(patch.L1.respondedVia, 'email');
});

test('não troca resposta que já é mais cedo', () => {
  const responses = { L1: { arrivedAt: lead.createdAt, firstSeenAt: lead.createdAt, respondedAt: '2026-12-09T15:01:00Z' } };
  const patch = respondedFromSignals([lead], [{ phone: '2035551234', at: '2026-12-09T15:02:00Z', via: 'sms' }], responses, now);
  assert.deepEqual(patch, {});
});

test('a loja guarda sempre a hora mais cedo (botão depois do SMS)', async () => {
  const store = createMemoryResponseStore();
  await store.merge({ L1: { arrivedAt: lead.createdAt, firstSeenAt: lead.createdAt, respondedAt: '2026-12-09T15:02:00Z', respondedVia: 'sms' } });
  await store.merge({ L1: { arrivedAt: lead.createdAt, firstSeenAt: lead.createdAt, respondedAt: '2026-12-09T15:09:00Z', respondedVia: 'botao' } });
  const m = await store.load();
  assert.equal(m.L1.respondedAt, '2026-12-09T15:02:00Z');
  assert.equal(m.L1.respondedVia, 'sms');
});
