// Manda para o servidor o "pedido-base" do Copiloto de cada lead com telefone,
// para o atendimento automático responder com as MESMAS configurações da
// calculadora (preços, cidade, fatos da empresa, recados para o Claude).
// Nada é enviado à cliente aqui.
import { useEffect, useRef, useState } from 'react';
import { LeadQuoteRecord, PricingConfig } from '../types/pricing';
import { apiFetch } from './apiClient';
import { getCurrentOwnerOrders } from './claudeOrders';
import { buildCopilotRequestBody } from './copilotRequest';
import { computeNegotiationPrices, findClientConcession } from './negotiationEngine';
import { resolveLeadPricingFromEngine } from './pricingEngine';
import { loadLeadLinks, normalizeUsPhone } from './smsInbox';
import { isTestPhone } from './testLead';
import { AvailabilityBridge, computeLeadAvailability } from './leadAvailability';

const MAX_LEADS = 250;
const RESEND_EVERY_MS = 30 * 60_000;

const AVAILABILITY_MAX_AGE_MS = 45 * 24 * 60 * 60_000;

export function buildAutopilotContextPayload(
  leads: LeadQuoteRecord[],
  config: PricingConfig,
  calendar: AvailabilityBridge | null = null
) {
  const now = new Date();
  const links = loadLeadLinks();
  const phoneToLead = new Map<string, LeadQuoteRecord>();
  const newestFirst = [...leads].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  for (const lead of newestFirst) {
    const phone = normalizeUsPhone(lead.phone || '');
    if (phone && !isTestPhone(phone) && !phoneToLead.has(phone)) phoneToLead.set(phone, lead);
  }
  // Vínculo manual (número da conversa -> lead) ganha.
  for (const [phone, leadId] of Object.entries(links)) {
    const lead = leads.find((l) => l.id === leadId);
    if (lead && !isTestPhone(phone)) phoneToLead.set(phone, lead);
  }
  const entries: { phone: string; leadId: string; leadName: string; body: Record<string, unknown> }[] = [];
  for (const [phone, lead] of phoneToLead) {
    if (entries.length >= MAX_LEADS) break;
    try {
      const pricing = resolveLeadPricingFromEngine(lead, config);
      const prices = computeNegotiationPrices(lead, config);
      // Horários reais (agenda inteligente + Recados + vagas no Google) só para leads recentes.
      const recent = now.getTime() - Date.parse(lead.createdAt || '') < AVAILABILITY_MAX_AGE_MS;
      const calendarAvailability = recent ? computeLeadAvailability(lead, calendar, config, now) : null;
      const body = buildCopilotRequestBody({
        lead,
        config,
        pricing,
        clientMessage: '',
        conversationHistory: [],
        previousOutboundMessages: [],
        calendarAvailability,
        existingClientConcession: findClientConcession(lead, leads),
        idealPrice: prices.idealPrice,
        competitivePrice: prices.competitivePrice,
        minimumPrice: prices.minimumPrice,
        channel: 'sms',
      }) as Record<string, unknown>;
      // E-mail do lead: o servidor manda e-mail sozinho quando o SMS não chega.
      const leadEmail = (lead.email || '').trim().toLowerCase();
      if (/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/.test(leadEmail)) body.leadEmail = leadEmail;
      entries.push({ phone, leadId: lead.id, leadName: lead.clientName || '', body });
    } catch {
      // Lead com dado quebrado: fica de fora (o motor trata como contato sem orçamento).
    }
  }
  return {
    shared: {
      companyFacts: config.companyFacts,
      ownerOrders: getCurrentOwnerOrders(),
      twoHourPackagePrice: config.negotiation.twoHourPackagePrice,
    },
    leads: entries,
  };
}

/** Mantém o servidor com o contexto atual (só quando muda, ou a cada 30 min). */
export function useAutopilotContextSync(
  enabled: boolean,
  leads: LeadQuoteRecord[],
  config: PricingConfig,
  calendar: AvailabilityBridge | null = null
) {
  const lastSent = useRef<{ json: string; at: number }>({ json: '', at: 0 });
  // Recados para o Claude mudam fora de leads/config: confere de novo a cada 5 min.
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => setNonce((n) => n + 1), 5 * 60_000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => {
      let payload: ReturnType<typeof buildAutopilotContextPayload>;
      try {
        payload = buildAutopilotContextPayload(leads, config, calendar);
      } catch {
        return;
      }
      const json = JSON.stringify(payload);
      const now = Date.now();
      if (json === lastSent.current.json && now - lastSent.current.at < RESEND_EVERY_MS) return;
      apiFetch('/api/autopilot/context', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: json,
      })
        .then((r) => {
          if (r.ok) lastSent.current = { json, at: now };
        })
        .catch(() => {
          // Tenta de novo na próxima mudança.
        });
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [enabled, leads, config, calendar, nonce]);
}
