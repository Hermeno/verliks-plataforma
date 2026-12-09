import {
  CityFixedDayRule,
  FrequencyType,
  LeadInputState,
  LeadOrigin,
  PriceCalculationResult,
} from '../types/pricing';
import { DEFAULT_CITY_FIXED_DAYS } from '../data/defaultPricing';
import { formatOfficialCityName } from './cityFormatter';
import { resolveDateOptionsForCity } from './dateOptions';
import { CalendarAvailabilityResult } from './googleCalendarApi';
import { computeDeepCleanRangeMax } from './pricingEngine';

const FREQUENCY_PT: Record<FrequencyType, string> = {
  semanal: 'semanal',
  quinzenal: 'quinzenal',
  mensal: 'mensal',
};

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

function getBedroomCount(tierId: string, tierLabel: string): string {
  const idMatch = /^(\d+)/.exec(tierId.trim());
  if (idMatch) return idMatch[1];
  const labelMatch = /^(\d+)/.exec(tierLabel.trim());
  if (labelMatch) return labelMatch[1];
  return '2';
}

function formatOriginEn(origin: LeadOrigin | ''): string {
  if (!origin) return 'on [Origem]';
  switch (origin) {
    case 'Facebook':
      // Lead do formulário do anúncio (nunca dizer "grupo" aqui).
      return 'through our Facebook ad';
    case 'Thumbtack':
      return 'on Thumbtack';
    case 'Nextdoor':
      return 'on Nextdoor';
    case 'Site':
      return 'on our website';
    case 'Ligação':
      return 'on the phone';
    case 'Indicação':
      return 'on a referral';
    case 'Grupo do Facebook':
      return 'in a Facebook group';
    case 'WhatsApp':
      return 'on WhatsApp';
    case 'SMS':
      return 'by text';
    case 'Outro':
      return 'on our form';
    default:
      return `on ${origin}`;
  }
}

function formatOriginPt(origin: LeadOrigin | ''): string {
  if (!origin) return 'por [Origem]';
  switch (origin) {
    case 'Facebook':
      return 'pelo nosso anúncio no Facebook';
    case 'Thumbtack':
      return 'pelo Thumbtack';
    case 'Nextdoor':
      return 'pelo Nextdoor';
    case 'Site':
      return 'pelo site';
    case 'Ligação':
      return 'por ligação';
    case 'Indicação':
      return 'por indicação';
    case 'Grupo do Facebook':
      return 'num grupo do Facebook';
    case 'WhatsApp':
      return 'pelo WhatsApp';
    case 'SMS':
      return 'por mensagem de texto';
    case 'Outro':
      return 'por outro canal';
    default:
      return `por ${origin}`;
  }
}

