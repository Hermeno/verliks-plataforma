// Lead novo (Facebook ou site) -> 1ª mensagem pronta no cartão "Atendimento
// automático". O texto é o MESMO da calculadora (preço da tabela, promoções das
// Configurações), montado aqui no app e mandado para o servidor guardar como
// item para a Dany aprovar com 1 clique. Nada é enviado à cliente daqui.
import { useEffect, useRef } from 'react';
import { LeadOrigin, PricingConfig } from '../types/pricing';
import { apiFetch } from './apiClient';
import {
  FacebookLead,
  FacebookLeadMark,
  buildLeadTextForParser,
  buildStreetAddress,
  extractAdCode,
} from './facebookLeads';
import { buildMessengerFormQuote } from './messengerFormLead';
import { buildFirstSmsDraft, normalizeUsPhone } from './smsInbox';
import { isTestLead, isTestPhone } from './testLead';

const MAX_AGE_MS = 48 * 60 * 60_000;
const RESEND_EVERY_MS = 10 * 60_000;

export interface NewLeadOffer {
  leadId: string;
  phone: string;
  email: string;
  leadName: string;
  createdAt: string;
  textEn: string;
  textPt: string;
  warning: string;
}

function originFor(lead: FacebookLead): LeadOrigin {
  if (lead.origin !== 'site') return 'Facebook';
  if (lead.originLabel === 'Thumbtack') return 'Thumbtack';
  if (lead.originLabel === 'Ligação') return 'Ligação';
  return 'Site';
}

export function buildNewLeadOffers(
  leads: FacebookLead[],
  marks: Record<string, { mark: FacebookLeadMark; at: string }>,
  config: PricingConfig,
  now = Date.now()
): NewLeadOffer[] {
  const out: NewLeadOffer[] = [];
  for (const lead of leads) {
    if (isTestLead(lead) || marks[lead.id]?.mark === 'dispensado') continue;
    const created = Date.parse(lead.createdAt);
    if (!Number.isFinite(created) || now - created > MAX_AGE_MS) continue;
    const rawPhone = normalizeUsPhone(lead.phone || '');
    if (rawPhone && isTestPhone(rawPhone)) continue;
    const phone = rawPhone;
    const email = /^[^\s@<>"]+@[^\s@<>"]+\.[A-Za-z]{2,}$/.test((lead.email || '').trim()) ? lead.email.trim().toLowerCase() : '';
    if (!phone && !email) continue;
    try {
      const quote = buildMessengerFormQuote(buildLeadTextForParser(lead), config, lead.createdAt, lead.name, {
        origin: originFor(lead),
        adCode: lead.origin === 'site' ? '' : extractAdCode(lead.adName),
        streetAddress: buildStreetAddress(lead),
      });
      if (!quote.english.trim()) continue;
      out.push({
        leadId: lead.id,
        phone,
        email,
        leadName: lead.name || quote.input.clientName || '',
        createdAt: lead.createdAt,
        // Sem telefone: o texto vai só por e-mail (o servidor tira o STOP no e-mail).
        textEn: buildFirstSmsDraft(quote.english, true),
        textPt: quote.portuguese,
        warning: quote.missingHouseSize ? 'o formulário não trouxe quartos/banheiros, confira o preço' : '',
      });
    } catch {
      // Lead com dado quebrado: fica para a Dany abrir pela lista de leads.
    }
  }
  return out;
}

/** Manda os leads novos para o servidor (quando a lista muda, ou a cada 10 min). */
export function useAutopilotNewLeadsSync(
  enabled: boolean,
  leads: FacebookLead[],
  marks: Record<string, { mark: FacebookLeadMark; at: string }>,
  config: PricingConfig,
  onCreated?: () => void
) {
  const lastSent = useRef<{ json: string; at: number }>({ json: '', at: 0 });
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => {
      let offers: NewLeadOffer[];
      try {
        offers = buildNewLeadOffers(leads, marks, config);
      } catch {
        return;
      }
      if (offers.length === 0) return;
      const json = JSON.stringify({ leads: offers });
      const now = Date.now();
      if (json === lastSent.current.json && now - lastSent.current.at < RESEND_EVERY_MS) return;
      apiFetch('/api/autopilot/new-leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: json,
      })
        .then(async (r) => {
          if (!r.ok) return;
          lastSent.current = { json, at: now };
          const payload = (await r.json().catch(() => ({}))) as { created?: number };
          if ((payload.created || 0) > 0) onCreated?.();
        })
        .catch(() => {
          // Tenta de novo na próxima mudança.
        });
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [enabled, leads, marks, config, onCreated]);
}
