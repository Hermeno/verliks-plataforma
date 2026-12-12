// Financeiro das casas: casas do dia, baixa de casa limpa (etapa 1) e
// pagamento recebido por casa com forma e gorjeta (etapa 2). "Entrou"
// soma só dinheiro recebido. Ajudantes e despesas vêm nas próximas etapas.
import type { LeadQuoteRecord } from '../types/pricing';
import type { GoogleCalendarEvent } from './googleCalendarApi';
import { addDaysToDateKey, clientDateKey, describeCalendarService } from './clientReminders';
import { wsKey } from './workspace';

export type FinanceJobStatus = 'pendente' | 'limpa' | 'removida';
export type FinanceJobSource = 'agenda' | 'manual';
export type PaymentStatus = 'aguardando' | 'pago';
export type PaymentMethod = 'dinheiro' | 'zelle' | 'venmo' | 'cashapp' | 'cartao' | 'cheque' | 'outro';

export const PAYMENT_METHODS: Array<{ id: PaymentMethod; label: string }> = [
  { id: 'zelle', label: 'Zelle' },
  { id: 'dinheiro', label: 'Dinheiro' },
  { id: 'venmo', label: 'Venmo' },
  { id: 'cashapp', label: 'Cash App' },
  { id: 'cartao', label: 'Cartão' },
  { id: 'cheque', label: 'Cheque' },
  { id: 'outro', label: 'Outro' },
];

export function paymentMethodLabel(id: PaymentMethod | null): string {
  return PAYMENT_METHODS.find((m) => m.id === id)?.label ?? '';
}

export interface FinanceJob {
  id: string;
  /** Dia do serviço, YYYY-MM-DD no fuso de Connecticut. */
  dateKey: string;
  clientName: string;
  city: string;
  /** Valor da casa em dólares (o que a cliente paga pelo serviço). */
  amount: number;
  status: FinanceJobStatus;
  source: FinanceJobSource;
  calendarEventId: string | null;
  leadId: string | null;
  /** Hora de início (texto, ex. "9:00"), só para mostrar. */
  timeLabel: string;
  doneAt: string | null;
  doneByEmail: string | null;
  notes: string;
  /** Pagamento da cliente (etapa 2). */
  paymentStatus: PaymentStatus;
  /** Valor recebido pelo serviço (sem a gorjeta). */
  paidAmount: number | null;
  /** Gorjeta recebida junto. */
  tipAmount: number;
  paymentMethod: PaymentMethod | null;
  /** Dia em que o dinheiro entrou, YYYY-MM-DD. */
  paidDateKey: string | null;
  paidAt: string | null;
  /** Casa de teste (não é cliente de verdade). */
  isTest: boolean;
  createdAt: string;
  updatedAt: string;
}

export const FINANCE_JOBS_STORAGE_KEY = 'dcp_financeiro_casas_v1';
const MAX_AMOUNT = 100000;

function str(val: unknown, max: number): string {
  return typeof val === 'string' ? val.slice(0, max) : '';
}

function money(val: unknown): number | null {
  const n = Number(val);
  if (val === null || val === undefined || val === '' || !Number.isFinite(n) || n < 0) return null;
  return Math.min(Math.round(n * 100) / 100, MAX_AMOUNT);
}

const METHOD_IDS = new Set(['dinheiro', 'zelle', 'venmo', 'cashapp', 'cartao', 'cheque', 'outro']);

