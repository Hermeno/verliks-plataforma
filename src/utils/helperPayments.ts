// Pagamento de Helper (etapa 3 do financeiro): quanto a Helper recebeu
// por um dia de trabalho, gorjeta repassada, forma e recibo pronto.
import { PAYMENT_METHODS, PaymentMethod, formatDollars, paymentMethodLabel } from './financeJobs';

export interface HelperPayment {
  id: string;
  /** Ajudante cadastrado (Negociação › Ajudantes), quando houver. */
  helperId: string | null;
  helperName: string;
  /** Dia do trabalho, YYYY-MM-DD. */
  workDateKey: string;
  /** Casas em que ela trabalhou (nomes, para o recibo). */
  houses: string[];
  /** Ids das casas no financeiro (para ligar com as casas do dia). */
  jobIds: string[];
  /** Valor pelo trabalho (sem gorjeta). */
  amount: number;
  /** Gorjeta repassada à Helper. */
  tipAmount: number;
  paymentMethod: PaymentMethod;
  /** Dia em que o dinheiro saiu, YYYY-MM-DD. */
  paidDateKey: string;
  notes: string;
  /** Número do recibo, ex. R-20261210-01. */
  receiptNumber: string;
  status: 'pago' | 'removido';
  isTest: boolean;
  createdByEmail: string | null;
  createdAt: string;
  updatedAt: string;
}

export const HELPER_PAYMENTS_STORAGE_KEY = 'dcp_pagamentos_helper_v1';
const MAX = 100000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const METHOD_IDS = new Set(PAYMENT_METHODS.map((m) => m.id));

function str(val: unknown, max: number): string {
  return typeof val === 'string' ? val.slice(0, max) : '';
}

function money(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n * 100) / 100, MAX) : 0;
}

function strList(val: unknown, maxItems: number, maxLen: number): string[] {
  return Array.isArray(val)
    ? val.filter((v): v is string => typeof v === 'string').slice(0, maxItems).map((v) => v.slice(0, maxLen))
    : [];
}

export function sanitizeHelperPayment(raw: unknown): HelperPayment | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id, 128);
  const workDateKey = str(r.workDateKey, 10);
  const helperName = str(r.helperName, 200).trim();
  if (!id || !DATE_RE.test(workDateKey) || !helperName) return null;
  const paidDateKey = str(r.paidDateKey, 10);
  const nowIso = new Date().toISOString();
  return {
    id,
    helperId: str(r.helperId, 128) || null,
    helperName,
    workDateKey,
    houses: strList(r.houses, 20, 200),
    jobIds: strList(r.jobIds, 20, 128),
    amount: money(r.amount),
    tipAmount: money(r.tipAmount),
    paymentMethod:
      typeof r.paymentMethod === 'string' && METHOD_IDS.has(r.paymentMethod as PaymentMethod)
        ? (r.paymentMethod as PaymentMethod)
        : 'outro',
    paidDateKey: DATE_RE.test(paidDateKey) ? paidDateKey : workDateKey,
    notes: str(r.notes, 1000),
    receiptNumber: str(r.receiptNumber, 40),
    status: r.status === 'removido' ? 'removido' : 'pago',
    isTest: r.isTest === true,
    createdByEmail: str(r.createdByEmail, 160) || null,
    createdAt: str(r.createdAt, 64) || nowIso,
    updatedAt: str(r.updatedAt, 64) || nowIso,
  };
}

export function newHelperPaymentId(): string {
  return `hp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Próximo número de recibo do dia: R-AAAAMMDD-01, -02... */
export function nextReceiptNumber(payments: HelperPayment[], paidDateKey: string): string {
  const prefix = `R-${paidDateKey.replace(/-/g, '')}-`;
  let max = 0;
  for (const p of payments) {
    if (!p.receiptNumber.startsWith(prefix)) continue;
    const n = Number(p.receiptNumber.slice(prefix.length));
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(2, '0')}`;
}

export interface HelperTotals {
  count: number;
  amount: number;
  tips: number;
  total: number;
}

