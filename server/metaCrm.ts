// Resultado dos leads do Facebook de volta para a Meta (Conversions API para CRM).
//
// Para a Meta aprender quais anúncios trazem clientes que FECHAM, o app avisa
// cada etapa do lead do formulário instantâneo: lead recebido, orçamento
// enviado, respondeu, agendado, fechou (com valor) e perdeu. Só vai o ID do
// lead da Meta (lead_id, 15 a 17 dígitos): nada de nome, telefone ou e-mail.
//
// Formato exigido pela Meta (documentação "Conversions API for CRM",
// payload specification): event_name livre (nome da etapa), event_time em
// segundos (até 7 dias para trás e depois da criação do lead),
// action_source = system_generated, user_data.lead_id,
// custom_data.event_source = crm e custom_data.lead_event_source = nome do CRM.
//
// Modos (guardados no Firestore, workspaces/{empresa}/private/metaCrm, invisível ao navegador):
//   off   nada é enviado (padrão)
//   test  vai com test_event_code: aparece só em "Eventos de teste" do
//         Gerenciador de Eventos, não ensina a campanha e não conta como enviado
//   live  envio de verdade, uma vez por lead + etapa
//
// Conjunto de dados e tokens vêm das integrações da empresa (server/integrations.ts; a nº 1 usa
// META_CRM_DATASET_ID e META_CAPI_TOKEN do ambiente). Sem token próprio da Conversions API,
// usa o token da Página (usuário do sistema).
//
// Sem "parameter properties", enum ou namespace: o servidor publicado roda com
// `node server.ts` (só remove tipos) e essa sintaxe derruba o app.

import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { PLATFORM_NAME } from '../shared/brand.ts';
import { currentIntegrations } from './integrations.ts';
import { privateDoc } from './workspaceContext.ts';

const GRAPH_BASE = (process.env.META_GRAPH_API_BASE_URL || 'https://graph.facebook.com').replace(/\/+$/, '');
const MAX_SENT_KEYS = 3000;
const MAX_EVENTS_PER_CALL = 20;

/** Etapas que o app conhece -> nome do evento que aparece na Meta. */
export const META_CRM_STAGES = {
  raw_lead: 'Raw Lead',
  quote_sent: 'Quote Sent',
  replied: 'Replied',
  booked: 'Booked',
  converted: 'Converted',
  lost: 'Lost',
} as const;

export type MetaCrmStage = keyof typeof META_CRM_STAGES;
export type MetaCrmMode = 'off' | 'test' | 'live';

export interface MetaCrmEventInput {
  leadId: string;
  stage: MetaCrmStage;
  value?: number | null;
}

export interface MetaCrmState {
  mode: MetaCrmMode;
  testCode: string;
  sent: string[];
  lastSentAt: string | null;
  lastError: string | null;
  sentCount: number;
}

export function isMetaLeadId(value: unknown): value is string {
  return typeof value === 'string' && /^\d{15,17}$/.test(value);
}

export function isMetaCrmStage(value: unknown): value is MetaCrmStage {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(META_CRM_STAGES, value);
}

export function sentKey(leadId: string, stage: MetaCrmStage): string {
  return `${leadId}:${stage}`;
}

export function getMetaCrmConfig() {
  const { crmDatasetId: datasetId, capiToken, pageAccessToken, appSecret, crmSourceName } = currentIntegrations().meta;
  const token = capiToken || pageAccessToken;
  const rawVersion = (process.env.META_GRAPH_VERSION || '').trim();
  const version = /^v\d+\.\d+$/.test(rawVersion) ? rawVersion : 'v26.0';
  const missing: string[] = [];
  if (!token) missing.push('META_PAGE_ACCESS_TOKEN');
  if (!/^\d{5,25}$/.test(datasetId)) missing.push('META_CRM_DATASET_ID (só números)');
  return {
    datasetId,
    token,
    appSecret,
    version,
    tokenSource: capiToken ? 'META_CAPI_TOKEN' : 'META_PAGE_ACCESS_TOKEN',
    /** Nome do CRM nos eventos (lead_event_source). */
    sourceName: crmSourceName || PLATFORM_NAME,
    missing,
    configured: missing.length === 0,
  };
}

export type MetaCrmConfig = ReturnType<typeof getMetaCrmConfig>;

/** Monta um evento no formato da Meta. Nada de dado pessoal: só o lead_id. */
export function buildCrmEvent(input: MetaCrmEventInput, nowMs: number, sourceName: string) {
  const event: Record<string, unknown> = {
    event_name: META_CRM_STAGES[input.stage],
    event_time: Math.floor(nowMs / 1000),
    // Mesmo lead + etapa = mesmo event_id (a Meta descarta repetidos).
    event_id: `dcp-${input.leadId}-${input.stage}`,
    action_source: 'system_generated',
    // Texto aqui; vira número só no JSON final (17 dígitos não cabem num Number).
    user_data: { lead_id: input.leadId },
    custom_data: {
      event_source: 'crm',
      lead_event_source: sourceName,
    } as Record<string, unknown>,
  };
  if (input.stage === 'converted' && typeof input.value === 'number' && Number.isFinite(input.value) && input.value > 0) {
    (event.custom_data as Record<string, unknown>).value = Math.round(input.value * 100) / 100;
    (event.custom_data as Record<string, unknown>).currency = 'USD';
  }
  return event;
}

