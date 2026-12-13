// Etapa 4 do financeiro: lançamentos avulsos de dinheiro (despesas e
// entradas extras) e o resumo "entrou, saiu, sobrou" num só lugar.
import { FinanceJob, PAYMENT_METHODS, PaymentMethod, formatDollars, paymentMethodLabel } from './financeJobs';
import type { HelperPayment } from './helperPayments';

export type CashKind = 'saida' | 'entrada';

export const EXPENSE_CATEGORIES = [
  { id: 'produtos', label: 'Produtos de limpeza' },
  { id: 'gasolina', label: 'Gasolina' },
  { id: 'equipamento', label: 'Equipamento' },
  { id: 'anuncios', label: 'Anúncios' },
  { id: 'comida', label: 'Comida' },
  { id: 'estacionamento', label: 'Pedágio / estacionamento' },
  { id: 'outro', label: 'Outro' },
] as const;

export const INCOME_CATEGORIES = [
  { id: 'servico_extra', label: 'Serviço extra' },
  { id: 'outro', label: 'Outro' },
] as const;

export type CashCategory =
  | (typeof EXPENSE_CATEGORIES)[number]['id']
  | (typeof INCOME_CATEGORIES)[number]['id'];

const CATEGORY_IDS = new Set<string>([
  ...EXPENSE_CATEGORIES.map((c) => c.id),
  ...INCOME_CATEGORIES.map((c) => c.id),
]);

export function cashCategoryLabel(id: string): string {
  return (
    EXPENSE_CATEGORIES.find((c) => c.id === id)?.label ??
    INCOME_CATEGORIES.find((c) => c.id === id)?.label ??
    'Outro'
  );
}

export interface CashEntry {
  id: string;
  kind: CashKind;
  /** Dia em que o dinheiro entrou ou saiu, YYYY-MM-DD. */
  dateKey: string;
  description: string;
  category: CashCategory;
  amount: number;
  paymentMethod: PaymentMethod | null;
  notes: string;
  status: 'ativo' | 'removido';
  isTest: boolean;
  createdByEmail: string | null;
  createdAt: string;
  updatedAt: string;
}

export const CASH_ENTRIES_STORAGE_KEY = 'dcp_lancamentos_v1';
const MAX = 100000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const METHOD_IDS = new Set(PAYMENT_METHODS.map((m) => m.id));

function str(val: unknown, max: number): string {
  return typeof val === 'string' ? val.slice(0, max) : '';
}

export function sanitizeCashEntry(raw: unknown): CashEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id, 128);
  const dateKey = str(r.dateKey, 10);
  const description = str(r.description, 200).trim();
  const amount = Number(r.amount);
  if (!id || !DATE_RE.test(dateKey) || !description || !Number.isFinite(amount) || amount < 0) return null;
  const nowIso = new Date().toISOString();
  return {
    id,
    kind: r.kind === 'entrada' ? 'entrada' : 'saida',
    dateKey,
    description,
    category: (typeof r.category === 'string' && CATEGORY_IDS.has(r.category) ? r.category : 'outro') as CashCategory,
    amount: Math.min(Math.round(amount * 100) / 100, MAX),
    paymentMethod:
      typeof r.paymentMethod === 'string' && METHOD_IDS.has(r.paymentMethod as PaymentMethod)
        ? (r.paymentMethod as PaymentMethod)
        : null,
    notes: str(r.notes, 1000),
    status: r.status === 'removido' ? 'removido' : 'ativo',
    isTest: r.isTest === true,
    createdByEmail: str(r.createdByEmail, 160) || null,
    createdAt: str(r.createdAt, 64) || nowIso,
    updatedAt: str(r.updatedAt, 64) || nowIso,
  };
}

