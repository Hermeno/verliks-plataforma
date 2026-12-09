import { getCurrentOwnerOrders } from './claudeOrders';
/**
 * Monta o pedido para /api/copilot-reply e registra no lead a resposta enviada.
 *
 * Usado pela tela "Conversas SMS" (mensagens que chegam pelo Twilio) com as
 * regras do Copiloto (preço, concessão, agenda).
 */
import { FREQUENCY_LABELS, SERVICE_TYPE_LABELS } from '../data/defaultPricing';
import {
  ConcessionRecord,
  CopilotAnalysisResult,
  LeadInteractionEntry,
  LeadQuoteRecord,
  NegotiationStage,
  ObjectionType,
  PricingConfig,
} from '../types/pricing';
import { resolveDateOptionsForCity } from './dateOptions';
import { CalendarAvailabilityResult } from './googleCalendarApi';
import { isCityInServedList } from './messageBuilder';
import {
  formatDateEnShort,
  getNextFollowUpAfterStep,
} from './negotiationEngine';
import { ResolvedLeadPricing } from './pricingEngine';

export interface CopilotHistoryTurn {
  createdAt: string;
  clientMessageEn: string;
  sentReplyEn: string;
  objection?: string | null;
}

export interface CopilotRequestInput {
  lead: LeadQuoteRecord;
  config: PricingConfig;
  pricing: ResolvedLeadPricing;
  clientMessage: string;
  conversationHistory: CopilotHistoryTurn[];
  previousOutboundMessages: string[];
  calendarAvailability?: CalendarAvailabilityResult | null;
  existingClientConcession: ConcessionRecord | null;
  idealPrice: number;
  competitivePrice: number;
  minimumPrice: number;
  channel?: 'sms';
}

export function buildCopilotRequestBody(input: CopilotRequestInput) {
  const {
    lead,
    config,
    pricing,
    calendarAvailability,
    existingClientConcession,
  } = input;
  const calendarVerified = Boolean(calendarAvailability?.verifiedAvailable);
  const resolvedDates = resolveDateOptionsForCity(
    lead.city,
    config.cityFixedDays,
    lead.dayOption1 || config.defaultDayOption1,
    lead.dayOption2 || config.defaultDayOption2
  );

  return {
    channel: input.channel,
    clientMessage: input.clientMessage.trim(),
    clientName: lead.clientName,
    origin: lead.origin || '',
    adCode: lead.adCode || '',
    city: lead.city,
    cityAlreadyServed: isCityInServedList(lead.city, config.servedCities),
    cityWeekdayForProof: resolvedDates.proofWeekdayEn,
    dayOption1: resolvedDates.dates[0].en,
    dayOption2: resolvedDates.dates[1].en,
    calendarVerified,
    verifiedSlotsEn: calendarVerified
      ? calendarAvailability?.verifiedSlots.map((s) => s.en) ?? []
      : [],
    verifiedSlotsPt: calendarVerified
      ? calendarAvailability?.verifiedSlots.map((s) => s.pt) ?? []
      : [],
    companyFacts: config.companyFacts,
    ownerOrders: getCurrentOwnerOrders(),
    houseLabel: lead.effectiveHouseLabel || lead.houseLabel,
    serviceType: SERVICE_TYPE_LABELS[lead.serviceType],
    isRecurring: pricing.isRecurring,
    frequency: lead.frequency ? FREQUENCY_LABELS[lead.frequency] : null,
    desiredDate: lead.desiredDate,
    notes: lead.notes,
    stage: lead.stage,
    followUpStep: lead.followUpStep,
    priceAlreadySent: lead.priceAlreadySent,
    finalPricePrimary: pricing.initialFinalPrice,
    finalPriceRecurring: pricing.recurringFinalPrice,
    recurringPriceStatus: pricing.recurringStatus,
    idealPrice: input.idealPrice,
    competitivePrice: input.competitivePrice,
    minimumPrice: input.minimumPrice,
    twoHourPackagePrice: config.negotiation.twoHourPackagePrice,
    previousOutboundMessages: input.previousOutboundMessages,
    leadCreatedAt: lead.createdAt,
    conversationHistory: input.conversationHistory.map((t) => ({
      createdAt: t.createdAt,
      clientMessageEn: t.clientMessageEn,
      sentReplyEn: t.sentReplyEn,
      objection: t.objection ?? null,
    })),
    concessionAlreadyUsedByClient: Boolean(existingClientConcession),
    concession: lead.concession
      ? {
          ...lead.concession,
          deadlineDate: formatDateEnShort(lead.concession.deadlineDate),
        }
      : null,
  };
}

export type CopilotApiPayload = Partial<CopilotAnalysisResult> & {
  error?: string;
  code?: string;
};

