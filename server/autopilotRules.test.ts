// Rodar: node --test server/autopilotRules.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConversationTurns,
  decideForThread,
  classifyClientText,
  handoffReasons,
  isCallRequest,
  isStopMessage,
  isWithinSendingWindow,
  sendBlockReason,
  type AutoMessage,
} from './autopilotRules.ts';

let n = 0;
const msg = (direction: 'in' | 'out', body: string, at: string, extra: Partial<AutoMessage> = {}): AutoMessage => ({
  sid: `SM${++n}`,
  direction,
  body,
  at,
  status: direction === 'out' ? 'delivered' : 'received',
  errorCode: null,
  ...extra,
});
const thread = (messages: AutoMessage[], optedOut = false) => ({ phone: '+12035550000', messages, optedOut });

test('STOP: as 7 palavras e frases comuns', () => {
  for (const w of ['STOP', 'stop.', 'Quit', 'END', 'revoke', 'Opt out', 'cancel', 'UNSUBSCRIBE']) {
    assert.equal(isStopMessage(w), true, w);
  }
  assert.equal(isStopMessage('please stop texting me'), true);
  assert.equal(isStopMessage('wrong number'), true);
  assert.equal(isStopMessage('I need to cancel my appointment on Friday'), false);
  assert.equal(isStopMessage("Sounds good, what's next?"), false);
});

test('pedido de ligação', () => {
  assert.equal(isCallRequest('Can you call me?'), true);
  assert.equal(isCallRequest('please call me after 5'), true);
  assert.equal(isCallRequest('Give me a call'), true);
  assert.equal(isCallRequest('I would rather talk on the phone'), true);
  assert.equal(isCallRequest('I will call my husband'), false);
});

test('passa para a Dany', () => {
  assert.ok(handoffReasons('Is this a bot?').some((r) => r.includes('robô')));
  // Objeção de preço, agenda e "não": rascunho pronto, mas sempre com o clique.
  assert.deepEqual(handoffReasons('Can you do it cheaper?'), []);
  assert.ok(classifyClientText('Can you do it cheaper?').assist.some((r) => r.includes('objeção de preço')));
  assert.ok(classifyClientText('Can you come Friday at 10am?').assist.some((r) => r.includes('marcar')));
  assert.ok(classifyClientText('No thanks, found someone').assist.length > 0);
  assert.deepEqual(handoffReasons('Do you bring your own supplies?'), []);
  assert.deepEqual(handoffReasons('I have a dog, is that ok?'), []);
});

test('horário 9h às 20h, segunda a sábado (CT)', () => {
  assert.equal(isWithinSendingWindow(new Date('2026-12-09T14:00:00Z')), true); // qua 9h EST
  assert.equal(isWithinSendingWindow(new Date('2026-12-09T13:59:00Z')), false); // 8:59
  assert.equal(isWithinSendingWindow(new Date('2026-12-10T00:59:00Z')), true); // 19:59
  assert.equal(isWithinSendingWindow(new Date('2026-12-10T01:00:00Z')), false); // 20:00
  assert.equal(isWithinSendingWindow(new Date('2026-12-13T16:00:00Z')), false); // domingo
});

test('cliente respondeu: responder, uma vez só', () => {
  const t = thread([msg('out', 'Hi Ann, your first cleaning is $180.', '2026-12-09T15:00:00Z'), msg('in', 'Do you bring supplies?', '2026-12-09T15:10:00Z')]);
  const d = decideForThread(t, new Date('2026-12-09T15:11:00Z'), null);
  assert.equal(d.kind, 'reply');
  assert.equal(d.clientText, 'Do you bring supplies?');
  assert.equal(decideForThread(t, new Date('2026-12-09T15:12:00Z'), d.basedOnSid).kind, 'none');
});