/** Tira da lista o que já foi enviado e o que está repetido na própria chamada. */
export function selectEventsToSend(events: MetaCrmEventInput[], alreadySent: Set<string>): MetaCrmEventInput[] {
  const seen = new Set<string>();
  const out: MetaCrmEventInput[] = [];
  for (const ev of events) {
    const key = sentKey(ev.leadId, ev.stage);
    if (alreadySent.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(ev);
  }
  return out;
}

export function parseEventInputs(raw: unknown): MetaCrmEventInput[] {
  if (!Array.isArray(raw)) return [];
  const out: MetaCrmEventInput[] = [];
  for (const item of raw.slice(0, MAX_EVENTS_PER_CALL)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (!isMetaLeadId(rec.leadId) || !isMetaCrmStage(rec.stage)) continue;
    const value = typeof rec.value === 'number' && Number.isFinite(rec.value) && rec.value > 0 && rec.value < 100_000 ? rec.value : null;
    out.push({ leadId: rec.leadId, stage: rec.stage, value });
  }
  return out;
}

export class MetaCrmError extends Error {
  statusCode: number;
  metaCode: number | null;
  constructor(message: string, statusCode: number, metaCode: number | null) {
    super(message);
    this.name = 'MetaCrmError';
    this.statusCode = statusCode;
    this.metaCode = metaCode;
  }
}

/** Mensagem curta e em português para mostrar no app. */
export function describeMetaCrmError(err: unknown): string {
  if (err instanceof MetaCrmError) {
    const code = err.metaCode;
    if (code === 190) return 'A Meta recusou o token (expirado ou inválido).';
    if (code === 10 || code === 200 || (code === 100 && /permission|access/i.test(err.message)) || err.statusCode === 403) {
      return 'O token não tem permissão no conjunto de dados. Dê acesso ao usuário do sistema "calculadora" no conjunto de dados da empresa.';
    }
    return `A Meta respondeu: ${err.message.slice(0, 200)}`;
  }
  if (err instanceof Error && err.name === 'TimeoutError') return 'A Meta demorou para responder. Tente de novo.';
  return 'Não foi possível falar com a Meta agora.';
}

/** JSON com lead_id como número inteiro exato (como no exemplo da Meta). */
export function toMetaJson(body: unknown): string {
  return JSON.stringify(body).replace(/"lead_id":"(\d{15,17})"/g, '"lead_id":$1');
}

export async function postCrmEvents(
  cfg: MetaCrmConfig,
  events: Record<string, unknown>[],
  testCode: string | null
): Promise<{ eventsReceived: number; fbtraceId: string }> {
  const url = new URL(`${GRAPH_BASE}/${cfg.version}/${cfg.datasetId}/events`);
  if (cfg.appSecret) {
    url.searchParams.set('appsecret_proof', crypto.createHmac('sha256', cfg.appSecret).update(cfg.token).digest('hex'));
  }
  const body: Record<string, unknown> = { data: events };
  if (testCode) body.test_event_code = testCode;
  // O token vai no cabeçalho, nunca na URL (não aparece em log).
  const resp = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: toMetaJson(body),
    signal: AbortSignal.timeout(15_000),
  });
  const payload = (await resp.json().catch(() => ({}))) as {
    events_received?: number;
    fbtrace_id?: string;
    error?: { message?: string; code?: number };
  };
  if (!resp.ok || payload.error) {
    throw new MetaCrmError(
      payload.error?.message || `HTTP ${resp.status}`,
      resp.status,
      typeof payload.error?.code === 'number' ? payload.error.code : null
    );
  }
  return { eventsReceived: Number(payload.events_received) || 0, fbtraceId: payload.fbtrace_id || '' };
}

// ---------- estado (modo, código de teste, o que já foi enviado) ----------

export function emptyState(): MetaCrmState {
  return { mode: 'off', testCode: '', sent: [], lastSentAt: null, lastError: null, sentCount: 0 };
}

export function normalizeState(raw: unknown): MetaCrmState {
  const base = emptyState();
  if (!raw || typeof raw !== 'object') return base;
  const rec = raw as Record<string, unknown>;
  const mode = rec.mode === 'test' || rec.mode === 'live' ? rec.mode : 'off';
  const testCode = typeof rec.testCode === 'string' ? rec.testCode.slice(0, 40) : '';
  const sent = Array.isArray(rec.sent) ? rec.sent.filter((x): x is string => typeof x === 'string').slice(-MAX_SENT_KEYS) : [];
  return {
    mode,
    testCode,
    sent,
    lastSentAt: typeof rec.lastSentAt === 'string' ? rec.lastSentAt : null,
    lastError: typeof rec.lastError === 'string' ? rec.lastError : null,
    sentCount: typeof rec.sentCount === 'number' ? rec.sentCount : sent.length,
  };
}

