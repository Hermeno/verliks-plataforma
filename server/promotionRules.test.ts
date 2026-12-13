// Rodar: node --test server/promotionRules.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildPromotionRule,
  discountedPrice,
  pickPromotionForLead,
  promotionAlreadyMentioned,
  promotionSentence,
  sanitizePromotions,
  type PromotionConfig,
} from './promotionRules.ts';

// O brinde da geladeira é da empresa nº 1 (o padrão do código é nenhuma promoção).
const DANY_PROMOTIONS: PromotionConfig[] = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../scripts/tenant1/defaults.json'), 'utf8')).promotions;
const fridge = DANY_PROMOTIONS[0];
const now = new Date('2026-12-09T18:00:00Z');

test('brinde da geladeira da empresa nº 1 continua igual', () => {
  assert.equal(pickPromotionForLead(DANY_PROMOTIONS, { leadCreatedAt: '2026-12-08T06:00:00Z', now })?.id, fridge.id);
  assert.equal(pickPromotionForLead(DANY_PROMOTIONS, { leadCreatedAt: '2026-12-07T23:00:00Z', now }), null, 'lead antes de 08/12 (CT) não ganha');
  assert.equal(pickPromotionForLead(DANY_PROMOTIONS, { leadCreatedAt: null, now })?.id, fridge.id, 'lead digitado agora ganha');
  const s = promotionSentence(fridge, { finalPrimary: 200, singleVisit: false });
  assert.equal(s.en, ' Plus, the first one includes the inside of your fridge as a gift.');
  assert.equal(promotionSentence(fridge, { finalPrimary: 200, singleVisit: true }).en, ' Plus, it includes the inside of your fridge as a gift.');
});

test('geladeira cobrada como extra, move-in/out ou visita avulsa não ganha brinde', () => {
  assert.equal(pickPromotionForLead(DANY_PROMOTIONS, { now, extrasIncluded: ['geladeira'] }), null);
  assert.equal(pickPromotionForLead(DANY_PROMOTIONS, { now, isSingleTask: true }), null);
});

test('promoção desligada, vencida ou incompleta não vale', () => {
  assert.equal(pickPromotionForLead([{ ...fridge, active: false }], { now }), null);
  assert.equal(pickPromotionForLead([{ ...fridge, expiresAt: '2026-12-08' }], { now }), null);
  assert.equal(pickPromotionForLead([{ ...fridge, giftEn: '' }], { now }), null);
  assert.equal(pickPromotionForLead([], { now }), null);
});

test('desconto em % e em $ calcula o preço final', () => {
  const pct: PromotionConfig = { ...fridge, id: 'p', name: 'Holiday', type: 'percent', percent: 15, skipIfExtra: '' };
  const off: PromotionConfig = { ...pct, id: 'o', type: 'dollar_off', amountOff: 30 };
  assert.equal(discountedPrice(pct, 200), 170);
  assert.equal(discountedPrice(off, 200), 170);
  assert.equal(promotionSentence(pct, { finalPrimary: 200, singleVisit: false }).en, ' With our Holiday offer, your first cleaning comes to $170.');
  const rule = buildPromotionRule(pct, { priceAlreadySent: false, alreadyMentioned: false, finalPrimary: 200 });
  assert.match(rule, /\$170/);
  assert.match(rule, /PROIBIDO oferecer qualquer outro/);
});

test('sem promoção a regra proíbe brinde e desconto', () => {
  assert.match(buildPromotionRule(null, { priceAlreadySent: false, alreadyMentioned: false }), /PROIBIDO oferecer brinde/);
});

test('não repete promoção já citada', () => {
  assert.equal(promotionAlreadyMentioned(fridge, ['Your first cleaning includes the inside of your fridge as a gift.']), true);
  assert.equal(promotionAlreadyMentioned(fridge, ['Your first cleaning is $200.']), false);
  const rule = buildPromotionRule(fridge, { priceAlreadySent: true, alreadyMentioned: true });
  assert.match(rule, /não repita/);
});

test('sanitize limpa entrada ruim', () => {
  const out = sanitizePromotions([{ name: ' X [Cidade] ', type: 'bogus', active: true, leadsFrom: '12/08/2026', percent: -5 }, 'lixo', null]);
  assert.equal(out.length, 1);
  assert.equal(out[0].type, 'brinde');
  assert.equal(out[0].name, 'X Cidade');
  assert.equal(out[0].leadsFrom, '');
  assert.equal(out[0].percent, 0);
  assert.equal(sanitizePromotions('nada').length, 0);
});
