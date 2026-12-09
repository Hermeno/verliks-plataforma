// Promoções das mensagens (Configurações > Promoções).
//
// Fonte única do que a calculadora pode oferecer à cliente: brinde (ex.: geladeira
// por dentro), desconto em % ou valor em $ off. Sem promoção ativa que valha para o
// lead, NENHUMA mensagem cita brinde ou desconto.
//
// Este arquivo é puro (sem Node, sem navegador): o servidor e o app usam o mesmo
// código. Sem "parameter properties", enum ou namespace (o servidor roda com
// `node server.ts`, que só remove tipos).

export type PromotionType = 'brinde' | 'percent' | 'dollar_off';

export interface PromotionConfig {
  id: string;
  /** Nome interno e da oferta, ex.: "Geladeira por dentro", "Black Friday". */
  name: string;
  active: boolean;
  type: PromotionType;
  /** Brinde em inglês, como entra na frase: "the inside of your fridge". */
  giftEn: string;
  /** Brinde em português: "a geladeira por dentro". */
  giftPt: string;
  /** Desconto em % (tipo percent). */
  percent: number;
  /** Valor em dólar (tipo dollar_off). */
  amountOff: number;
  /** Vale só na primeira limpeza. */
  firstCleaningOnly: boolean;
  /** Só para leads que chegaram a partir deste dia (AAAA-MM-DD, horário de CT). Vazio = todos. */
  leadsFrom: string;
  /** Último dia da promoção (AAAA-MM-DD, horário de CT). Vazio = sem fim. */
  expiresAt: string;
  /**
   * Não oferece o brinde quando o mesmo item já foi cobrado como extra ou já faz
   * parte do serviço (ex.: geladeira no move-in/out). Vazio = sempre oferece.
   */
  skipIfExtra: '' | 'geladeira' | 'forno' | 'armarios';
}

export const MAX_PROMOTIONS = 10;

/** Mantém o comportamento de antes (brinde da geladeira para leads de 08/12/2026 em diante). */
export const DEFAULT_PROMOTIONS: PromotionConfig[] = [
  {
    id: 'geladeira-por-dentro',
    name: 'Geladeira por dentro',
    active: true,
    type: 'brinde',
    giftEn: 'the inside of your fridge',
    giftPt: 'a geladeira por dentro',
    percent: 0,
    amountOff: 0,
    firstCleaningOnly: true,
    leadsFrom: '2026-12-08',
    expiresAt: '',
    skipIfExtra: 'geladeira',
  },
];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[\[\]{}<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function cleanDate(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  return DATE_RE.test(text) && Number.isFinite(Date.parse(`${text}T12:00:00Z`)) ? text : '';
}

function cleanNumber(value: unknown, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(max, Math.round(n * 100) / 100);
}

/** Aceita só o formato conhecido; descarta o que estiver quebrado. */
export function sanitizePromotions(raw: unknown): PromotionConfig[] {
  if (!Array.isArray(raw)) return [];
  const out: PromotionConfig[] = [];
  const ids = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const type: PromotionType =
      r.type === 'percent' || r.type === 'dollar_off' ? r.type : 'brinde';
    const name = cleanText(r.name, 60);
    let id = cleanText(r.id, 60).replace(/[^a-zA-Z0-9_-]/g, '') || `promo-${out.length + 1}`;
    while (ids.has(id)) id = `${id}-x`;
    const promo: PromotionConfig = {
      id,
      name: name || 'Promoção',
      active: r.active === true,
      type,
      giftEn: cleanText(r.giftEn, 80),
      giftPt: cleanText(r.giftPt, 80),
      percent: cleanNumber(r.percent, 90),
      amountOff: cleanNumber(r.amountOff, 5000),
      firstCleaningOnly: r.firstCleaningOnly !== false,
      leadsFrom: cleanDate(r.leadsFrom),
      expiresAt: cleanDate(r.expiresAt),
      skipIfExtra:
        r.skipIfExtra === 'geladeira' || r.skipIfExtra === 'forno' || r.skipIfExtra === 'armarios'
          ? r.skipIfExtra
          : '',
    };
    ids.add(promo.id);
    out.push(promo);
    if (out.length >= MAX_PROMOTIONS) break;
  }
  return out;
}

