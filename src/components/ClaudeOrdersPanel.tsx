import React, { useEffect, useState } from 'react';
import { Loader2, MessageSquareText, Save, X } from 'lucide-react';
import {
  CLAUDE_RECADO_MAX,
  DayControl,
  PERIODS,
  PERIOD_LABEL,
  PeriodKey,
  PeriodMode,
  PeriodRule,
  countJobsInPeriod,
  describePeriodRule,
} from '../utils/claudeOrders';
import { GoogleCalendarEvent } from '../utils/googleCalendarApi';

export type PeriodChoice = { mode: 'normal' | PeriodMode; max?: number };

interface ClaudeOrdersPanelProps {
  calendarConnected: boolean;
  controls: Map<string, DayControl>;
  /** Eventos da agenda (para contar casas já marcadas em cada período). */
  events: GoogleCalendarEvent[];
  busyDateKey: string | null;
  error: string | null;
  onSetPeriod: (dateKey: string, period: PeriodKey, choice: PeriodChoice) => void;
  recado: string;
  onSaveRecado: (text: string) => void;
  /** Quantos dias mostrar a partir de hoje. */
  daysAhead?: number;
}

const WEEKDAY_PT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function dateKeyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const CHOICES: Array<{ label: string; choice: PeriodChoice; tone: string }> = [
  { label: 'Normal', choice: { mode: 'normal' }, tone: 'border-slate-300 bg-white text-slate-800' },
  { label: 'Não pode', choice: { mode: 'nao' }, tone: 'border-rose-300 bg-rose-50 text-rose-800' },
  { label: 'Pode', choice: { mode: 'pode' }, tone: 'border-emerald-300 bg-emerald-50 text-emerald-800' },
  { label: 'Até 1 casa', choice: { mode: 'ate', max: 1 }, tone: 'border-sky-300 bg-sky-50 text-sky-800' },
  { label: 'Até 2 casas', choice: { mode: 'ate', max: 2 }, tone: 'border-sky-300 bg-sky-50 text-sky-800' },
  { label: 'Até 3 casas', choice: { mode: 'ate', max: 3 }, tone: 'border-sky-300 bg-sky-50 text-sky-800' },
];

function ruleTone(rule: PeriodRule | null): string {
  if (!rule) return 'border-slate-200 bg-white text-slate-700';
  if (rule.mode === 'nao') return 'border-rose-300 bg-rose-50 text-rose-800';
  if (rule.mode === 'pode') return 'border-emerald-300 bg-emerald-50 text-emerald-800';
  return 'border-sky-300 bg-sky-50 text-sky-800';
}

function sameChoice(rule: PeriodRule | null, c: PeriodChoice): boolean {
  if (!rule) return c.mode === 'normal';
  if (rule.mode !== c.mode) return false;
  return rule.mode !== 'ate' || rule.max === c.max;
}

export const ClaudeOrdersPanel: React.FC<ClaudeOrdersPanelProps> = ({
  calendarConnected,
  controls,
  events,
  busyDateKey,
  error,
  onSetPeriod,
  recado,
  onSaveRecado,
  daysAhead = 14,
}) => {
  const [draft, setDraft] = useState(recado);
  const [savedFlash, setSavedFlash] = useState(false);
  const [picking, setPicking] = useState<{ key: string; period: PeriodKey } | null>(null);
  useEffect(() => setDraft(recado), [recado]);

  const today = new Date();
  const days = Array.from({ length: daysAhead }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    return { key: dateKeyOf(d), date: d, isToday: i === 0 };
  });

  const dirty = draft.trim() !== recado.trim();
  const dayName = (date: Date, isToday: boolean) =>
    `${isToday ? 'Hoje' : WEEKDAY_PT[date.getDay()]} ${date.getDate()}/${date.getMonth() + 1}`;
  const pickedDay = picking ? days.find((d) => d.key === picking.key) : null;
  const pickedRule = picking ? controls.get(picking.key)?.[picking.period] ?? null : null;
  const pickedUsed = picking ? countJobsInPeriod(events, picking.key, picking.period) : 0;

  return (
    <section
      id="recadosClaude"
      className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4"
    >
      <div>
        <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
          <MessageSquareText className="w-5 h-5 text-[#0B6273]" />
          Recados para o Claude
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Toque em <strong>Manhã</strong> ou <strong>Tarde</strong> do dia e escolha:
          Não pode, Pode ou Pode até 1, 2 ou 3 casas. O Claude só oferece o que couber.
          Nada é enviado nem marcado sem o seu clique.
        </p>
      </div>

      {calendarConnected ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {days.map(({ key, date, isToday }) => {
              const ctl = controls.get(key);
              const busy = busyDateKey === key;
              return (
                <div
                  key={key}
                  className={`rounded-xl border p-2 space-y-1.5 ${
                    picking?.key === key ? 'border-[#0B6273] ring-2 ring-[#0B6273]/20' : 'border-slate-200'
                  }`}
                >
                  <div className="text-center text-sm font-bold text-slate-900 uppercase flex items-center justify-center gap-1">
                    {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {dayName(date, isToday)}
                  </div>
                  {PERIODS.map((p) => {
                    const rule = ctl?.[p] ?? null;
                    return (
                      <button
                        key={p}
                        type="button"
                        disabled={Boolean(busyDateKey) || Boolean(ctl?.manual)}
                        onClick={() => setPicking({ key, period: p })}
                        title={
                          ctl?.manual
                            ? 'Folga feita direto na agenda. Para mudar, apague o evento na agenda.'
                            : undefined
                        }
                        aria-label={`${dayName(date, isToday)}, ${PERIOD_LABEL[p]}: ${describePeriodRule(rule)}`}
                        className={`w-full rounded-lg border px-2 py-1.5 text-left transition-colors disabled:cursor-not-allowed ${ruleTone(rule)}`}
                      >
                        <div className="text-[11px] font-semibold uppercase opacity-80">
                          {PERIOD_LABEL[p]}
                        </div>
                        <div className="text-sm font-semibold leading-tight">
                          {describePeriodRule(rule)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>

          {picking && pickedDay && (
            <div className="rounded-xl border border-[#0B6273] bg-[#EAF4F6]/60 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-base font-semibold text-slate-900">
                  {dayName(pickedDay.date, pickedDay.isToday)} · {PERIOD_LABEL[picking.period]}
                  <span className="ml-2 text-sm font-normal text-slate-600">
                    ({pickedUsed} {pickedUsed === 1 ? 'casa marcada' : 'casas marcadas'} na agenda)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPicking(null)}
                  aria-label="Fechar"
                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {CHOICES.map(({ label, choice, tone }) => {
                  const active = sameChoice(pickedRule, choice);
                  return (
                    <button
                      key={label}
                      type="button"
                      disabled={Boolean(busyDateKey)}
                      onClick={() => {
                        if (!active) onSetPeriod(picking.key, picking.period, choice);
                        setPicking(null);
                      }}
                      className={`h-12 rounded-xl border text-base font-semibold transition-colors disabled:opacity-50 ${tone} ${
                        active ? 'ring-2 ring-offset-1 ring-[#0B6273]' : 'hover:brightness-95'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-slate-600">
                Manhã = 9h ou 10h. Tarde = 13h ou 14h. "Até 2 casas" conta as casas já marcadas
                naquele período.
              </p>
            </div>
          )}
        </>
      ) : (
        <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Conecte a agenda Google para marcar Manhã e Tarde. O recado escrito abaixo já funciona.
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
