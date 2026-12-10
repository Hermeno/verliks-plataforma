// Gera src/tema-escuro.css (tema escuro opcional). Só aparência.
// Uso: node scripts/gerar-tema-escuro.mjs
// Lê as cores padrão do Tailwind e cria regras que só valem quando a
// página tem a classe "tema-escuro" no <html>. Nada de lógica do app muda.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const theme = fs.readFileSync(path.join(root, 'node_modules/tailwindcss/theme.css'), 'utf8');
const color = (name) => {
  const m = theme.match(new RegExp(`--color-${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`cor não achada: ${name}`);
  return m[1].trim();
};

const CARD = '#121c2d';
const families = ['red','orange','amber','yellow','lime','green','emerald','teal','cyan','sky','blue','indigo','violet','purple','fuchsia','pink','rose'];
const esc = (s) => s.replace(/([:\/\[\]#.%])/g, '\\$1');
const S = '.tema-escuro';
const out = [];

out.push(`/* ARQUIVO GERADO por scripts/gerar-tema-escuro.mjs — não editar à mão.
 * Tema escuro opcional (botão sol/lua na barra de cima). Só aparência:
 * vale apenas quando <html> tem a classe "tema-escuro".
 */`);

// 1) Cores das famílias: fundos claros viram tons escuros; textos escuros
//    viram tons claros (contraste bom no fundo escuro).
const vars = [];
for (const f of families) {
  const c500 = color(`${f}-500`);
  vars.push(`  --color-${f}-50: color-mix(in oklab, ${c500} 14%, ${CARD});`);
  vars.push(`  --color-${f}-100: color-mix(in oklab, ${c500} 22%, ${CARD});`);
  vars.push(`  --color-${f}-200: color-mix(in oklab, ${c500} 42%, ${CARD});`);
  vars.push(`  --color-${f}-300: color-mix(in oklab, ${c500} 62%, ${CARD});`);
  vars.push(`  --color-${f}-700: ${color(`${f}-300`)};`);
  vars.push(`  --color-${f}-800: ${color(`${f}-200`)};`);
  vars.push(`  --color-${f}-900: ${color(`${f}-100`)};`);
  vars.push(`  --color-${f}-950: ${color(`${f}-50`)};`);
}
out.push(`${S} {\n  color-scheme: dark;\n${vars.join('\n')}\n}`);

// 2) Botões cheios (fundo 600/700/800 com letra branca) mantêm a cor forte.
const btn = [];
for (const f of families) {
  for (const n of ['700','800','900']) {
    btn.push(`${S} .${esc(`bg-${f}-${n}`)}, ${S} .${esc(`hover:bg-${f}-${n}`)}:hover { background-color: ${color(`${f}-${n}`)}; }`);
  }
  // Textos 600 e 300 ficam mais claros/legíveis no escuro.
  btn.push(`${S} .${esc(`text-${f}-600`)}, ${S} .${esc(`hover:text-${f}-600`)}:hover { color: ${color(`${f}-400`)}; }`);
  btn.push(`${S} .${esc(`text-${f}-300`)} { color: ${color(`${f}-300`)}; }`);
}
out.push(btn.join('\n'));

// 3) Cinzas (slate) e branco: regra a regra, para não estragar o menu lateral
//    e os botões escuros que já existem.
const rules = {
  // fundos
  'bg-white': 'background-color: var(--te-card)',
  'bg-white/90': 'background-color: rgb(14 22 36 / 0.9)',
  'bg-white/95': 'background-color: rgb(14 22 36 / 0.95)',
  'bg-white/70': 'background-color: rgb(18 28 45 / 0.7)',
  'bg-slate-50': 'background-color: var(--te-inset)',
  'bg-slate-50/40': 'background-color: rgb(13 21 35 / 0.6)',
  'bg-slate-50/50': 'background-color: rgb(13 21 35 / 0.6)',
  'bg-slate-50/60': 'background-color: rgb(13 21 35 / 0.7)',
  'bg-slate-50/70': 'background-color: rgb(13 21 35 / 0.8)',
  'bg-slate-100': 'background-color: var(--te-raise)',
  'bg-slate-100/90': 'background-color: var(--te-inset)',
  'bg-slate-200': 'background-color: var(--te-raise-2)',
  'bg-slate-300': 'background-color: #34455f',
  'bg-slate-800': 'background-color: #334155',
  'bg-slate-900': 'background-color: #3b4a63',
  'bg-[#F3F6F7]': 'background-color: var(--te-page)',
  'bg-[#EAF4F6]': 'background-color: rgb(43 179 203 / 0.2)',
  'bg-[#E7F3F5]': 'background-color: rgb(11 98 115 / 0.22)',
  'bg-[#DDF0F3]': 'background-color: rgb(11 98 115 / 0.3)',
  'bg-[#F5FAFB]': 'background-color: rgb(11 98 115 / 0.12)',
  'bg-[#F0F7F9]': 'background-color: rgb(11 98 115 / 0.15)',
  // textos
  'text-slate-900': 'color: #f1f5f9',
  'text-slate-800': 'color: #e2e8f0',
  'text-slate-700': 'color: #cbd5e1',
  'text-slate-600': 'color: #b3c0d1',
  'text-slate-500': 'color: #97a6ba',
  'text-slate-400': 'color: #7d8ca2',
  'text-[#0B6273]': 'color: #5cc8dc',
  'text-[#128C4A]': 'color: #4ade80',
  'text-[#7c3aed]': 'color: #c4b5fd',
  'text-[#1877F2]': 'color: #6aa8ff',
  // bordas
  'border-slate-100': 'border-color: var(--te-line-soft)',
  'border-slate-200': 'border-color: var(--te-line)',
  'border-slate-200/70': 'border-color: var(--te-line)',
  'border-slate-200/80': 'border-color: var(--te-line)',
  'border-slate-200/90': 'border-color: var(--te-line)',
  'border-slate-300': 'border-color: var(--te-line-strong)',
  'border-slate-400': 'border-color: #475a78',
  'border-[#0B6273]': 'border-color: #1b9ab0',
  'divide-slate-100': '--te-divide: var(--te-line-soft)',
  'divide-slate-200': '--te-divide: var(--te-line)',
  'ring-white': '--tw-ring-color: var(--te-card)',
};
const hover = {
  'hover:bg-white': 'background-color: var(--te-raise)',
  'hover:bg-slate-50': 'background-color: var(--te-raise)',
  'hover:bg-slate-50/40': 'background-color: var(--te-raise)',
  'hover:bg-slate-50/70': 'background-color: var(--te-raise)',
  'hover:bg-slate-100': 'background-color: var(--te-raise-2)',
  'hover:bg-slate-200': 'background-color: #2b3b56',
  'hover:bg-[#EAF4F6]': 'background-color: rgb(11 98 115 / 0.3)',
  'hover:bg-[#EAF4F6]/50': 'background-color: rgb(11 98 115 / 0.2)',
  'hover:text-slate-900': 'color: #ffffff',
  'hover:text-slate-800': 'color: #f1f5f9',
  'hover:text-slate-700': 'color: #e2e8f0',
  'hover:text-[#0B6273]': 'color: #7fd6e6',
  'hover:border-slate-300': 'border-color: var(--te-line-strong)',
  'hover:border-slate-400': 'border-color: #4b5f7e',
  'hover:border-[#0B6273]': 'border-color: #2bb3cb',
};
const other = {
  'focus:bg-white': [':focus', 'background-color: var(--te-card)'],
  'active:bg-slate-100': [':active', 'background-color: var(--te-raise-2)'],
  'disabled:bg-slate-100': [':disabled', 'background-color: var(--te-raise)'],
  'disabled:bg-slate-200': [':disabled', 'background-color: var(--te-raise-2)'],
  'disabled:bg-slate-300': [':disabled', 'background-color: #34455f'],
  'disabled:text-slate-400': [':disabled', 'color: #6b7a90'],
  'disabled:text-slate-500': [':disabled', 'color: #7d8ca2'],
  'disabled:border-slate-300': [':disabled', 'border-color: var(--te-line-strong)'],
  'placeholder:text-slate-400': ['::placeholder', 'color: #6b7a90'],
};
const lines = [];
for (const [k, v] of Object.entries(rules)) {
  if (k.startsWith('divide-')) {
    lines.push(`${S} .${esc(k)} > :not(:last-child) { border-color: ${v.split(': ')[1]}; }`);
  } else lines.push(`${S} .${esc(k)} { ${v}; }`);
}
for (const [k, v] of Object.entries(hover)) lines.push(`${S} .${esc(k)}:hover { ${v}; }`);
for (const [k, [pseudo, v]] of Object.entries(other)) lines.push(`${S} .${esc(k)}${pseudo} { ${v}; }`);
// Estados de passar o mouse / foco com cores das famílias: repetidos aqui
// porque as regras acima (sem camada) venceriam as do Tailwind.
for (const f of families) {
  for (const n of ['50','100','200']) lines.push(`${S} .${esc(`hover:bg-${f}-${n}`)}:hover { background-color: var(--color-${f}-${n}); }`);
  for (const n of ['700','800','900']) lines.push(`${S} .${esc(`hover:text-${f}-${n}`)}:hover { color: var(--color-${f}-${n}); }`);
  for (const n of ['200','300','400']) lines.push(`${S} .${esc(`hover:border-${f}-${n}`)}:hover { border-color: var(--color-${f}-${n}); }`);
}
lines.push(`${S} .${esc('hover:text-white')}:hover { color: #ffffff; }`);
lines.push(`${S} .${esc('hover:bg-[#25D366]/10')}:hover { background-color: rgb(37 211 102 / 0.14); }`);
for (const a of ['', '/40', '/50', '/60']) lines.push(`${S} .${esc(`hover:border-[#0B6273]${a}`)}:hover { border-color: #2bb3cb; }`);
lines.push(`${S} .${esc('focus:border-[#0B6273]')}:focus { border-color: #2bb3cb; }`);
out.push(lines.join('\n'));

fs.writeFileSync(path.join(root, 'src/tema-escuro.css'), out.join('\n\n') + '\n');
console.log('ok: src/tema-escuro.css');