export function sanitizeFinanceJob(raw: unknown): FinanceJob | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id, 128);
  const dateKey = str(r.dateKey, 10);
  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const amountNum = Number(r.amount);
  const amount =
    Number.isFinite(amountNum) && amountNum >= 0 ? Math.min(Math.round(amountNum * 100) / 100, MAX_AMOUNT) : 0;
  const status: FinanceJobStatus =
    r.status === 'limpa' || r.status === 'removida' ? r.status : 'pendente';
  const nowIso = new Date().toISOString();
  const paid = r.paymentStatus === 'pago';
  const paidDateKey = str(r.paidDateKey, 10);
  return {
    id,
    dateKey,
    clientName: str(r.clientName, 200),
    city: str(r.city, 120),
    amount,
    status,
    source: r.source === 'manual' ? 'manual' : 'agenda',
    calendarEventId: str(r.calendarEventId, 256) || null,
    leadId: str(r.leadId, 128) || null,
    timeLabel: str(r.timeLabel, 20),
    doneAt: str(r.doneAt, 64) || null,
    doneByEmail: str(r.doneByEmail, 160) || null,
    notes: str(r.notes, 1000),
    paymentStatus: paid ? 'pago' : 'aguardando',
    paidAmount: paid ? money(r.paidAmount) ?? amount : null,
    tipAmount: paid ? money(r.tipAmount) ?? 0 : 0,
    paymentMethod: paid && typeof r.paymentMethod === 'string' && METHOD_IDS.has(r.paymentMethod)
      ? (r.paymentMethod as PaymentMethod)
      : null,
    paidDateKey: paid && /^\d{4}-\d{2}-\d{2}$/.test(paidDateKey) ? paidDateKey : paid ? dateKey : null,
    paidAt: paid ? str(r.paidAt, 64) || null : null,
    isTest: r.isTest === true,
    createdAt: str(r.createdAt, 64) || nowIso,
    updatedAt: str(r.updatedAt, 64) || nowIso,
  };
}

export function loadFinanceJobs(): FinanceJob[] {
  try {
    const raw = localStorage.getItem(wsKey(FINANCE_JOBS_STORAGE_KEY));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizeFinanceJob).filter((j): j is FinanceJob => j !== null);
  } catch {
    return [];
  }
}

export function saveFinanceJobs(jobs: FinanceJob[]): void {
  try {
    localStorage.setItem(wsKey(FINANCE_JOBS_STORAGE_KEY), JSON.stringify(jobs));
  } catch {
    // Sem espaço: os dados continuam na tela e na nuvem.
  }
}

/** Junta a lista local com a da nuvem: fica a versão alterada por último. */
export function mergeFinanceJobs(local: FinanceJob[], remote: FinanceJob[]): FinanceJob[] {
  const byId = new Map<string, FinanceJob>();
  for (const j of local) byId.set(j.id, j);
  for (const j of remote) {
    const cur = byId.get(j.id);
    if (!cur || j.updatedAt >= cur.updatedAt) byId.set(j.id, j);
  }
  return [...byId.values()];
}

