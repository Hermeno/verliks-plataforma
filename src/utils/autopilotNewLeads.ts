// Lead novo (Facebook ou site) -> 1ª mensagem pronta no cartão "Atendimento
// automático". O texto é montado em newLeadOffers.ts (o mesmo código que o
// servidor usa quando o app está fechado) e mandado para o servidor.
import { useEffect, useRef } from 'react';
import { PricingConfig } from '../types/pricing';
import { apiFetch } from './apiClient';
import type { FacebookLead, FacebookLeadMark } from './facebookLeads';
import type { AvailabilityBridge } from './leadAvailability';
import { buildNewLeadOffers, type NewLeadOffer } from './newLeadOffers';
import type { SenderNames } from '../../shared/brand';

export { buildNewLeadOffers, type NewLeadOffer } from './newLeadOffers';

const RESEND_EVERY_MS = 10 * 60_000;

/** Manda os leads novos para o servidor (quando a lista muda, ou a cada 10 min). */
export function useAutopilotNewLeadsSync(
  enabled: boolean,
  names: SenderNames,
  leads: FacebookLead[],
  marks: Record<string, { mark: FacebookLeadMark; at: string }>,
  config: PricingConfig,
  calendar: AvailabilityBridge | null = null,
  onCreated?: () => void
) {
  const lastSent = useRef<{ json: string; at: number }>({ json: '', at: 0 });
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => {
      let offers: NewLeadOffer[];
      try {
        offers = buildNewLeadOffers(names, leads, marks, config, Date.now(), calendar);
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
  }, [enabled, names, leads, marks, config, calendar, onCreated]);
}

/**
 * Manda uma cópia das Configurações (preços, cidades, dias) para o servidor, que
 * usa para responder lead novo com o app fechado. Manda ao abrir e quando muda.
 */
export function useQuoteConfigSync(enabled: boolean, config: PricingConfig) {
  const last = useRef<{ json: string; at: number }>({ json: '', at: 0 });
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => {
      const json = JSON.stringify({ config });
      const now = Date.now();
      if (json === last.current.json && now - last.current.at < 60 * 60_000) return;
      apiFetch('/api/autopilot/quote-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: json,
      })
        .then((r) => {
          if (r.ok) last.current = { json, at: now };
        })
        .catch(() => {
          // Tenta de novo na próxima mudança.
        });
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [enabled, config]);
}