/** O que falta para a promoção poder ser usada (vazio = pronta). */
export function promotionProblems(promo: PromotionConfig): string[] {
  const problems: string[] = [];
  if (promo.type === 'brinde' && (!promo.giftEn || !promo.giftPt)) {
    problems.push('escreva o brinde em inglês e em português');
  }
  if (promo.type === 'percent' && !(promo.percent > 0)) problems.push('informe a % de desconto');
  if (promo.type === 'dollar_off' && !(promo.amountOff > 0)) problems.push('informe o valor em $');
  if (promo.leadsFrom && promo.expiresAt && promo.expiresAt < promo.leadsFrom) {
    problems.push('a data final está antes da data inicial');
  }
  return problems;
}

/** Dia de hoje em Connecticut (AAAA-MM-DD). */
export function ctDateString(date: Date): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
    return DATE_RE.test(parts) ? parts : date.toISOString().slice(0, 10);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export interface PromotionLeadContext {
  /** Quando o lead chegou (ISO). Vazio = lead digitado agora. */
  leadCreatedAt?: string | null;
  now?: Date;
  /** Itens que já estão no serviço/cobrados como extra (ex.: ['geladeira']). */
  extrasIncluded?: string[];
  /** Visita avulsa (só forno, só geladeira...) não recebe promoção de 1ª limpeza. */
  isSingleTask?: boolean;
}

/** Promoção ativa, completa e dentro das datas que vale para este lead (a 1ª da lista ganha). */
export function pickPromotionForLead(
  promotions: PromotionConfig[],
  ctx: PromotionLeadContext = {}
): PromotionConfig | null {
  const now = ctx.now || new Date();
  const today = ctDateString(now);
  const createdMs = ctx.leadCreatedAt ? Date.parse(ctx.leadCreatedAt) : NaN;
  const leadDay = ctDateString(Number.isFinite(createdMs) ? new Date(createdMs) : now);
  const extras = new Set((ctx.extrasIncluded || []).map((e) => e.toLowerCase()));
  for (const promo of promotions) {
    if (!promo.active || promotionProblems(promo).length > 0) continue;
    if (promo.expiresAt && today > promo.expiresAt) continue;
    if (promo.leadsFrom && leadDay < promo.leadsFrom) continue;
    if (promo.firstCleaningOnly && ctx.isSingleTask) continue;
    if (promo.type === 'brinde' && promo.skipIfExtra && extras.has(promo.skipIfExtra)) continue;
    return promo;
  }
  return null;
}