export function financeJobIdForEvent(eventId: string): string {
  return `fj_${eventId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export function newManualFinanceJobId(): string {
  return `fj_m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// ---------------------------------------------------------------------------
// Valor sugerido de uma casa da agenda

function parseMoney(text: string): number | null {
  const m = /\$\s*(\d{1,6}(?:[.,]\d{1,2})?)/.exec(text);
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Lê "Valor combinado: $190" / "Valor 1ª limpeza: $190" / "Valor recorrente: $130/visita" da descrição. */
export function readEventPrices(description: string): { initial: number | null; recurring: number | null } {
  let initial: number | null = null;
  let recurring: number | null = null;
  for (const line of description.split(/\r?\n/)) {
    const low = line.toLowerCase();
    if (!low.includes('valor') && !low.includes('price')) continue;
    const value = parseMoney(line);
    if (value === null) continue;
    if (low.includes('recorrente') || low.includes('recurring')) {
      if (recurring === null) recurring = value;
    } else if (initial === null) {
      initial = value;
    }
  }
  return { initial, recurring };
}

export interface AgendaHouse {
  eventId: string;
  dateKey: string;
  clientName: string;
  city: string;
  timeLabel: string;
  leadId: string | null;
  /** Valor sugerido (null = sem valor na agenda nem no lead). */
  suggestedAmount: number | null;
  /** De onde veio o valor sugerido, para a Dani conferir. */
  amountHint: string;
}

function cityFromSummary(summary: string): string {
  const m = /\(([^)]+)\)/.exec(summary || '');
  return m ? m[1].trim() : '';
}

/**
 * Casas de limpeza na agenda de um dia (ignora folgas, marcadores e
 * compromissos que não parecem limpeza).
 */
export function agendaHousesForDay(
  events: GoogleCalendarEvent[],
  history: LeadQuoteRecord[],
  jobs: FinanceJob[],
  dateKey: string
): AgendaHouse[] {
  const houses: AgendaHouse[] = [];
  for (const event of events) {
    const info = describeCalendarService(event, history);
    if (!info || info.dateKey !== dateKey || !info.isCleaning) continue;
    const lead = info.matchedLeadId ? history.find((h) => h.id === info.matchedLeadId) ?? null : null;
    const prices = readEventPrices(event.description || '');
    // Já limpou essa cliente antes? Então vale o preço recorrente.
    const nameKey = info.clientName.trim().toLowerCase();
    const cleanedBefore = jobs.some(
      (j) =>
        j.status === 'limpa' &&
        j.dateKey < dateKey &&
        ((lead && j.leadId === lead.id) || (nameKey && j.clientName.trim().toLowerCase() === nameKey))
    );
    let suggestedAmount: number | null = null;
    let amountHint = '';
    const recurring = prices.recurring ?? lead?.finalPriceRecurring ?? null;
    const initial = prices.initial ?? (lead ? lead.finalPricePrimary : null);
    if (cleanedBefore && recurring) {
      suggestedAmount = recurring;
      amountHint = 'preço recorrente';
    } else if (initial) {
      suggestedAmount = initial;
      amountHint = prices.initial !== null ? 'valor da agenda' : 'valor do orçamento';
    } else if (recurring) {
      suggestedAmount = recurring;
      amountHint = 'preço recorrente';
    }
    houses.push({
      eventId: event.id,
      dateKey,
      clientName: info.clientName || event.summary || 'Cliente',
      city: info.leadCity || cityFromSummary(event.summary || ''),
      timeLabel: info.timeLabelPt,
      leadId: lead?.id ?? null,
      suggestedAmount,
      amountHint,
    });
  }
  return houses;
}

// ---------------------------------------------------------------------------
// Casas do dia (agenda + casas adicionadas à mão) e totais

export interface DayHouse {
  key: string;
  /** Registro salvo (null = casa da agenda ainda sem baixa). */
  job: FinanceJob | null;
  agenda: AgendaHouse | null;
  clientName: string;
  city: string;
  timeLabel: string;
  amount: number | null;
  amountHint: string;
  done: boolean;
  paid: boolean;
  isTest: boolean;
}

export function buildDayHouses(
  agenda: AgendaHouse[],
  jobs: FinanceJob[],
  dateKey: string
): DayHouse[] {
  const list: DayHouse[] = [];
  const usedJobIds = new Set<string>();
  for (const a of agenda) {
    const job = jobs.find((j) => j.calendarEventId === a.eventId) ?? null;
    if (job) usedJobIds.add(job.id);
    if (job?.status === 'removida') continue;
    list.push({
      key: `a_${a.eventId}`,
      job,
      agenda: a,
      clientName: job?.clientName || a.clientName,
      city: job?.city || a.city,
      timeLabel: a.timeLabel,
      amount: job ? job.amount : a.suggestedAmount,
      amountHint: job ? '' : a.amountHint,
      done: job?.status === 'limpa',
      paid: job?.paymentStatus === 'pago',
      isTest: job?.isTest ?? false,
    });
  }
  for (const j of jobs) {
    if (usedJobIds.has(j.id) || j.dateKey !== dateKey || j.status === 'removida') continue;
    list.push({
      key: j.id,
      job: j,
      agenda: null,
      clientName: j.clientName,
      city: j.city,
      timeLabel: j.timeLabel,
      amount: j.amount,
      amountHint: '',
      done: j.status === 'limpa',
      paid: j.paymentStatus === 'pago',
      isTest: j.isTest,
    });
  }
  return list.sort((a, b) => Number(a.done) - Number(b.done) || a.timeLabel.localeCompare(b.timeLabel));
}

/** Segunda-feira da semana do dia (semana de segunda a domingo). */
export function weekStartKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay(); // 0 = domingo
  return addDaysToDateKey(dateKey, -((weekday + 6) % 7));
}

