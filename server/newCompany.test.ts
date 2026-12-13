// Empresa nova (P1-11): nada da empresa nº 1 nos textos que vão para as clientes, e os nomes da empresa
// onde vai a assinatura. Também varre o código atrás do nome da nº 1.
// Rodar: node --test server/newCompany.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, type Plugin } from 'esbuild';
import { buildServerFirstOffers } from './generated/firstQuote.js';
import { NO_COMPANY_FACTS, sanitizeCompanyFactsForPrompt } from './companyFacts.ts';
import { salesPlaybookPrompt } from './salesPlaybook.ts';
import type { FacebookLeadAnswer, FacebookLeadDto } from './facebookLeads.ts';

const ROOT = path.join(import.meta.dirname, '..');
const NAMES = { senderName: 'Maria', businessName: 'Brilho Limpezas' };
const NOW = Date.parse('2026-12-10T15:00:00Z');
const FORBIDDEN = ['Dany', 'Dany Clean Pro', 'danycleanpro', 'Connecticut', 'Stamford', '2,000', 'Zelle', 'Venmo', 'fridge', 'geladeira', 'Hi-Lo', 'Norwalk'];

function assertClean(label: string, text: string) {
  assert.ok(text.trim(), `${label} veio vazio`);
  for (const word of FORBIDDEN) assert.ok(!text.toLowerCase().includes(word.toLowerCase()), `${label} tem "${word}":\n${text}`);
}

// Código do app (src/) empacotado como no build:first-quote: sem o Firebase do navegador.
async function loadClient() {
  const stub = path.join(ROOT, 'server/firstQuote/firebaseStub.ts');
  const shims: Plugin = {
    name: 'shims',
    setup(b) {
      b.onResolve({ filter: /promotionsClient$/ }, () => ({ path: path.join(ROOT, 'server/firstQuote/promotionsShim.ts') }));
      b.onResolve({ filter: /^firebase\/|(^|\/)(apiClient|firebaseClient|calendarTokenStore)$/ }, () => ({ path: stub }));
    },
  };
  const out = path.join(os.tmpdir(), `nova-empresa-${process.pid}.mjs`);
  await build({
    stdin: {
      contents: [
        "export { DEFAULT_PRICING_CONFIG } from './src/data/defaultPricing';",
        "export { buildMessengerFormQuote } from './src/utils/messengerFormLead';",
        "export { buildReminderMessage } from './src/utils/clientReminders';",
      ].join('\n'),
      resolveDir: ROOT,
      loader: 'ts',
    },
    outfile: out,
    bundle: true,
    platform: 'node',
    format: 'esm',
    logLevel: 'error',
    plugins: [shims],
  });
  return import(pathToFileURL(out).href);
}

const client = await loadClient();
const qa = (question: string, answer: string): FacebookLeadAnswer => ({ key: '', question, answer });

test('empresa nova: 1ª mensagem do servidor com os nomes dela e nada da nº 1', () => {
  const lead: FacebookLeadDto = {
    id: 'L1',
    createdAt: '2026-12-10T14:40:00Z',
    formId: 'f',
    formName: 'Quote form',
    adName: 'C2 | Recorrente',
    campaignName: 'x',
    isOrganic: false,
    name: 'Jane Doe',
    phone: '(407) 555-1234',
    email: 'jane@example.com',
    city: 'Orlando',
    zip: '32801',
    street: '10 Main St',
    state: 'FL',
    origin: 'facebook',
    answers: [qa('How often would you like cleaning?', 'Every 2 weeks'), qa('How many bedrooms?', '3'), qa('How many bathrooms?', '2')],
  };
  const r = buildServerFirstOffers({ leads: [lead], config: client.DEFAULT_PRICING_CONFIG, promotions: [], calendarEvents: null, now: NOW, names: NAMES });
  assert.equal(r.problem, '');
  assert.equal(r.offers.length, 1);
  const { textEn, textPt } = r.offers[0];
  assert.match(textEn, /Maria from Brilho Limpezas/);
  assert.match(textPt, /a Maria da Brilho Limpezas/);
  assertClean('1ª mensagem', `${textEn}\n${textPt}`);
});

test('empresa nova: proposta da calculadora e lembrete com os nomes dela', () => {
  const form = ['Full name: Ann Lee', 'City: Orlando', 'ZIP code: 32801', 'How often would you like cleaning?: Weekly', 'How many bedrooms?: 2', 'How many bathrooms?: 1'].join('\n');
  const quote = client.buildMessengerFormQuote(NAMES, form, client.DEFAULT_PRICING_CONFIG, '2026-12-10T14:40:00Z', '', { origin: 'Site', adCode: '' }, null, new Date(NOW));
  assert.match(quote.english, /Maria from Brilho Limpezas/);
  assert.match(quote.portuguese, /a Maria da Brilho Limpezas/);
  assertClean('proposta', `${quote.english}\n${quote.portuguese}`);

  const service = { firstName: 'Ann', day: 'amanha', dateLabelEn: 'Friday, Dec 11', timeLabelEn: '9:00 AM', address: '10 Main St, Orlando' };
  const confirm = client.buildReminderMessage(NAMES, 'confirmacao', service, '');
  assert.match(confirm.text, /this is Maria from Brilho Limpezas\./);
  const review = client.buildReminderMessage(NAMES, 'avaliacao', service, 'https://g.page/r/brilho');
  assert.match(review.text, /thank you for choosing Brilho Limpezas today/);
  assertClean('lembrete', `${confirm.text}\n${review.text}`);
});

test('empresa nova: fatos vazios no prompt dizem que não há política e pedem confirmação', () => {
  const facts = sanitizeCompanyFactsForPrompt(client.DEFAULT_PRICING_CONFIG.companyFacts);
  assert.equal(facts, NO_COMPANY_FACTS);
  assert.match(facts, /NENHUMA POLÍTICA CADASTRADA/);
  assert.match(facts, /confirmação/);
  const playbook = salesPlaybookPrompt(NAMES).join('\n');
  assert.match(playbook, /QUEM ESCREVE: a Maria, dona da Brilho Limpezas/);
  assertClean('fatos e manual do prompt', `${facts}\n${playbook}`);
});

test('código sem o nome da empresa nº 1 (fora dos testes, fixtures, pacote gerado e legacyIntegrations)', () => {
  const files = ['server.ts', 'start.ts', 'index.html', 'vite.config.ts', ...['src', 'server', 'shared'].flatMap((dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).map((f) => `${dir}/${f}`))].filter(
    (f) => /\.(ts|tsx|js|html)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.includes('/fixtures/') && !f.startsWith('server/generated/')
  );
  assert.ok(files.length > 100, 'não achei os arquivos');
  for (const file of files) {
    let src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    // Os ids e o nome do CRM da nº 1 ficam só no mapeamento do ambiente dela.
    if (file === 'server/integrations.ts') src = src.replace(/export function legacyIntegrations\(\)[\s\S]*?\n}\n/, '');
    assert.doesNotMatch(src, /Dany Clean Pro|\bDany\b/, file);
    assert.doesNotMatch(src, /danycleanpro/i, file);
  }
});
