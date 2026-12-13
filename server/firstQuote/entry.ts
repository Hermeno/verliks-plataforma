// Entrada do pacote "1ª mensagem pelo servidor" (vira server/generated/firstQuote.js).
// Usa o MESMO código da calculadora (preço da tabela, vaga na agenda, promoções,
// origem do pedido), para o lead ser respondido com o app fechado.
import type { PricingConfig } from '../../src/types/pricing';
import type { FacebookLead } from '../../src/utils/facebookLeads';
import type { GoogleCalendarEvent } from '../../src/utils/googleCalendarApi';
import type { PromotionConfig } from '../promotionRules.ts';
import type { SenderNames } from '../../shared/brand.ts';
import { upgradePricingConfig } from '../../src/utils/storage';
import { buildNewLeadOffers, type NewLeadOffer } from '../../src/utils/newLeadOffers';
import { setServerPromotions } from './promotionsShim.ts';

export const FIRST_QUOTE_BUNDLE_VERSION = 1;

export interface ServerFirstQuoteInput {
  leads: FacebookLead[];
  /** Configurações da calculadora (cópia que o app manda ao servidor). */
  config: unknown;
  promotions: PromotionConfig[];
  /** Eventos da agenda Google (null = agenda não lida: só os dias fixos da cidade). */
  calendarEvents: GoogleCalendarEvent[] | null;
  now: number;
  /** Quem assina e o nome da empresa (settings/profile): um servidor atende várias empresas. */
  names: SenderNames;
}

export interface ServerFirstQuoteResult {
  offers: NewLeadOffer[];
  /** Problema que impede montar (ex.: configurações inválidas). */
  problem: string;
}

/** Datas da calculadora usam o relógio local: no servidor, o de Connecticut. */
function inConnecticutTime<T>(fn: () => T): T {
  const before = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    return fn();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

export function upgradeServerConfig(raw: unknown): PricingConfig | null {
  return upgradePricingConfig(raw);
}

export function buildServerFirstOffers(input: ServerFirstQuoteInput): ServerFirstQuoteResult {
  const config = upgradePricingConfig(input.config);
  if (!config) return { offers: [], problem: 'configurações da calculadora ainda não chegaram ao servidor' };
  const names = { senderName: (input.names?.senderName || '').trim(), businessName: (input.names?.businessName || '').trim() };
  if (!names.senderName || !names.businessName) return { offers: [], problem: 'a empresa ainda não cadastrou o nome e quem assina as mensagens' };
  setServerPromotions(input.promotions);
  const bridge = input.calendarEvents
    ? { connected: true, syncSucceeded: true, isLoading: false, error: null, events: input.calendarEvents }
    : null;
  const offers = inConnecticutTime(() => buildNewLeadOffers(names, input.leads, {}, config, input.now, bridge as never));
  return { offers, problem: '' };
}
