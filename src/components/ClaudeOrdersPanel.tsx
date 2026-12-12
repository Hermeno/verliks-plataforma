import React, { useEffect, useState } from 'react';
import { Info, Loader2, MessageSquare, Save, X } from 'lucide-react';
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

// Escolhido = cor da marca; "Não pode" = cinza escuro; sem escolha = botão branco.
const CHOSEN = 'border-[#0B6273] bg-[#0B6273] text-white hover:bg-[#084E5C]';
const CHOSEN_NAO = 'border-transparent bg-slate-900 text-white';
const UNCHOSEN = 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50';

/** tone = aparência do botão quando ele é a escolha atual. */
const CHOICES: Array<{ label: string; choice: PeriodChoice; tone: string }> = [
  { label: 'Normal', choice: { mode: 'normal' }, tone: CHOSEN },
  { label: 'Não pode', choice: { mode: 'nao' }, tone: CHOSEN_NAO },
  { label: 'Pode', choice: { mode: 'pode' }, tone: CHOSEN },
  { label: 'Até 1 casa', choice: { mode: 'ate', max: 1 }, tone: CHOSEN },
  { label: 'Até 2 casas', choice: { mode: 'ate', max: 2 }, tone: CHOSEN },
  { label: 'Até 3 casas', choice: { mode: 'ate', max: 3 }, tone: CHOSEN },
];

function ruleTone(rule: PeriodRule | null): string {
  if (!rule) return UNCHOSEN;
  return rule.mode === 'nao' ? CHOSEN_NAO : CHOSEN;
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
      className="p-5 sm:p-6 space-y-4"
    >
      <div>
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <MessageSquare className="w-[18px] h-[18px] text-slate-400 shrink-0" aria-hidden="true" />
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
                  className={`rounded-lg border p-2 space-y-1.5 ${
                    picking?.key === key ? 'border-[#0B6273]' : 'border-transparent'
                  }`}
                >
                  <div className="text-center text-sm font-semibold text-slate-900 uppercase flex items-center justify-center gap-1">
                    {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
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
            <div className="border-t border-slate-100 pt-4 space-y-3">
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
                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                >
                  <X className="w-[18px] h-[18px]" aria-hidden="true" />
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
                      className={`h-12 rounded-lg border text-base font-semibold transition-colors disabled:opacity-50 ${
                        active ? tone : UNCHOSEN
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-slate-500">
                Manhã = 9h ou 10h. Tarde = 13h ou 14h. "Até 2 casas" conta as casas já marcadas
                naquele período.
              </p>
            </div>
          )}
        </>
      ) : (
        <p className="flex items-start gap-2 text-sm text-slate-600">
          <Info className="w-4 h-4 mt-1 shrink-0 text-slate-400" aria-hidden="true" />
          Conecte a agenda Google para marcar Manhã e Tarde. O recado escrito abaixo já funciona.
        </p>
      )}

      {error && (
        <p className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}

      <div className="space-y-2 border-t border-slate-100 pt-4">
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
          className="w-full p-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B6273]/20 focus:border-[#0B6273] resize-y"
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
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#0B6273] text-white text-xs font-semibold hover:bg-[#084E5C] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>Salvar recado</span>
          </button>
          {recado.trim() && (
            <button
              type="button"
              onClick={() => onSaveRecado('')}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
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
