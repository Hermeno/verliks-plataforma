import { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { FinanceJob, formatDollars } from '../utils/financeJobs';
import type { HelperPayment } from '../utils/helperPayments';
import type { CashEntry } from '../utils/cashEntries';
import { activeSenderNames } from '../utils/workspace';
import {
  buildMonthReport,
  monthKeyOf,
  monthReportCsv,
  monthReportFileName,
  monthReportHtml,
  monthReportText,
  shiftMonth,
} from '../utils/monthReport';

interface Props {
  jobs: FinanceJob[];
  helperPayments: HelperPayment[];
  entries: CashEntry[];
  todayKey: string;
}

/** Abre o relatório numa janela própria e chama a impressão (dá para salvar em PDF). */
function printHtml(html: string): boolean {
  const w = window.open('', '_blank', 'width=900,height=1000');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
  return true;
}

function downloadText(text: string, fileName: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const signed = (n: number) => `${n < 0 ? '−' : ''}${formatDollars(Math.abs(n))}`;

export function MonthReportSection({ jobs, helperPayments, entries, todayKey }: Props) {
  const currentMonth = monthKeyOf(todayKey);
  const [monthKey, setMonthKey] = useState(currentMonth);
  const [includeTests, setIncludeTests] = useState(false);
  const [copied, setCopied] = useState(false);
  const [printBlocked, setPrintBlocked] = useState(false);

  const r = useMemo(
    () => buildMonthReport(monthKey, jobs, helperPayments, entries, includeTests),
    [monthKey, jobs, helperPayments, entries, includeTests]
  );
  const isCurrent = monthKey === currentMonth;
  const empty = r.lines.length === 0 && r.houses.length === 0;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(monthReportText(r, activeSenderNames().businessName));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const btn =
    'h-11 px-3 rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-slate-50 disabled:opacity-40';

  return (
    <section className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-slate-100">
        <div>
          <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#0B6273]" /> Fechamento do mês
          </h3>
          <p className="text-xs text-slate-500">Relatório para guardar ou mandar ao contador.</p>
        </div>
        <div className="flex items-center gap-1" role="group" aria-label="Mês do relatório">
          <button
            type="button"
            aria-label="Mês anterior"
            onClick={() => setMonthKey((m) => shiftMonth(m, -1))}
            className="w-10 h-10 rounded-lg border border-slate-200 bg-white text-slate-700 inline-flex items-center justify-center hover:bg-slate-50"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="min-w-[9.5rem] text-center text-sm font-bold text-slate-900">{r.label}</span>
          <button
            type="button"
            aria-label="Próximo mês"
            disabled={isCurrent}
            onClick={() => setMonthKey((m) => shiftMonth(m, 1))}
            className="w-10 h-10 rounded-lg border border-slate-200 bg-white text-slate-700 inline-flex items-center justify-center hover:bg-slate-50 disabled:opacity-40"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="px-4 sm:px-5 py-3 space-y-3">
        {isCurrent && <p className="text-xs font-medium text-amber-700">Mês ainda aberto: os números mudam até o fim do mês.</p>}

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">Entrou</p>
            <p className="mt-1 text-xl sm:text-2xl font-bold tabular-nums text-emerald-700">{formatDollars(r.totalIn)}</p>
          </div>
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-800">Saiu</p>
            <p className="mt-1 text-xl sm:text-2xl font-bold tabular-nums text-rose-700">{formatDollars(r.totalOut)}</p>
          </div>
          <div className="rounded-xl bg-sky-50 border border-sky-200 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-800">Sobrou</p>
            <p className={`mt-1 text-xl sm:text-2xl font-bold tabular-nums ${r.balance < 0 ? 'text-rose-700' : 'text-sky-800'}`}>
              {signed(r.balance)}
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
          {(
            [
              ['Casas limpas', String(r.housesDone)],
              ['Gorjetas recebidas', formatDollars(r.inTips)],
              ['Pago às Helpers', formatDollars(r.outHelpers)],
              ['Despesas', formatDollars(r.outExpenses)],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
              <dt className="text-[11px] font-medium text-slate-500">{k}</dt>
              <dd className="text-base font-bold tabular-nums text-slate-900">{v}</dd>
            </div>
          ))}
        </dl>

        {r.housesUnpaid > 0 && (
          <p className="text-xs font-medium text-rose-700">
            {r.housesUnpaid} {r.housesUnpaid === 1 ? 'casa limpa ainda sem pagamento' : 'casas limpas ainda sem pagamento'} (
            {formatDollars(r.housesUnpaidAmount)}).
          </p>
        )}

        {r.expensesByCategory.length > 0 && (
          <p className="text-xs text-slate-600">
            Despesas: {r.expensesByCategory.map((c) => `${c.label} ${formatDollars(c.amount)}`).join(' · ')}
          </p>
        )}
        {r.byHelper.length > 0 && (
          <p className="text-xs text-slate-600">
            Helpers: {r.byHelper.map((h) => `${h.name} ${formatDollars(h.total)}`).join(' · ')}
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            disabled={empty}
            onClick={() => setPrintBlocked(!printHtml(monthReportHtml(r, activeSenderNames().businessName)))}
            className="h-11 px-3 rounded-lg bg-[#0B6273] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#09505e] disabled:opacity-40"
          >
            <Printer className="w-4 h-4" /> Imprimir / PDF
          </button>
          <button type="button" disabled={empty} onClick={() => void copy()} className={btn}>
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copiado' : 'Copiar texto'}
          </button>
          <button
            type="button"
            disabled={empty}
            onClick={() => downloadText(monthReportCsv(r), monthReportFileName(r, 'csv'), 'text/csv;charset=utf-8')}
            className={btn}
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" /> Planilha (CSV)
          </button>
        </div>
        {printBlocked && (
          <p className="text-xs font-medium text-rose-700">O navegador bloqueou a janela. Libere pop-ups para este site e toque de novo.</p>
        )}
        {empty && <p className="text-sm text-slate-500 text-center py-2">Nada registrado neste mês.</p>}

        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={includeTests} onChange={(e) => setIncludeTests(e.target.checked)} className="w-4 h-4" />
          Incluir dados de teste
          {!includeTests && r.testsLeftOut > 0 && <span className="text-slate-400">({r.testsLeftOut} fora)</span>}
        </label>
      </div>
      <p className="px-4 sm:px-5 py-3 text-[11px] text-slate-500 border-t border-slate-100">
        Entrou e saiu contam pelo dia em que o dinheiro entrou ou saiu. A planilha abre no Excel ou Google Planilhas. Não substitui o contador.
      </p>
    </section>
  );
}