export interface PeriodTotals {
  /** Casas limpas no período (pelo dia do serviço). */
  houses: number;
  /** Valor das casas limpas no período. */
  cleanedValue: number;
  /** Dinheiro que entrou no período (serviço + gorjeta, pelo dia do pagamento). */
  received: number;
  /** Só a parte do serviço. */
  receivedService: number;
  /** Só as gorjetas. */
  tips: number;
  /** Quantos pagamentos entraram. */
  payments: number;
  /** Entrou por forma de pagamento. */
  byMethod: Array<{ method: PaymentMethod | null; amount: number }>;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function totalsFor(jobs: FinanceJob[], from: string, to: string): PeriodTotals {
  let houses = 0;
  let cleanedValue = 0;
  let receivedService = 0;
  let tips = 0;
  let payments = 0;
  const methods = new Map<PaymentMethod | null, number>();
  for (const j of jobs) {
    if (j.status === 'removida') continue;
    if (j.status === 'limpa' && j.dateKey >= from && j.dateKey <= to) {
      houses += 1;
      cleanedValue += j.amount;
    }
    const payDay = j.paidDateKey ?? j.dateKey;
    if (j.paymentStatus === 'pago' && payDay >= from && payDay <= to) {
      const service = j.paidAmount ?? 0;
      payments += 1;
      receivedService += service;
      tips += j.tipAmount;
      methods.set(j.paymentMethod, (methods.get(j.paymentMethod) ?? 0) + service + j.tipAmount);
    }
  }
  return {
    houses,
    cleanedValue: round2(cleanedValue),
    received: round2(receivedService + tips),
    receivedService: round2(receivedService),
    tips: round2(tips),
    payments,
    byMethod: [...methods.entries()]
      .map(([method, amount]) => ({ method, amount: round2(amount) }))
      .sort((a, b) => b.amount - a.amount),
  };
}

/** Casas limpas que ainda não foram pagas (qualquer dia). */
export function pendingPayments(jobs: FinanceJob[]): { count: number; amount: number; jobs: FinanceJob[] } {
  const list = jobs
    .filter((j) => j.status === 'limpa' && j.paymentStatus !== 'pago')
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  return { count: list.length, amount: round2(list.reduce((s, j) => s + j.amount, 0)), jobs: list };
}

export interface FinanceSummary {
  todayKey: string;
  day: PeriodTotals;
  week: PeriodTotals;
  month: PeriodTotals;
  weekFrom: string;
  monthFrom: string;
}

export function financeSummary(jobs: FinanceJob[], todayKey: string): FinanceSummary {
  const weekFrom = weekStartKey(todayKey);
  const monthFrom = `${todayKey.slice(0, 7)}-01`;
  return {
    todayKey,
    day: totalsFor(jobs, todayKey, todayKey),
    week: totalsFor(jobs, weekFrom, todayKey),
    month: totalsFor(jobs, monthFrom, todayKey),
    weekFrom,
    monthFrom,
  };
}

/** Totais de um dia qualquer (para a tela do dia escolhido). */
export function dayTotals(jobs: FinanceJob[], dateKey: string): PeriodTotals {
  return totalsFor(jobs, dateKey, dateKey);
}

export function todayFinanceKey(now: Date = new Date()): string {
  return clientDateKey(now);
}

export function formatDollars(value: number): string {
  return value.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}
