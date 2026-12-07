// Marcas que "Recados para o Claude" grava na agenda (eventos de dia inteiro).
// Sem dependências, para poder ser usado pela agenda e pela agenda inteligente.

export type PeriodKey = 'manha' | 'tarde';

function norm(value: string | undefined): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const PERIOD_RX = /^claude (manha|tarde) (nao pode|pode|ate (\d+) casas?)\b/;
const ALLOW_RX = /\b(liberad[oa]|claude pode)\b/;

export interface ParsedPeriodMarker {
  period: PeriodKey;
  mode: 'nao' | 'pode' | 'ate';
  max: number | null;
}

/** "Claude tarde: até 2 casas" -> { period: 'tarde', mode: 'ate', max: 2 } */
export function parsePeriodMarker(summary: string | undefined): ParsedPeriodMarker | null {
  const m = PERIOD_RX.exec(norm(summary));
  if (!m) return null;
  const period = m[1] as PeriodKey;
  if (m[2] === 'nao pode') return { period, mode: 'nao', max: null };
  if (m[2] === 'pode') return { period, mode: 'pode', max: null };
  const max = Math.max(1, Math.min(9, Number(m[3]) || 1));
  return { period, mode: 'ate', max };
}

/** Evento "Liberado"/"Claude pode" (dia inteiro liberado). */
export function isAllowMarkerTitle(summary: string | undefined): boolean {
  return ALLOW_RX.test(norm(summary));
}

/**
 * Marca do Claude que NÃO é serviço: não ocupa horário nem conta como casa.
 * (O "Bloqueado - Claude não agenda" de dia inteiro continua bloqueando o dia.)
 */
export function isClaudeSoftMarker(summary: string | undefined): boolean {
  return isAllowMarkerTitle(summary) || parsePeriodMarker(summary) !== null;
}

/** Manhã = começa antes do meio-dia. */
export function periodOfTime(startTime: string): PeriodKey {
  const hh = Number((startTime || '').split(':')[0]);
  return Number.isFinite(hh) && hh < 12 ? 'manha' : 'tarde';
}

export function periodMarkerTitle(
  period: PeriodKey,
  mode: 'nao' | 'pode' | 'ate',
  max?: number | null
): string {
  const p = period === 'manha' ? 'manhã' : 'tarde';
  if (mode === 'nao') return `Claude ${p}: não pode`;
  if (mode === 'pode') return `Claude ${p}: pode`;
  const n = Math.max(1, Number(max) || 1);
  return `Claude ${p}: até ${n} ${n === 1 ? 'casa' : 'casas'}`;
}