export function helperTotals(payments: HelperPayment[], from: string, to: string): HelperTotals {
  let count = 0;
  let amount = 0;
  let tips = 0;
  for (const p of payments) {
    if (p.status !== 'pago' || p.paidDateKey < from || p.paidDateKey > to) continue;
    count += 1;
    amount += p.amount;
    tips += p.tipAmount;
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  return { count, amount: r(amount), tips: r(tips), total: r(amount + tips) };
}

function longDatePt(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('pt-BR', {
    timeZone: 'UTC',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function longDateEn(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/** Texto do recibo para copiar e colar (WhatsApp, SMS, e-mail). businessName: nome da empresa (settings/profile). */
export function receiptText(p: HelperPayment, businessName: string): string {
  const lines = [
    `${businessName} — Recibo / Receipt ${p.receiptNumber}`,
    `Helper: ${p.helperName}`,
    `Trabalho / Work date: ${longDatePt(p.workDateKey)} (${longDateEn(p.workDateKey)})`,
    p.houses.length ? `Casas / Houses: ${p.houses.join(', ')}` : '',
    `Valor / Amount: ${formatDollars(p.amount)}`,
    `Gorjeta / Tip: ${formatDollars(p.tipAmount)}`,
    `Total pago / Total paid: ${formatDollars(p.amount + p.tipAmount)}`,
    `Forma / Method: ${paymentMethodLabel(p.paymentMethod)}`,
    `Pago em / Paid on: ${longDatePt(p.paidDateKey)}`,
    p.notes ? `Obs: ${p.notes}` : '',
    p.isTest ? 'TESTE — não é pagamento real' : '',
  ];
  return lines.filter(Boolean).join('\n');
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Página do recibo para imprimir ou salvar em PDF. */
export function receiptHtml(p: HelperPayment, businessName: string): string {
  const row = (pt: string, en: string, value: string, strong = false) =>
    `<tr><th>${esc(pt)}<span>${esc(en)}</span></th><td${strong ? ' class="total"' : ''}>${esc(value)}</td></tr>`;
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Recibo ${esc(p.receiptNumber)}</title>
<style>
  *{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;padding:32px;background:#fff}
  .r{max-width:560px;margin:0 auto;border:1px solid #ccc;border-radius:12px;padding:28px}
  h1{margin:0;font-size:22px} .sub{color:#555;font-size:13px;margin-top:4px}
  .num{float:right;text-align:right;font-size:13px;color:#555} .num b{display:block;font-size:16px;color:#111}
  table{width:100%;border-collapse:collapse;margin-top:20px} th,td{padding:9px 0;border-bottom:1px solid #eee;text-align:left;font-size:14px;vertical-align:top}
  th{font-weight:600;width:48%} th span{display:block;font-weight:400;color:#777;font-size:11px}
  td{text-align:right} td.total{font-size:20px;font-weight:700}
  .sign{margin-top:42px;display:flex;gap:24px} .sign div{flex:1;border-top:1px solid #999;padding-top:6px;font-size:12px;color:#555;text-align:center}
  .test{margin-top:16px;padding:8px;border:2px dashed #c00;color:#c00;font-weight:700;text-align:center}
  @media print{body{padding:0}.r{border:none}}
</style></head><body><div class="r">
<div class="num">Recibo / Receipt<b>${esc(p.receiptNumber)}</b></div>
<h1>${esc(businessName)}</h1><div class="sub">Recibo de pagamento de Helper / Helper payment receipt</div>
<table>
${row('Helper', 'Helper', p.helperName)}
${row('Dia do trabalho', 'Work date', `${longDatePt(p.workDateKey)} (${longDateEn(p.workDateKey)})`)}
${p.houses.length ? row('Casas', 'Houses', p.houses.join(', ')) : ''}
${row('Valor pelo trabalho', 'Amount', formatDollars(p.amount))}
${row('Gorjeta', 'Tip', formatDollars(p.tipAmount))}
${row('Total pago', 'Total paid', formatDollars(p.amount + p.tipAmount), true)}
${row('Forma de pagamento', 'Payment method', paymentMethodLabel(p.paymentMethod))}
${row('Pago em', 'Paid on', `${longDatePt(p.paidDateKey)} (${longDateEn(p.paidDateKey)})`)}
${p.notes ? row('Observação', 'Notes', p.notes) : ''}
</table>
<div class="sign"><div>${esc(businessName)}</div><div>${esc(p.helperName)}</div></div>
${p.isTest ? '<div class="test">TESTE — não é pagamento real</div>' : ''}
</div></body></html>`;
}
