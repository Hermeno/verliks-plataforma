// Etapa 3: "Recados para o Claude".
// Wagner e Dani mandam no Claude de dois jeitos:
// 1) Dia a dia: "Não pode" / "Pode". Vira um evento de dia inteiro no Google
//    Calendar (assim vale no celular dos dois e aparece na agenda da Dani).
//    Um evento chamado "folga" ou "bloqueado" criado direto na agenda também vale.
// 2) Recado escrito (ex.: "sábado pode", "não ofereça segunda"). Fica guardado
//    no aparelho e vai junto em todo pedido de resposta ao Claude.
// O Claude só sugere; nada é enviado nem marcado sem clique de vocês.
import { GoogleCalendarEvent, getCalendarEventDateKey } from './googleCalendarApi';
import { formatDateOptionEn, formatDateOptionPt } from './dateOptions';
import { isDayOffEvent, normalizeText } from './smartSchedule';

export const CLAUDE_BLOCK_TITLE = 'Bloqueado - Claude não agenda';
export const CLAUDE_ALLOW_TITLE = 'Liberado - Claude pode agendar';

const ALLOW_PATTERN = /\b(liberad[oa]|claude pode)\b/;

export function isAllowDayEvent(evt: GoogleCalendarEvent): boolean {
  return ALLOW_PATTERN.test(normalizeText(evt.summary || ''));
}

export type DayControlState = 'bloqueado' | 'liberado';

export interface DayControl {
  state: DayControlState;
  /** Evento criado por este quadro (pode ser apagado com "voltar ao normal"). */
  eventId: string | null;
  /** Bloqueio feito à mão na agenda (ex.: "Folga"): o quadro não apaga. */
  manual: boolean;
}

/** Lê os bloqueios/liberações dos eventos da agenda. Bloqueio vence. */
export function getDayControls(
  events: GoogleCalendarEvent[]
): Map<string, DayControl> {
  const byDay = new Map<
    string,
    { ourBlockId: string | null; manualBlock: boolean; allowId: string | null }
  >();
  for (const evt of events) {
    if (evt.status === 'cancelled') continue;
    const key = getCalendarEventDateKey(evt);
    if (!key) continue;
    const day = byDay.get(key) ?? { ourBlockId: null, manualBlock: false, allowId: null };
    if (isDayOffEvent(evt)) {
      if ((evt.summary || '').trim() === CLAUDE_BLOCK_TITLE) day.ourBlockId = evt.id;
      else day.manualBlock = true;
    } else if (isAllowDayEvent(evt)) {
      day.allowId = evt.id;
    }
    byDay.set(key, day);
  }
  const map = new Map<string, DayControl>();
  for (const [key, day] of byDay) {
    if (day.ourBlockId || day.manualBlock) {
      map.set(key, { state: 'bloqueado', eventId: day.ourBlockId, manual: day.manualBlock });
    } else if (day.allowId) {
      map.set(key, { state: 'liberado', eventId: day.allowId, manual: false });
    }
  }
  return map;
}

// ---- Recado escrito (guardado no aparelho)
const RECADO_KEY = 'dany_claude_recado_v1';
export const CLAUDE_RECADO_MAX = 500;

export function loadClaudeRecado(): string {
  try {
    return (localStorage.getItem(RECADO_KEY) || '').slice(0, CLAUDE_RECADO_MAX);
  } catch {
    return '';
  }
}

export function saveClaudeRecado(text: string): void {
  try {
    const clean = text.trim().slice(0, CLAUDE_RECADO_MAX);
    if (clean) localStorage.setItem(RECADO_KEY, clean);
    else localStorage.removeItem(RECADO_KEY);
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
  referenceDate: Date = new Date()
): string {
  const todayKey = `${referenceDate.getFullYear()}-${String(referenceDate.getMonth() + 1).padStart(2, '0')}-${String(referenceDate.getDate()).padStart(2, '0')}`;
  const keys = Array.from(controls.keys())
    .filter((k) => k >= todayKey)
    .sort();
  const blocked = keys.filter((k) => controls.get(k)?.state === 'bloqueado');
  const allowed = keys.filter((k) => controls.get(k)?.state === 'liberado');
  const fmt = (k: string) => {
    const d = parseKey(k);
    return `${formatDateOptionEn(d)} (${formatDateOptionPt(d)})`;
  };
  const lines: string[] = [];
  if (blocked.length) {
    lines.push(`- NÃO ofereça, NÃO aceite e NÃO confirme estes dias: ${blocked.map(fmt).join('; ')}.`);
  }
  if (allowed.length) {
    lines.push(`- Estes dias estão LIBERADOS e podem ser oferecidos: ${allowed.map(fmt).join('; ')}.`);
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
