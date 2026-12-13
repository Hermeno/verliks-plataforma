// Rodar: node --test server/autopilotFirst.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFirstOffers, sanitizeFirstOffers, supersedeContactedFirsts, withOptOutNotice } from './autopilotFirst.ts';
import { runAutopilotTick } from './autopilot.ts';
import { emptyState, createAutopilotStore } from './autopilotStore.ts';

const norm = (v: unknown) => {
  const d = String(v || '').replace(/\D/g, '');
  return d.length === 10 ? `+1${d}` : d.length === 11 && d.startsWith('1') ? `+${d}` : '';
};
const now = new Date('2026-12-09T16:00:00Z');
const offer = (over: Record<string, unknown> = {}) => ({
  leadId: 'L1',
  phone: '(203) 555-1234',
  leadName: 'Ann Smith',
  createdAt: '2026-12-09T15:30:00Z',
  textEn: 'Hi Ann, this is Dany from Dany Clean Pro. Deep cleaning is $220.',
  textPt: 'Oi Ann',
  warning: '',
  ...over,
});

test('STOP vai no final só uma vez', () => {
  assert.match(withOptOutNotice('Hi'), /Hi\n\nReply STOP to opt out\.$/);
  assert.equal(withOptOutNotice('Hi\n\nReply STOP to opt out.'), 'Hi\n\nReply STOP to opt out.');
});

test('descarta número de teste, sem texto e com [marcador]', () => {
  const list = sanitizeFirstOffers(
    [offer(), offer({ leadId: 'L2', phone: '(203) 555-0199' }), offer({ leadId: 'L3', phone: '2035550000', textEn: '' }), offer({ leadId: 'L4', phone: '2035551111', textEn: 'Hi [Nome]' })],
    norm,
    (p) => p === '+12035550199'
  );
  assert.deepEqual(list.map((o) => o.leadId), ['L1']);
  assert.match(list[0].textEn, /Reply STOP to opt out\.$/);
});

test('cria item de 1 clique (nunca automático) e não repete', () => {
  const s = emptyState('2026-12-09');
  s.settings.smsMode = 'auto_delay';
  const offers = sanitizeFirstOffers([offer()], norm, () => false);
  const r1 = applyFirstOffers(s, offers, new Set(), now);
  assert.equal(r1.created, 1);
  const item = Object.values(s.items)[0];
  assert.equal(item.kind, 'first');
  assert.equal(item.status, 'draft');
  assert.equal(item.sendAfter, null);
  const r2 = applyFirstOffers(s, offers, new Set(), now);
  assert.equal(r2.created, 0);
});

test('não cria para quem já tem SMS, STOP, lead velho', () => {
  const s = emptyState('2026-12-09');
  s.stopped['+12035552222'] = now.toISOString();
  const offers = sanitizeFirstOffers(
    [offer(), offer({ leadId: 'L2', phone: '2035552222' }), offer({ leadId: 'L3', phone: '2035553333', createdAt: '2026-12-06T10:00:00Z' })],
    norm,
    () => false
  );
  const r = applyFirstOffers(s, offers, new Set(['+12035551234']), now);
  assert.equal(r.created, 0);
  assert.equal(r.skipped.L1, 'já tem conversa por SMS');
  assert.equal(r.skipped.L2, 'pediu STOP');
  assert.equal(r.skipped.L3, 'lead com mais de 48 h');
});

test('some quando o número ganha conversa por outro caminho', () => {
  const s = emptyState('2026-12-09');
  applyFirstOffers(s, sanitizeFirstOffers([offer()], norm, () => false), new Set(), now);
  assert.equal(supersedeContactedFirsts(s, new Set(['+12035551234']), now), 1);
  assert.equal(Object.values(s.items)[0].status, 'superseded');
});

test('rodada automática não envia a 1ª mensagem sozinha', async () => {
  const store = createAutopilotStore(() => null, 'teste');
  await store.update('2026-12-09', (s) => {
    s.settings.smsMode = 'auto_delay';
    applyFirstOffers(s, sanitizeFirstOffers([offer()], norm, () => false), new Set(), now);
  });
  const sent: string[] = [];
  await runAutopilotTick({
    workspaceId: 'teste',
    senderName: 'Maria',
    store,
    loadThreads: async () => [],
    leadNameFor: async () => '',
    draftReply: async () => { throw new Error('não deveria'); },
    draftFollowUp: async () => null,
    sendSms: async (to) => { sent.push(to); return { sid: 'SMx' }; },
    alertOwners: async () => undefined,
    now: () => new Date('2026-12-09T16:30:00Z'),
    dayOf: () => '2026-12-09',
  });
  assert.equal(sent.length, 0);
  const s = await store.read('2026-12-09');
  assert.equal(Object.values(s.items)[0].status, 'draft');
});
