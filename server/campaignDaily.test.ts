// Rodar: node --test server/campaignDaily.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AD_C1,
  AD_C2,
  AD_NONE,
  buildCampaignDay,
  classifyAd,
  lossReasonWord,
  previousBusinessDay,
  updateOutcomeMemory,
} from './campaignDaily.ts';

test('classifica o anúncio pelo nome', () => {
  assert.equal(classifyAd('C1 | Sem julgamento | vídeo'), AD_C1);
  assert.equal(classifyAd('Anúncio sem julgamento'), AD_C1);
  assert.equal(classifyAd('c2 garantia 24h'), AD_C2);
  assert.equal(classifyAd('C12 outro'), AD_NONE);
  assert.equal(classifyAd(''), AD_NONE);
  assert.equal(classifyAd('Lead form Bristol'), AD_NONE);
});

test('motivo de perda vira uma palavra da lista', () => {
  assert.equal(lossReasonWord('Preço acima do orçamento da cliente'), 'preço');
  assert.equal(lossReasonWord('Fechou com outro profissional'), 'concorrente');
  assert.equal(lossReasonWord('Sem resposta após envio'), 'sumiu');
  assert.equal(lossReasonWord('Não respondeu ao seguimento'), 'sumiu');
  assert.equal(lossReasonWord('Data ou horário indisponível'), 'agenda');
  assert.equal(lossReasonWord('Desistiu da limpeza'), 'desistiu');
  assert.equal(lossReasonWord('Fora da área de atendimento'), 'área');
  assert.equal(lossReasonWord('Maria falou que o marido 203-555-1234 não quer'), 'outro');
  assert.equal(lossReasonWord(''), 'semmotivo');
});

test('registro do dia só com números e sem dados pessoais', () => {
  const now = Date.parse('2026-12-11T15:00:00Z');
  const day = '2026-12-10';
  const leads = [
    { id: 'a', createdAt: '2026-12-10T14:00:00Z', adName: 'C1 Sem julgamento' },
    { id: 'b', createdAt: '2026-12-10T15:00:00Z', adName: 'C2 Garantia 24h' },
    { id: 'c', createdAt: '2026-12-10T16:00:00Z', adName: 'C2 Garantia 24h', origin: 'site' },
    { id: 'd', createdAt: '2026-12-09T16:00:00Z', adName: 'C1' },
    { id: 'teste-1', createdAt: '2026-12-10T16:00:00Z', adName: 'C1' },
  ];
  const responses = {
    a: { arrivedAt: '2026-12-10T14:00:00Z', firstSeenAt: '2026-12-10T14:00:00Z', respondedAt: '2026-12-10T14:02:00Z' },
    b: { arrivedAt: '2026-12-10T15:00:00Z', firstSeenAt: '2026-12-10T15:00:00Z', respondedAt: '2026-12-10T15:10:00Z' },
    e: { arrivedAt: '2026-12-10T18:00:00Z', firstSeenAt: '2026-12-10T18:00:00Z' },
  };
  const outcomes = updateOutcomeMemory(
    {},
    [
      { id: 'x', stage: 'Agendado', status: 'Enviado', updatedAt: '2026-12-10T20:00:00Z' },
      { id: 'y', stage: 'Agendado', status: 'Fechou', updatedAt: '2026-12-10T21:00:00Z' },
      { id: 'z', stage: 'Perdido', status: 'Perdeu', lossReason: 'Preço acima do orçamento da cliente', updatedAt: '2026-12-10T22:00:00Z' },
      { id: 'old', stage: 'Perdido', status: 'Perdeu', lossReason: 'x', updatedAt: '2026-12-01T22:00:00Z' },
    ],
    now
  );
  const r = buildCampaignDay({ day, leads, responses, outcomes, nowMs: now });
  assert.equal(r.data, day);
  assert.equal(r.leads, 4); // a, b, c (site) e e (só no servidor)
  assert.deepEqual(r.leadsPorAnuncio, { [AD_C1]: 1, [AD_C2]: 1, [AD_NONE]: 2 });
  assert.equal(r.respondidos, 2);
  assert.equal(r.respondidosAte3min, 1);
  assert.equal(r.medianaMinutosPrimeiraResposta, 6);
  assert.equal(r.agendados, 2);
  assert.equal(r.fechados, 1);
  assert.equal(r.perdidos, 1);
  assert.deepEqual(r.motivosPerda, { 'preço': 1 });
  const text = JSON.stringify(r);
  assert.ok(!/"(nome|name|phone|telefone|email|endereco|address)"/i.test(text));
});

