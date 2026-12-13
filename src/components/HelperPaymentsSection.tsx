import { useMemo, useState } from 'react';
import { Check, Copy, Printer, Receipt, UserRound, X } from 'lucide-react';
import type { PotentialHelperRecord } from '../types/pricing';
import { PAYMENT_METHODS, PaymentMethod, formatDollars, paymentMethodLabel } from '../utils/financeJobs';
import { activeSenderNames } from '../utils/workspace';
import {
  HelperPayment,
  helperTotals,
  newHelperPaymentId,
  nextReceiptNumber,
  receiptHtml,
  receiptText,
} from '../utils/helperPayments';

export interface HouseOption {
  id: string;
  name: string;
}

interface Props {
  payments: HelperPayment[];
  onUpsert: (p: HelperPayment) => void;
  helpers: PotentialHelperRecord[];
  /** Casas do dia escolhido na tela (para marcar onde a Helper trabalhou). */
  dayHouses: HouseOption[];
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

/** Abre o recibo numa janela própria e chama a impressão (dá para salvar em PDF). */
function printReceipt(p: HelperPayment): boolean {
  const w = window.open('', '_blank', 'width=720,height=900');
  if (!w) return false;
  w.document.open();
  w.document.write(receiptHtml(p, activeSenderNames().businessName));
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
  return true;
}

export function HelperPaymentsSection({
  payments,
  onUpsert,
  helpers,
  dayHouses,
  dateKey,
  todayKey,
  weekFrom,
  monthFrom,
  userEmail,
}: Props) {
  const [open, setOpen] = useState(false);
  const [helperChoice, setHelperChoice] = useState('');
  const [otherName, setOtherName] = useState('');
  const [selectedHouses, setSelectedHouses] = useState<string[]>([]);
  const [amount, setAmount] = useState('');
  const [tip, setTip] = useState('');
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [paidDay, setPaidDay] = useState(todayKey);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<HelperPayment | null>(null);
  const [copied, setCopied] = useState(false);
  const [printBlocked, setPrintBlocked] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const sortedHelpers = useMemo(
    () =>
      [...helpers].sort(
        (a, b) => Number(Boolean(b.isTeam)) - Number(Boolean(a.isTeam)) || a.name.localeCompare(b.name)
      ),
    [helpers]
  );
  const week = useMemo(() => helperTotals(payments, weekFrom, todayKey), [payments, weekFrom, todayKey]);
  const month = useMemo(() => helperTotals(payments, monthFrom, todayKey), [payments, monthFrom, todayKey]);
  const recent = useMemo(
    () =>
      payments
        .filter((p) => p.status === 'pago' && p.paidDateKey >= monthFrom)
        .sort((a, b) => b.paidDateKey.localeCompare(a.paidDateKey) || b.createdAt.localeCompare(a.createdAt)),
    [payments, monthFrom]
  );

  const reset = () => {
    setHelperChoice('');
    setOtherName('');
    setSelectedHouses([]);
    setAmount('');
    setTip('');
    setMethod(null);
    setPaidDay(todayKey);
    setNotes('');
    setError('');
  };

  const save = () => {
    const helper = sortedHelpers.find((h) => h.id === helperChoice) ?? null;
    const name = helper ? helper.name : otherName.trim();
    const amountNum = parseMoney(amount);
    const tipNum = tip.trim() ? parseMoney(tip) : 0;
    if (!name) return setError('Escolha a Helper ou digite o nome.');
    if (amountNum === null || amountNum <= 0) return setError('Digite quanto ela recebe pelo trabalho.');
    if (tipNum === null) return setError('Gorjeta inválida.');
    if (!method) return setError('Escolha a forma de pagamento.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidDay)) return setError('Escolha o dia do pagamento.');
    const nowIso = new Date().toISOString();
    const chosen = dayHouses.filter((h) => selectedHouses.includes(h.id));
    const payment: HelperPayment = {
      id: newHelperPaymentId(),
      helperId: helper?.id ?? null,
      helperName: name.slice(0, 200),
      workDateKey: dateKey,
      houses: chosen.slice(0, 20).map((h) => h.name.slice(0, 200)),
      jobIds: chosen.slice(0, 20).map((h) => h.id).filter((id) => id.startsWith('fj_')),
      amount: amountNum,
      tipAmount: tipNum,
      paymentMethod: method,
      paidDateKey: paidDay,
      notes: notes.trim().slice(0, 1000),
      receiptNumber: nextReceiptNumber(payments, paidDay),
      status: 'pago',
      isTest: false,
      createdByEmail: userEmail ? userEmail.toLowerCase() : null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    onUpsert(payment);
    reset();
    setOpen(false);
    setReceipt(payment);
    setCopied(false);
    setPrintBlocked(false);
  };

  const copyReceipt = async (p: HelperPayment) => {
    try {
      await navigator.clipboard.writeText(receiptText(p, activeSenderNames().businessName));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-slate-100">
        <div>
          <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
            <UserRound className="w-5 h-5 text-violet-600" /> Pagamento de Helpers
          </h3>
          <p className="text-xs text-slate-500">
            Semana: <b className="text-slate-800 tabular-nums">{formatDollars(week.total)}</b>
            {week.tips > 0 ? ` (inclui ${formatDollars(week.tips)} de gorjeta)` : ''} · Mês:{' '}
            <b className="text-slate-800 tabular-nums">{formatDollars(month.total)}</b>
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
            setError('');
          }}
          className="h-10 px-3 rounded-lg bg-violet-600 text-white text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-violet-700"
        >
          <Receipt className="w-4 h-4" /> Pagar Helper
        </button>
      </div>

      {open && (
        <div className="mx-4 sm:mx-5 mt-3 rounded-xl border border-violet-200 bg-violet-50 p-3 space-y-3">
          <p className="text-sm font-semibold text-slate-800">Pagamento do trabalho de {shortDate(dateKey)}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="text-xs font-medium text-slate-600">
              Helper
              <select
                value={helperChoice}
                onChange={(e) => setHelperChoice(e.target.value)}
                className="mt-1 w-full h-11 px-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
              >
                <option value="">Escolher…</option>
                {sortedHelpers.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                    {h.isTeam ? ' (equipe)' : ''}
                  </option>
                ))}
                <option value="__outro">Outro nome…</option>
              </select>
            </label>
            {(helperChoice === '__outro' || sortedHelpers.length === 0) && (
              <label className="text-xs font-medium text-slate-600">
                Nome da Helper
                <input
                  value={otherName}
                  onChange={(e) => setOtherName(e.target.value)}
                  placeholder="Nome"
                  className="mt-1 w-full h-11 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
                />
              </label>
            )}
          </div>

          {dayHouses.length > 0 && (
            <div>
              <p className="text-xs font-medium text-slate-600 mb-1">Casas em que ela trabalhou</p>
              <div className="flex flex-wrap gap-2">
                {dayHouses.map((h) => {
                  const on = selectedHouses.includes(h.id);
                  return (
                    <button
                      key={h.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setSelectedHouses((prev) => (on ? prev.filter((x) => x !== h.id) : [...prev, h.id]))
                      }
                      className={`h-10 px-3 rounded-lg text-sm font-medium border inline-flex items-center gap-1.5 ${
                        on ? 'bg-violet-600 border-violet-600 text-white' : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      {on && <Check className="w-4 h-4" />}
                      {h.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <label className="text-xs font-medium text-slate-600">
              Valor pelo trabalho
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
              Gorjeta
              <span className="mt-1 flex items-center h-11 rounded-lg border border-slate-200 bg-white px-2 text-sm">
                <span className="text-slate-500 mr-1">$</span>
                <input
                  value={tip}
                  onChange={(e) => setTip(e.target.value)}
                  placeholder="0"
                  inputMode="decimal"
                  className="w-full bg-transparent outline-none tabular-nums text-slate-900"
                />
              </span>
            </label>
            <label className="text-xs font-medium text-slate-600 col-span-2 sm:col-span-1">
              Dia do pagamento
              <input
                type="date"
                value={paidDay}
                max={todayKey}
                onChange={(e) => setPaidDay(e.target.value)}
                className="mt-1 w-full h-11 px-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
              />
            </label>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-600 mb-1">Forma de pagamento</p>
            <div className="flex flex-wrap gap-2">
              {PAYMENT_METHODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={method === m.id}
                  onClick={() => setMethod(m.id)}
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

          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Observação (opcional)"
            className="w-full h-11 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
          />

          {error && <p className="text-xs font-medium text-rose-700">{error}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={save}
              className="h-11 px-4 rounded-lg bg-violet-600 text-white text-sm font-bold hover:bg-violet-700"
            >
              Salvar e fazer recibo
            </button>
            <button
              type="button"
              onClick={() => {
                reset();
                setOpen(false);
              }}
              className="h-11 px-3 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {recent.length === 0 ? (
        <p className="px-4 sm:px-5 py-6 text-sm text-slate-500 text-center">Nenhum pagamento de Helper neste mês.</p>
      ) : (
        <ul className="divide-y divide-slate-100 mt-1">
          {recent.map((p) => (
            <li key={p.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-3">
              <div className="min-w-0 basis-full sm:basis-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 break-words">
                  {p.helperName}
                  {p.isTest && (
                    <span className="ml-2 align-middle text-[10px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800 rounded px-1.5 py-0.5">
                      Teste
                    </span>
                  )}
                </p>
                <p className="text-xs text-slate-500">
                  {formatDollars(p.amount)}
                  {p.tipAmount > 0 ? ` + ${formatDollars(p.tipAmount)} de gorjeta` : ''} ·{' '}
                  {paymentMethodLabel(p.paymentMethod)} · pago {shortDate(p.paidDateKey)}
                  {p.houses.length ? ` · ${p.houses.join(', ')}` : ''}
                </p>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <span className="text-sm font-bold text-violet-700 tabular-nums">
                  {formatDollars(p.amount + p.tipAmount)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setReceipt(p);
                    setCopied(false);
                    setPrintBlocked(false);
                  }}
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 inline-flex items-center gap-1 hover:bg-slate-50"
                >
                  <Receipt className="w-3.5 h-3.5" /> Recibo
                </button>
                {confirmRemoveId === p.id ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onUpsert({ ...p, status: 'removido' });
                        setConfirmRemoveId(null);
                      }}
                      className="h-9 px-2.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                    >
                      Tirar mesmo
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveId(null)}
                      className="h-9 px-2 text-xs text-slate-500"
                    >
                      Não
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveId(p.id)}
                    className="h-9 px-2 text-xs font-medium text-slate-500 hover:text-rose-700"
                  >
                    Tirar
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {receipt && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-lg flex flex-col max-h-[92vh]">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
              <p className="text-base font-bold text-slate-900">Recibo {receipt.receiptNumber}</p>
              <button
                type="button"
                onClick={() => setReceipt(null)}
                aria-label="Fechar"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <iframe
              title="Recibo"
              srcDoc={receiptHtml(receipt, activeSenderNames().businessName)}
              sandbox=""
              className="w-full flex-1 min-h-[420px] bg-white"
            />
            <div className="px-4 py-3 border-t border-slate-100 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPrintBlocked(!printReceipt(receipt))}
                className="h-11 px-4 rounded-lg bg-[#0B6273] text-white text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-[#084E5C]"
              >
                <Printer className="w-4 h-4" /> Imprimir / PDF
              </button>
              <button
                type="button"
                onClick={() => void copyReceipt(receipt)}
                className="h-11 px-4 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 inline-flex items-center gap-1.5 hover:bg-slate-50"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Copiado' : 'Copiar texto'}
              </button>
              <p className="basis-full text-[11px] text-slate-500">
                O app não envia nada sozinho: copie o texto e mande você mesmo, ou salve em PDF.
              </p>
              {printBlocked && (
                <p className="basis-full text-xs font-medium text-amber-700">
                  O navegador bloqueou a janela. Permita pop-ups deste site e tente de novo.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
