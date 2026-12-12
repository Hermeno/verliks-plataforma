import { useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Cloud,
  CloudOff,
  DollarSign,
  HandCoins,
  Pencil,
  Home,
  Plus,
  RotateCcw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { LeadQuoteRecord, PotentialHelperRecord } from '../types/pricing';
import type { HelperPayment } from '../utils/helperPayments';
import { helperTotals } from '../utils/helperPayments';
import { HelperPaymentsSection } from './HelperPaymentsSection';
import { CashFlowSection } from './CashFlowSection';
import { MonthReportSection } from './MonthReportSection';
import type { CashEntry } from '../utils/cashEntries';
import type { GoogleCalendarEvent } from '../utils/googleCalendarApi';
import {
  DayHouse,
  FinanceJob,
  agendaHousesForDay,
  buildDayHouses,
  dayTotals,
  financeJobIdForEvent,
  financeSummary,
  formatDollars,
  newManualFinanceJobId,
  paymentMethodLabel,
  pendingPayments,
  todayFinanceKey,
} from '../utils/financeJobs';
import { PaymentForm, PaymentFormValue } from './PaymentForm';
import { addDaysToDateKey } from '../utils/clientReminders';
import type { FinanceCloudState } from '../hooks/useFinanceJobs';

interface FinanceViewProps {
  jobs: FinanceJob[];
  onUpsertJob: (job: FinanceJob) => void;
  cloud: FinanceCloudState;
  calendarConnected: boolean;
  events: GoogleCalendarEvent[];
  history: LeadQuoteRecord[];
  userEmail: string | null;
  onOpenAgenda: () => void;
  helpers?: PotentialHelperRecord[];
  helperPayments?: HelperPayment[];
  onUpsertHelperPayment?: (p: HelperPayment) => void;
  cashEntries?: CashEntry[];
  onUpsertCashEntry?: (e: CashEntry) => void;
}

function dayLabel(dateKey: string, todayKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const text = new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('pt-BR', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const prefix =
    dateKey === todayKey ? 'Hoje, ' : dateKey === addDaysToDateKey(todayKey, -1) ? 'Ontem, ' : '';
  const full = prefix + text;
  return full.charAt(0).toUpperCase() + full.slice(1);
}

function shortDate(dateKey: string): string {
  const [, m, d] = dateKey.split('-');
  return `${d}/${m}`;
}

function parseAmount(text: string): number | null {
  const n = Number(String(text).replace(/[^0-9.,]/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

export function FinanceView({
  jobs,
  onUpsertJob,
  cloud,
  calendarConnected,
  events,
  history,
  userEmail,
  onOpenAgenda,
  helpers = [],
  helperPayments = [],
  onUpsertHelperPayment,
  cashEntries = [],
  onUpsertCashEntry,
}: FinanceViewProps) {
  const todayKey = todayFinanceKey();
  const [dateKey, setDateKey] = useState(todayKey);
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({});
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [showAdd, setShowAdd] = useState(false);
  const [addName, setAddName] = useState('');
  const [addCity, setAddCity] = useState('');
  const [addAmount, setAddAmount] = useState('');
  const [addError, setAddError] = useState('');
  /** Casa com o formulário de pagamento aberto (id do registro). */
  const [payingJobId, setPayingJobId] = useState<string | null>(null);

  const agenda = useMemo(
    () => agendaHousesForDay(events, history, jobs, dateKey),
    [events, history, jobs, dateKey]
  );
  const houses = useMemo(() => buildDayHouses(agenda, jobs, dateKey), [agenda, jobs, dateKey]);
  const summary = useMemo(() => financeSummary(jobs, todayKey), [jobs, todayKey]);
  const selectedDay = useMemo(() => dayTotals(jobs, dateKey), [jobs, dateKey]);
  const toReceive = useMemo(() => pendingPayments(jobs), [jobs]);

  const doneCount = houses.filter((h) => h.done).length;
  const expected = houses.reduce((sum, h) => sum + (h.amount ?? 0), 0);
  const missingValue = houses.filter((h) => !h.done && h.amount === null).length;
  const isToday = dateKey === todayKey;

  const draftValue = (h: DayHouse): string =>
    amountDrafts[h.key] ?? (h.amount !== null ? String(h.amount) : '');

  const markDone = (h: DayHouse) => {
    const amount = parseAmount(draftValue(h));
    if (amount === null) {
      setRowError((prev) => ({ ...prev, [h.key]: 'Digite o valor da casa antes de dar baixa.' }));
      return;
    }
    setRowError((prev) => ({ ...prev, [h.key]: '' }));
    const nowIso = new Date().toISOString();
    const base: FinanceJob = h.job ?? {
      id: financeJobIdForEvent(h.agenda!.eventId),
      dateKey,
      clientName: h.clientName,
      city: h.city,
      amount,
      status: 'pendente',
      source: 'agenda',
      calendarEventId: h.agenda!.eventId,
      leadId: h.agenda!.leadId,
      timeLabel: h.timeLabel,
      doneAt: null,
      doneByEmail: null,
      notes: '',
      paymentStatus: 'aguardando',
      paidAmount: null,
      tipAmount: 0,
      paymentMethod: null,
      paidDateKey: null,
      paidAt: null,
      isTest: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    onUpsertJob({
      ...base,
      amount,
      status: 'limpa',
      doneAt: nowIso,
      doneByEmail: userEmail ? userEmail.toLowerCase() : null,
    });
    setAmountDrafts((prev) => {
      const next = { ...prev };
      delete next[h.key];
      return next;
    });
  };

  const undoDone = (h: DayHouse) => {
    if (!h.job) return;
    if (h.job.paymentStatus === 'pago') {
      setRowError((prev) => ({ ...prev, [h.key]: 'Esta casa já tem pagamento. Tire o pagamento antes de desfazer a baixa.' }));
      return;
    }
    onUpsertJob({ ...h.job, status: 'pendente', doneAt: null, doneByEmail: null });
  };

  const savePayment = (job: FinanceJob, value: PaymentFormValue) => {
    onUpsertJob({
      ...job,
      paymentStatus: 'pago',
      paidAmount: value.paidAmount,
      tipAmount: value.tipAmount,
      paymentMethod: value.paymentMethod,
      paidDateKey: value.paidDateKey,
      paidAt: new Date().toISOString(),
    });
    setPayingJobId(null);
  };

  const removePayment = (job: FinanceJob) => {
    onUpsertJob({
      ...job,
      paymentStatus: 'aguardando',
      paidAmount: null,
      tipAmount: 0,
      paymentMethod: null,
      paidDateKey: null,
      paidAt: null,
    });
    setPayingJobId(null);
  };

  const paymentLine = (job: FinanceJob): string =>
    [
      `Pago ${formatDollars(job.paidAmount ?? 0)}${job.tipAmount > 0 ? ` + ${formatDollars(job.tipAmount)} de gorjeta` : ''}`,
      paymentMethodLabel(job.paymentMethod),
      job.paidDateKey && job.paidDateKey !== job.dateKey ? `entrou ${shortDate(job.paidDateKey)}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

  const removeManual = (h: DayHouse) => {
    if (!h.job || h.job.source !== 'manual') return;
    onUpsertJob({ ...h.job, status: 'removida' });
  };

  const addHouse = () => {
    const amount = parseAmount(addAmount);
    if (!addName.trim()) {
      setAddError('Digite o nome da cliente.');
      return;
    }
    if (amount === null) {
      setAddError('Digite o valor da casa.');
      return;
    }
    const nowIso = new Date().toISOString();
    onUpsertJob({
      id: newManualFinanceJobId(),
      dateKey,
      clientName: addName.trim(),
      city: addCity.trim(),
      amount,
      status: 'pendente',
      source: 'manual',
      calendarEventId: null,
      leadId: null,
      timeLabel: '',
      doneAt: null,
      doneByEmail: null,
      notes: '',
      paymentStatus: 'aguardando',
      paidAmount: null,
      tipAmount: 0,
      paymentMethod: null,
      paidDateKey: null,
      paidAt: null,
      isTest: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    setAddName('');
    setAddCity('');
    setAddAmount('');
    setAddError('');
    setShowAdd(false);
  };

  const dayTiles = [
    {
      label: isToday ? 'Casas de hoje' : 'Casas do dia',
      value: String(houses.length),
      hint: calendarConnected ? 'Na agenda + adicionadas' : 'Adicionadas à mão',
      icon: Home,
      tone: 'petroleo' as const,
    },
    {
      label: 'Já limpas',
      value: `${doneCount} de ${houses.length}`,
      hint: houses.length - doneCount > 0 ? `Faltam ${houses.length - doneCount}` : houses.length ? 'Dia completo' : '—',
      icon: CheckCircle2,
      tone: 'verde' as const,
    },
    {
      label: 'Valor das casas',
      value: formatDollars(expected),
      hint: missingValue ? `${missingValue} sem valor` : 'Total previsto do dia',
      icon: DollarSign,
      tone: 'indigo' as const,
    },
    {
      label: isToday ? 'Entrou hoje' : 'Entrou no dia',
      value: formatDollars(selectedDay.received),
      hint:
        selectedDay.tips > 0
          ? `Inclui ${formatDollars(selectedDay.tips)} de gorjeta`
          : selectedDay.payments
            ? `${selectedDay.payments} pagamento${selectedDay.payments > 1 ? 's' : ''}`
            : 'Nenhum pagamento ainda',
      icon: TrendingUp,
      tone: 'laranja' as const,
    },
  ];

  const toneClasses = {
    laranja: 'bg-orange-50 text-orange-600 ring-orange-100',
    verde: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
    petroleo: 'bg-[#EAF4F6] text-[#0B6273] ring-[#D3E8EC]',
    indigo: 'bg-indigo-50 text-indigo-600 ring-indigo-100',
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho do dia */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Financeiro do dia</p>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900">{dayLabel(dateKey, todayKey)}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDateKey(addDaysToDateKey(dateKey, -1))}
              className="h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              ‹ Dia anterior
            </button>
            {!isToday && (
              <button
                type="button"
                onClick={() => setDateKey(todayKey)}
                className="h-10 px-3 rounded-lg bg-[#0B6273] text-white text-sm font-semibold hover:bg-[#084E5C]"
              >
                Hoje
              </button>
            )}
            <input
              type="date"
              value={dateKey}
              max={todayKey}
              onChange={(e) => e.target.value && setDateKey(e.target.value)}
              aria-label="Escolher dia"
              className="h-10 px-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-700"
            />
          </div>
        </div>
        <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-500">
          {cloud === 'nuvem' ? (
            <>
              <Cloud className="w-3.5 h-3.5 text-emerald-600" /> Salvo na nuvem: aparece igual em todos os aparelhos.
            </>
          ) : cloud === 'conectando' ? (
            <>
              <Cloud className="w-3.5 h-3.5" /> Conectando à nuvem…
            </>
          ) : (
            <>
              <CloudOff className="w-3.5 h-3.5 text-amber-600" /> Salvo neste aparelho. Vai para a nuvem quando conectar.
            </>
          )}
        </p>
      </section>

      {/* Números do dia */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {dayTiles.map((t) => {
          const Icon = t.icon;
          return (
            <div
              key={t.label}
              data-tone={t.tone}
              className="platform-stat bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-start justify-between gap-3 min-w-0"
            >
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 truncate">{t.label}</p>
                <p className="mt-1 text-2xl sm:text-[28px] font-bold text-slate-900 tabular-nums leading-tight">{t.value}</p>
                <p className="mt-1 text-[11px] text-slate-500 truncate">{t.hint}</p>
              </div>
              <span className={`shrink-0 w-10 h-10 rounded-xl ring-1 flex items-center justify-center ${toneClasses[t.tone]}`}>
                <Icon className="w-5 h-5" />
              </span>
            </div>
          );
        })}
      </div>

      {/* Semana e mês */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        {[
          {
            label: 'Entrou na semana',
            sub: `De ${shortDate(summary.weekFrom)} até hoje (seg a dom)`,
            data: summary.week,
            helpersPaid: helperTotals(helperPayments, summary.weekFrom, todayKey).total,
          },
          {
            label: 'Entrou no mês',
            sub: `De ${shortDate(summary.monthFrom)} até hoje`,
            data: summary.month,
            helpersPaid: helperTotals(helperPayments, summary.monthFrom, todayKey).total,
          },
        ].map((p) => (
          <div
            key={p.label}
            className="bg-[#0C232B] text-white rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.08)]"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-white/70">{p.label}</p>
                <p className="mt-1 text-3xl font-bold tabular-nums">{formatDollars(p.data.received)}</p>
                <p className="mt-1 text-xs text-white/70">{p.sub}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-2xl font-bold tabular-nums">{p.data.houses}</p>
                <p className="text-xs text-white/70">{p.data.houses === 1 ? 'casa limpa' : 'casas limpas'}</p>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-white/15 grid grid-cols-2 gap-2 text-xs">
              <p>
                <span className="text-white/70">Serviço </span>
                <span className="font-semibold tabular-nums">{formatDollars(p.data.receivedService)}</span>
              </p>
              <p className="text-right">
                <span className="text-white/70">Gorjetas </span>
                <span className="font-semibold tabular-nums">{formatDollars(p.data.tips)}</span>
              </p>
            </div>
            {p.data.byMethod.length > 0 && (
              <p className="mt-2 text-xs text-white/70">
                {p.data.byMethod
                  .map((m) => `${paymentMethodLabel(m.method) || 'Sem forma'} ${formatDollars(m.amount)}`)
                  .join(' · ')}
              </p>
            )}
            {p.helpersPaid > 0 && (
              <p className="mt-2 text-xs">
                <span className="text-white/70">Pago a Helpers </span>
                <span className="font-semibold tabular-nums text-rose-300">−{formatDollars(p.helpersPaid)}</span>
              </p>
            )}
          </div>
        ))}
      </div>

      {/* Falta receber */}
      {toReceive.count > 0 && (
        <section className="bg-white border border-amber-200 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-amber-100">
            <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
              <HandCoins className="w-5 h-5 text-amber-600" /> Falta receber
            </h3>
            <p className="text-sm font-bold text-amber-800 tabular-nums">
              {toReceive.count} {toReceive.count === 1 ? 'casa' : 'casas'} · {formatDollars(toReceive.amount)}
            </p>
          </div>
          <ul className="divide-y divide-slate-100">
            {toReceive.jobs.map((j) => (
              <li key={j.id} className="px-4 sm:px-5 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 basis-full sm:basis-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 break-words">
                      {j.clientName}
                      {j.isTest && (
                        <span className="ml-2 align-middle text-[10px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800 rounded px-1.5 py-0.5">
                          Teste
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500">
                      Limpa em {shortDate(j.dateKey)}
                      {j.city ? ` · ${j.city}` : ''} · {formatDollars(j.amount)}
                    </p>
                  </div>
                  {payingJobId !== `r_${j.id}` && (
                    <button
                      type="button"
                      onClick={() => setPayingJobId(`r_${j.id}`)}
                      className="ml-auto h-10 px-4 rounded-lg bg-amber-500 text-white text-sm font-bold inline-flex items-center gap-1.5 hover:bg-amber-600"
                    >
                      <HandCoins className="w-4 h-4" /> Recebi
                    </button>
                  )}
                </div>
                {payingJobId === `r_${j.id}` && (
                  <PaymentForm
                    clientName={j.clientName}
                    houseAmount={j.amount}
                    todayKey={todayKey}
                    onSave={(v) => savePayment(j, v)}
                    onCancel={() => setPayingJobId(null)}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Lista de casas do dia */}
      <section className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-slate-100">
          <h3 className="text-base font-bold text-slate-900">Casas do dia</h3>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="h-10 px-3 rounded-lg border border-[#0B6273] text-[#0B6273] bg-white text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-[#EAF4F6]"
          >
            <Plus className="w-4 h-4" /> Adicionar casa
          </button>
        </div>

        {!calendarConnected && isToday && (
          <div className="mx-4 sm:mx-5 mt-3 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900 flex flex-wrap items-center justify-between gap-2">
            <span>A Agenda não está conectada: as casas de hoje não aparecem sozinhas.</span>
            <button type="button" onClick={onOpenAgenda} className="font-semibold underline">
              Abrir Agenda
            </button>
          </div>
        )}
        {calendarConnected && dateKey < todayKey && (
          <p className="mx-4 sm:mx-5 mt-3 text-xs text-slate-500">
            Dias passados mostram só as casas que já tiveram baixa ou foram adicionadas.
          </p>
        )}

        {showAdd && (
          <div className="mx-4 sm:mx-5 mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
            <p className="text-sm font-semibold text-slate-800">Casa que não está na agenda</p>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_120px_auto] gap-2">
              <input
                value={addName}
                onChange={(e) => setAddName(e.target.value)}
                placeholder="Nome da cliente"
                className="h-11 px-3 rounded-lg border border-slate-200 bg-white text-sm"
              />
              <input
                value={addCity}
                onChange={(e) => setAddCity(e.target.value)}
                placeholder="Cidade"
                className="h-11 px-3 rounded-lg border border-slate-200 bg-white text-sm"
              />
              <input
                value={addAmount}
                onChange={(e) => setAddAmount(e.target.value)}
                placeholder="Valor $"
                inputMode="decimal"
                className="h-11 px-3 rounded-lg border border-slate-200 bg-white text-sm"
              />
              <button
                type="button"
                onClick={addHouse}
                className="h-11 px-4 rounded-lg bg-[#0B6273] text-white text-sm font-semibold hover:bg-[#084E5C]"
              >
                Salvar
              </button>
            </div>
            {addError && <p className="text-xs font-medium text-rose-700">{addError}</p>}
          </div>
        )}

        {houses.length === 0 ? (
          <div className="px-4 sm:px-5 py-8 text-center text-sm text-slate-500">
            <CalendarDays className="w-8 h-8 mx-auto mb-2 text-slate-400" />
            Nenhuma casa neste dia.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 mt-1">
            {houses.map((h) => (
              <li key={h.key} className={`px-4 sm:px-5 py-3 ${h.done ? 'bg-emerald-50/60' : ''}`}>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 basis-full sm:basis-0 flex-1">
                    <p className="text-base font-semibold text-slate-900 break-words">
                      {h.clientName}
                      {h.isTest && (
                        <span className="ml-2 align-middle text-[10px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800 rounded px-1.5 py-0.5">
                          Teste
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500">
                      {[h.timeLabel, h.city, h.agenda ? 'da agenda' : 'adicionada à mão'].filter(Boolean).join(' · ')}
                    </p>
                  </div>

                  {h.done ? (
                    <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-700">
                        <CheckCircle2 className="w-5 h-5" />
                        Limpa · {formatDollars(h.amount ?? 0)}
                      </span>
                      {h.job && !h.paid && payingJobId !== h.job.id && (
                        <button
                          type="button"
                          onClick={() => setPayingJobId(h.job!.id)}
                          className="h-9 px-3 rounded-lg bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-amber-600"
                        >
                          <HandCoins className="w-4 h-4" /> Recebi
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => undoDone(h)}
                        title="Desfazer baixa"
                        className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 inline-flex items-center gap-1 hover:bg-slate-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Desfazer
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 ml-auto">
                      <label className="flex items-center h-11 rounded-lg border border-slate-200 bg-white px-2 text-sm">
                        <span className="text-slate-500 mr-1">$</span>
                        <input
                          value={draftValue(h)}
                          onChange={(e) => setAmountDrafts((prev) => ({ ...prev, [h.key]: e.target.value }))}
                          inputMode="decimal"
                          aria-label={`Valor da casa de ${h.clientName}`}
                          className="w-16 bg-transparent outline-none tabular-nums"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => markDone(h)}
                        className="h-11 px-4 rounded-lg bg-emerald-600 text-white text-sm font-bold inline-flex items-center gap-1.5 hover:bg-emerald-700"
                      >
                        <Sparkles className="w-4 h-4" /> Limpa
                      </button>
                      {h.job?.source === 'manual' && (
                        <button
                          type="button"
                          onClick={() => removeManual(h)}
                          className="h-11 px-2.5 rounded-lg text-xs font-medium text-slate-500 hover:text-rose-700"
                        >
                          Tirar
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {h.done && h.paid && h.job && payingJobId !== h.job.id && (
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 bg-emerald-100 rounded-md px-2 py-1">
                      <HandCoins className="w-3.5 h-3.5" /> {paymentLine(h.job)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPayingJobId(h.job!.id)}
                      className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Editar
                    </button>
                  </div>
                )}
                {h.done && !h.paid && h.job && payingJobId !== h.job.id && (
                  <p className="mt-1 text-xs font-medium text-amber-700">Falta receber o pagamento.</p>
                )}
                {h.job && payingJobId === h.job.id && (
                  <>
                    <PaymentForm
                      clientName={h.clientName}
                      houseAmount={h.amount ?? h.job.amount}
                      todayKey={todayKey}
                      initial={
                        h.paid
                          ? {
                              paidAmount: h.job.paidAmount ?? undefined,
                              tipAmount: h.job.tipAmount,
                              paymentMethod: h.job.paymentMethod ?? undefined,
                              paidDateKey: h.job.paidDateKey ?? undefined,
                            }
                          : undefined
                      }
                      onSave={(v) => savePayment(h.job!, v)}
                      onCancel={() => setPayingJobId(null)}
                    />
                    {h.paid && (
                      <button
                        type="button"
                        onClick={() => removePayment(h.job!)}
                        className="mt-2 text-xs font-medium text-rose-700 hover:underline"
                      >
                        Tirar pagamento (não recebi)
                      </button>
                    )}
                  </>
                )}
                {!h.done && h.amountHint && (
                  <p className="mt-1 text-[11px] text-slate-500">Valor sugerido ({h.amountHint}). Confira antes de dar baixa.</p>
                )}
                {rowError[h.key] && <p className="mt-1 text-xs font-medium text-rose-700">{rowError[h.key]}</p>}
              </li>
            ))}
          </ul>
        )}
        <p className="px-4 sm:px-5 py-3 text-[11px] text-slate-500 border-t border-slate-100">
          "Entrou" soma o dinheiro recebido (serviço + gorjeta) no dia em que entrou. Casa limpa sem pagamento fica em "Falta receber".
        </p>
      </section>

      {onUpsertHelperPayment && (
        <HelperPaymentsSection
          payments={helperPayments}
          onUpsert={onUpsertHelperPayment}
          helpers={helpers}
          dayHouses={houses.filter((h) => h.done && h.job).map((h) => ({ id: h.job!.id, name: h.clientName }))}
          dateKey={dateKey}
          todayKey={todayKey}
          weekFrom={summary.weekFrom}
          monthFrom={summary.monthFrom}
          userEmail={userEmail}
        />
      )}

      {onUpsertCashEntry && (
        <CashFlowSection
          jobs={jobs}
          helperPayments={helperPayments}
          entries={cashEntries}
          onUpsert={onUpsertCashEntry}
          dateKey={dateKey}
          todayKey={todayKey}
          weekFrom={summary.weekFrom}
          monthFrom={summary.monthFrom}
          userEmail={userEmail}
        />
      )}

      <MonthReportSection jobs={jobs} helperPayments={helperPayments} entries={cashEntries} todayKey={todayKey} />
    </div>
  );
}
