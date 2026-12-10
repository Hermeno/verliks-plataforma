// No servidor não há app aberto: as promoções vêm do Firestore (Configurações >
// Promoções) e são colocadas aqui antes de montar a mensagem.
import { DEFAULT_PROMOTIONS, type PromotionConfig } from '../promotionRules.ts';

export type { PromotionConfig } from '../promotionRules.ts';

let current: PromotionConfig[] = DEFAULT_PROMOTIONS.map((p) => ({ ...p }));

export function setServerPromotions(list: PromotionConfig[]): void {
  current = list.map((p) => ({ ...p }));
}

export function getCachedPromotions(): PromotionConfig[] {
  return current;
}