/** Preço da 1ª limpeza com o desconto (null quando não há desconto ou preço). */
export function discountedPrice(promo: PromotionConfig | null, price: number | null | undefined): number | null {
  if (!promo || typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return null;
  if (promo.type === 'percent') return Math.max(0, Math.round(price * (1 - promo.percent / 100)));
  if (promo.type === 'dollar_off') return Math.max(0, Math.round(price - promo.amountOff));
  return null;
}

function lastWord(text: string): string {
  const words = text.toLowerCase().match(/[a-z]{3,}/g) || [];
  return words[words.length - 1] || '';
}

/** Já falou desta promoção na conversa? Então não repete. */
export function promotionAlreadyMentioned(promo: PromotionConfig, previousMessages: string[]): boolean {
  const name = promo.name.toLowerCase();
  const giftWord = lastWord(promo.giftEn);
  return previousMessages.some((raw) => {
    const m = (raw || '').toLowerCase();
    if (!m) return false;
    if (name.length >= 4 && m.includes(name)) return true;
    if (promo.type === 'brinde') {
      return Boolean(giftWord) && m.includes(giftWord) && /\b(gift|free|on us|included|includes)\b/.test(m);
    }
    if (promo.type === 'percent') return m.includes(`${promo.percent}%`);
    return m.includes(`$${promo.amountOff} off`) || m.includes(`$${Math.round(promo.amountOff)} off`);
  });
}

function describeOfferPt(promo: PromotionConfig): string {
  const scope = promo.firstCleaningOnly ? 'na PRIMEIRA limpeza' : 'na limpeza';
  if (promo.type === 'brinde') return `${scope} a gente faz ${promo.giftPt} de presente (brinde, NÃO é desconto)`;
  if (promo.type === 'percent') return `${promo.percent}% de desconto ${scope}`;
  return `$${promo.amountOff} off ${scope}`;
}

function exampleEn(promo: PromotionConfig, finalPrice: number | null): string {
  const first = promo.firstCleaningOnly ? 'your first cleaning' : 'your cleaning';
  if (promo.type === 'brinde') return `"Plus, ${first} includes ${promo.giftEn} as a gift."`;
  if (finalPrice !== null) return `"With our ${promo.name} offer, ${first} comes to $${finalPrice}."`;
  return promo.type === 'percent'
    ? `"With our ${promo.name} offer, ${first} is ${promo.percent}% off."`
    : `"With our ${promo.name} offer, ${first} is $${promo.amountOff} off."`;
}

/**
 * Regra que vai no pedido ao Claude. Sem promoção: proíbe brinde e desconto.
 * Com promoção: diz exatamente o que oferecer, quando e uma vez só.
 */
export function buildPromotionRule(
  promo: PromotionConfig | null,
  options: { priceAlreadySent: boolean; alreadyMentioned: boolean; finalPrimary?: number | null }
): string {
  if (!promo) {
    return 'PROMOÇÃO: nenhuma promoção ativa vale para este lead (Configurações > Promoções). PROIBIDO oferecer brinde, presente, desconto, "off" ou promoção.';
  }
  const finalPrice = discountedPrice(promo, options.finalPrimary ?? null);
  const until = promo.expiresAt ? ` Vale até ${promo.expiresAt}.` : '';
  const priceLine =
    finalPrice !== null && typeof options.finalPrimary === 'number'
      ? ` Preço da tabela $${Math.round(options.finalPrimary)}; com a promoção fica $${finalPrice}. Use EXATAMENTE esses valores, nunca outro.`
      : '';
  const base = `PROMOÇÃO ATIVA "${promo.name}" (configurada pelo Wagner, a ÚNICA oferta permitida): ${describeOfferPt(promo)}.${until}${priceLine} PROIBIDO oferecer qualquer outro brinde, desconto ou promoção.`;
  if (options.alreadyMentioned) {
    return `${base} Já foi falada nesta conversa: não repita. Só se ela estiver hesitando depois do preço (vou pensar, achou caro, vai falar com o marido) pode lembrar UMA vez, curto. Se ela perguntar, confirme que continua valendo.`;
  }
  if (!options.priceAlreadySent) {
    return `${base} Esta mensagem leva o preço: cite a promoção logo depois do preço, numa frase curta. Exemplo: ${exampleEn(promo, finalPrice)}`;
  }
  return `${base} O preço já foi passado e a promoção ainda não foi citada: cite agora, uma vez, numa frase curta. Exemplo: ${exampleEn(promo, finalPrice)}`;
}

/** Frase pronta para a 1ª mensagem da calculadora (sem IA). Vazio = sem promoção. */
export function promotionSentence(
  promo: PromotionConfig | null,
  options: { finalPrimary: number | null; singleVisit: boolean }
): { en: string; pt: string } {
  if (!promo) return { en: '', pt: '' };
  const firstEn = promo.firstCleaningOnly && !options.singleVisit ? 'the first one' : 'it';
  const firstPt = promo.firstCleaningOnly && !options.singleVisit ? 'Na primeira limpeza' : 'Na limpeza';
  if (promo.type === 'brinde') {
    return {
      en: ` Plus, ${firstEn} includes ${promo.giftEn} as a gift.`,
      pt: ` ${firstPt} ${promo.giftPt} vai de presente.`,
    };
  }
  const finalPrice = discountedPrice(promo, options.finalPrimary);
  if (finalPrice === null) return { en: '', pt: '' };
  const subjectEn = promo.firstCleaningOnly && !options.singleVisit ? 'your first cleaning' : 'your cleaning';
  const subjectPt = promo.firstCleaningOnly && !options.singleVisit ? 'a primeira limpeza' : 'a limpeza';
  return {
    en: ` With our ${promo.name} offer, ${subjectEn} comes to $${finalPrice}.`,
    pt: ` Com a promoção ${promo.name}, ${subjectPt} fica $${finalPrice}.`,
  };
}
