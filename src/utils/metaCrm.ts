/**
 * Resultado dos leads do Facebook de volta para a Meta.
 *
 * O lead que veio do formulário instantâneo guarda o ID da Meta no próprio id
 * do registro ("fb<idDaMeta>-<hora>"), assim não precisa de campo novo no
 * Firestore. Quando o lead muda de etapa, o app pede ao servidor para avisar a
 * Meta. O servidor decide se envia (modo Desligado / Teste / Ligado) e nunca
 * manda a mesma etapa duas vezes.
 */
import type { LeadQuoteRecord } from '../types/pricing';
import { apiFetch } from './apiClient';
import { wsKey } from './workspace';

export type MetaCrmStage = 'raw_lead' | 'quote_sent' | 'replied' | 'booked' | 'converted' | 'lost';
export type MetaCrmMode = 'off' | 'test' | 'live';

export interface MetaCrmStatus {
  configured: boolean;
  missing: string[];
  datasetId: string;
  mode: MetaCrmMode;
  testCode: string;
  sentCount: number;
  lastSentAt: string | null;
  lastError: string | null;
}

const RECORD_ID_RE = /^fb(\d{15,17})-/;

export function isMetaLeadId(value: string | null | undefined): value is string {
  return typeof value === 'string' && /^\d{15,17}$/.test(value);
}

/** Id do registro para um lead do Facebook (o ID da Meta fica dentro). */
export function buildFacebookRecordId(metaLeadId: string, nowMs = Date.now()): string {
  return `fb${metaLeadId}-${nowMs}`;
}

export function getMetaLeadIdFromRecord(record: Pick<LeadQuoteRecord, 'id'>): string | null {
  const match = RECORD_ID_RE.exec(record.id || '');
  return match ? match[1] : null;
}

/** Etapas que o lead já alcançou, na ordem do funil. */
export function stagesReached(record: LeadQuoteRecord): { stage: MetaCrmStage; value?: number | null }[] {
  const out: { stage: MetaCrmStage; value?: number | null }[] = [{ stage: 'raw_lead' }];
  if (record.priceAlreadySent || record.stage === 'Orçamento enviado' || record.status === 'Fechou') {
    out.push({ stage: 'quote_sent' });
  }
  if (record.firstInboundAt || record.lastInboundAt) out.push({ stage: 'replied' });
  if (record.stage === 'Agendado' || record.stage === 'Cliente fixo' || record.status === 'Fechou') {
    out.push({ stage: 'booked' });
  }
  if (record.status === 'Fechou') {
    const value = record.finalPricePrimary > 0 ? record.finalPricePrimary : null;
    out.push({ stage: 'converted', value });
  }
  if (record.status === 'Perdeu' || record.stage === 'Perdido') out.push({ stage: 'lost' });
  return out;
}

// Memória do aparelho: evita pedir ao servidor a mesma etapa toda hora.
const ASKED_KEY = 'dcp_meta_crm_asked_v1';
const MAX_ASKED = 2000;

function loadAsked(): string[] {
  try {
    const raw = localStorage.getItem(wsKey(ASKED_KEY));
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveAsked(keys: string[]): void {
  try {
    localStorage.setItem(wsKey(ASKED_KEY), JSON.stringify(keys.slice(-MAX_ASKED)));
  } catch {
    // sem espaço: o servidor ainda evita repetir
  }
}

/**
 * Avisa a Meta das etapas novas do lead (se ele veio do Facebook). Nunca
 * trava a tela: erro fica só no console e no cartão da Meta.
 */
export async function syncMetaCrmForRecord(record: LeadQuoteRecord): Promise<void> {
  const leadId = getMetaLeadIdFromRecord(record);
  if (!leadId) return;
  const asked = loadAsked();
  const askedSet = new Set(asked);
  const pending = stagesReached(record).filter((s) => !askedSet.has(`${leadId}:${s.stage}`));
  if (pending.length === 0) return;
  try {
    const resp = await apiFetch('/api/meta-crm/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: pending.map((s) => ({ leadId, stage: s.stage, value: s.value ?? null })) }),
    });
    const payload = (await resp.json().catch(() => ({}))) as { mode?: MetaCrmMode; error?: string };
    // Só lembra quando foi de verdade. Desligado/teste: pede de novo depois.
    if (resp.ok && payload.mode === 'live' && !payload.error) {
      saveAsked([...asked, ...pending.map((s) => `${leadId}:${s.stage}`)]);
    }
  } catch (err) {
    console.warn('Meta: não foi possível avisar a etapa do lead.', err);
  }
}

export interface MetaFunnelCounts {
  leads: number;
  closed: number;
  lost: number;
  open: number;
  ratePercent: number;
  revenue: number;
}

/** Contagem simples dos leads do Facebook guardados no app. */
export function countFacebookFunnel(records: LeadQuoteRecord[]): MetaFunnelCounts {
  const fb = records.filter((r) => getMetaLeadIdFromRecord(r));
  const closed = fb.filter((r) => r.status === 'Fechou');
  const lost = fb.filter((r) => r.status === 'Perdeu').length;
  const leads = fb.length;
  return {
    leads,
    closed: closed.length,
    lost,
    open: leads - closed.length - lost,
    ratePercent: leads > 0 ? Math.round((closed.length / leads) * 100) : 0,
    revenue: closed.reduce((acc, r) => acc + (r.finalPricePrimary || 0), 0),
  };
}

export async function fetchMetaCrmStatus(): Promise<MetaCrmStatus> {
  const resp = await apiFetch('/api/meta-crm/status');
  const payload = (await resp.json().catch(() => ({}))) as MetaCrmStatus & { error?: string };
  if (!resp.ok) throw new Error(payload.error || 'Não foi possível ler o status da Meta.');
  return payload;
}

export async function saveMetaCrmSettings(patch: { mode?: MetaCrmMode; testCode?: string }): Promise<MetaCrmStatus> {
  const resp = await apiFetch('/api/meta-crm/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const payload = (await resp.json().catch(() => ({}))) as MetaCrmStatus & { error?: string };
  if (!resp.ok) throw new Error(payload.error || 'Não foi possível salvar.');
  return payload;
}

export async function sendMetaCrmTest(): Promise<string> {
  const resp = await apiFetch('/api/meta-crm/test', { method: 'POST' });
  const payload = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string; eventsReceived?: number };
  if (!resp.ok || !payload.ok) throw new Error(payload.error || 'O teste falhou.');
  return `A Meta recebeu ${payload.eventsReceived ?? 1} evento de teste.`;
}