export interface MetaCrmStore {
  load(): Promise<MetaCrmState>;
  save(state: MetaCrmState): Promise<void>;
}

/** Firestore com plano B na memória (se o Firestore falhar, o modo volta a "off" ao reiniciar). */
export function createMetaCrmStore(getDb: () => Firestore | null, wid: string): MetaCrmStore {
  let memory = emptyState();
  return {
    async load() {
      const db = getDb();
      if (!db) return { ...memory, sent: [...memory.sent] };
      try {
        const snap = await privateDoc(db, wid, 'metaCrm').get();
        if (snap.exists) memory = normalizeState(snap.data());
      } catch (err) {
        console.warn('Meta CRM: Firestore indisponível, usando memória.', err instanceof Error ? err.message : err);
      }
      return { ...memory, sent: [...memory.sent] };
    },
    async save(state) {
      memory = { ...state, sent: state.sent.slice(-MAX_SENT_KEYS) };
      const db = getDb();
      if (!db) return;
      try {
        await privateDoc(db, wid, 'metaCrm').set({ ...memory, updatedAt: new Date().toISOString() });
      } catch (err) {
        console.warn('Meta CRM: não foi possível salvar no Firestore.', err instanceof Error ? err.message : err);
      }
    },
  };
}

// Uma chamada por vez em cada loja (cada empresa tem a sua): evita mandar a mesma
// etapa duas vezes se dois aparelhos mudarem o lead ao mesmo tempo.
const queues = new WeakMap<MetaCrmStore, Promise<unknown>>();
function serialize<T>(store: MetaCrmStore, fn: () => Promise<T>): Promise<T> {
  const run = (queues.get(store) || Promise.resolve()).then(fn, fn);
  queues.set(store, run.catch(() => undefined));
  return run;
}

export interface SendResult {
  mode: MetaCrmMode;
  sent: number;
  skipped: number;
  error?: string;
}

/**
 * Envia as etapas. Em "live" só manda o que ainda não foi e guarda como enviado.
 * Em "test" manda com o código de teste e não guarda (a etapa vai de novo
 * quando ligar de verdade). Em "off" não faz nada.
 */
export function sendCrmEvents(
  store: MetaCrmStore,
  events: MetaCrmEventInput[],
  options: { now?: () => number; post?: typeof postCrmEvents; cfg?: MetaCrmConfig } = {}
): Promise<SendResult> {
  return serialize(store, async () => {
    const state = await store.load();
    if (state.mode === 'off' || events.length === 0) return { mode: state.mode, sent: 0, skipped: events.length };
    const cfg = options.cfg || getMetaCrmConfig();
    if (!cfg.configured) return { mode: state.mode, sent: 0, skipped: events.length, error: `Falta: ${cfg.missing.join(', ')}` };
    if (state.mode === 'test' && !state.testCode) {
      return { mode: state.mode, sent: 0, skipped: events.length, error: 'Falta o código de teste da Meta.' };
    }
    const already = new Set(state.mode === 'live' ? state.sent : []);
    const toSend = selectEventsToSend(events, already);
    if (toSend.length === 0) return { mode: state.mode, sent: 0, skipped: events.length };
    const now = (options.now || Date.now)();
    const post = options.post || postCrmEvents;
    try {
      await post(
        cfg,
        toSend.map((ev) => buildCrmEvent(ev, now, cfg.sourceName)),
        state.mode === 'test' ? state.testCode : null
      );
    } catch (err) {
      const message = describeMetaCrmError(err);
      await store.save({ ...state, lastError: message });
      return { mode: state.mode, sent: 0, skipped: events.length - toSend.length, error: message };
    }
    const next: MetaCrmState = {
      ...state,
      lastSentAt: new Date(now).toISOString(),
      lastError: null,
    };
    if (state.mode === 'live') {
      next.sent = [...state.sent, ...toSend.map((ev) => sentKey(ev.leadId, ev.stage))];
      next.sentCount = state.sentCount + toSend.length;
    }
    await store.save(next);
    return { mode: state.mode, sent: toSend.length, skipped: events.length - toSend.length };
  });
}

export function updateCrmSettings(
  store: MetaCrmStore,
  patch: { mode?: unknown; testCode?: unknown }
): Promise<MetaCrmState> {
  return serialize(store, async () => {
    const state = await store.load();
    const next = { ...state };
    if (patch.mode === 'off' || patch.mode === 'test' || patch.mode === 'live') next.mode = patch.mode;
    if (typeof patch.testCode === 'string') {
      next.testCode = patch.testCode.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
    }
    await store.save(next);
    return next;
  });
}

/** O que o app pode ver (sem a lista de ids). */
export function publicStatus(state: MetaCrmState, cfg: MetaCrmConfig) {
  return {
    configured: cfg.configured,
    missing: cfg.missing,
    datasetId: cfg.datasetId,
    mode: state.mode,
    testCode: state.testCode,
    sentCount: state.sentCount,
    lastSentAt: state.lastSentAt,
    lastError: state.lastError,
  };
}
