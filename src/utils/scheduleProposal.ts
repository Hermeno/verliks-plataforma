// Etapa 2 (agendamento): escolhe os 2 dias que vão na mensagem para a cliente.
// Prioridade: dias com serviço da Dani perto da casa do lead (agenda
// inteligente, até 10 milhas). Sem vizinho, ficam os dias padrão de sempre.
// Só PROPÕE: nada é marcado na agenda aqui.
import { SmartScheduleResult } from './smartSchedule';

export interface ProposalDateOption {
  dateKey: string;
  date: Date;
  en: string;
  pt: string;
}

export function pickProposalDates(
  smart: SmartScheduleResult | null,
  fallback: ProposalDateOption[]
): ProposalDateOption[] {
  const near = smart?.status === 'ok' ? smart.near : [];
  const picked: ProposalDateOption[] = near.slice(0, 2).map((n) => ({
    dateKey: n.dateKey,
    date: n.date,
    en: n.en,
    pt: n.pt,
  }));
  if (picked.length === 0) return fallback;
  for (const f of fallback) {
    if (picked.length >= 2) break;
    if (!picked.some((p) => p.dateKey === f.dateKey)) picked.push(f);
  }
  // Na mensagem, o dia mais cedo vem primeiro.
  return picked.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}
