// Empacota o código da calculadora que monta a 1ª mensagem do lead novo para o
// servidor (que roda `node server.ts` e não lê os arquivos de src/ direto).
// Rodar: npm run build:first-quote   (o arquivo gerado vai junto no git)
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] || path.join(root, 'server/generated/firstQuote.js');

const redirect = {
  name: 'server-shims',
  setup(b) {
    b.onResolve({ filter: /promotionsClient$/ }, () => ({ path: path.join(root, 'server/firstQuote/promotionsShim.ts') }));
    b.onResolve({ filter: /^firebase\// }, () => ({ path: path.join(root, 'server/firstQuote/firebaseStub.ts') }));
    b.onResolve({ filter: /(^|\/)(apiClient|firebaseClient|calendarTokenStore)$/ }, (args) => ({
      path: path.join(root, 'server/firstQuote/firebaseStub.ts'),
      pluginData: args.path,
    }));
  },
};

await build({
  entryPoints: [path.join(root, 'server/firstQuote/entry.ts')],
  outfile: out,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  legalComments: 'none',
  plugins: [redirect],
  banner: { js: '// GERADO por scripts/build-first-quote.mjs. NÃO EDITAR À MÃO.\n// @ts-nocheck' },
  logLevel: 'warning',
});
console.log('ok', path.relative(root, out));