function normalizeCityKey(raw: string): string {
  const cleaned = formatOfficialCityName(raw.split(',')[0] || '');
  return cleaned
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function isCityInServedList(
  city: string,
  servedCities: string[] = []
): boolean {
  const target = normalizeCityKey(city);
  if (!target) return false;
  return servedCities.some((item) => normalizeCityKey(item) === target);
}

function formatExtrasEn(
  input: LeadInputState,
  mode: 'standard' | 'deep_clean' | 'move_in_out',
  compact = false
): string {
  const items: string[] = [];
  if (mode === 'standard' && input.extras.forno) {
    items.push(compact ? 'oven' : 'inside oven');
  }
  if (mode !== 'move_in_out' && input.extras.geladeira) {
    items.push(compact ? 'fridge' : 'inside fridge');
  }
  if (mode === 'standard' && input.extras.janelas) {
    const qty = Math.max(1, Math.round(input.extras.windowCount || 1));
    items.push(`${qty} window${qty > 1 ? 's' : ''}`);
  }
  if (mode !== 'move_in_out' && input.extras.armarios) {
    items.push(compact ? 'cabinets' : 'inside cabinets');
  }
  if (input.extras.roupaDeCama) {
    items.push('bed linens');
  }
  return items.length > 0 ? items.join(', ') : '';
}

function formatExtrasPt(
  input: LeadInputState,
  mode: 'standard' | 'deep_clean' | 'move_in_out'
): string {
  const items: string[] = [];
  if (mode === 'standard' && input.extras.forno) items.push('forno por dentro');
  if (mode !== 'move_in_out' && input.extras.geladeira) {
    items.push('geladeira por dentro');
  }
  if (mode === 'standard' && input.extras.janelas) {
    const qty = Math.max(1, Math.round(input.extras.windowCount || 1));
    items.push(`${qty} janela${qty > 1 ? 's' : ''} e peitoris`);
  }
  if (mode !== 'move_in_out' && input.extras.armarios) {
    items.push('armários por dentro');
  }
  if (input.extras.roupaDeCama) {
    const beds = Math.max(1, Math.round(input.extras.bedCount || 1));
    items.push(`roupa de cama (${beds} cama${beds > 1 ? 's' : ''})`);
  }
  return items.length > 0 ? items.join(', ') : '';
}

/**
 * Picks the longest candidate that fits within 60 words; if all exceed 60,
 * picks the shortest candidate.
 */
/** Brinde da geladeira vale para leads que chegaram a partir de 08/12/2026 (meia-noite em CT). Igual a server/salesPlaybook.ts. */
export const FIRST_CLEANING_GIFT_START = '2026-12-08T05:00:00.000Z';

/**
 * O lead ganha a geladeira por dentro de presente na primeira limpeza?
 * Lead aberto da lista usa a data em que chegou; lead avulso (sem data) é de agora.
 */
export function isFirstCleaningGiftEligible(
  leadCreatedAt: string | undefined,
  referenceDate: Date = new Date()
): boolean {
  const created = leadCreatedAt ? Date.parse(leadCreatedAt) : referenceDate.getTime();
  const when = Number.isFinite(created) ? created : referenceDate.getTime();
  return when >= Date.parse(FIRST_CLEANING_GIFT_START);
}

export const QUOTE_WORD_LIMIT = 60;
/** Com o brinde da geladeira (frase de 12 palavras) a primeira mensagem pode ir até 72. */
export const QUOTE_WORD_LIMIT_WITH_GIFT = 72;

function pickWithinWordLimit(candidates: string[], maxWords = 60): string {
  for (const candidate of candidates) {
    if (countWords(candidate) <= maxWords) {
      return candidate;
    }
  }
  return candidates[candidates.length - 1];
}

export function buildQuoteMessages(
  input: LeadInputState,
  calc: PriceCalculationResult,
  finalPrimaryPrice: number,
  finalRecurringPrice: number | null,
  deepCleanRangeMarginPercent = 20,
  servedCities: string[] = [],
  referenceDate: Date = new Date(),
  cityFixedDays: CityFixedDayRule[] = DEFAULT_CITY_FIXED_DAYS,
  calendarAvailability?: CalendarAvailabilityResult | null
): { english: string; portuguese: string; maxWords: number } {
  const firstName = input.clientName.trim().split(/\s+/)[0] || '';
  // Sem nome: "Hi there" (nunca mandar marcador como [Nome] para a cliente).
  const nameDisplay = firstName || 'there';
  const greetingPt = firstName ? `Oi ${firstName},` : 'Oi,';

  const originEn = formatOriginEn(input.origin);
  const originPt = formatOriginPt(input.origin);

  const firstSentenceEn = `Hi ${nameDisplay}, this is Dany from Dany Clean Pro. You requested a cleaning quote ${originEn}.`;
  const firstSentencePt = `${greetingPt} aqui é a Dany da Dany Clean Pro. Você pediu um orçamento de limpeza ${originPt}.`;

  const bedrooms = getBedroomCount(
    calc.effectiveTier.id,
    calc.effectiveTier.label
  );
  const bedroomWordPt = Number(bedrooms) === 1 ? 'quarto' : 'quartos';
  const officialCity = formatOfficialCityName(input.city);
  // Sem cidade: a frase fica sem a cidade (nunca mandar [Cidade] para a cliente).
  const inCityEn = officialCity ? ` in ${officialCity}` : '';
  const inCityPt = officialCity ? ` em ${officialCity}` : '';
  const homeScopeEn = `For your ${bedrooms}-bedroom home${inCityEn}`;
  const homeScopePt = `Para sua casa de ${bedrooms} ${bedroomWordPt}${inCityPt}`;

  const showNeighborhoodProof =
    Boolean(officialCity) && isCityInServedList(officialCity, servedCities);
  const proofEn = showNeighborhoodProof
    ? ` We already clean homes in ${officialCity}.`
    : '';
  const proofPt = showNeighborhoodProof
    ? ` Já limpamos casas em ${officialCity}.`
    : '';

  // Brinde da geladeira (regra do Wagner, 09/12): já na primeira mensagem, logo depois do preço.
  // Não entra em visita avulsa nem em move-in/out (geladeira já faz parte) nem quando a
  // geladeira foi cobrada como extra.
  const giftApplies =
    isFirstCleaningGiftEligible(input.leadCreatedAt, referenceDate) &&
    !calc.isVisitaAvulsa &&
    input.serviceType !== 'move_in_out' &&
    !input.extras.geladeira;
  const giftEn = !giftApplies
    ? ''
    : input.serviceType === 'primeira_avulsa'
      ? ' Plus, it includes the inside of your fridge as a gift.'
      : ' Plus, the first one includes the inside of your fridge as a gift.';
  const giftPt = giftApplies
    ? ' Na primeira limpeza a geladeira por dentro vai de presente.'
    : '';
  // O brinde ganha espaço próprio: sem isso a mensagem cairia na versão curta e perderia
  // a origem e o próprio brinde.
  const wordLimit = giftApplies ? QUOTE_WORD_LIMIT_WITH_GIFT : QUOTE_WORD_LIMIT;
  const pick = (candidates: string[]) => pickWithinWordLimit(candidates, wordLimit);

  const resolvedCityDates = resolveDateOptionsForCity(
    officialCity,
    cityFixedDays,
    input.dayOption1,
    input.dayOption2,
    referenceDate
  );
  const [date1, date2] = resolvedCityDates.dates;

  const isCalendarVerified =
    Boolean(calendarAvailability?.verifiedAvailable) &&
    (calendarAvailability?.verifiedSlots.length ?? 0) > 0;
  const verifiedSlots = isCalendarVerified
    ? calendarAvailability!.verifiedSlots
    : [];

  let closingFullEn = '';
  let closingMediumEn = '';
  let closingCompactEn = '';
  let closingPt = '';

  if (isCalendarVerified && verifiedSlots.length >= 2) {
    closingFullEn = `I have an opening on ${verifiedSlots[0].en} or ${verifiedSlots[1].en}. Which works better for you?`;
    closingMediumEn = `I have an opening ${verifiedSlots[0].en} or ${verifiedSlots[1].en}. Which works better for you?`;
    closingCompactEn = `I have an opening ${verifiedSlots[0].en} or ${verifiedSlots[1].en}. Which works better for you?`;
    closingPt = `Tenho horário disponível em ${verifiedSlots[0].pt} ou ${verifiedSlots[1].pt}. Qual funciona melhor para você?`;
  } else if (isCalendarVerified && verifiedSlots.length === 1) {
    closingFullEn = `I have an opening on ${verifiedSlots[0].en}. Does that work for you?`;
    closingMediumEn = `I have an opening ${verifiedSlots[0].en}. Does that work for you?`;
    closingCompactEn = `I have an opening ${verifiedSlots[0].en}. Does that work?`;
    closingPt = `Tenho horário disponível em ${verifiedSlots[0].pt}. Esse horário funciona para você?`;
  } else {
    closingFullEn = `Would you prefer ${date1.en} or ${date2.en}, and what time works best so I can confirm availability?`;
    closingMediumEn = `Do you prefer ${date1.en} or ${date2.en}, and what time works best to confirm availability?`;
    closingCompactEn = `What day and time do you prefer so I can confirm availability?`;
    closingPt = `Qual dia e horário você prefere (como ${date1.pt} ou ${date2.pt}) para eu confirmar a disponibilidade?`;
  }

  const hasPromo = calc.promoPercent > 0;
  const promoTagEn = hasPromo ? ` (${calc.promoPercent}% off)` : '';
  const promoTagPt = hasPromo
    ? input.promoName.trim()
      ? ` (${calc.promoPercent}% de desconto, ${input.promoName.trim()})`
      : ` (${calc.promoPercent}% de desconto)`
    : '';

  if (calc.isVisitaAvulsa) {
    let serviceEn = '';
    let servicePt = '';
    if (input.visitaAvulsaOption === 'fogao_forno') {
      serviceEn = 'stove and inside oven cleaning';
      servicePt = 'limpeza de fogão e forno por dentro';
    } else if (input.visitaAvulsaOption === 'geladeira') {
      serviceEn = 'inside fridge cleaning';
      servicePt = 'limpeza da geladeira por dentro';
    } else if (input.visitaAvulsaOption === 'forno_geladeira') {
      serviceEn = 'inside oven and fridge cleaning';
      servicePt = 'limpeza de forno e geladeira por dentro';
    } else {
      const qty = Math.max(1, Math.round(input.extras.windowCount || 1));
      serviceEn = `window cleaning (${qty} window${qty > 1 ? 's' : ''})`;
      servicePt = `limpeza de janelas (${qty} janela${qty > 1 ? 's' : ''} e peitoris)`;
    }

    const english = pick([
      `${firstSentenceEn}\n\n${homeScopeEn}, ${serviceEn} is $${finalPrimaryPrice}${promoTagEn}.${proofEn} ${closingFullEn}`,
      `${firstSentenceEn}\n\n${homeScopeEn}, ${serviceEn} is $${finalPrimaryPrice}${promoTagEn}.${proofEn} ${closingMediumEn}`,
      `${firstSentenceEn}\n\n${homeScopeEn}, ${serviceEn} is $${finalPrimaryPrice}.${proofEn} ${closingCompactEn}`,
      `Hi ${nameDisplay}, Dany from Dany Clean Pro here. ${homeScopeEn}, ${serviceEn} is $${finalPrimaryPrice}. ${closingCompactEn}`,
    ]);

    const portuguese = `${firstSentencePt}\n\n${homeScopePt}, o serviço de ${servicePt} fica $${finalPrimaryPrice}${promoTagPt}.${proofPt} ${closingPt}`;

    return { english, portuguese, maxWords: wordLimit };
  }

  if (input.serviceType === 'recorrente') {
    const freqPt = FREQUENCY_PT[input.frequency];
    const hasReliableRecurring =
      typeof finalRecurringPrice === 'number' &&
      Number.isFinite(finalRecurringPrice) &&
      finalRecurringPrice > 0;
    const recurringAmount = hasReliableRecurring ? finalRecurringPrice : null;

    const extrasFull = formatExtrasEn(input, 'standard', false);
    const extrasCompact = formatExtrasEn(input, 'standard', true);
    const extrasPt = formatExtrasPt(input, 'standard');
    const extrasFullClause = extrasFull ? ` (including ${extrasFull})` : '';
    const extrasCompactClause = extrasCompact
      ? ` (incl. ${extrasCompact})`
      : '';
    const extrasLinePt = extrasPt ? ` (incluindo ${extrasPt})` : '';

    if (input.frequency === 'mensal') {
      const biweeklyOption =
        calc.biweeklyTablePrice ?? calc.effectiveTier.quinzenal;
      const biweeklyLongEn = `or $${biweeklyOption} a visit every other week`;
      const biweeklyShortEn = `or $${biweeklyOption} every other week`;
      const biweeklyClausePt = `ou $${biweeklyOption} por visita se preferir a cada duas semanas`;

      if (recurringAmount !== null) {
        const english = pick([
          `${firstSentenceEn}\n\n${homeScopeEn}, your first cleaning${extrasFullClause} is $${finalPrimaryPrice}${promoTagEn} and after that it's $${recurringAmount} once a month, ${biweeklyLongEn}.${giftEn}${proofEn} ${closingFullEn}`,
          `${firstSentenceEn}\n\n${homeScopeEn}, your first cleaning${extrasCompactClause} is $${finalPrimaryPrice}${promoTagEn}, then $${recurringAmount} a month, ${biweeklyLongEn}.${giftEn}${proofEn} ${closingMediumEn}`,
          `${firstSentenceEn}\n\n${homeScopeEn}, the first cleaning is $${finalPrimaryPrice}${promoTagEn}, then $${recurringAmount} a month or $${biweeklyOption} every other week.${giftEn}${proofEn} ${closingMediumEn}`,
          `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning is $${finalPrimaryPrice}${promoTagEn}, monthly $${recurringAmount}, ${biweeklyShortEn}.${giftEn}${proofEn} ${closingCompactEn}`,
          `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning $${finalPrimaryPrice}, monthly $${recurringAmount}, ${biweeklyShortEn}.${giftEn}${proofEn} ${closingCompactEn}`,
          `Hi ${nameDisplay}, Dany from Dany Clean Pro here. ${bedrooms}-bedroom home${inCityEn}: first cleaning $${finalPrimaryPrice}, monthly $${recurringAmount}, ${biweeklyShortEn}. ${closingCompactEn}`,
        ]);

        const portuguese = `${firstSentencePt}\n\n${homeScopePt}, sua primeira limpeza${extrasLinePt} fica $${finalPrimaryPrice}${promoTagPt} e as visitas mensais ficam $${recurringAmount}, ${biweeklyClausePt}.${giftPt}${proofPt} ${closingPt}`;

        return { english, portuguese, maxWords: wordLimit };
      }

      const english = pick([
        `${firstSentenceEn}\n\n${homeScopeEn}, your first cleaning${extrasFullClause} is $${finalPrimaryPrice}${promoTagEn}, and I will confirm your monthly rate.${giftEn}${proofEn} ${closingFullEn}`,
        `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning${extrasCompactClause} is $${finalPrimaryPrice}${promoTagEn}, and I will confirm your monthly rate.${giftEn}${proofEn} ${closingCompactEn}`,
        `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning $${finalPrimaryPrice}, and I will confirm the monthly rate.${giftEn}${proofEn} ${closingCompactEn}`,
      ]);
      const portuguese = `${firstSentencePt}\n\n${homeScopePt}, sua primeira limpeza${extrasLinePt} fica $${finalPrimaryPrice}${promoTagPt}, e confirmo com você o valor das visitas mensais.${giftPt}${proofPt} ${closingPt}`;
      return { english, portuguese, maxWords: wordLimit };
    }

    if (recurringAmount !== null) {
      const recurringPhraseFullEn =
        input.frequency === 'quinzenal'
          ? `after that it's $${recurringAmount} every other week`
          : `after that it's $${recurringAmount} a week`;
      const recurringPhraseShortEn =
        input.frequency === 'quinzenal'
          ? `every other week is $${recurringAmount}`
          : `weekly is $${recurringAmount}`;

      const english = pick([
        `${firstSentenceEn}\n\n${homeScopeEn}, your first cleaning${extrasFullClause} is $${finalPrimaryPrice}${promoTagEn} and ${recurringPhraseFullEn}.${giftEn}${proofEn} ${closingFullEn}`,
        `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning${extrasCompactClause} is $${finalPrimaryPrice}${promoTagEn} and ${recurringPhraseShortEn}.${giftEn}${proofEn} ${closingMediumEn}`,
        `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning is $${finalPrimaryPrice}${promoTagEn} and ${recurringPhraseShortEn}.${giftEn}${proofEn} ${closingCompactEn}`,
        `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning $${finalPrimaryPrice}, ${recurringPhraseShortEn}.${giftEn}${proofEn} ${closingCompactEn}`,
        `Hi ${nameDisplay}, Dany from Dany Clean Pro here. ${bedrooms}-bedroom home${inCityEn}: first cleaning $${finalPrimaryPrice}, ${recurringPhraseShortEn}. ${closingCompactEn}`,
      ]);

      const portuguese = `${firstSentencePt}\n\n${homeScopePt}, sua primeira limpeza${extrasLinePt} fica $${finalPrimaryPrice}${promoTagPt} e a manutenção ${freqPt} fica $${recurringAmount} por visita.${giftPt}${proofPt} ${closingPt}`;

      return { english, portuguese, maxWords: wordLimit };
    }

    const freqLabelEn =
      input.frequency === 'quinzenal' ? 'every other week' : 'weekly';
    const english = pick([
      `${firstSentenceEn}\n\n${homeScopeEn}, your first cleaning${extrasFullClause} is $${finalPrimaryPrice}${promoTagEn}, and I will confirm your ${freqLabelEn} rate.${giftEn}${proofEn} ${closingFullEn}`,
      `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning${extrasCompactClause} is $${finalPrimaryPrice}${promoTagEn}, and I will confirm the ${freqLabelEn} rate.${giftEn}${proofEn} ${closingCompactEn}`,
      `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning $${finalPrimaryPrice}, and I will confirm the recurring rate.${giftEn}${proofEn} ${closingCompactEn}`,
    ]);
    const portuguese = `${firstSentencePt}\n\n${homeScopePt}, sua primeira limpeza${extrasLinePt} fica $${finalPrimaryPrice}${promoTagPt}, e confirmo com você o valor por visita ${freqPt}.${giftPt}${proofPt} ${closingPt}`;
    return { english, portuguese, maxWords: wordLimit };
  }

  if (input.serviceType === 'deep_clean') {
    const rangeMin = finalPrimaryPrice;
    const rangeMax = Math.max(
      rangeMin,
      computeDeepCleanRangeMax(rangeMin, deepCleanRangeMarginPercent)
    );
    // Regra do Wagner (08/12): nunca "deep clean" para a cliente, sempre "first cleaning";
    // limpeza pesada só em faixa de preço, o valor exato vem depois das fotos ou da visita.
    const deepIntroEn = `Hi ${nameDisplay}, this is Dany from Dany Clean Pro. You requested a cleaning quote ${originEn}.`;
    const deepIntroPt = `${greetingPt} aqui é a Dany da Dany Clean Pro. Você pediu um orçamento de limpeza ${originPt}.`;
    const deepScopeEn = `For your ${bedrooms}-bedroom home, the first cleaning is usually $${rangeMin} to $${rangeMax}${promoTagEn}.`;

    const english = pick([
      `${deepIntroEn}\n\n${deepScopeEn}${giftEn} Could you text me 2 to 4 photos of the kitchen, bathroom and living room? Send it just as it is, no need to tidy up. We've seen it all. It's only so we can give you an exact price. If you'd rather, I can stop by.`,
      `${deepIntroEn}\n\n${deepScopeEn}${giftEn} Could you text me 2 to 4 photos, just as it is? No need to tidy up, we've seen it all. It's only for an exact price. Or I can stop by.`,
      `${deepIntroEn}\n\n${deepScopeEn}${giftEn} Could you send 2 to 4 photos of the kitchen and bathroom, just as it is? It's only for an exact price. Or I can stop by.`,
    ]);

    const portuguese = `${deepIntroPt}\n\nPara sua casa de ${bedrooms} ${bedroomWordPt} geralmente fica de $${rangeMin} a $${rangeMax}${promoTagPt} na primeira limpeza.${giftPt} Pode me mandar de 2 a 4 fotos da cozinha, banheiro e sala? Manda do jeito que está, não precisa arrumar. A gente já viu de tudo. É só para te passar o preço exato. Se preferir, posso passar aí.`;

    return { english, portuguese, maxWords: wordLimit };
  }

  if (input.serviceType === 'move_in_out') {
    const extraAddons = formatExtrasEn(input, 'move_in_out', true);
    const addonsEn = extraAddons ? `, ${extraAddons}` : '';
    const extraAddonsPt = formatExtrasPt(input, 'move_in_out');
    const addonsPt = extraAddonsPt ? ` Além de ${extraAddonsPt}.` : '';

    const english = pick([
      `${firstSentenceEn}\n\n${homeScopeEn}, move-in and move-out cleaning is $${finalPrimaryPrice}${promoTagEn} (includes oven, fridge, cabinets, windows${addonsEn}).${giftEn}${proofEn} ${closingFullEn}`,
      `${firstSentenceEn}\n\n${homeScopeEn}, move-in and move-out is $${finalPrimaryPrice}${promoTagEn} (oven, fridge, cabinets, windows included).${giftEn}${proofEn} ${closingMediumEn}`,
      `${firstSentenceEn}\n\n${homeScopeEn}, move-in and move-out is $${finalPrimaryPrice} (oven, fridge, cabinets, windows).${giftEn}${proofEn} ${closingCompactEn}`,
      `Hi ${nameDisplay}, Dany from Dany Clean Pro here. ${bedrooms}-bedroom move-in or move-out cleaning${inCityEn} is $${finalPrimaryPrice} (oven, fridge, cabinets, windows). ${closingCompactEn}`,
    ]);

    const portuguese = `${firstSentencePt}\n\n${homeScopePt}, a limpeza move-in e move-out fica $${finalPrimaryPrice}${promoTagPt}, já incluindo forno, geladeira, armários e janelas por dentro.${addonsPt}${proofPt} ${closingPt}`;

    return { english, portuguese, maxWords: wordLimit };
  }

  // Primeira limpeza avulsa
  const extrasFull = formatExtrasEn(input, 'standard', false);
  const extrasCompact = formatExtrasEn(input, 'standard', true);
  const extrasPt = formatExtrasPt(input, 'standard');
  const extrasFullClause = extrasFull ? ` (including ${extrasFull})` : '';
  const extrasCompactClause = extrasCompact ? ` (incl. ${extrasCompact})` : '';
  const extrasPtClause = extrasPt ? ` (incluindo ${extrasPt})` : '';

  const english = pick([
    `${firstSentenceEn}\n\n${homeScopeEn}, your cleaning total${extrasFullClause} is $${finalPrimaryPrice}${promoTagEn}.${giftEn}${proofEn} ${closingFullEn}`,
    `${firstSentenceEn}\n\n${homeScopeEn}, your cleaning total${extrasCompactClause} is $${finalPrimaryPrice}${promoTagEn}.${giftEn}${proofEn} ${closingMediumEn}`,
    `${firstSentenceEn}\n\n${homeScopeEn}, cleaning is $${finalPrimaryPrice}.${giftEn}${proofEn} ${closingCompactEn}`,
    `Hi ${nameDisplay}, Dany from Dany Clean Pro here. ${bedrooms}-bedroom cleaning${inCityEn} is $${finalPrimaryPrice}. ${closingCompactEn}`,
  ]);

  const portuguese = `${firstSentencePt}\n\n${homeScopePt}, sua limpeza${extrasPtClause} fica $${finalPrimaryPrice}${promoTagPt}.${giftPt}${proofPt} ${closingPt}`;

  return { english, portuguese, maxWords: wordLimit };
}