test('mesmo cliente não conta de novo em outro dia', () => {
  const t1 = Date.parse('2026-12-10T22:00:00Z');
  const m1 = updateOutcomeMemory({}, [{ id: 'y', stage: 'Agendado', status: 'Fechou', updatedAt: '2026-12-10T21:00:00Z' }], t1);
  const t2 = Date.parse('2026-12-12T22:00:00Z');
  const m2 = updateOutcomeMemory(m1, [{ id: 'y', stage: 'Agendado', status: 'Fechou', updatedAt: '2026-12-12T21:00:00Z' }], t2);
  assert.deepEqual(m2.y, { agendado: '2026-12-10', fechou: '2026-12-10' });
});

test('dia anterior no horário de Connecticut', () => {
  assert.equal(previousBusinessDay(Date.parse('2026-12-11T03:00:00Z')), '2026-12-09');
  assert.equal(previousBusinessDay(Date.parse('2026-12-11T06:00:00Z')), '2026-12-10');
});

test('cadeado: tranca com a pública e abre com a privada', async () => {
  const { generateKeyPairSync } = await import('node:crypto');
  const { sealForAgency, openSealed } = await import('./campaignDaily.ts');
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const sealed = sealForAgency({ records: [{ data: '2026-12-10', leads: 3 }] }, publicKey);
  assert.ok(!sealed.data.includes('2026'));
  assert.deepEqual(openSealed(sealed, privateKey), { records: [{ data: '2026-12-10', leads: 3 }] });
});

test('anúncio gravado no mapa de respostas conta quando a Meta não manda o nome', () => {
  const now = Date.parse('2026-12-11T15:00:00Z');
  const r = buildCampaignDay({
    day: '2026-12-10',
    leads: [{ id: 'a', createdAt: '2026-12-10T14:00:00Z', adName: '' }],
    responses: {
      a: { arrivedAt: '2026-12-10T14:00:00Z', firstSeenAt: '2026-12-10T14:00:00Z', adName: 'AN-06.1.2 · C2 Garantia 24h', respondedAt: '2026-12-10T14:01:30Z', respondedVia: 'sms' },
    },
    outcomes: {},
    nowMs: now,
  });
  assert.equal(r.leadsPorAnuncio[AD_C2], 1);
  assert.equal(r.respondidosAte3min, 1);
  assert.equal(r.medianaMinutosPrimeiraResposta, 1.5);
});

test('nomes reais dos anúncios da campanha CP-06', () => {
  assert.equal(classifyAd('AN-06.1.1 · C1 Sem julgamento · foto cômodo limpo'), AD_C1);
  assert.equal(classifyAd('AN-06.1.2 · C2 Garantia 24h · foto Dany + cômodo'), AD_C2);
});

test('eventos de lead: só hora, anúncio e resposta, sem dado pessoal', async () => {
  const { buildLeadEvents, leadCode } = await import('./campaignDaily.ts');
  const now = Date.parse('2026-12-10T18:00:00Z');
  const ev = buildLeadEvents({
    leads: [
      { id: '123456789', createdAt: '2026-12-10T15:00:00Z', adName: 'AN-06.1.1 · C1 Sem julgamento' },
      { id: 'site-9', createdAt: '2026-12-10T16:00:00Z', origin: 'site' },
      { id: 'velho', createdAt: '2026-12-01T16:00:00Z' },
      { id: 'teste-1', createdAt: '2026-12-10T16:00:00Z' },
    ],
    responses: { '123456789': { arrivedAt: '2026-12-10T15:00:00Z', firstSeenAt: '2026-12-10T15:00:00Z', respondedAt: '2026-12-10T15:02:00Z', respondedVia: 'sms' } },
    nowMs: now,
  });
  assert.equal(ev.length, 2);
  assert.equal(ev[1].anuncio, AD_C1);
  assert.equal(ev[1].respondido, true);
  assert.equal(ev[1].minutosAteResposta, 2);
  assert.equal(ev[1].codigo, leadCode('123456789'));
  assert.ok(!JSON.stringify(ev).includes('123456789'));
  assert.equal(ev[0].respondido, false);
  assert.equal(ev[0].origem, 'site');
});
