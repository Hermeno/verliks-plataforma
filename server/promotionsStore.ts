// Onde ficam as Promoções: Firestore workspaces/{empresa}/private/promotions (o navegador
// não lê nem grava direto; tudo passa pela API com login). Sem Firestore (teste local),
// fica na memória do servidor.
//
// Enquanto ninguém salvou nada, vale DEFAULT_PROMOTIONS (o brinde da geladeira de
// antes), para o comportamento não mudar no dia da publicação.

import type { Firestore } from 'firebase-admin/firestore';
import { DEFAULT_PROMOTIONS, sanitizePromotions, type PromotionConfig } from './promotionRules.ts';
import { privateDoc } from './workspaceContext.ts';

const CACHE_MS = 30_000;

export interface PromotionsSnapshot {
  promotions: PromotionConfig[];
  updatedAt: string | null;
  updatedBy: string | null;
  /** true enquanto ninguém salvou: está usando o padrão (geladeira). */
  isDefault: boolean;
}

export interface PromotionsStore {
  load(force?: boolean): Promise<PromotionsSnapshot>;
  save(promotions: PromotionConfig[], updatedBy: string): Promise<PromotionsSnapshot>;
}

function defaultSnapshot(): PromotionsSnapshot {
  return {
    promotions: DEFAULT_PROMOTIONS.map((p) => ({ ...p })),
    updatedAt: null,
    updatedBy: null,
    isDefault: true,
  };
}

export function createPromotionsStore(getDb: () => Firestore | null, wid: string): PromotionsStore {
  let memory: PromotionsSnapshot | null = null;
  let cache: { at: number; snap: PromotionsSnapshot } | null = null;

  return {
    async load(force = false) {
      if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.snap;
      const db = getDb();
      let snap: PromotionsSnapshot = memory || defaultSnapshot();
      if (db) {
        try {
          const doc = await privateDoc(db, wid, 'promotions').get();
          if (doc.exists) {
            const data = (doc.data() || {}) as Record<string, unknown>;
            snap = {
              promotions: sanitizePromotions(data.items),
              updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
              updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : null,
              isDefault: false,
            };
          }
        } catch (err) {
          // Firestore fora do ar: usa o último valor conhecido (ou o padrão).
          console.warn('Promoções: Firestore indisponível, usando o último valor.', err instanceof Error ? err.message : err);
          if (cache) return cache.snap;
        }
      }
      cache = { at: Date.now(), snap };
      return snap;
    },
    async save(promotions, updatedBy) {
      const clean = sanitizePromotions(promotions);
      const snap: PromotionsSnapshot = {
        promotions: clean,
        updatedAt: new Date().toISOString(),
        updatedBy: updatedBy || null,
        isDefault: false,
      };
      const db = getDb();
      if (db) {
        await privateDoc(db, wid, 'promotions').set({
          items: clean,
          updatedAt: snap.updatedAt,
          updatedBy: snap.updatedBy,
        });
      } else {
        memory = snap;
      }
      cache = { at: Date.now(), snap };
      return snap;
    },
  };
}
