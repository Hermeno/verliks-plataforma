// Referência do texto que os clientes da Dany recebem hoje (P1-02), comparado byte a byte.
// A configuração da Dany vem de scripts/tenant1/defaults.json e é passada explicitamente,
// para o teste continuar igual quando os padrões do código ficarem neutros (P1-11).
// Rodar: node --test server/tenant1Golden.test.ts
// Texto mudou DE PROPÓSITO: UPDATE_GOLDEN=1 node --test server/tenant1Golden.test.ts e revise o diff.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildServerFirstOffers, upgradeServerConfig } from './generated/firstQuote.js';
import { humanizeClientText } from './salesPlaybook.ts';
import { sanitizeCompanyFactsForPrompt } from './companyFacts.ts';
import type { FacebookLeadAnswer, FacebookLeadDto } from './facebookLeads.ts';

const dany = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../scripts/tenant1/defaults.json'), 'utf8'));
// Quem assina e o nome da empresa nº 1, passados como qualquer empresa (o código não tem mais padrão com eles).
const DANY_NAMES = { senderName: 'Dany', businessName: 'Dany Clean Pro' };
const expectedFile = path.join(import.meta.dirname, 'fixtures/tenant1/expected.json');
const update = process.env.UPDATE_GOLDEN === '1';
const expected = update ? {} : JSON.parse(fs.readFileSync(expectedFile, 'utf8'));
const recorded: Record<string, unknown> = {};

function golden(name: string, value: unknown) {
  const plain = JSON.parse(JSON.stringify(value));
  if (update) recorded[name] = plain;
  else assert.deepEqual(plain, expected[name], `"${name}" mudou. Se foi de propósito: UPDATE_GOLDEN=1`);
}

after(() => {
  if (update) fs.writeFileSync(expectedFile, `${JSON.stringify(recorded, null, 2)}\n`);
});

const NOW = Date.parse('2026-12-10T08:00:00Z'); // quinta, 3h da manhã em CT

const qa = (question: string, answer: string): FacebookLeadAnswer => ({ key: '', question, answer });
const often = (answer: string) => qa('How often would you like cleaning?', answer);
const rooms = (beds: string, baths: string) => [qa('How many bedrooms?', beds), qa('How many bathrooms?', baths)];

function lead(over: Partial<FacebookLeadDto>): FacebookLeadDto {
  return {
    id: 'L1',
    createdAt: '2026-12-10T07:40:00Z',
    formId: 'f',
    formName: 'Quote form',
    adName: 'C2 | Recorrente',
    campaignName: 'x',
    isOrganic: false,
    name: 'Jane Doe',
    phone: '(203) 555-1234',
    email: 'jane@example.com',
    city: 'Stamford',
    zip: '06902',
    street: '10 Main St',
    state: 'CT',
    origin: 'facebook',
    answers: [],
    ...over,
  };
}

const site = (label: string): Partial<FacebookLeadDto> => ({
  id: `site:${label}`,
  origin: 'site',
  originLabel: label,
  formName: `Site · ${label}`,
  adName: '',
  campaignName: '',
  isOrganic: true,
  state: '',
});

