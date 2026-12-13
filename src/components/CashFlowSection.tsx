import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Check, Copy, Minus, Plus, Scale } from 'lucide-react';
import { FinanceJob, PAYMENT_METHODS, PaymentMethod, formatDollars } from '../utils/financeJobs';
import type { HelperPayment } from '../utils/helperPayments';
import { activeSenderNames } from '../utils/workspace';
import {
  CashCategory,
  CashEntry,
  CashKind,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  buildMovements,
  cashSummary,
  newCashEntryId,
  summaryText,
} from '../utils/cashEntries';

type Period = 'dia' | 'semana' | 'mes';

interface Props {
  jobs: FinanceJob[];
  helperPayments: HelperPayment[];
  entries: CashEntry[];
  onUpsert: (e: CashEntry) => void;
  dateKey: string;
  todayKey: string;
  weekFrom: string;
  monthFrom: string;
  userEmail: string | null;
}

function shortDate(dateKey: string): string {
  const [, m, d] = dateKey.split('-');
  return `${d}/${m}`;
}

function parseMoney(text: string): number | null {
  const clean = String(text).replace(/[^0-9.,]/g, '').replace(',', '.');
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

const SOURCE_LABEL = { casa: 'Casa', helper: 'Helper', lancamento: 'Lançamento' } as const;

export function CashFlowSection({
  jobs,
  helperPayments,
  entries,
  onUpsert,
  dateKey,
  todayKey,
  weekFrom,
  monthFrom,
  userEmail,
}: Props) {
  const [period, setPeriod] = useState<Period>('mes');
  const [formKind, setFormKind] = useState<CashKind | null>(null);
  const [desc, setDesc] = useState('');
  const [category, setCategory] = useState<CashCategory>('produtos');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [day, setDay] = useState(todayKey);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const range = useMemo(() => {
    if (period === 'dia') return { from: dateKey, to: dateKey, label: `Dia ${shortDate(dateKey)}` };
    if (period === 'semana') return { from: weekFrom, to: todayKey, label: `Semana (${shortDate(weekFrom)} até hoje)` };
    return { from: monthFrom, to: todayKey, label: `Mês (${shortDate(monthFrom)} até hoje)` };
  }, [period, dateKey, todayKey, weekFrom, monthFrom]);

  const movements = useMemo(
    () => buildMovements(jobs, helperPayments, entries, range.from, range.to),
    [jobs, helperPayments, entries, range]
  );
  const s = useMemo(() => cashSummary(movements), [movements]);

  const openForm = (kind: CashKind) => {
    setFormKind((cur) => (cur === kind ? null : kind));
    setDesc('');
    setCategory(kind === 'saida' ? 'produtos' : 'servico_extra');
    setAmount('');
    setMethod(null);
    setDay(todayKey);
    setError('');
  };

  const save = () => {
    if (!formKind) return;
    const value = parseMoney(amount);
    const description = desc.trim();
    if (!description) return setError('Escreva o que foi (ex.: produtos, gasolina).');
    if (value === null || value <= 0) return setError('Digite o valor.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return setError('Escolha o dia.');
    const nowIso = new Date().toISOString();
    onUpsert({
      id: newCashEntryId(),
      kind: formKind,
      dateKey: day,
      description: description.slice(0, 200),
      category,
      amount: value,
      paymentMethod: method,
      notes: '',
      status: 'ativo',
      isTest: false,
      createdByEmail: userEmail ? userEmail.toLowerCase() : null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    setFormKind(null);
  };

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(summaryText(range.label, s, movements, activeSenderNames().businessName));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const categories = formKind === 'entrada' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <section className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-slate-100">
        <div>
          <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
            <Scale className="w-5 h-5 text-[#0B6273]" /> Entradas e saídas
          </h3>
          <p className="text-xs text-slate-500">Todo dinheiro que entrou e saiu, num só lugar.</p>
        </div>
        <div className="flex rounded-lg border border-slate-200 overflow-hidden" role="group" aria-label="Período">
          {(
            [
              ['dia', 'Dia'],
              ['semana', 'Semana'],
              ['mes', 'Mês'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={period === id}
              onClick={() => setPeriod(id)}
              className={`h-10 px-3 text-sm font-semibold ${
                period === id ? 'bg-[#0B6273] text-white' : 'bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="px-4 sm:px-5 pt-3">
        <p className="text-xs font-medium text-slate-500">{range.label}</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">Entrou</p>
            <p className="mt-1 text-xl sm:text-2xl font-bold tabular-nums text-emerald-700">{formatDollars(s.totalIn)}</p>
          </div>
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-800">Saiu</p>
            <p className="mt-1 text-xl sm:text-2xl font-bold tabular-nums text-rose-700">{formatDollars(s.totalOut)}</p>
          </div>
          <div className="rounded-xl bg-sky-50 border border-sky-200 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-800">Sobrou</p>
            <p
              className={`mt-1 text-xl sm:text-2xl font-bold tabular-nums ${
                s.balance < 0 ? 'text-rose-700' : 'text-sky-800'
              }`}
            >
              {s.balance < 0 ? '−' : ''}
              {formatDollars(Math.abs(s.balance))}
            </p>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
          <span className="whitespace-nowrap">Casas {formatDollars(s.inHouses)}</span>
          {s.inExtra > 0 && <span className="whitespace-nowrap">Extra {formatDollars(s.inExtra)}</span>}
          <span className="whitespace-nowrap">Helpers −{formatDollars(s.outHelpers)}</span>
          <span className="whitespace-nowrap">Despesas −{formatDollars(s.outExpenses)}</span>
        </p>
        {s.byCategory.length > 0 && (
          <p className="mt-0.5 text-xs text-slate-500">
            Despesas: {s.byCategory.map((c) => `${c.label} ${formatDollars(c.amount)}`).join(' · ')}
          </p>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openForm('saida')}
            className="h-10 px-3 rounded-lg bg-rose-600 text-white text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-rose-700"
          >
            <Minus className="w-4 h-4" /> Lançar despesa
          </button>
          <button
            type="button"
            onClick={() => openForm('entrada')}
            className="h-10 px-3 rounded-lg border border-emerald-300 bg-white text-emerald-800 text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-50"
          >
            <Plus className="w-4 h-4" /> Entrada extra
          </button>
          <button
            type="button"
            onClick={() => void copySummary()}
            className="h-10 px-3 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 ml-auto"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copiado' : 'Copiar resumo'}
          </button>
        </div>
      </div>

      {formKind && (
        <div
          className={`mx-4 sm:mx-5 mt-3 rounded-xl border p-3 space-y-3 ${
            formKind === 'saida' ? 'border-rose-200 bg-rose-50' : 'border-emerald-200 bg-emerald-50'
          }`}
        >
          <p className="text-sm font-semibold text-slate-800">
            {formKind === 'saida' ? 'Nova despesa (dinheiro que saiu)' : 'Entrada extra (fora das casas)'}
          </p>
          <input
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder={formKind === 'saida' ? 'O que foi? Ex.: produtos no Walmart' : 'O que foi? Ex.: limpeza de geladeira'}
            className="w-full h-11 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
          />
          <div>
            <p className="text-xs font-medium text-slate-600 mb-1">Tipo</p>
            <div className="flex flex-wrap gap-2">
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={category === c.id}
                  onClick={() => setCategory(c.id)}
                  className={`h-10 px-3 rounded-lg text-sm font-medium border ${
                    category === c.id
                      ? 'bg-[#0B6273] border-[#0B6273] text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-medium text-slate-600">
              Valor
              <span className="mt-1 flex items-center h-11 rounded-lg border border-slate-200 bg-white px-2 text-sm">
                <span className="text-slate-500 mr-1">$</span>
                <input
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  inputMode="decimal"
                  className="w-full bg-transparent outline-none tabular-nums text-slate-900"
                />
              </span>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Dia
              <input
                type="date"
                value={day}
                max={todayKey}
                onChange={(e) => setDay(e.target.value)}
                className="mt-1 w-full h-11 px-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
              />
            </label>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-600 mb-1">Forma (opcional)</p>
            <div className="flex flex-wrap gap-2">
              {PAYMENT_METHODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={method === m.id}
                  onClick={() => setMethod((cur) => (cur === m.id ? null : m.id))}
                  className={`h-10 px-3 rounded-lg text-sm font-semibold border ${
                    method === m.id
                      ? 'bg-[#0B6273] border-[#0B6273] text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          {error && <p className="text-xs font-medium text-rose-700">{error}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={save}
              className={`h-11 px-4 rounded-lg text-white text-sm font-bold ${
                formKind === 'saida' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              Salvar
            </button>
            <button
              type="button"
              onClick={() => setFormKind(null)}
              className="h-11 px-3 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {movements.length === 0 ? (
        <p className="px-4 sm:px-5 py-6 text-sm text-slate-500 text-center">Nada entrou nem saiu neste período.</p>
      ) : (
        <ul className="divide-y divide-slate-100 mt-3 border-t border-slate-100">
          {movements.map((m) => {
            const isIn = m.amount >= 0;
            return (
              <li key={m.key} className="px-4 sm:px-5 py-2.5 flex items-center gap-3">
                <span
                  className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center ${
                    isIn ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                  }`}
                  aria-label={isIn ? 'Entrou' : 'Saiu'}
                >
                  {isIn ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 break-words">
                    {m.title}
                    {m.isTest && (
                      <span className="ml-2 align-middle text-[10px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800 rounded px-1.5 py-0.5">
                        Teste
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-slate-500">
                    {[shortDate(m.dateKey), m.source === 'lancamento' ? '' : SOURCE_LABEL[m.source], m.detail]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className={`text-sm font-bold tabular-nums ${isIn ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {isIn ? '+' : '−'}
                    {formatDollars(Math.abs(m.amount))}
                  </p>
                  {m.entry &&
                    (confirmRemoveId === m.entry.id ? (
                      <span className="inline-flex gap-1 mt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            onUpsert({ ...m.entry!, status: 'removido' });
                            setConfirmRemoveId(null);
                          }}
                          className="text-[11px] font-semibold text-white bg-rose-600 rounded px-1.5 py-0.5"
                        >
                          Tirar mesmo
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(null)}
                          className="text-[11px] text-slate-500 px-1"
                        >
                          Não
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveId(m.entry!.id)}
                        className="text-[11px] font-medium text-slate-500 hover:text-rose-700"
                      >
                        Tirar
                      </button>
                    ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="px-4 sm:px-5 py-3 text-[11px] text-slate-500 border-t border-slate-100">
        Casas e Helpers entram aqui sozinhos. Despesas e entradas extras você lança acima. Nada é apagado: "Tirar" só esconde.
      </p>
    </section>
  );
}