test('pediu ligação e STOP têm prioridade', () => {
  const call = thread([msg('out', 'Hi', '2026-12-09T15:00:00Z'), msg('in', 'Can you call me?', '2026-12-09T15:10:00Z')]);
  assert.equal(decideForThread(call, new Date('2026-12-09T15:11:00Z'), null).kind, 'call_request');
  const stop = thread([msg('out', 'Hi', '2026-12-09T15:00:00Z'), msg('in', 'STOP', '2026-12-09T15:10:00Z')]);
  assert.equal(decideForThread(stop, new Date('2026-12-09T15:11:00Z'), null).kind, 'stop');
  assert.equal(decideForThread(thread([msg('out', 'Hi', '2026-12-09T15:00:00Z')], true), new Date(), null).kind, 'stop');
});

test('seguimento dia 1, 3 e 7 e para depois do 3º', () => {
  const first = msg('out', 'Hi Ann, $180.', '2026-12-01T15:00:00Z');
  assert.equal(decideForThread(thread([first]), new Date('2026-12-01T20:00:00Z'), null).kind, 'none');
  const d1 = decideForThread(thread([first]), new Date('2026-12-02T15:30:00Z'), null);
  assert.equal(d1.kind, 'followup');
  assert.equal(d1.followUpStep, 1);
  const f1 = msg('out', 'Just checking in', '2026-12-02T15:30:00Z');
  assert.equal(decideForThread(thread([first, f1]), new Date('2026-12-03T15:30:00Z'), null).kind, 'none', 'dia 2 ainda não');
  assert.equal(decideForThread(thread([first, f1]), new Date('2026-12-04T15:30:00Z'), null).followUpStep, 2);
  const f2 = msg('out', 'Another angle', '2026-12-04T15:30:00Z');
  assert.equal(decideForThread(thread([first, f1, f2]), new Date('2026-12-08T15:30:00Z'), null).followUpStep, 3);
  const f3 = msg('out', 'Last one', '2026-12-08T15:30:00Z');
  assert.equal(decideForThread(thread([first, f1, f2, f3]), new Date('2026-12-20T15:30:00Z'), null).kind, 'none');
});

test('SMS que falhou não recebe seguimento', () => {
  const failed = msg('out', 'Hi', '2026-12-01T15:00:00Z', { status: 'undelivered', errorCode: 30003 });
  const d = decideForThread(thread([failed]), new Date('2026-12-03T15:00:00Z'), null);
  assert.equal(d.kind, 'failed');
  assert.equal(decideForThread(thread([failed]), new Date('2026-12-03T15:00:00Z'), d.basedOnSid).kind, 'none');
});

test('travas de envio', () => {
  const ok = {
    now: new Date('2026-12-09T16:00:00Z'),
    paused: false,
    sentTodayToContact: 0,
    sentTodayTotal: 0,
    dailyCap: 150,
    perContactCap: 2,
    previousOutbound: ['Hi Ann, your first cleaning is $180.'],
    text: 'Yes, we bring all the supplies.',
    threadChanged: false,
    optedOut: false,
    takenOver: false,
  };
  assert.equal(sendBlockReason(ok), '');
  assert.match(sendBlockReason({ ...ok, paused: true }), /pausado/);
  assert.match(sendBlockReason({ ...ok, now: new Date('2026-12-10T02:00:00Z') }), /horário/);
  assert.match(sendBlockReason({ ...ok, sentTodayToContact: 2 }), /hoje/);
  assert.match(sendBlockReason({ ...ok, sentTodayTotal: 150 }), /Limite/);
  assert.match(sendBlockReason({ ...ok, text: 'Hi Ann, your first cleaning is $180!' }), /igual/);
  assert.match(sendBlockReason({ ...ok, optedOut: true }), /STOP/);
  assert.match(sendBlockReason({ ...ok, takenOver: true }), /assumiu/);
  assert.match(sendBlockReason({ ...ok, threadChanged: true }), /mudou/);
});

test('histórico em pares para o Copiloto', () => {
  const a = msg('out', 'Hi, $180', '2026-12-09T15:00:00Z');
  const b = msg('in', 'ok', '2026-12-09T15:01:00Z');
  const c = msg('out', 'Great', '2026-12-09T15:02:00Z');
  const d = msg('in', 'supplies?', '2026-12-09T15:03:00Z');
  const turns = buildConversationTurns([a, b, c, d], d.sid);
  assert.deepEqual(turns.map((t) => [t.clientMessageEn, t.sentReplyEn]), [['', 'Hi, $180'], ['ok', 'Great']]);
});

