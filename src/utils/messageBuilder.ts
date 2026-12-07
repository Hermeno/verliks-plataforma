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
      return 'on Facebook';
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
      return 'pelo Facebook';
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
): { english: string; portuguese: string } {
  const firstName = input.clientName.trim().split(/\s+/)[0] || '';
  // Sem nome: "Hi there" (nunca mandar marcador como [Nome] para a cliente).
  const nameDisplay = firstName || 'there';
  const greetingPt = firstName ? `Oi ${firstName},` : 'Oi,';

  const originEn = formatOriginEn(input.origin);
  const originPt = formatOriginPt(input.origin);

  const firstSentenceEn = `Hi ${nameDisplay}, this is Dani from Dany Clean Pro. You requested a cleaning quote ${originEn}.`;
  const firstSentencePt = `${greetingPt} aqui é a Dani da Dany Clean Pro. Você pediu um orçamento de limpeza ${originPt}.`;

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

    const english = pickWithinWordLimit([
      `${firstSentenceEn}\n\n${homeScopeEn}, ${serviceEn} is $${finalPrimaryPrice}${promoTagEn}.${proofEn} ${closingFullEn}`,
      `${firstSentenceEn}\n\n${homeScopeEn}, ${serviceEn} is $${finalPrimaryPrice}${promoTagEn}.${proofEn} ${closingMediumEn}`,
      `${firstSentenceEn}\n\n${homeScopeEn}, ${serviceEn} is $${finalPrimaryPrice}.${proofEn} ${closingCompactEn}`,
      `Hi ${nameDisplay}, Dani from Dany Clean Pro here. ${homeScopeEn}, ${serviceEn} is $${finalPrimaryPrice}. ${closingCompactEn}`,
    ]);

    const portuguese = `${firstSentencePt}\n\n${homeScopePt}, o serviço de ${servicePt} fica $${finalPrimaryPrice}${promoTagPt}.${proofPt} ${closingPt}`;

    return { english, portuguese };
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
      const biweeklyLongEn = `or $${biweeklyOption} a visit if you'd like it every two weeks`;
      const biweeklyShortEn = `or $${biweeklyOption} every other week`;
      const biweeklyClausePt = `ou $${biweeklyOption} por visita se preferir a cada duas semanas`;

      if (recurringAmount !== null) {
        const english = pickWithinWordLimit([
          `${firstSentenceEn}\n\n${homeScopeEn}, your first cleaning${extrasFullClause} is $${finalPrimaryPrice}${promoTagEn} and monthly visits are $${recurringAmount}, ${biweeklyLongEn}.${proofEn} ${closingFullEn}`,
          `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning${extrasCompactClause} is $${finalPrimaryPrice}${promoTagEn} and monthly is $${recurringAmount}, ${biweeklyLongEn}.${proofEn} ${closingMediumEn}`,
          `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning $${finalPrimaryPrice}${promoTagEn}, monthly $${recurringAmount}, ${biweeklyShortEn}.${proofEn} ${closingMediumEn}`,
          `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning is $${finalPrimaryPrice}${promoTagEn}, monthly $${recurringAmount}, ${biweeklyShortEn}.${proofEn} ${closingCompactEn}`,
          `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning $${finalPrimaryPrice}, monthly $${recurringAmount}, ${biweeklyShortEn}.${proofEn} ${closingCompactEn}`,
          `Hi ${nameDisplay}, Dani from Dany Clean Pro here. ${bedrooms}-bedroom home${inCityEn}: first cleaning $${finalPrimaryPrice}, monthly $${recurringAmount}, ${biweeklyShortEn}. ${closingCompactEn}`,
        ]);

        const portuguese = `${firstSentencePt}\n\n${homeScopePt}, sua primeira limpeza${extrasLinePt} fica $${finalPrimaryPrice}${promoTagPt} e as visitas mensais ficam $${recurringAmount}, ${biweeklyClausePt}.${proofPt} ${closingPt}`;

        return { english, portuguese };
      }

      const english = pickWithinWordLimit([
        `${firstSentenceEn}\n\n${homeScopeEn}, your first cleaning${extrasFullClause} is $${finalPrimaryPrice}${promoTagEn}, and I will confirm your monthly rate.${proofEn} ${closingFullEn}`,
        `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning${extrasCompactClause} is $${finalPrimaryPrice}${promoTagEn}, and I will confirm your monthly rate.${proofEn} ${closingCompactEn}`,
        `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning $${finalPrimaryPrice}, and I will confirm the monthly rate.${proofEn} ${closingCompactEn}`,
      ]);
      const portuguese = `${firstSentencePt}\n\n${homeScopePt}, sua primeira limpeza${extrasLinePt} fica $${finalPrimaryPrice}${promoTagPt}, e confirmo com você o valor das visitas mensais.${proofPt} ${closingPt}`;
      return { english, portuguese };
    }

    if (recurringAmount !== null) {
      const recurringPhraseFullEn =
        input.frequency === 'quinzenal'
          ? `visits every other week are $${recurringAmount} per visit`
          : `ongoing weekly visits are $${recurringAmount} per visit`;
      const recurringPhraseShortEn =
        input.frequency === 'quinzenal'
          ? `every other week is $${recurringAmount}`
          : `weekly is $${recurringAmount}`;

      const english = pickWithinWordLimit([
        `${firstSentenceEn}\n\n${homeScopeEn}, your first cleaning${extrasFullClause} is $${finalPrimaryPrice}${promoTagEn} and ${recurringPhraseFullEn}.${proofEn} ${closingFullEn}`,
        `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning${extrasCompactClause} is $${finalPrimaryPrice}${promoTagEn} and ${recurringPhraseShortEn}.${proofEn} ${closingMediumEn}`,
        `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning is $${finalPrimaryPrice}${promoTagEn} and ${recurringPhraseShortEn}.${proofEn} ${closingCompactEn}`,
        `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning $${finalPrimaryPrice}, ${recurringPhraseShortEn}.${proofEn} ${closingCompactEn}`,
        `Hi ${nameDisplay}, Dani from Dany Clean Pro here. ${bedrooms}-bedroom home${inCityEn}: first cleaning $${finalPrimaryPrice}, ${recurringPhraseShortEn}. ${closingCompactEn}`,
      ]);

      const portuguese = `${firstSentencePt}\n\n${homeScopePt}, sua primeira limpeza${extrasLinePt} fica $${finalPrimaryPrice}${promoTagPt} e a manutenção ${freqPt} fica $${recurringAmount} por visita.${proofPt} ${closingPt}`;

      return { english, portuguese };
    }

    const freqLabelEn =
      input.frequency === 'quinzenal' ? 'every other week' : 'weekly';
    const english = pickWithinWordLimit([
      `${firstSentenceEn}\n\n${homeScopeEn}, your first cleaning${extrasFullClause} is $${finalPrimaryPrice}${promoTagEn}, and I will confirm your ${freqLabelEn} rate.${proofEn} ${closingFullEn}`,
      `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning${extrasCompactClause} is $${finalPrimaryPrice}${promoTagEn}, and I will confirm the ${freqLabelEn} rate.${proofEn} ${closingCompactEn}`,
      `${firstSentenceEn}\n\n${homeScopeEn}, first cleaning $${finalPrimaryPrice}, and I will confirm the recurring rate.${proofEn} ${closingCompactEn}`,
    ]);
    const portuguese = `${firstSentencePt}\n\n${homeScopePt}, sua primeira limpeza${extrasLinePt} fica $${finalPrimaryPrice}${promoTagPt}, e confirmo com você o valor por visita ${freqPt}.${proofPt} ${closingPt}`;
    return { english, portuguese };
  }

  if (input.serviceType === 'deep_clean') {
    const rangeMin = finalPrimaryPrice;
    const rangeMax = Math.max(
      rangeMin,
      computeDeepCleanRangeMax(rangeMin, deepCleanRangeMarginPercent)
    );
    const deepIntroEn = `Hi ${nameDisplay}, this is Dani from Dany Clean Pro. You requested a deep cleaning quote ${originEn}.`;
    const deepIntroPt = `${greetingPt} aqui é a Dani da Dany Clean Pro. Você pediu um orçamento de deep cleaning ${originPt}.`;
    const deepScopeEn = `For your ${bedrooms}-bedroom home it's usually $${rangeMin} to $${rangeMax}${promoTagEn}.`;

    const english = pickWithinWordLimit([
      `${deepIntroEn}\n\n${deepScopeEn} For an exact price, could you text me 3 photos or a short video of the kitchen, main bathroom and living room? No need to tidy up first. If you'd rather, I can stop by.`,
      `${deepIntroEn}\n\n${deepScopeEn} For an exact price, could you text me 3 photos or a video of the kitchen, main bathroom and living room? No need to tidy up first. If you'd rather, I can stop by.`,
      `${deepIntroEn}\n\n${deepScopeEn} For an exact price, could you text me 3 photos or a video of the kitchen, main bathroom and living room? No need to tidy up first. Or I can stop by.`,
      `${deepIntroEn}\n\n${deepScopeEn} For an exact price, send 3 photos or a video of the kitchen, main bath and living room? No need to tidy first. Or I can stop by.`,
    ]);

    const portuguese = `${deepIntroPt}\n\nPara sua casa de ${bedrooms} ${bedroomWordPt} geralmente fica de $${rangeMin} a $${rangeMax}${promoTagPt}. Para fechar o valor exato, pode me enviar 3 fotos ou um vídeo curto da cozinha, banheiro principal e sala? Não precisa arrumar antes. Se preferir, posso passar aí.`;

    return { english, portuguese };
  }

  if (input.serviceType === 'move_in_out') {
    const extraAddons = formatExtrasEn(input, 'move_in_out', true);
    const addonsEn = extraAddons ? `, ${extraAddons}` : '';
    const extraAddonsPt = formatExtrasPt(input, 'move_in_out');
    const addonsPt = extraAddonsPt ? ` Além de ${extraAddonsPt}.` : '';

    const english = pickWithinWordLimit([
      `${firstSentenceEn}\n\n${homeScopeEn}, move-in and move-out cleaning is $${finalPrimaryPrice}${promoTagEn} (includes oven, fridge, cabinets, windows${addonsEn}).${proofEn} ${closingFullEn}`,
      `${firstSentenceEn}\n\n${homeScopeEn}, move-in and move-out is $${finalPrimaryPrice}${promoTagEn} (oven, fridge, cabinets, windows included).${proofEn} ${closingMediumEn}`,
      `${firstSentenceEn}\n\n${homeScopeEn}, move-in and move-out is $${finalPrimaryPrice} (oven, fridge, cabinets, windows).${proofEn} ${closingCompactEn}`,
      `Hi ${nameDisplay}, Dani from Dany Clean Pro here. ${bedrooms}-bedroom move-in or move-out cleaning${inCityEn} is $${finalPrimaryPrice} (oven, fridge, cabinets, windows). ${closingCompactEn}`,
    ]);

    const portuguese = `${firstSentencePt}\n\n${homeScopePt}, a limpeza move-in e move-out fica $${finalPrimaryPrice}${promoTagPt}, já incluindo forno, geladeira, armários e janelas por dentro.${addonsPt}${proofPt} ${closingPt}`;

    return { english, portuguese };
  }

  // Primeira limpeza avulsa
  const extrasFull = formatExtrasEn(input, 'standard', false);
  const extrasCompact = formatExtrasEn(input, 'standard', true);
  const extrasPt = formatExtrasPt(input, 'standard');
  const extrasFullClause = extrasFull ? ` (including ${extrasFull})` : '';
  const extrasCompactClause = extrasCompact ? ` (incl. ${extrasCompact})` : '';
  const extrasPtClause = extrasPt ? ` (incluindo ${extrasPt})` : '';

  const english = pickWithinWordLimit([
    `${firstSentenceEn}\n\n${homeScopeEn}, your cleaning total${extrasFullClause} is $${finalPrimaryPrice}${promoTagEn}.${proofEn} ${closingFullEn}`,
    `${firstSentenceEn}\n\n${homeScopeEn}, your cleaning total${extrasCompactClause} is $${finalPrimaryPrice}${promoTagEn}.${proofEn} ${closingMediumEn}`,
    `${firstSentenceEn}\n\n${homeScopeEn}, cleaning is $${finalPrimaryPrice}.${proofEn} ${closingCompactEn}`,
    `Hi ${nameDisplay}, Dani from Dany Clean Pro here. ${bedrooms}-bedroom cleaning${inCityEn} is $${finalPrimaryPrice}. ${closingCompactEn}`,
  ]);

  const portuguese = `${firstSentencePt}\n\n${homeScopePt}, sua limpeza${extrasPtClause} fica $${finalPrimaryPrice}${promoTagPt}.${proofPt} ${closingPt}`;

  return { english, portuguese };
}