const CASES: Array<{ name: string; lead: Partial<FacebookLeadDto>; now?: number; calendar?: unknown[] }> = [
  { name: 'quinzenal em Stamford (cidade atendida, dia fixo), com o brinde', lead: { answers: [often('Every 2 weeks'), ...rooms('3', '2')] } },
  {
    name: 'semanal em Norwalk, agenda com cliente de manhã na 1ª quinta',
    lead: { city: 'Norwalk', zip: '06850', answers: [often('Weekly'), ...rooms('2', '1')] },
    calendar: [{ summary: 'Limpeza Smith', start: { dateTime: '2026-12-17T09:00:00-05:00' }, end: { dateTime: '2026-12-17T12:00:00-05:00' } }],
  },
  { name: 'mensal em Waterbury (cidade não atendida), 4 quartos', lead: { city: 'Waterbury', zip: '06708', answers: [often('Monthly'), ...rooms('4', '3')] } },
  { name: 'limpeza única em Stamford, 1 quarto', lead: { answers: [often('One time'), ...rooms('1', '1')] } },
  { name: 'deep clean em Greenwich: faixa de preço e fotos', lead: { city: 'Greenwich', zip: '06830', answers: [qa('Do you need a deep clean?', 'Yes'), ...rooms('3', '2')] } },
  { name: 'move-in/move-out em Stamford: geladeira já inclusa, sem brinde', lead: { answers: [qa('Is this a move-in or move-out cleaning?', 'Yes'), ...rooms('2', '2')] } },
  { name: 'sem quartos e banheiros: mensagem sem preço', lead: { city: 'Danbury', zip: '06810', answers: [often('Bi-weekly')] } },
  {
    name: 'lead de 07/12, antes da promoção: sem brinde',
    lead: { createdAt: '2026-12-07T20:00:00Z', answers: [often('Every 2 weeks'), ...rooms('3', '2')] },
    now: Date.parse('2026-12-07T21:00:00Z'),
  },
  {
    name: 'formulário do site, semanal em Norwalk, agenda livre',
    lead: { ...site('Formulário do site'), city: 'Norwalk', zip: '06851', answers: [qa('Service', 'Weekly cleaning'), qa('Bedrooms', '2'), qa('Bathrooms', '2'), qa('Message', 'We have a dog')] },
    calendar: [],
  },
  {
    name: 'Thumbtack sem telefone (só e-mail)',
    lead: { ...site('Thumbtack'), phone: '', email: 'Lead.TT@Example.com', answers: [qa('Service', 'Standard cleaning every 2 weeks'), qa('Bedrooms', '2'), qa('Bathrooms', '1')] },
  },
  { name: 'anúncio com 15% off na 1ª limpeza', lead: { answers: [often('Every 2 weeks'), qa('Which offer?', '15% off the first cleaning'), ...rooms('2', '2')] } },
];

for (const c of CASES) {
  test(`1ª mensagem: ${c.name}`, (t) => {
    const now = c.now ?? NOW;
    // O pacote também lê new Date() (dias propostos); em produção ele é igual ao now.
    t.mock.timers.enable({ apis: ['Date'], now });
    const r = buildServerFirstOffers({ leads: [lead(c.lead)], config: dany.pricingConfig, promotions: dany.promotions, calendarEvents: c.calendar ?? null, now, names: DANY_NAMES });
    assert.equal(r.offers.length, 1);
    golden(`1ª mensagem: ${c.name}`, r);
  });
}

const HUMANIZE: Array<[string, boolean]> = [
  ['Hi Jane, this is Dani from Dany Clean Pro — your deep clean is $230/visit and/or $45/hr. Certainly! Feel free to text me anytime.', false],
  ["Great question! I'd be happy to help with bedrooms/bathrooms, deep-cleaning included , .", false],
  ['Oi Jane, aqui é a Dani da Dany Clean Pro. A limpeza fica $150/visita e/ou $40/hora — me avisa!', true],
  ['your first cleaning is $190 and after that $130 every other week. Which day works better for you?', false],
  ['', false],
];

test('humanizeClientText: limpeza final do texto da Dany', () => {
  golden('humanizeClientText', HUMANIZE.map(([text, pt]) => ({ text, pt, out: humanizeClientText(text, pt, DANY_NAMES) })));
});

test('fatos da empresa: a configuração da Dany passa pelo sanitizador do servidor sem mudar', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(upgradeServerConfig(dany.pricingConfig))), dany.pricingConfig);
});

test('fatos da empresa no prompt: sanitizeCompanyFactsForPrompt', () => {
  const { cases } = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'fixtures/tenant1/sanitizeCompanyFactsForPrompt.json'), 'utf8'));
  assert.ok(cases.length > 0);
  for (const c of cases) assert.equal(sanitizeCompanyFactsForPrompt(c.input), c.output);
});