test('objeção de preço vira resposta pronta (assist), nunca automática', () => {
  const now = new Date('2026-12-09T16:00:00Z');
  const d = decideForThread(
    { phone: '+12035551234', optedOut: false, messages: [
      { sid: 'SM1', direction: 'out', body: 'Hi Ann, $180.', at: '2026-12-09T15:00:00Z', status: 'delivered', errorCode: null },
      { sid: 'SM2', direction: 'in', body: 'That is too expensive', at: '2026-12-09T15:05:00Z', status: 'received', errorCode: null },
    ] },
    now,
    null
  );
  assert.equal(d.kind, 'reply');
  assert.equal(d.assist, true);
});

test('horário configurável nunca passa do limite da lei de CT (9h às 20h)', async () => {
  const { windowFromSettings } = await import('./autopilotRules.ts');
  assert.deepEqual([windowFromSettings({ windowStartHour: 7, windowEndHour: 22 }).startHour, windowFromSettings({ windowStartHour: 7, windowEndHour: 22 }).endHour], [9, 20]);
  const w = windowFromSettings({ windowStartHour: 10, windowEndHour: 18, sendOnSunday: true });
  assert.equal(w.startHour, 10);
  assert.equal(w.endHour, 18);
  assert.ok(w.days.includes(0));
  assert.equal(isWithinSendingWindow(new Date('2026-12-13T16:00:00Z'), w), true); // domingo 11h
  assert.equal(isWithinSendingWindow(new Date('2026-12-09T23:30:00Z'), w), false); // 18h30
});

test('nextWindowOpening: próxima abertura do horário', async () => {
  const { nextWindowOpening, windowFromSettings } = await import('./autopilotRules.ts');
  // qua 20:30 EST -> qui 9h EST (14:00Z)
  assert.equal(nextWindowOpening(new Date('2026-12-10T01:30:00Z')).toISOString(), '2026-12-10T14:00:00.000Z');
  // sáb 21h EST -> seg 9h (domingo fechado)
  assert.equal(nextWindowOpening(new Date('2026-12-13T02:00:00Z')).toISOString(), '2026-12-14T14:00:00.000Z');
  const w = windowFromSettings({ windowStartHour: 10, windowEndHour: 18, sendOnSunday: true });
  assert.equal(nextWindowOpening(new Date('2026-12-13T02:00:00Z'), w).toISOString(), '2026-12-13T15:00:00.000Z');
});

test('clientWroteRecently: só quando a última mensagem é dela e tem até 2 h', async () => {
  const { clientWroteRecently } = await import('./autopilotRules.ts');
  const now = new Date('2026-12-10T11:00:00Z');
  assert.equal(clientWroteRecently([{ direction: 'out', at: '2026-12-10T09:00:00Z' }, { direction: 'in', at: '2026-12-10T10:00:00Z' }], now), true);
  assert.equal(clientWroteRecently([{ direction: 'in', at: '2026-12-10T08:30:00Z' }], now), false);
  assert.equal(clientWroteRecently([{ direction: 'in', at: '2026-12-10T10:00:00Z' }, { direction: 'out', at: '2026-12-10T10:30:00Z' }], now), false);
});

test('Janela da 1ª resposta: 7h no mínimo, seguimento nunca antes das 9h', async () => {
  const { firstMessageWindow, windowForKind } = await import('./autopilotRules.ts');
  assert.equal(firstMessageWindow({ firstStartHour: 5 }).startHour, 7);
  assert.equal(firstMessageWindow({ firstStartHour: 7 }).startHour, 7);
  assert.equal(firstMessageWindow({}).startHour, 9);
  assert.equal(windowForKind('followup', { firstStartHour: 7 }).startHour, 9);
  assert.equal(windowForKind('first', { firstStartHour: 8, windowEndHour: 20 }).endHour, 20);
});
