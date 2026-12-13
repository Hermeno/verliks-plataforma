// Relatório de fechamento do mês (financeiro): junta casas, Helpers e
// lançamentos num resumo para guardar, imprimir ou mandar ao contador.
// Só lê os dados que já existem; não grava nada.
import { FinanceJob, formatDollars, paymentMethodLabel } from './financeJobs';
import { HelperPayment } from './helperPayments';
import { PLATFORM_NAME } from '../../shared/brand';
import { CashEntry, cashCategoryLabel } from './cashEntries';

const r2 = (n: number) => Math.round(n * 100) / 100;

const MONTHS_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

/** "2026-12" a partir de "2026-12-10". */
export function monthKeyOf(dateKey: string): string {
  return dateKey.slice(0, 7);
}

export function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function monthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  return `${MONTHS_PT[m - 1]} de ${y}`;
}

export function monthRange(monthKey: string): { from: string; to: string } {
  const [y, m] = monthKey.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${monthKey}-01`, to: `${monthKey}-${String(last).padStart(2, '0')}` };
}

function ddmm(dateKey: string): string {
  const [, m, d] = dateKey.split('-');
  return `${d}/${m}`;
}

function ddmmyyyy(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  return `${d}/${m}/${y}`;
}

export type ReportLineType = 'casa' | 'helper' | 'despesa' | 'entrada';

/** Uma linha de dinheiro do mês (vira uma linha do CSV). */
export interface ReportLine {
  dateKey: string;
  type: ReportLineType;
  category: string;
  description: string;
  method: string;
  /** Valor sem gorjeta. */
  base: number;
  tip: number;
  /** Positivo = entrou; negativo = saiu (base + gorjeta). */
  total: number;
  reference: string;
  isTest: boolean;
}

export interface ReportHouse {
  dateKey: string;
  clientName: string;
  city: string;
  amount: number;
  paid: boolean;
  paidAmount: number;
  tip: number;
  method: string;
  paidDateKey: string | null;
  isTest: boolean;
}

export interface MonthReport {
  monthKey: string;
  label: string;
  from: string;
  to: string;
  includeTests: boolean;
  /** Itens de teste que ficaram de fora (quando includeTests = false). */
  testsLeftOut: number;
  // Entrou
  inServices: number;
  inTips: number;
  inHouses: number;
  inExtra: number;
  totalIn: number;
  // Saiu
  outHelpersWork: number;
  outHelpersTips: number;
  outHelpers: number;
  outExpenses: number;
  expensesByCategory: { label: string; amount: number }[];
  totalOut: number;
  balance: number;
  // Helpers
  byHelper: { name: string; days: number; amount: number; tip: number; total: number }[];
  // Casas limpas no mês (pelo dia do serviço)
  houses: ReportHouse[];
  housesDone: number;
  housesUnpaid: number;
  housesUnpaidAmount: number;
  lines: ReportLine[];
}

export function buildMonthReport(
  monthKey: string,
  jobs: FinanceJob[],
  helperPayments: HelperPayment[],
  entries: CashEntry[],
  includeTests: boolean
): MonthReport {
  const { from, to } = monthRange(monthKey);
  const inMonth = (d: string | null | undefined) => Boolean(d) && (d as string) >= from && (d as string) <= to;
  let testsLeftOut = 0;
  const keep = (isTest: boolean) => {
    if (isTest && !includeTests) {
      testsLeftOut += 1;
      return false;
    }
    return true;
  };

  const lines: ReportLine[] = [];
  let inServices = 0;
  let inTips = 0;
  let inExtra = 0;
  let outHelpersWork = 0;
  let outHelpersTips = 0;
  let outExpenses = 0;
  const cats = new Map<string, number>();
  const helpers = new Map<string, { name: string; days: Set<string>; amount: number; tip: number }>();

  // Dinheiro das casas: conta no dia em que entrou (igual a "Entradas e saídas").
  for (const j of jobs) {
    if (j.status === 'removida' || j.paymentStatus !== 'pago') continue;
    const payDay = j.paidDateKey ?? j.dateKey;
    if (!inMonth(payDay) || !keep(j.isTest)) continue;
    const service = j.paidAmount ?? 0;
    const tip = j.tipAmount ?? 0;
    inServices += service;
    inTips += tip;
    lines.push({
      dateKey: payDay,
      type: 'casa',
      category: 'Limpeza',
      description: [j.clientName, j.city].filter(Boolean).join(' — '),
      method: j.paymentMethod ? paymentMethodLabel(j.paymentMethod) : '',
      base: r2(service),
      tip: r2(tip),
      total: r2(service + tip),
      reference: j.dateKey !== payDay ? `Serviço em ${ddmm(j.dateKey)}` : '',
      isTest: j.isTest,
    });
  }

  for (const p of helperPayments) {
    if (p.status !== 'pago' || !inMonth(p.paidDateKey) || !keep(p.isTest)) continue;
    outHelpersWork += p.amount;
    outHelpersTips += p.tipAmount;
    const key = p.helperName.trim().toLowerCase();
    const h = helpers.get(key) ?? { name: p.helperName.trim(), days: new Set<string>(), amount: 0, tip: 0 };
    h.days.add(p.workDateKey);
    h.amount += p.amount;
    h.tip += p.tipAmount;
    helpers.set(key, h);
    lines.push({
      dateKey: p.paidDateKey,
      type: 'helper',
      category: 'Pagamento de Helper',
      description: p.helperName,
      method: paymentMethodLabel(p.paymentMethod),
      base: r2(p.amount),
      tip: r2(p.tipAmount),
      total: -r2(p.amount + p.tipAmount),
      reference: p.receiptNumber,
      isTest: p.isTest,
    });
  }

  for (const e of entries) {
    if (e.status !== 'ativo' || !inMonth(e.dateKey) || !keep(e.isTest)) continue;
    const label = cashCategoryLabel(e.category);
    if (e.kind === 'entrada') inExtra += e.amount;
    else {
      outExpenses += e.amount;
      cats.set(label, (cats.get(label) ?? 0) + e.amount);
    }
    lines.push({
      dateKey: e.dateKey,
      type: e.kind === 'entrada' ? 'entrada' : 'despesa',
      category: label,
      description: e.description,
      method: e.paymentMethod ? paymentMethodLabel(e.paymentMethod) : '',
      base: r2(e.amount),
      tip: 0,
      total: e.kind === 'entrada' ? r2(e.amount) : -r2(e.amount),
      reference: '',
      isTest: e.isTest,
    });
  }

  // Casas limpas no mês, pelo dia do serviço (para conferir quem pagou).
  const houses: ReportHouse[] = [];
  for (const j of jobs) {
    if (j.status === 'removida' || !inMonth(j.dateKey)) continue;
    if (j.status !== 'limpa' && j.paymentStatus !== 'pago') continue;
    if (j.isTest && !includeTests) continue; // já contado acima quando pago
    const paid = j.paymentStatus === 'pago';
    houses.push({
      dateKey: j.dateKey,
      clientName: j.clientName,
      city: j.city,
      amount: r2(j.amount),
      paid,
      paidAmount: r2(paid ? j.paidAmount ?? 0 : 0),
      tip: r2(paid ? j.tipAmount ?? 0 : 0),
      method: paid && j.paymentMethod ? paymentMethodLabel(j.paymentMethod) : '',
      paidDateKey: paid ? j.paidDateKey ?? j.dateKey : null,
      isTest: j.isTest,
    });
  }
  houses.sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.clientName.localeCompare(b.clientName));
  const unpaid = houses.filter((h) => !h.paid);

  lines.sort((a, b) => a.dateKey.localeCompare(b.dateKey) || b.total - a.total);

  const inHouses = r2(inServices + inTips);
  const totalIn = r2(inHouses + inExtra);
  const outHelpers = r2(outHelpersWork + outHelpersTips);
  const totalOut = r2(outHelpers + outExpenses);

  return {
    monthKey,
    label: monthLabel(monthKey),
    from,
    to,
    includeTests,
    testsLeftOut,
    inServices: r2(inServices),
    inTips: r2(inTips),
    inHouses,
    inExtra: r2(inExtra),
    totalIn,
    outHelpersWork: r2(outHelpersWork),
    outHelpersTips: r2(outHelpersTips),
    outHelpers,
    outExpenses: r2(outExpenses),
    expensesByCategory: [...cats.entries()]
      .map(([label, amount]) => ({ label, amount: r2(amount) }))
      .sort((a, b) => b.amount - a.amount),
    totalOut,
    balance: r2(totalIn - totalOut),
    byHelper: [...helpers.values()]
      .map((h) => ({ name: h.name, days: h.days.size, amount: r2(h.amount), tip: r2(h.tip), total: r2(h.amount + h.tip) }))
      .sort((a, b) => b.total - a.total),
    houses,
    housesDone: houses.length,
    housesUnpaid: unpaid.length,
    housesUnpaidAmount: r2(unpaid.reduce((s, h) => s + h.amount, 0)),
    lines,
  };
}

const money = (n: number) => formatDollars(n);
const signed = (n: number) => `${n < 0 ? '−' : ''}${formatDollars(Math.abs(n))}`;

/** Texto simples para copiar (WhatsApp, e-mail, bloco de notas). */
export function monthReportText(r: MonthReport, businessName: string): string {
  const out: string[] = [
    `${businessName} — Fechamento de ${r.label}`,
    '',
    `ENTROU: ${money(r.totalIn)}`,
    `  Serviços das casas: ${money(r.inServices)}`,
    `  Gorjetas recebidas: ${money(r.inTips)}`,
  ];
  if (r.inExtra) out.push(`  Entradas extras: ${money(r.inExtra)}`);
  out.push(
    '',
    `SAIU: ${money(r.totalOut)}`,
    `  Helpers (trabalho): ${money(r.outHelpersWork)}`,
    `  Helpers (gorjeta repassada): ${money(r.outHelpersTips)}`,
    ...r.expensesByCategory.map((c) => `  ${c.label}: ${money(c.amount)}`)
  );
  out.push('', `SOBROU: ${signed(r.balance)}`, '');
  out.push(`Casas limpas no mês: ${r.housesDone}${r.housesUnpaid ? ` (${r.housesUnpaid} sem pagamento, ${money(r.housesUnpaidAmount)})` : ''}`);
  if (r.byHelper.length) {
    out.push('', 'PAGO ÀS HELPERS');
    for (const h of r.byHelper) {
      out.push(`  ${h.name}: ${money(h.total)} (${h.days} ${h.days === 1 ? 'dia' : 'dias'}${h.tip ? `, gorjeta ${money(h.tip)}` : ''})`);
    }
  }
  if (r.houses.length) {
    out.push('', 'CASAS');
    for (const h of r.houses) {
      const pay = h.paid
        ? `${money(h.paidAmount)}${h.tip ? ` + ${money(h.tip)} gorjeta` : ''}${h.method ? ` · ${h.method}` : ''}`
        : 'FALTA RECEBER';
      out.push(`  ${ddmm(h.dateKey)}  ${h.clientName}${h.city ? ` (${h.city})` : ''} — ${pay}${h.isTest ? ' [TESTE]' : ''}`);
    }
  }
  if (r.includeTests && r.lines.some((l) => l.isTest)) out.push('', 'ATENÇÃO: inclui dados de TESTE.');
  return out.join('\n');
}

const TYPE_LABEL: Record<ReportLineType, string> = {
  casa: 'Entrada - casa',
  entrada: 'Entrada extra',
  helper: 'Saída - Helper',
  despesa: 'Saída - despesa',
};

function csvCell(v: string | number): string {
  let s = typeof v === 'number' ? v.toFixed(2) : v;
  // Evita que o Excel trate texto como fórmula.
  if (/^[=+\-@\t\r]/.test(s) && typeof v !== 'number') s = `'${s}`;
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV (uma linha por dinheiro que entrou ou saiu), para o contador. */
export function monthReportCsv(r: MonthReport): string {
  const header = [
    'Data', 'Tipo', 'Categoria', 'Descricao', 'Forma de pagamento',
    'Valor sem gorjeta', 'Gorjeta', 'Entrou', 'Saiu', 'Referencia', 'Teste',
  ];
  const rows = r.lines.map((l) => [
    ddmmyyyy(l.dateKey),
    TYPE_LABEL[l.type],
    l.category,
    l.description,
    l.method,
    l.base,
    l.tip,
    l.total > 0 ? l.total : 0,
    l.total < 0 ? -l.total : 0,
    l.reference,
    l.isTest ? 'sim' : '',
  ]);
  rows.push(['', '', '', `TOTAL ${r.label}`, '', '', '', r.totalIn, r.totalOut, `Sobrou ${r.balance.toFixed(2)}`, '']);
  // BOM para o Excel abrir os acentos certos.
  return '﻿' + [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function monthReportFileName(r: MonthReport, ext: string): string {
  return `${PLATFORM_NAME.toLowerCase()}-fechamento-${r.monthKey}.${ext}`;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Página para imprimir ou salvar em PDF. */
export function monthReportHtml(r: MonthReport, businessName: string): string {
  const row = (label: string, value: string, cls = '') => `<tr class="${cls}"><th>${esc(label)}</th><td>${esc(value)}</td></tr>`;
  const housesRows = r.houses
    .map(
      (h) => `<tr><td>${esc(ddmm(h.dateKey))}</td><td>${esc(h.clientName)}${h.isTest ? ' <i>(teste)</i>' : ''}</td><td>${esc(h.city)}</td>
<td class="n">${h.paid ? esc(money(h.paidAmount)) : '—'}</td><td class="n">${h.tip ? esc(money(h.tip)) : '—'}</td>
<td>${h.paid ? esc(`${h.method}${h.paidDateKey ? ` · ${ddmm(h.paidDateKey)}` : ''}`) : '<b class="due">Falta receber</b>'}</td></tr>`
    )
    .join('');
  const helperRows = r.byHelper
    .map(
      (h) => `<tr><td>${esc(h.name)}</td><td class="n">${h.days}</td><td class="n">${esc(money(h.amount))}</td><td class="n">${esc(money(h.tip))}</td><td class="n"><b>${esc(money(h.total))}</b></td></tr>`
    )
    .join('');
  const lineRows = r.lines
    .map(
      (l) => `<tr><td>${esc(ddmm(l.dateKey))}</td><td>${esc(TYPE_LABEL[l.type])}</td><td>${esc(l.description)}${l.isTest ? ' <i>(teste)</i>' : ''}</td>
<td>${esc(l.category)}</td><td>${esc(l.method)}</td><td class="n ${l.total < 0 ? 'out' : 'in'}">${esc(signed(l.total))}</td></tr>`
    )
    .join('');
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Fechamento ${esc(r.label)} — ${esc(PLATFORM_NAME)}</title>
<style>
  *{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;padding:28px;background:#fff;font-size:13px}
  .w{max-width:780px;margin:0 auto} h1{margin:0;font-size:22px} .sub{color:#555;margin-top:4px}
  h2{font-size:15px;margin:22px 0 6px;padding-bottom:4px;border-bottom:2px solid #0B6273;color:#0B6273}
  .cards{display:flex;gap:10px;margin-top:16px} .card{flex:1;border:1px solid #ccc;border-radius:10px;padding:10px}
  .card p{margin:0;font-size:11px;text-transform:uppercase;color:#555;font-weight:700} .card b{display:block;font-size:22px;margin-top:4px}
  .in{color:#047857} .out{color:#be123c}
  table{width:100%;border-collapse:collapse} th,td{padding:5px 4px;border-bottom:1px solid #eee;text-align:left;vertical-align:top}
  table.kv th{font-weight:400;width:70%} table.kv td{text-align:right} tr.t th,tr.t td{font-weight:700;border-top:1px solid #999}
  thead th{font-size:11px;color:#555;text-transform:uppercase} .n{text-align:right;white-space:nowrap}
  .due{color:#be123c} .note{color:#666;font-size:11px;margin-top:18px} .test{margin-top:12px;padding:6px;border:2px dashed #c00;color:#c00;font-weight:700;text-align:center}
  @media print{body{padding:0} h2{break-after:avoid} tr{break-inside:avoid}}
</style></head><body><div class="w">
<h1>${esc(businessName)}</h1><div class="sub">Fechamento do mês — ${esc(r.label)} (${esc(ddmmyyyy(r.from))} a ${esc(ddmmyyyy(r.to))})</div>
${r.includeTests && r.lines.some((l) => l.isTest) ? '<div class="test">ATENÇÃO: inclui dados de TESTE</div>' : ''}
<div class="cards">
<div class="card"><p>Entrou</p><b class="in">${esc(money(r.totalIn))}</b></div>
<div class="card"><p>Saiu</p><b class="out">${esc(money(r.totalOut))}</b></div>
<div class="card"><p>Sobrou</p><b class="${r.balance < 0 ? 'out' : ''}">${esc(signed(r.balance))}</b></div>
</div>
<h2>Entrou</h2><table class="kv">
${row('Serviços das casas', money(r.inServices))}
${row('Gorjetas recebidas', money(r.inTips))}
${r.inExtra ? row('Entradas extras', money(r.inExtra)) : ''}
${row('Total que entrou', money(r.totalIn), 't')}
</table>
<h2>Saiu</h2><table class="kv">
${row('Helpers — trabalho', money(r.outHelpersWork))}
${row('Helpers — gorjeta repassada', money(r.outHelpersTips))}
${r.expensesByCategory.map((c) => row(c.label, money(c.amount))).join('')}
${row('Total que saiu', money(r.totalOut), 't')}
</table>
${
  r.byHelper.length
    ? `<h2>Pago às Helpers</h2><table><thead><tr><th>Helper</th><th class="n">Dias</th><th class="n">Trabalho</th><th class="n">Gorjeta</th><th class="n">Total</th></tr></thead><tbody>${helperRows}</tbody></table>`
    : ''
}
<h2>Casas limpas no mês (${r.housesDone}${r.housesUnpaid ? `, ${r.housesUnpaid} sem pagamento` : ''})</h2>
${
  r.houses.length
    ? `<table><thead><tr><th>Dia</th><th>Cliente</th><th>Cidade</th><th class="n">Pago</th><th class="n">Gorjeta</th><th>Forma · dia</th></tr></thead><tbody>${housesRows}</tbody></table>`
    : '<p>Nenhuma casa com baixa neste mês.</p>'
}
${
  r.lines.length
    ? `<h2>Tudo que entrou e saiu</h2><table><thead><tr><th>Dia</th><th>Tipo</th><th>Descrição</th><th>Categoria</th><th>Forma</th><th class="n">Valor</th></tr></thead><tbody>${lineRows}</tbody></table>`
    : ''
}
<p class="note">Entrou e saiu contam pelo dia em que o dinheiro entrou ou saiu. A lista de casas usa o dia da limpeza. Gerado pelo app em ${esc(new Date().toLocaleDateString('pt-BR'))}. Não substitui o contador.</p>
</div></body></html>`;
}
