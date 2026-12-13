// Hora da 1ª resposta de cada lead SEM depender só do botão "Respondido".
//
// Sinais confiáveis (todos saem do próprio app):
//   sms          SMS enviado pelo número da empresa (Twilio) para o telefone do lead
//   email        e-mail enviado pelo app (Gmail da empresa) para o e-mail do lead
//   calculadora  orçamento salvo na calculadora para esse telefone/e-mail (firstOutboundAt)
// Contato feito fora do app (WhatsApp ou celular pessoal) não deixa sinal: aí
// só o botão "Respondido" registra.
//
// Telefone e e-mail só são usados na memória para casar o lead com o envio;
// NÃO são gravados (o mapa de respostas guarda só horários e o nome do anúncio).

import type { LeadResponseEntry, LeadResponseMap } from './leadResponses.ts';

export type ContactVia = 'sms' | 'email' | 'calculadora';

export interface ContactSignal {
  phone?: string;
  email?: string;
  at: string;
  via: ContactVia;
}

export interface LeadContact {
  id: string;
  createdAt: string;
  phone?: string;
  email?: string;
  adName?: string;
}

/** Últimos 10 dígitos (EUA) para casar formatos diferentes do mesmo número. */
export function phoneKey(raw: string | undefined | null): string {
  const d = String(raw || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : '';
}

export function emailKey(raw: string | undefined | null): string {
  const e = String(raw || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : '';
}

/** Aceita envio até 1 min antes da chegada (relógios) e até 7 dias depois. */
const EARLY_TOLERANCE_MS = 60_000;
const LATE_LIMIT_MS = 7 * 24 * 60 * 60_000;

/**
 * Para cada lead, acha o envio MAIS CEDO depois da chegada. Devolve só as
 * entradas que mudam (lead sem resposta, ou resposta mais cedo que a gravada).
 */
export function respondedFromSignals(
  leads: LeadContact[],
  signals: ContactSignal[],
  responses: LeadResponseMap,
  nowMs: number
): LeadResponseMap {
  const byPhone = new Map<string, ContactSignal[]>();
  const byEmail = new Map<string, ContactSignal[]>();
  for (const s of signals) {
    if (!Number.isFinite(Date.parse(s.at))) continue;
    const p = phoneKey(s.phone);
    const e = emailKey(s.email);
    if (p) byPhone.set(p, [...(byPhone.get(p) || []), s]);
    if (e) byEmail.set(e, [...(byEmail.get(e) || []), s]);
  }
  const patch: LeadResponseMap = {};
  for (const lead of leads) {
    if (!lead.id || lead.id.startsWith('teste-')) continue;
    const arrived = Date.parse(lead.createdAt);
    if (!Number.isFinite(arrived)) continue;
    const candidates = [
      ...(byPhone.get(phoneKey(lead.phone)) || []),
      ...(byEmail.get(emailKey(lead.email)) || []),
    ].filter((s) => {
      const t = Date.parse(s.at);
      return t >= arrived - EARLY_TOLERANCE_MS && t <= arrived + LATE_LIMIT_MS && t <= nowMs + EARLY_TOLERANCE_MS;
    });
    if (candidates.length === 0) continue;
    candidates.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const first = candidates[0];
    const firstMs = Math.max(arrived, Date.parse(first.at));
    const current = responses[lead.id];
    const currentMs = current?.respondedAt ? Date.parse(current.respondedAt) : NaN;
    if (Number.isFinite(currentMs) && currentMs <= firstMs) continue;
    const arrivedIso = new Date(arrived).toISOString();
    const entry: LeadResponseEntry = {
      ...(current || { arrivedAt: arrivedIso, firstSeenAt: arrivedIso }),
      respondedAt: new Date(firstMs).toISOString(),
      respondedVia: first.via,
    };
    if (!entry.adName && lead.adName) entry.adName = lead.adName.slice(0, 160);
    patch[lead.id] = entry;
  }
  return patch;
}
