// Etapa 2 (agendamento): escolhe os 2 dias que vão na mensagem para a cliente.
// Prioridade: dias com serviço da Dani perto da casa do lead (agenda
// inteligente, até 10 milhas). Sem vizinho, ficam os dias padrão de sempre.
// Só PROPÕE: nada é marcado na agenda aqui.
import { SmartScheduleResult } from './smartSchedule';
import { resolveDateOptionsForCity } from './dateOptions';

export interface ProposalDateOption {
  dateKey: string;
  date: Date;
  en: string;
  pt: string;
}

/**
 * Dias padrão das próximas 4 semanas (2 por semana), para sobrar opção
 * quando Wagner/Dani bloqueiam um dia.
 */
export function buildFallbackDates(
  city: string | null | undefined,
  cityFixedDays: Array<{ city: string; weekday: string }>,
  day1: string | null | undefined,
  day2: string | null | undefined,
  referenceDate: Date = new Date()
): ProposalDateOption[] {
  const out: ProposalDateOption[] = [];
  for (let week = 0; week < 4; week += 1) {
    const ref = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate() + week * 7
    );
    for (const opt of resolveDateOptionsForCity(city, cityFixedDays, day1, day2, ref).dates) {
      if (!out.some((o) => o.dateKey === opt.dateKey)) out.push(opt);
    }
  }
  return out.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

export function pickProposalDates(
  smart: SmartScheduleResult | null,
  fallback: ProposalDateOption[],
  blockedKeys: Set<string> = new Set()
): ProposalDateOption[] {
  const toOpt = (n: { dateKey: string; date: Date; en: string; pt: string }) => ({
    dateKey: n.dateKey,
    date: n.date,
    en: n.en,
    pt: n.pt,
  });
  const near = smart?.status === 'ok' ? smart.near : [];
  const allowed = (smart?.others ?? []).filter((o) => o.allowedByOwner);
  const candidates: ProposalDateOption[] = [
    ...near.map(toOpt),
    ...allowed.map(toOpt),
    ...fallback,
  ];
  const picked: ProposalDateOption[] = [];
  for (const c of candidates) {
    if (picked.length >= 2) break;
    if (blockedKeys.has(c.dateKey)) continue;
    if (picked.some((p) => p.dateKey === c.dateKey)) continue;
    picked.push(c);
  }
  if (picked.length === 0) return fallback.slice(0, 2);
  // Na mensagem, o dia mais cedo vem primeiro.
  return picked.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}
