// Rodar: node --test server/autopilot.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { runAutopilotTick, type AutopilotDeps } from './autopilot.ts';
import { createAutopilotStore } from './autopilotStore.ts';
import type { AutoThread } from './autopilotRules.ts';

function setup(threads: AutoThread[], at: string) {
  const store = createAutopilotStore(() => null);
  const sent: { to: string; text: string }[] = [];
  const alerts: string[] = [];
  let clock = new Date(at);
  const deps: AutopilotDeps = {
    store,
    loadThreads: async () => threads,
    leadNameFor: async () => 'Ann Smith',
    draftReply: async () => ({ replyEn: 'Yes, we bring all supplies. Does Thursday or Friday work better?', replyPt: 'Sim', clientTextPt: 'Vocês levam?', needsDany: false, danyReason: '' }),
    draftFollowUp: async () => ({ replyEn: 'Hi Ann, just checking in. Thursday or Friday?', replyPt: 'Oi', clientTextPt: '', needsDany: false, danyReason: '' }),
    sendSms: async (to, text) => {
      sent.push({ to, text });
      return { sid: `SMsent${sent.length}` };
    },
    alertOwners: async (text) => {
      alerts.push(text);
    },
    now: () => clock,
    dayOf: (d) => d.toISOString().slice(0, 10),
  };
  return { deps, store, sent, alerts, setClock: (iso: string) => (clock = new Date(iso)) };
}

const phone = '+12035550111';
const out = (sid: string, body: string, at: string) => ({ sid, direction: 'out' as const, body, at, status: 'delivered', errorCode: null });
const inn = (sid: string, body: string, at: string) => ({ sid, direction: 'in' as const, body, at, status: 'received', errorCode: null });

test('modo aprovar: prepara rascunho e NÃO envia', async () => {
  const t = { phone, optedOut: false, messages: [out('SM1', 'Hi Ann, $180.', '2026-12-09T15:00:00Z'), inn('SM2', 'Do you bring supplies?', '2026-12-09T15:05:00Z')] };
  const { deps, store, sent } = setup([t], '2026-12-09T15:06:00Z');
  const r = await runAutopilotTick(deps);
  assert.equal(r.drafts, 1);
  assert.equal(sent.length, 0);
  const s = await store.read('2026-12-09');
  const items = Object.values(s.items);
  assert.equal(items.length, 1);
  assert.equal(items[0].status, 'draft');
  assert.equal(items[0].sendAfter, null);
  // Segunda rodada não duplica.
  const r2 = await runAutopilotTick(deps);
  assert.equal(r2.decisions, 0);
});

test('Pausar tudo: nada é preparado nem enviado', async () => {
  const t = { phone, optedOut: false, messages: [inn('SM2', 'hello', '2026-12-09T15:05:00Z')] };
  const { deps, store, sent } = setup([t], '2026-12-09T15:06:00Z');
  await store.update('2026-12-09', (s) => {
    s.settings.paused = true;
  });
  const r = await runAutopilotTick(deps);
  assert.equal(r.skipped, 'pausado');
  assert.equal(sent.length, 0);
});

test('automático com espera: só envia depois da espera (padrão 2 min) e dentro do horário', async () => {
  const t = { phone, optedOut: false, messages: [out('SM1', 'Hi Ann, $180.', '2026-12-09T15:00:00Z'), inn('SM2', 'Do you bring supplies?', '2026-12-09T15:05:00Z')] };
  const { deps, store, sent, setClock } = setup([t], '2026-12-09T15:06:00Z');
  await store.update('2026-12-09', (s) => {
    s.settings.smsMode = 'auto_delay';
  });
  await runAutopilotTick(deps);
  assert.equal(sent.length, 0, 'ainda dentro da espera');
  setClock('2026-12-09T15:10:00Z');
  const r = await runAutopilotTick(deps);
  assert.equal(r.autoSent, 1);
  assert.equal(sent[0].to, phone);
  const s = await store.read('2026-12-09');
  assert.equal(Object.values(s.items)[0].status, 'sent');
});

test('automático: cliente mandou outra mensagem no meio = não envia o rascunho velho', async () => {
  const msgs = [out('SM1', 'Hi Ann, $180.', '2026-12-09T15:00:00Z'), inn('SM2', 'Do you bring supplies?', '2026-12-09T15:05:00Z')];
  const t = { phone, optedOut: false, messages: msgs };
  const { deps, store, sent, setClock } = setup([t], '2026-12-09T15:06:00Z');
  await store.update('2026-12-09', (s) => {
    s.settings.smsMode = 'auto_delay';
  });
  await runAutopilotTick(deps);
  msgs.push(inn('SM3', 'Can you do it cheaper?', '2026-12-09T15:08:00Z'));
  setClock('2026-12-09T15:10:00Z');
  await runAutopilotTick(deps);
  assert.equal(sent.length, 0);
  const s = await store.read('2026-12-09');
  const open = Object.values(s.items).filter((i) => i.status === 'needs_dany');
  assert.equal(open.length, 1, 'pedido de desconto vai para a Dany');
});

test('pediu ligação: vai para a Dany e avisa se o aviso estiver ligado', async () => {
  const t = { phone, optedOut: false, messages: [out('SM1', 'Hi', '2026-12-09T15:00:00Z'), inn('SM2', 'Can you call me?', '2026-12-09T15:05:00Z')] };
  const { deps, store, alerts } = setup([t], '2026-12-09T15:06:00Z');
  await store.update('2026-12-09', (s) => {
    s.settings.ownerAlerts = true;
  });
  await runAutopilotTick(deps);
  const s = await store.read('2026-12-09');
  assert.equal(Object.values(s.items)[0].kind, 'call_request');
  assert.equal(alerts.length, 1);
  assert.match(alerts[0], /PEDIU LIGAÇÃO/);
  assert.equal(s.stats.callRequests, 1);
});

test('STOP fecha rascunho aberto e bloqueia seguimento', async () => {
  const msgs = [out('SM1', 'Hi Ann, $180.', '2026-12-09T15:00:00Z'), inn('SM2', 'Do you bring supplies?', '2026-12-09T15:05:00Z')];
  const t = { phone, optedOut: false, messages: msgs };
  const { deps, store, setClock } = setup([t], '2026-12-09T15:06:00Z');
  await runAutopilotTick(deps);
  msgs.push(inn('SM3', 'STOP', '2026-12-09T15:07:00Z'));
  setClock('2026-12-09T15:08:00Z');
  await runAutopilotTick(deps);
  const s = await store.read('2026-12-09');
  assert.ok(s.stopped[phone]);
  assert.equal(Object.values(s.items).filter((i) => i.status === 'draft').length, 0);
});

test('automático: espera configurável (5 min) segura o envio', async () => {
  const t = { phone, optedOut: false, messages: [out('SM1', 'Hi Ann, $180.', '2026-12-09T15:00:00Z'), inn('SM2', 'Do you bring supplies?', '2026-12-09T15:05:00Z')] };
  const { deps, store, sent, setClock } = setup([t], '2026-12-09T15:06:00Z');
  await store.update('2026-12-09', (s) => {
    s.settings.smsMode = 'auto_delay';
    s.settings.autoSendDelayMinutes = 5;
  });
  await runAutopilotTick(deps);
  setClock('2026-12-09T15:09:00Z');
  await runAutopilotTick(deps);
  assert.equal(sent.length, 0, '3 min < 5 min');
  setClock('2026-12-09T15:12:00Z');
  const r = await runAutopilotTick(deps);
  assert.equal(r.autoSent, 1);
});
