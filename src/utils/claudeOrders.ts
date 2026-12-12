// "Recados para o Claude".
// Wagner e Dani mandam no Claude de dois jeitos:
// 1) Dia a dia, Manhã e Tarde separadas: Não pode / Pode / Pode até N casas.
//    Cada escolha vira um evento de dia inteiro no Google Calendar
//    ("Claude tarde: até 2 casas"), então vale no celular dos dois.
//    "Folga"/"bloqueado" criado direto na agenda bloqueia o dia todo.
// 2) Recado escrito (ex.: "sábado pode"). Fica no aparelho e vai junto em
//    todo pedido de resposta ao Claude.
// O Claude só sugere; nada é enviado nem marcado sem clique de vocês.
import { GoogleCalendarEvent, getCalendarEventDateKey } from './googleCalendarApi';
import { formatDateOptionEn, formatDateOptionPt } from './dateOptions';
import { isDayOffEvent } from './smartSchedule';
import {
  PeriodKey,
  isAllowMarkerTitle,
  isClaudeSoftMarker,
  parsePeriodMarker,
  periodOfTime,
} from './claudeMarkers';
import { wsKey } from './workspace';

export type { PeriodKey } from './claudeMarkers';
export { periodMarkerTitle } from './claudeMarkers';

/** Título antigo (dia inteiro). Ainda é lido. */
export const CLAUDE_BLOCK_TITLE = 'Bloqueado - Claude não agenda';
export const CLAUDE_ALLOW_TITLE = 'Liberado - Claude pode agendar';

export const PERIODS: PeriodKey[] = ['manha', 'tarde'];
export const PERIOD_LABEL: Record<PeriodKey, string> = { manha: 'Manhã', tarde: 'Tarde' };

export type PeriodMode = 'nao' | 'pode' | 'ate';

export interface PeriodRule {
  mode: PeriodMode;
  /** Só para "ate": casas no total naquele período. */
  max: number | null;
  /** Evento que guarda esta regra (null = folga feita à mão). */
  eventId: string | null;
  /** 'periodo' = evento só deste período; 'dia' = evento antigo de dia inteiro. */
  source: 'periodo' | 'dia' | 'manual';
}

export interface DayControl {
  manha: PeriodRule | null;
  tarde: PeriodRule | null;
  /** Folga/bloqueio feito à mão na agenda: o quadro não muda. */
  manual: boolean;
}

/** Lê as regras de Manhã/Tarde dos eventos da agenda. */
export function getDayControls(
  events: GoogleCalendarEvent[]
): Map<string, DayControl> {
  const map = new Map<string, DayControl>();
  const get = (key: string) => {
    let d = map.get(key);
    if (!d) {
      d = { manha: null, tarde: null, manual: false };
      map.set(key, d);
    }
    return d;
  };
  const periodRules: Array<[string, PeriodKey, PeriodRule]> = [];
  for (const evt of events) {
    if (evt.status === 'cancelled') continue;
    const key = getCalendarEventDateKey(evt);
    if (!key) continue;
    const title = (evt.summary || '').trim();
    const marker = parsePeriodMarker(title);
    if (marker) {
      periodRules.push([
        key,
        marker.period,
        { mode: marker.mode, max: marker.max, eventId: evt.id, source: 'periodo' },
      ]);
    } else if (isDayOffEvent(evt)) {
      const d = get(key);
      if (title === CLAUDE_BLOCK_TITLE) {
        const rule: PeriodRule = { mode: 'nao', max: null, eventId: evt.id, source: 'dia' };
        d.manha = d.manha ?? rule;
        d.tarde = d.tarde ?? rule;
      } else {
        d.manual = true;
      }
    } else if (isAllowMarkerTitle(title)) {
      const d = get(key);
      const rule: PeriodRule = { mode: 'pode', max: null, eventId: evt.id, source: 'dia' };
      d.manha = d.manha ?? rule;
      d.tarde = d.tarde ?? rule;
    }
  }
  // Regra de um período vale mais que a regra antiga de dia inteiro.
  for (const [key, period, rule] of periodRules) get(key)[period] = rule;
  // Folga feita à mão: dia todo bloqueado.
  for (const d of map.values()) {
    if (d.manual) {
      d.manha = { mode: 'nao', max: null, eventId: null, source: 'manual' };
      d.tarde = { mode: 'nao', max: null, eventId: null, source: 'manual' };
    }
  }
  return map;
}

/** Serviços (com horário) que começam naquele período do dia. */
export function countJobsInPeriod(
  events: GoogleCalendarEvent[],
  dateKey: string,
  period: PeriodKey
): number {
  let n = 0;
  for (const evt of events) {
    if (evt.status === 'cancelled' || !evt.start?.dateTime) continue;
    if (isClaudeSoftMarker(evt.summary) || isDayOffEvent(evt)) continue;
    if (getCalendarEventDateKey(evt) !== dateKey) continue;
    const d = new Date(evt.start.dateTime);
    if (Number.isNaN(d.getTime())) continue;
    const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    if (periodOfTime(hhmm) === period) n += 1;
  }
  return n;
}

