// Congela os padrões da Dany (empresa nº 1) como estavam no commit fixado, antes de
// o código ficar neutro (P1-11). Lê o commit pelo git, nunca a árvore de trabalho.
// Gera scripts/tenant1/defaults.json e server/fixtures/tenant1/sanitizeCompanyFactsForPrompt.json
// (essa função só existe dentro do server.ts). Rodar: node scripts/tenant1/gerar-defaults.mjs
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PINNED_COMMIT = '1eeacae';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tenant1-'));

const sortKeys = (v) =>
  Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v;

function write(rel, data) {
  fs.writeFileSync(path.join(root, rel), `${JSON.stringify(sortKeys(data), null, 2)}\n`);
  console.log('ok', rel);
}

try {
  const tar = path.join(tmp, 'pin.tar');
  execFileSync('git', ['-C', root, 'archive', '-o', tar, PINNED_COMMIT, 'src', 'server', 'server.ts']);
  execFileSync('tar', ['-xf', tar, '-C', tmp]);

  // Declarações de topo do server.ts terminam na 1ª linha que começa com } ou ].
  const serverSrc = fs.readFileSync(path.join(tmp, 'server.ts'), 'utf8');
  const decl = (name) => {
    const m = new RegExp(`^(?:const|function) ${name}\\b[\\s\\S]*?^[}\\]].*$`, 'm').exec(serverSrc);
    if (!m) throw new Error(`${name} não está no server.ts de ${PINNED_COMMIT}`);
    return m[0];
  };
  const factsNames = ['DEFAULT_COMPANY_FACTS', 'UNAPPROVED_PROMISE_PATTERNS', 'matchesUnapprovedPromise', 'sanitizeCompanyFactsForPrompt'];
  fs.writeFileSync(path.join(tmp, 'companyFacts.ts'), `${factsNames.map(decl).join('\n\n')}\nexport { sanitizeCompanyFactsForPrompt };\n`);

  const out = path.join(tmp, 'pinned.mjs');
  await build({
    stdin: {
      contents: [
        "export { DEFAULT_PRICING_CONFIG } from './src/data/defaultPricing.ts';",
        "export { DEFAULT_PROMOTIONS } from './server/promotionRules.ts';",
        "export { sanitizeCompanyFactsForPrompt } from './companyFacts.ts';",
      ].join('\n'),
      resolveDir: tmp,
      loader: 'ts',
    },
    outfile: out,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    logLevel: 'warning',
  });
  const pinned = await import(pathToFileURL(out).href);

  // pricingConfig traz companyFacts, servedCities, cityFixedDays, serviceBaseLocation e negotiation.defaultHibernateDate.
  write('scripts/tenant1/defaults.json', {
    commit: PINNED_COMMIT,
    pricingConfig: pinned.DEFAULT_PRICING_CONFIG,
    promotions: pinned.DEFAULT_PROMOTIONS,
  });

  const facts = pinned.DEFAULT_PRICING_CONFIG.companyFacts;
  const inputs = [facts, `${facts}\nGarantia de satisfação: voltamos em até 24 horas para corrigir sem custo.`];
  write('server/fixtures/tenant1/sanitizeCompanyFactsForPrompt.json', {
    commit: PINNED_COMMIT,
    cases: inputs.map((input) => ({ input, output: pinned.sanitizeCompanyFactsForPrompt(input) })),
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