/** Converte a resposta da API no resultado usado pela interface. */
export function toCopilotResult(
  clientMessageEn: string,
  payload: CopilotApiPayload
): CopilotAnalysisResult {
  const needsConfirmation = Boolean(payload.needsDaniConfirmation);
  return {
    clientMessageEn: clientMessageEn.trim(),
    clientMessagePt: (payload.clientMessagePt ?? '').trim(),
    realIntentPt: (payload.realIntentPt ?? '').trim(),
    identifiedObjection: payload.identifiedObjection || 'duvida_sem_objeccao',
    recommendedStrategyPt: (payload.recommendedStrategyPt ?? '').trim(),
    nextMoveHintPt: (payload.nextMoveHintPt ?? '').trim(),
    replyEnglish: needsConfirmation ? '' : (payload.replyEnglish ?? '').trim(),
    replyPortuguese: needsConfirmation ? '' : (payload.replyPortuguese ?? '').trim(),
    needsDaniConfirmation: needsConfirmation,
    confirmWithDaniReasonPt: (payload.confirmWithDaniReasonPt ?? '').trim(),
    analyzedAt: new Date().toISOString(),
  };
}

export interface SentReplyInput {
  lead: LeadQuoteRecord;
  config: PricingConfig;
  today: string;
  clientMessageEn: string;
  result: CopilotAnalysisResult | null;
  replyEn: string;
  replyPt: string;
  nowIso?: string;
}

/**
 * Aplica no lead o turno "cliente disse X, respondemos Y": histórico, etapa,
 * próximo follow-up e marcação de preço enviado. Mesma regra do Copiloto.
 */
export function applySentReplyToLead(input: SentReplyInput): {
  updatedLead: LeadQuoteRecord;
  mappedObjection: ObjectionType | null;
  next: ReturnType<typeof getNextFollowUpAfterStep>;
} {
  const { lead, config, today, result, replyEn, replyPt } = input;
  const nowIso = input.nowIso ?? new Date().toISOString();
  const detectedObj = result?.identifiedObjection ?? 'duvida_sem_objeccao';
  const mappedObjection: ObjectionType | null =
    detectedObj !== 'duvida_sem_objeccao'
      ? (detectedObj as ObjectionType)
      : lead.objection;

  const next = getNextFollowUpAfterStep(
    lead.followUpStep,
    today,
    config.negotiation.defaultHibernateDate,
    mappedObjection
  );

  const updatedStage: NegotiationStage =
    mappedObjection === 'eu_te_aviso'
      ? 'Objeção'
      : lead.stage === 'Novo' || lead.stage === 'Aguardando fotos'
      ? mappedObjection && detectedObj !== 'duvida_sem_objeccao'
        ? 'Objeção'
        : 'Orçamento enviado'
      : next.nextStage ?? lead.stage;

  const historyEntry: LeadInteractionEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: nowIso,
    clientMessageEn: input.clientMessageEn.trim(),
    clientMessagePt: result?.clientMessagePt ?? '',
    realIntentPt: result?.realIntentPt ?? '',
    recommendedStrategyPt: result?.recommendedStrategyPt ?? '',
    objection: detectedObj,
    sentReplyEn: replyEn.trim(),
    sentReplyPt: replyPt.trim(),
    step: lead.followUpStep,
    kind: 'copilot_turn',
  };

  const updatedLead: LeadQuoteRecord = {
    ...lead,
    stage: updatedStage,
    status:
      updatedStage === 'Agendado' || updatedStage === 'Cliente fixo'
        ? 'Fechou'
        : updatedStage === 'Perdido'
        ? 'Perdeu'
        : 'Enviado',
    objection: mappedObjection,
    followUpStep: next.nextStep,
    nextFollowUpDate: next.nextDate,
    blockedUntilDate: next.blockedUntilDate,
    hibernateUntilDate: next.hibernateUntilDate ?? lead.hibernateUntilDate,
    firstInboundAt: lead.firstInboundAt ?? nowIso,
    lastInboundAt: nowIso,
    firstOutboundAt: lead.firstOutboundAt ?? nowIso,
    lastOutboundAt: nowIso,
    consecutiveOutboundCount: 1,
    priceAlreadySent: lead.priceAlreadySent || /\$\s*\d+/.test(replyEn),
    lastGeneratedMessage: {
      english: replyEn.trim(),
      portuguese: replyPt.trim(),
      generatedAt: nowIso,
      step: lead.followUpStep,
      objection: mappedObjection,
    },
    interactionHistory: [...(lead.interactionHistory ?? []), historyEntry],
  };

  return { updatedLead, mappedObjection, next };
}