/** null = sem regra (normal); true/false = pode ou não pode agendar ali. */
export function isPeriodOpen(
  controls: Map<string, DayControl>,
  events: GoogleCalendarEvent[],
  dateKey: string,
  period: PeriodKey
): boolean | null {
  const rule = controls.get(dateKey)?.[period];
  if (!rule) return null;
  if (rule.mode === 'nao') return false;
  if (rule.mode === 'pode') return true;
  return countJobsInPeriod(events, dateKey, period) < (rule.max ?? 1);
}

/** Filtro de horário para a verificação da agenda (9h/10h = manhã, 13h/14h = tarde). */
export function buildSlotFilter(
  controls: Map<string, DayControl>,
  events: GoogleCalendarEvent[]
): (dateKey: string, startTime: string) => boolean {
  return (dateKey, startTime) =>
    isPeriodOpen(controls, events, dateKey, periodOfTime(startTime)) !== false;
}

/** Dias sem nenhum período livre e dias com algum período liberado. */
export function getOwnerDaySets(
  controls: Map<string, DayControl>,
  events: GoogleCalendarEvent[]
): { blocked: Set<string>; allowed: Set<string> } {
  const blocked = new Set<string>();
  const allowed = new Set<string>();
  for (const key of controls.keys()) {
    const states = PERIODS.map((p) => isPeriodOpen(controls, events, key, p));
    if (states.every((s) => s === false)) blocked.add(key);
    else if (states.some((s) => s === true)) allowed.add(key);
  }
  return { blocked, allowed };
}

/** Texto curto do período para a tela. */
export function describePeriodRule(rule: PeriodRule | null): string {
  if (!rule) return 'Normal';
  if (rule.source === 'manual') return 'Folga';
  if (rule.mode === 'nao') return 'Não pode';
  if (rule.mode === 'pode') return 'Pode';
  return `Até ${rule.max} ${rule.max === 1 ? 'casa' : 'casas'}`;
}

// ---- Recado escrito (guardado no aparelho)
const RECADO_KEY = 'dany_claude_recado_v1';
export const CLAUDE_RECADO_MAX = 500;

export function loadClaudeRecado(): string {
  try {
    return (localStorage.getItem(wsKey(RECADO_KEY)) || '').slice(0, CLAUDE_RECADO_MAX);
  } catch {
    return '';
  }
}

export function saveClaudeRecado(text: string): void {
  try {
    const clean = text.trim().slice(0, CLAUDE_RECADO_MAX);
    if (clean) localStorage.setItem(wsKey(RECADO_KEY), clean);
    else localStorage.removeItem(wsKey(RECADO_KEY));
  } catch {
    /* sem espaço no aparelho: segue sem recado */
  }
}

function parseKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/**
 * Texto que vai para o Claude em todo pedido de resposta.
 * Só dias de hoje em diante entram.
 */
export function buildOwnerOrdersText(
  controls: Map<string, DayControl>,
  recado: string,
  events: GoogleCalendarEvent[] = [],
  referenceDate: Date = new Date()
): string {
  const todayKey = `${referenceDate.getFullYear()}-${String(referenceDate.getMonth() + 1).padStart(2, '0')}-${String(referenceDate.getDate()).padStart(2, '0')}`;
  const keys = Array.from(controls.keys())
    .filter((k) => k >= todayKey)
    .sort();
  const fmt = (k: string) => {
    const d = parseKey(k);
    return `${formatDateOptionEn(d)} (${formatDateOptionPt(d)})`;
  };
  const periodText = (k: string, p: PeriodKey): string | null => {
    const rule = controls.get(k)?.[p];
    if (!rule) return null;
    const name = p === 'manha' ? 'manhã (antes do meio-dia)' : 'tarde (a partir do meio-dia)';
    if (rule.mode === 'nao') return `${name}: NÃO pode`;
    if (rule.mode === 'pode') return `${name}: pode`;
    const used = countJobsInPeriod(events, k, p);
    const left = Math.max(0, (rule.max ?? 1) - used);
    return left > 0
      ? `${name}: pode, no máximo ${rule.max} ${rule.max === 1 ? 'casa' : 'casas'} (já tem ${used}; sobra ${left})`
      : `${name}: NÃO pode (limite de ${rule.max} ${rule.max === 1 ? 'casa' : 'casas'} já atingido)`;
  };
  const lines: string[] = [];
  const dayLines: string[] = [];
  for (const k of keys) {
    const parts = PERIODS.map((p) => periodText(k, p)).filter(Boolean);
    if (parts.length) dayLines.push(`  • ${fmt(k)}: ${parts.join('; ')}.`);
  }
  if (dayLines.length) {
    lines.push('- Regras de dia e horário (obedeça; o que não está aqui segue a agenda normal):');
    lines.push(...dayLines);
    lines.push('- Nunca ofereça horário num período "NÃO pode". Manhã = 9h ou 10h; tarde = 13h ou 14h.');
  }
  const cleanRecado = recado.trim().slice(0, CLAUDE_RECADO_MAX);
  if (cleanRecado) lines.push(`- Recado: ${cleanRecado}`);
  return lines.join('\n');
}

// ---- Valor atual, lido na hora de pedir resposta ao Claude.
// O App atualiza sempre que a agenda ou o recado mudam.
let currentOwnerOrders = '';

export function setCurrentOwnerOrders(text: string): void {
  currentOwnerOrders = text;
}

export function getCurrentOwnerOrders(): string {
  return currentOwnerOrders;
}
