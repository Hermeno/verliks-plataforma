import { INITIAL_LEAD_STATE } from '../data/defaultPricing';
import { LeadInputState, PricingConfig } from '../types/pricing';
import { parseLeadLocally } from './localLeadParser';
import { applyParsedPayloadToInput } from './leadInputFromParsed';
import { buildQuoteMessages } from './messageBuilder';
import { calculateQuote } from './pricingEngine';
import type { CalendarAvailabilityResult } from './googleCalendarApi';
import type { SenderNames } from '../../shared/brand';

/** Formato mínimo de uma mensagem do Messenger (igual ao do hook useMessengerInbox). */
export interface MessengerMessageLike {
  direction: 'in' | 'out';
  text: string;
  attachments: unknown[];
  auto?: boolean;
}

/**
 * Mensagem que sai "da Página" sem texto nem anexo: é a resposta automática que o
 * Facebook solta sozinho (por exemplo quando a cliente manda o formulário do anúncio).
 * Não é resposta da empresa, então não tira a vez da cliente.
 */
export function isAutoOutbound(m: MessengerMessageLike): boolean {
  return m.direction === 'out' && (m.auto === true || (!m.text.trim() && m.attachments.length === 0));
}

/**
 * O texto é o formulário do anúncio que chega pelo Messenger?
 * Ex.: "How many bedrooms?: 2 / Post code: 06712 / Full name: ... / Phone number: ...".
 * Pede pelo menos 3 linhas "pergunta: resposta" e um dado de contato ou da casa.
 */
export function looksLikeFormLead(text: string): boolean {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const pairs = lines.filter((l) => /^[^:]{2,80}:\s*\S/.test(l));
  if (pairs.length < 3) return false;
  return /\b(full\s*name|phone(\s*number)?|e-?mail|bedrooms?|bathrooms?|zip|post\s*code)\b\s*\??\s*:/i.test(text);
}

export interface MessengerFormQuote {
  input: LeadInputState;
  english: string;
  portuguese: string;
  finalPrimaryPrice: number;
  finalRecurringPrice: number | null;
  /** O que o formulário não trouxe e muda o preço (quartos/banheiros). */
  missingHouseSize: boolean;
}

/**
 * Lead do formulário do anúncio no Messenger -> mesma 1ª mensagem da calculadora
 * (preço da tabela, origem "anúncio do Facebook", brinde da geladeira quando vale).
 * Nada é enviado daqui.
 */
export function buildMessengerFormQuote(
  names: SenderNames,
  formText: string,
  config: PricingConfig,
  receivedAt: string,
  fallbackName = '',
  overrides: Partial<LeadInputState> = { origin: 'Facebook', adCode: '' },
  calendarAvailability: CalendarAvailabilityResult | null = null,
  now: Date = new Date()
): MessengerFormQuote {
  const { payload } = parseLeadLocally(formText);
  if (!payload.nome && fallbackName) payload.nome = fallbackName;
  const base: LeadInputState = {
    ...INITIAL_LEAD_STATE,
    dayOption1: config.defaultDayOption1 || 'Tuesday',
    dayOption2: config.defaultDayOption2 || 'Thursday',
  };
  const { input: parsedInput, missing } = applyParsedPayloadToInput(base, payload, config);
  const input: LeadInputState = { ...parsedInput, origin: 'Facebook', ...overrides, leadCreatedAt: receivedAt };
  const calc = calculateQuote(input, config);
  const finalPrimaryPrice = calc.effectiveDefaultPrimaryPrice;
  const finalRecurringPrice = calc.isRecurring ? calc.recurringTablePrice : null;
  const { english, portuguese } = buildQuoteMessages(
    names,
    input,
    calc,
    finalPrimaryPrice,
    finalRecurringPrice,
    config.deepCleanRangeMarginPercent,
    config.servedCities,
    now,
    config.cityFixedDays,
    calendarAvailability
  );
  return {
    input,
    english,
    portuguese,
    finalPrimaryPrice,
    finalRecurringPrice,
    missingHouseSize: missing.has('selectedTierId'),
  };
}
