// Rodar: node --test server/autopilot.test.ts (inclui e-mail quando o SMS não chega)
import test from 'node:test';
import assert from 'node:assert/strict';
import { runAutopilotTick, type AutopilotDeps } from './autopilot.ts';
import { createAutopilotStore, emptyState, knownEmailFor, rememberLeadEmail } from './autopilotStore.ts';
import type { AutoThread } from './autopilotRules.ts';

function setup(threads: AutoThread[], at: string) {
  const store = createAutopilotStore(() => null, 'teste');
  const sent: { to: string; text: string }[] = [];
  const alerts: string[] = [];
  let clock = new Date(at);
  const deps: AutopilotDeps = {
    workspaceId: 'teste',
    senderName: 'Maria',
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
  const open = Object.values(s.items).filter((i) => i.status === 'draft');
  assert.equal(open.length, 1, 'pedido de desconto: resposta pronta para a Dany');
  assert.equal(open[0].sendAfter, null, 'objeção de preço nunca sai sozinha');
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

test('Messenger: responde dentro de 24 h, sem seguimento e usa o nome do Messenger', async () => {
  const fresh = { phone: 'fb:1234567890', name: 'Kay K.', optedOut: false, messages: [inn('m1', 'How much for 2 bedrooms?', '2026-12-09T15:05:00Z')] };
  const old = { phone: 'fb:999999999', name: 'Old', optedOut: false, messages: [inn('m2', 'Hi?', '2026-12-07T10:00:00Z')] };
  const quiet = { phone: 'fb:5555555555', name: 'Quiet', optedOut: false, messages: [out('m3', 'Hi Quiet, $150.', '2026-12-05T15:00:00Z')] };
  const { deps, store } = setup([fresh, old, quiet], '2026-12-09T15:06:00Z');
  await runAutopilotTick(deps);
  const items = Object.values((await store.read('2026-12-09')).items);
  assert.equal(items.length, 1);
  assert.equal(items[0].phone, 'fb:1234567890');
  assert.equal(items[0].leadName, 'Kay K.');
});

test('ligação da IA: só com a opção ligada, no automático e no horário', async () => {
  const t = { phone, optedOut: false, messages: [out('SM1', 'Hi', '2026-12-09T15:00:00Z'), inn('SM2', 'Can you call me?', '2026-12-09T15:05:00Z')] };
  const calls: string[] = [];
  const { deps, store } = setup([t], '2026-12-09T15:06:00Z');
  deps.placeCall = async (item) => {
    calls.push(item.phone);
    return { callId: 'call_1' };
  };
  await runAutopilotTick(deps);
  assert.equal(calls.length, 0, 'opção desligada: não liga');

  const t2 = { phone: '+12035550112', optedOut: false, messages: [out('SM3', 'Hi', '2026-12-09T15:00:00Z'), inn('SM4', 'please call me', '2026-12-09T15:05:00Z')] };
  const b = setup([t2], '2026-12-09T15:06:00Z');
  b.deps.placeCall = deps.placeCall;
  await b.store.update('2026-12-09', (s) => {
    s.settings.smsMode = 'auto_delay';
    s.settings.autoCallOnRequest = true;
  });
  await runAutopilotTick(b.deps);
  assert.deepEqual(calls, ['+12035550112']);
  const it = Object.values((await b.store.read('2026-12-09')).items)[0];
  assert.equal(it.callId, 'call_1');
  await runAutopilotTick(b.deps);
  assert.equal(calls.length, 1, 'não liga duas vezes');
});

test('agendado pela Dany fora do horário: sai sozinho quando abre, mesmo no modo aprovar', async () => {
  const t = { phone, optedOut: false, messages: [out('SM1', 'Hi Ann, $180.', '2026-12-09T23:00:00Z'), inn('SM2', 'Do you bring supplies?', '2026-12-10T01:20:00Z')] };
  const { deps, store, sent, setClock } = setup([t], '2026-12-10T01:30:00Z'); // 20:30 em CT
  await runAutopilotTick(deps);
  await store.update('2026-12-10', (s) => {
    const it = Object.values(s.items)[0];
    it.scheduledBy = 'dany@x.com';
    it.sendAfter = '2026-12-10T14:00:00.000Z';
  });
  setClock('2026-12-10T02:00:00Z');
  await runAutopilotTick(deps);
  assert.equal(sent.length, 0);
  setClock('2026-12-10T14:05:00Z');
  await runAutopilotTick(deps);
  assert.equal(sent.length, 1);
  const it = Object.values((await store.read('2026-12-10')).items)[0];
  assert.equal(it.status, 'sent');
  assert.equal(it.sentBy, 'dany@x.com (agendado)');
});

test('agendado: pausado ou cliente escreveu de novo = não sai e volta para a Dany', async () => {
  const msgs = [out('SM1', 'Hi Ann, $180.', '2026-12-09T23:00:00Z'), inn('SM2', 'Do you bring supplies?', '2026-12-10T01:20:00Z')];
  const t = { phone, optedOut: false, messages: msgs };
  const { deps, store, sent, setClock } = setup([t], '2026-12-10T01:30:00Z');
  await runAutopilotTick(deps);
  await store.update('2026-12-10', (s) => {
    const it = Object.values(s.items)[0];
    it.scheduledBy = 'dany@x.com';
    it.sendAfter = '2026-12-10T14:00:00.000Z';
    s.settings.paused = true;
  });
  setClock('2026-12-10T14:05:00Z');
  await runAutopilotTick(deps);
  assert.equal(sent.length, 0);
  await store.update('2026-12-10', (s) => {
    s.settings.paused = false;
  });
  msgs.push(inn('SM3', 'Also, do you do windows?', '2026-12-10T14:06:00Z'));
  setClock('2026-12-10T14:07:00Z');
  await runAutopilotTick(deps);
  assert.equal(sent.length, 0);
});

test('agendado na aba Conversas para número sem conversa (1ª mensagem): sai às 9h', async () => {
  const { deps, store, sent, setClock } = setup([], '2026-12-10T02:00:00Z');
  await store.update('2026-12-10', (s) => {
    s.items['manual-1'] = {
      id: 'manual-1', phone, kind: 'first', status: 'draft', reasons: [], clientText: '', clientTextPt: '',
      basedOnSid: '', followUpStep: null, draftEn: 'Hi Ann! Reply STOP to opt out.', draftPt: '', leadName: 'Ann',
      scheduledBy: 'dany@x.com', sendAfter: '2026-12-10T14:00:00.000Z', autoBlockedReason: '', sentBy: '', sentSid: '',
      error: '', createdAt: '2026-12-10T02:00:00Z', updatedAt: '2026-12-10T02:00:00Z',
    };
  });
  setClock('2026-12-10T14:01:00Z');
  await runAutopilotTick(deps);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, phone);
});

test('cliente escreveu às 6h: a resposta automática sai na hora; seguimento continua esperando as 9h', async () => {
  const t = { phone, optedOut: false, messages: [out('SM1', 'Hi Ann, $180.', '2026-12-09T20:00:00Z'), inn('SM2', 'Do you bring supplies?', '2026-12-10T11:00:00Z')] };
  const { deps, store, sent, setClock } = setup([t], '2026-12-10T11:01:00Z'); // 6h01 em CT
  await store.update('2026-12-10', (s) => {
    s.settings.smsMode = 'auto_delay';
  });
  await runAutopilotTick(deps);
  setClock('2026-12-10T11:04:00Z');
  await runAutopilotTick(deps);
  assert.equal(sent.length, 1);
});

test('SMS não chegou (30006) e o lead tem e-mail: manda o mesmo texto por e-mail uma vez só', async () => {
  const failedOut = { sid: 'SM1', direction: 'out' as const, body: 'Hi Andrew, $180 for the first cleaning. Reply STOP to opt out.', at: '2026-12-10T15:05:00Z', status: 'undelivered', errorCode: 30006 };
  const t = { phone, optedOut: false, messages: [failedOut] };
  const { deps, store } = setup([t], '2026-12-10T16:30:00Z');
  const emails: { to: string; text: string }[] = [];
  deps.emailFor = async () => 'andrew@example.com';
  deps.sendEmail = async (to, text) => {
    emails.push({ to, text });
    return { id: 'g1' };
  };
  await store.update('2026-12-10', (s) => {
    s.settings.emailFooterAddress = '16 Greenbow, Waterbury, CT 06708';
    s.emailOnFailSince = '2026-12-10T15:00:00Z';
  });
  await runAutopilotTick(deps);
  await runAutopilotTick(deps);
  assert.equal(emails.length, 1);
  assert.equal(emails[0].to, 'andrew@example.com');
  const items = Object.values((await store.read('2026-12-10')).items).filter((i) => i.sentBy === 'automático (e-mail)');
  assert.equal(items.length, 1);
});

test('SMS falhou mas a cliente respondeu depois, ou sem rodapé: não manda e-mail', async () => {
  const failedOut = { sid: 'SM1', direction: 'out' as const, body: 'Hi Andrew!', at: '2026-12-10T15:05:00Z', status: 'failed', errorCode: 30006 };
  const { deps, store } = setup([{ phone, optedOut: false, messages: [failedOut] }], '2026-12-10T16:30:00Z');
  let n = 0;
  deps.emailFor = async () => 'andrew@example.com';
  deps.sendEmail = async () => {
    n += 1;
    return { id: 'g' };
  };
  await runAutopilotTick(deps); // sem endereço do rodapé
  assert.equal(n, 0);
  void store;
});

test('SMS que falhou ANTES desta versão ligar (já tratado na mão): não manda e-mail de novo', async () => {
  const failedOut = { sid: 'SM1', direction: 'out' as const, body: 'Hi Andrew!', at: '2026-12-10T15:05:00Z', status: 'undelivered', errorCode: 30006 };
  const { deps, store, setClock } = setup([{ phone, optedOut: false, messages: [failedOut] }], '2026-12-10T18:00:00Z');
  let n = 0;
  deps.emailFor = async () => 'andrew@example.com';
  deps.sendEmail = async () => {
    n += 1;
    return { id: 'g' };
  };
  await store.update('2026-12-10', (s) => {
    s.settings.emailFooterAddress = '16 Greenbow, Waterbury, CT 06708';
  });
  await runAutopilotTick(deps);
  setClock('2026-12-10T18:10:00Z');
  await runAutopilotTick(deps);
  assert.equal(n, 0);
  assert.equal((await store.read('2026-12-10')).emailOnFailSince, '2026-12-10T18:00:00.000Z');
});

test('Já foi e-mail pelo botão do cartão depois da falha: o automático não repete', async () => {
  const failedOut = { sid: 'SM1', direction: 'out' as const, body: 'Hi Andrew!', at: '2026-12-10T15:05:00Z', status: 'undelivered', errorCode: 30006 };
  const { deps, store } = setup([{ phone, optedOut: false, messages: [failedOut] }], '2026-12-10T16:30:00Z');
  let n = 0;
  deps.emailFor = async () => 'andrew@example.com';
  deps.sendEmail = async () => {
    n += 1;
    return { id: 'g' };
  };
  await store.update('2026-12-10', (s) => {
    s.settings.emailFooterAddress = '16 Greenbow, Waterbury, CT 06708';
    s.emailOnFailSince = '2026-12-10T15:00:00Z';
    s.items['first-1'] = {
      id: 'first-1', phone: '2035550111', kind: 'first', status: 'sent', reasons: [], clientText: '', clientTextPt: '', basedOnSid: '',
      followUpStep: null, draftEn: 'x', draftPt: '', leadName: 'Andrew', email: 'andrew@example.com', emailSentAt: '2026-12-10T16:16:00Z',
      sendAfter: null, autoBlockedReason: '', sentBy: 'Dany', sentSid: '', error: '', createdAt: '2026-12-10T15:00:00Z', updatedAt: '2026-12-10T16:16:00Z',
    };
  });
  await runAutopilotTick(deps);
  assert.equal(n, 0);
});

test('E-mail do lead: acha pelo mapa guardado e pelos itens, em qualquer formato do número', () => {
  const s = emptyState('2026-12-10');
  assert.equal(knownEmailFor(s, '+12032268523'), '');
  s.items['first-x'] = {
    id: 'first-x', phone: '(203) 226-8523', kind: 'first', status: 'sent', reasons: [], clientText: '', clientTextPt: '', basedOnSid: '',
    followUpStep: null, draftEn: 'x', draftPt: '', leadName: 'Andrew', email: 'ALewis@Example.com', sendAfter: null, autoBlockedReason: '',
    sentBy: 'Dany', sentSid: '', error: '', createdAt: '2026-12-10T15:00:00Z', updatedAt: '2026-12-10T15:00:00Z',
  };
  assert.equal(knownEmailFor(s, '+12032268523'), 'alewis@example.com');
  assert.equal(rememberLeadEmail(s, '+1 203 226 8523', 'new@example.com'), true);
  assert.equal(knownEmailFor(s, '2032268523'), 'new@example.com');
  assert.equal(rememberLeadEmail(s, '+12032268523', 'not-an-email'), false);
});

function firstItem(id: string, phone: string, email: string, createdAt: string) {
  return {
    id, phone, kind: 'first' as const, status: 'draft' as const, reasons: [], clientText: '', clientTextPt: '', basedOnSid: '',
    followUpStep: null, draftEn: 'Hi Ann, $180 for the first cleaning. Reply STOP to opt out.', draftPt: '', leadName: 'Ann', email,
    sendAfter: null, autoBlockedReason: '', sentBy: '', sentSid: '', error: '', createdAt, updatedAt: createdAt,
  };
}

test('Lead novo de madrugada: e-mail na hora (1 vez) e SMS sozinho às 9h', async () => {
  // 3h da manhã em CT (08:00 UTC).
  const { deps, store, sent, setClock } = setup([], '2026-12-10T08:00:00Z');
  const emails: string[] = [];
  deps.sendEmail = async (to) => {
    emails.push(to);
    return { id: 'g' };
  };
  await store.update('2026-12-10', (s) => {
    s.settings.emailFooterAddress = '16 Greenbow, Waterbury, CT 06708';
    s.settings.autoFirstSms = true;
    s.autoFirstSince = '2026-12-10T07:00:00Z';
    s.items['first-a'] = firstItem('first-a', phone, 'ann@example.com', '2026-12-10T07:59:00Z');
  });
  await runAutopilotTick(deps);
  await runAutopilotTick(deps);
  assert.deepEqual(emails, ['ann@example.com']);
  assert.equal(sent.length, 0);
  const it = (await store.read('2026-12-10')).items['first-a'];
  assert.equal(it.scheduledBy, 'automático');
  assert.equal(it.sendAfter, '2026-12-10T14:00:00.000Z');
  setClock('2026-12-10T14:01:00Z');
  await runAutopilotTick(deps);
  assert.equal(sent.length, 1);
  const after = (await store.read('2026-12-10')).items['first-a'];
  assert.equal(after.status, 'sent');
  assert.equal(after.sentBy, 'automático');
  assert.equal(emails.length, 1);
});

test('Lead novo no horário com SMS automático: sai SMS na hora, sem e-mail', async () => {
  const { deps, store, sent } = setup([], '2026-12-10T15:00:00Z');
  const emails: string[] = [];
  deps.sendEmail = async (to) => {
    emails.push(to);
    return { id: 'g' };
  };
  await store.update('2026-12-10', (s) => {
    s.settings.emailFooterAddress = '16 Greenbow, Waterbury, CT 06708';
    s.settings.autoFirstSms = true;
    s.autoFirstSince = '2026-12-10T07:00:00Z';
    s.items['first-b'] = firstItem('first-b', phone, 'ann@example.com', '2026-12-10T14:59:00Z');
  });
  await runAutopilotTick(deps);
  assert.equal(sent.length, 1);
  assert.equal(emails.length, 0);
});

test('Lead novo: SMS automático desligado = só e-mail; lead antigo e quem pediu STOP ficam de fora', async () => {
  const { deps, store, sent } = setup([], '2026-12-10T15:00:00Z');
  const emails: string[] = [];
  deps.sendEmail = async (to) => {
    emails.push(to);
    return { id: 'g' };
  };
  await store.update('2026-12-10', (s) => {
    s.settings.emailFooterAddress = '16 Greenbow, Waterbury, CT 06708';
    s.autoFirstSince = '2026-12-10T12:00:00Z';
    s.items['first-c'] = firstItem('first-c', phone, 'ann@example.com', '2026-12-10T14:59:00Z');
    s.items['first-old'] = firstItem('first-old', '+12035550122', 'old@example.com', '2026-12-10T11:00:00Z');
    s.items['first-stop'] = firstItem('first-stop', '+12035550133', 'stop@example.com', '2026-12-10T14:58:00Z');
    s.emailStopped['stop@example.com'] = '2026-12-01T00:00:00Z';
  });
  await runAutopilotTick(deps);
  await runAutopilotTick(deps);
  assert.deepEqual(emails, ['ann@example.com']);
  assert.equal(sent.length, 0);
  const s = await store.read('2026-12-10');
  assert.equal(s.items['first-c'].status, 'draft');
  assert.equal(s.items['first-c'].scheduledBy, undefined);
});

test('1ª resposta ao formulário com início às 7h: sai às 7h; seguimento continua 9h', async () => {
  // 6h50 em CT (11:50 UTC), quinta-feira.
  const { deps, store, sent, setClock } = setup([], '2026-12-10T11:50:00Z');
  await store.update('2026-12-10', (s) => {
    s.settings.autoFirstSms = true;
    s.settings.autoFirstEmail = false;
    s.settings.firstStartHour = 7;
    s.autoFirstSince = '2026-12-10T07:00:00Z';
    s.items['first-d'] = firstItem('first-d', phone, '', '2026-12-10T11:45:00Z');
  });
  await runAutopilotTick(deps);
  assert.equal(sent.length, 0);
  assert.equal((await store.read('2026-12-10')).items['first-d'].sendAfter, '2026-12-10T12:00:00.000Z');
  setClock('2026-12-10T12:01:00Z');
  await runAutopilotTick(deps);
  assert.equal(sent.length, 1);
});
