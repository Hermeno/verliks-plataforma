// No servidor não há app aberto: as promoções vêm do Firestore (Configurações >
// Promoções) e são colocadas aqui antes de montar a mensagem.
import type { PromotionConfig } from '../promotionRules.ts';

export type { PromotionConfig } from '../promotionRules.ts';

let current: PromotionConfig[] = [];

export function setServerPromotions(list: PromotionConfig[]): void {
  current = list.map((p) => ({ ...p }));
}

export function getCachedPromotions(): PromotionConfig[] {
  return current;
}
