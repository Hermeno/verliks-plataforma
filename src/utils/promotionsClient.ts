// Promoções no app: lê do servidor (Configurações > Promoções) e guarda uma cópia
// para a 1ª mensagem pronta. Antes de carregar vale o padrão (geladeira), igual ao
// servidor, então nada muda enquanto a lista não chega.
import { useEffect, useState } from 'react';
import {
  DEFAULT_PROMOTIONS,
  sanitizePromotions,
  type PromotionConfig,
} from '../../server/promotionRules.ts';
import { apiFetch } from './apiClient';

export type { PromotionConfig } from '../../server/promotionRules.ts';

export interface PromotionsState {
  promotions: PromotionConfig[];
  updatedAt: string | null;
  updatedBy: string | null;
  isDefault: boolean;
  max: number;
}

let current: PromotionsState = {
  promotions: DEFAULT_PROMOTIONS.map((p) => ({ ...p })),
  updatedAt: null,
  updatedBy: null,
  isDefault: true,
  max: 10,
};
let loadedOnce = false;
let inflight: Promise<PromotionsState> | null = null;
const listeners = new Set<(state: PromotionsState) => void>();

function publish(next: PromotionsState) {
  current = next;
  listeners.forEach((fn) => fn(next));
}

function fromPayload(payload: Record<string, unknown>): PromotionsState {
  return {
    promotions: sanitizePromotions(payload.promotions),
    updatedAt: typeof payload.updatedAt === 'string' ? payload.updatedAt : null,
    updatedBy: typeof payload.updatedBy === 'string' ? payload.updatedBy : null,
    isDefault: payload.isDefault === true,
    max: typeof payload.max === 'number' ? payload.max : 10,
  };
}

export function getCachedPromotions(): PromotionConfig[] {
  return current.promotions;
}

export async function loadPromotions(): Promise<PromotionsState> {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const response = await apiFetch('/api/promotions');
      const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) throw new Error(typeof payload.error === 'string' ? payload.error : 'Erro ao ler promoções.');
      const next = fromPayload(payload);
      loadedOnce = true;
      publish(next);
      return next;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export async function savePromotions(promotions: PromotionConfig[]): Promise<PromotionsState> {
  const response = await apiFetch('/api/promotions', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ promotions }),
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(typeof payload.error === 'string' ? payload.error : 'Não consegui salvar as promoções.');
  }
  const next = fromPayload(payload);
  loadedOnce = true;
  publish(next);
  return next;
}

/** Lista atual de promoções; carrega do servidor na primeira vez. */
export function usePromotions(): PromotionsState {
  const [state, setState] = useState<PromotionsState>(current);
  useEffect(() => {
    listeners.add(setState);
    if (!loadedOnce) {
      loadPromotions().catch(() => {
        // Sem login ou servidor fora: fica o padrão (comportamento de antes).
      });
    }
    return () => {
      listeners.delete(setState);
    };
  }, []);
  return state;
}
