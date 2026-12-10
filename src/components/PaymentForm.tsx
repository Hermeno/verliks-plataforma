import { useState } from 'react';
import { PAYMENT_METHODS, PaymentMethod, formatDollars } from '../utils/financeJobs';

export interface PaymentFormValue {
  paidAmount: number;
  tipAmount: number;
  paymentMethod: PaymentMethod;
  paidDateKey: string;
}

interface PaymentFormProps {
  clientName: string;
  houseAmount: number;
  todayKey: string;
  initial?: Partial<PaymentFormValue>;
  onSave: (value: PaymentFormValue) => void;
  onCancel: () => void;
}

function parseMoney(text: string): number | null {
  const clean = String(text).replace(/[^0-9.,]/g, '').replace(',', '.');
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

/** Formulário curto: quanto a cliente pagou, gorjeta, forma e dia. */
export function PaymentForm({ clientName, houseAmount, todayKey, initial, onSave, onCancel }: PaymentFormProps) {
  const [paid, setPaid] = useState(String(initial?.paidAmount ?? houseAmount));
  const [tip, setTip] = useState(initial?.tipAmount ? String(initial.tipAmount) : '');
  const [method, setMethod] = useState<PaymentMethod | null>(initial?.paymentMethod ?? null);
  const [day, setDay] = useState(initial?.paidDateKey ?? todayKey);
  const [error, setError] = useState('');

  const paidNum = parseMoney(paid);
  const tipNum = tip.trim() ? parseMoney(tip) : 0;

  const save = () => {
    if (paidNum === null || paidNum <= 0) return setError('Digite quanto a cliente pagou.');
    if (tipNum === null) return setError('Gorjeta inválida.');
    if (!method) return setError('Escolha a forma de pagamento.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return setError('Escolha o dia em que o dinheiro entrou.');
    setError('');
    onSave({ paidAmount: paidNum, tipAmount: tipNum, paymentMethod: method, paidDateKey: day });
  };

  return (
    <div className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 space-y-3">
      <p className="text-sm font-semibold text-slate-800">Pagamento de {clientName}</p>
      <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr] gap-2">
        <label className="text-xs font-medium text-slate-600">
          Valor pago
          <span className="mt-1 flex items-center h-11 rounded-lg border border-slate-200 bg-white px-2 text-sm">
            <span className="text-slate-500 mr-1">$</span>
            <input
              value={paid}
              onChange={(e) => setPaid(e.target.value)}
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
          Dia que entrou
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
        <p className="text-xs font-medium text-slate-600 mb-1">Forma de pagamento</p>
        <div className="flex flex-wrap gap-2">
          {PAYMENT_METHODS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMethod(m.id)}
              aria-pressed={method === m.id}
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
      {paidNum !== null && paidNum > 0 && paidNum < houseAmount && (
        <p className="text-xs font-medium text-amber-800">
          Pagou menos que o valor da casa ({formatDollars(houseAmount)}). Confira antes de salvar.
        </p>
      )}
      {error && <p className="text-xs font-medium text-rose-700">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={save}
          className="h-11 px-4 rounded-lg bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700"
        >
          Salvar pagamento
          {paidNum !== null && tipNum !== null ? ` · ${formatDollars(paidNum + tipNum)}` : ''}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="h-11 px-3 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
