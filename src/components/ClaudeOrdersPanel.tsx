import React, { useEffect, useState } from 'react';
import { Ban, Check, Loader2, MessageSquareText, Save } from 'lucide-react';
import { CLAUDE_RECADO_MAX, DayControl } from '../utils/claudeOrders';

interface ClaudeOrdersPanelProps {
  calendarConnected: boolean;
  controls: Map<string, DayControl>;
  busyDateKey: string | null;
  error: string | null;
  onToggleDay: (dateKey: string) => void;
  recado: string;
  onSaveRecado: (text: string) => void;
  /** Quantos dias mostrar a partir de hoje. */
  daysAhead?: number;
}

const WEEKDAY_PT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function dateKeyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const ClaudeOrdersPanel: React.FC<ClaudeOrdersPanelProps> = ({
  calendarConnected,
  controls,
  busyDateKey,
  error,
  onToggleDay,
  recado,
  onSaveRecado,
  daysAhead = 14,
}) => {
  const [draft, setDraft] = useState(recado);
  const [savedFlash, setSavedFlash] = useState(false);
  useEffect(() => setDraft(recado), [recado]);

  const today = new Date();
  const days = Array.from({ length: daysAhead }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    return { key: dateKeyOf(d), date: d, isToday: i === 0 };
  });

  const dirty = draft.trim() !== recado.trim();

  return (
    <section
      id="recadosClaude"
      className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4"
    >
      <div>
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <MessageSquareText className="w-4 h-4 text-[#0B6273]" />
          Recados para o Claude
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Vocês mandam. Toque no dia: <strong>Não pode</strong> → <strong>Pode</strong> → normal.
          O Claude respeita ao sugerir dias e ao escrever. Nada é enviado nem marcado sem o seu clique.
        </p>
      </div>

      {calendarConnected ? (
        <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
          {days.map(({ key, date, isToday }) => {
            const ctl = controls.get(key);
            const state = ctl?.state ?? null;
            const busy = busyDateKey === key;
            const tone =
              state === 'bloqueado'
                ? 'border-rose-300 bg-rose-50 text-rose-800'
                : state === 'liberado'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-[#0B6273]';
            const label =
              state === 'bloqueado' ? 'Não pode' : state === 'liberado' ? 'Pode' : 'Normal';
            return (
              <button
                key={key}
                type="button"
                disabled={busy || Boolean(busyDateKey) || Boolean(ctl?.manual)}
                onClick={() => onToggleDay(key)}
                title={
                  ctl?.manual
                    ? 'Folga/bloqueio feito direto na agenda. Para mudar, apague o evento na agenda.'
                    : undefined
                }
                aria-label={`${isToday ? 'Hoje' : WEEKDAY_PT[date.getDay()]} ${date.getDate()}/${date.getMonth() + 1}: ${label}`}
                className={`rounded-xl border px-2 py-2 text-center transition-colors disabled:cursor-not-allowed ${tone} ${
                  ctl?.manual ? 'opacity-80' : ''
                }`}
              >
                <div className="text-[11px] font-semibold uppercase">
                  {isToday ? 'Hoje' : WEEKDAY_PT[date.getDay()]}
                </div>
                <div className="text-sm font-semibold tabular-nums">
                  {date.getDate()}/{date.getMonth() + 1}
                </div>
                <div className="mt-0.5 text-[11px] font-medium inline-flex items-center gap-1 justify-center">
                  {busy ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : state === 'bloqueado' ? (
                    <Ban className="w-3 h-3" />
                  ) : state === 'liberado' ? (
                    <Check className="w-3 h-3" />
                  ) : null}
                  <span>{ctl?.manual ? 'Folga' : label}</span>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Conecte a agenda Google para marcar dias "Não pode" e "Pode". O recado escrito abaixo já funciona.
        </p>
      )}

      {error && (
        <p className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <div className="space-y-2">
        <label htmlFor="claudeRecado" className="block text-sm font-medium text-slate-700">
          Recado escrito (vale para as próximas respostas)
        </label>
        <textarea
          id="claudeRecado"
          rows={2}
          maxLength={CLAUDE_RECADO_MAX}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder='Ex.: "Sábado pode." "Não ofereça segunda de manhã."'
          className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B6273]/20 focus:border-[#0B6273] resize-y"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!dirty}
            onClick={() => {
              onSaveRecado(draft);
              setSavedFlash(true);
              window.setTimeout(() => setSavedFlash(false), 2500);
            }}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#0B6273] text-white text-xs font-semibold hover:bg-[#084E5C] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Salvar recado</span>
          </button>
          {recado.trim() && (
            <button
              type="button"
              onClick={() => onSaveRecado('')}
              className="h-9 px-3 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:border-[#0B6273]"
            >
              Apagar recado
            </button>
          )}
          {savedFlash && <span className="text-xs text-emerald-700">Salvo.</span>}
        </div>
        <p className="text-[11px] text-slate-500">
          Os dias valem para você e para a Dani (ficam na agenda). O recado escrito fica guardado neste aparelho.
        </p>
      </div>
    </section>
  );
};