export function newCashEntryId(): string {
  return `cx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// ---------------------------------------------------------------------------
// Movimentos: tudo que entrou e saiu, de qualquer origem.

export type MovementSource = 'casa' | 'helper' | 'lancamento';

export interface Movement {
  key: string;
  dateKey: string;
  /** Positivo = entrou; negativo = saiu. */
  amount: number;
  title: string;
  detail: string;
  source: MovementSource;
  isTest: boolean;
  /** Lançamento avulso (pode ser tirado aqui). */
  entry: CashEntry | null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function buildMovements(
  jobs: FinanceJob[],
  helperPayments: HelperPayment[],
  entries: CashEntry[],
  from: string,
  to: string
): Movement[] {
  const out: Movement[] = [];
  const inRange = (d: string | null) => Boolean(d) && (d as string) >= from && (d as string) <= to;
  for (const j of jobs) {
    const payDay = j.paidDateKey ?? j.dateKey;
    if (j.status === 'removida' || j.paymentStatus !== 'pago' || !inRange(payDay)) continue;
    const service = j.paidAmount ?? 0;
    const tip = j.tipAmount ?? 0;
    out.push({
      key: `j_${j.id}`,
      dateKey: payDay,
      amount: r2(service + tip),
      title: j.clientName,
      detail: [
        tip > 0 ? `${formatDollars(service)} + ${formatDollars(tip)} de gorjeta` : '',
        paymentMethodLabel(j.paymentMethod),
      ]
        .filter(Boolean)
        .join(' · '),
      source: 'casa',
      isTest: j.isTest,
      entry: null,
    });
  }
  for (const p of helperPayments) {
    if (p.status !== 'pago' || !inRange(p.paidDateKey)) continue;
    out.push({
      key: `h_${p.id}`,
      dateKey: p.paidDateKey,
      amount: -r2(p.amount + p.tipAmount),
      title: p.helperName,
      detail: [
        p.tipAmount > 0 ? `${formatDollars(p.amount)} + ${formatDollars(p.tipAmount)} de gorjeta` : '',
        paymentMethodLabel(p.paymentMethod),
        p.receiptNumber,
      ]
        .filter(Boolean)
        .join(' · '),
      source: 'helper',
      isTest: p.isTest,
      entry: null,
    });
  }
  for (const e of entries) {
    if (e.status !== 'ativo' || !inRange(e.dateKey)) continue;
    out.push({
      key: `c_${e.id}`,
      dateKey: e.dateKey,
      amount: e.kind === 'entrada' ? e.amount : -e.amount,
      title: e.description,
      detail: [cashCategoryLabel(e.category), e.paymentMethod ? paymentMethodLabel(e.paymentMethod) : '']
        .filter(Boolean)
        .join(' · '),
      source: 'lancamento',
      isTest: e.isTest,
      entry: e,
    });
  }
  return out.sort((a, b) => b.dateKey.localeCompare(a.dateKey) || a.amount - b.amount);
}

export interface CashSummary {
  inHouses: number;
  inExtra: number;
  totalIn: number;
  outHelpers: number;
  outExpenses: number;
  totalOut: number;
  balance: number;
  /** Despesas por categoria, maior primeiro. */
  byCategory: { category: string; label: string; amount: number }[];
}

export function cashSummary(movements: Movement[]): CashSummary {
  let inHouses = 0;
  let inExtra = 0;
  let outHelpers = 0;
  let outExpenses = 0;
  const cat = new Map<string, number>();
  for (const m of movements) {
    if (m.source === 'casa') inHouses += m.amount;
    else if (m.source === 'helper') outHelpers += -m.amount;
    else if (m.amount >= 0) inExtra += m.amount;
    else {
      outExpenses += -m.amount;
      const c = m.entry?.category ?? 'outro';
      cat.set(c, (cat.get(c) ?? 0) + -m.amount);
    }
  }
  const totalIn = r2(inHouses + inExtra);
  const totalOut = r2(outHelpers + outExpenses);
  return {
    inHouses: r2(inHouses),
    inExtra: r2(inExtra),
    totalIn,
    outHelpers: r2(outHelpers),
    outExpenses: r2(outExpenses),
    totalOut,
    balance: r2(totalIn - totalOut),
    byCategory: [...cat.entries()]
      .map(([category, amount]) => ({ category, label: cashCategoryLabel(category), amount: r2(amount) }))
      .sort((a, b) => b.amount - a.amount),
  };
}

/** Texto simples do resumo (para copiar e guardar ou mandar ao contador). */
export function summaryText(label: string, s: CashSummary, movements: Movement[], businessName: string): string {
  const lines = [
    `${businessName} — ${label}`,
    `Entrou: ${formatDollars(s.totalIn)} (casas ${formatDollars(s.inHouses)}${s.inExtra ? `, extra ${formatDollars(s.inExtra)}` : ''})`,
    `Saiu: ${formatDollars(s.totalOut)} (Helpers ${formatDollars(s.outHelpers)}, despesas ${formatDollars(s.outExpenses)})`,
    `Sobrou: ${formatDollars(s.balance)}`,
    '',
    ...movements.map((m) => {
      const [, mm, dd] = m.dateKey.split('-');
      const sign = m.amount >= 0 ? '+' : '−';
      const src = m.source === 'casa' ? 'Casa' : m.source === 'helper' ? 'Helper' : '';
      const info = [src, m.detail].filter(Boolean).join(' · ');
      return `${dd}/${mm}  ${sign}${formatDollars(Math.abs(m.amount))}  ${m.title}${info ? ` (${info})` : ''}${m.isTest ? ' [TESTE]' : ''}`;
    }),
  ];
  return lines.join('\n');
}
