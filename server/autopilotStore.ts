// Estado do atendimento automático: Firestore workspaces/{empresa}/private/autopilot (um
// documento, o navegador não lê nem grava direto) e o contexto dos leads em
// private/autopilotContext. Sem Firestore (teste local) fica na memória.
//
// Sem "parameter properties", enum ou namespace (o servidor roda com `node server.ts`).

import type { Firestore } from 'firebase-admin/firestore';
import type { AutoActionKind } from './autopilotRules.ts';
import { privateDoc } from './workspaceContext.ts';

export type SmsMode = 'off' | 'approve' | 'auto_delay';

export interface AutopilotSettings {
  /** Botão "Pausar tudo": nada sai e nada novo é preparado. */
  paused: boolean;
  /** off = motor desligado; approve = prepara e a dona envia com 1 clique; auto_delay = envia sozinho após autoSendDelayMinutes. */
  smsMode: SmsMode;
  /** Seguimentos (dia 1/3/7) também saem sozinhos no modo automático. Começa desligado. */
  autoFollowUps: boolean;
  /** Avisa por SMS os números do aviso de lead quando precisa da dona ou a cliente pede ligação. */
  ownerAlerts: boolean;
  /** Espera do modo automático antes de enviar (minutos, 1 a 10). */
  autoSendDelayMinutes: number;
  /** Endereço físico no rodapé do e-mail (CAN-SPAM). Sem ele, nada sai por e-mail. */
  emailFooterAddress: string;
  /** Responder também no Messenger (só funciona depois da aprovação da Meta). */
  messengerEnabled: boolean;
  /** Horário de envio (CT): de 9h a 20h é o máximo da lei; pode ser mais curto. */
  windowStartHour: number;
  /** Hora em que a 1ª resposta ao formulário pode sair (7 a 12; padrão 9). */
  firstStartHour: number;
  windowEndHour: number;
  sendOnSunday: boolean;
  /** Quando a cliente pede ligação, a IA (Vapi) liga sozinha (só no modo automático e no horário). */
  autoCallOnRequest: boolean;
  /** SMS não chegou e o lead tem e-mail: manda o mesmo texto por e-mail sozinho. */
  autoEmailOnSmsFail: boolean;
  /** Lead novo com e-mail: a 1ª mensagem vai por e-mail sozinha, na hora (qualquer horário). */
  autoFirstEmail: boolean;
  /** Lead novo com telefone: a 1ª mensagem vai por SMS sozinha (9h-20h; fora disso, às 9h). */
  autoFirstSms: boolean;
  dailyCap: number;
  perContactCap: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

export const DEFAULT_SETTINGS: AutopilotSettings = {
  paused: false,
  smsMode: 'approve',
  autoFollowUps: false,
  ownerAlerts: false,
  autoSendDelayMinutes: 2,
  emailFooterAddress: '',
  messengerEnabled: false,
  windowStartHour: 9,
  firstStartHour: 9,
  windowEndHour: 20,
  sendOnSunday: false,
  autoCallOnRequest: false,
  autoEmailOnSmsFail: true,
  autoFirstEmail: true,
  autoFirstSms: false,
  dailyCap: 150,
  perContactCap: 2,
  updatedAt: null,
  updatedBy: null,
};

export type ItemStatus = 'draft' | 'needs_dany' | 'sending' | 'sent' | 'discarded' | 'resolved' | 'superseded';

export interface AutopilotItem {
  id: string;
  phone: string;
  kind: AutoActionKind;
  status: ItemStatus;
  reasons: string[];
  clientText: string;
  clientTextPt: string;
  basedOnSid: string;
  followUpStep: number | null;
  draftEn: string;
  draftPt: string;
  leadName: string;
  /** E-mail da cliente (só na 1ª mensagem de lead novo, quando o formulário trouxe). */
  email?: string;
  /** Quando o e-mail saiu (ISO). */
  emailSentAt?: string;
  /** Prova do pedido: quando o lead preencheu o formulário (ISO) e de onde veio. */
  leadCreatedAt?: string;
  leadSource?: string;
  /** Ligação da IA (Vapi): id e quando. */
  /** A dona clicou fora do horário: sai sozinho quando abrir o horário (quem confirmou). */
  scheduledBy?: string;
  callId?: string;
  callAt?: string;
  /** Envio automático só depois desta hora (modo automático com espera). */
  sendAfter: string | null;
  /** Por que não saiu sozinho (fora do horário, limite...). */
  autoBlockedReason: string;
  sentBy: string;
  sentSid: string;
  error: string;
  createdAt: string;
  updatedAt: string;
}

export interface AutopilotStats {
  day: string;
  autoSent: number;
  perContact: Record<string, number>;
  drafted: number;
  handoffs: number;
  callRequests: number;
  stops: number;
}

export interface AutopilotState {
  settings: AutopilotSettings;
  /** Último SMS já tratado por conversa (telefone +1...). */
  handled: Record<string, string>;
  /** Conversas que a equipe assumiu, até quando (ISO). */
  takeover: Record<string, string>;
  /** Quem pediu STOP (ISO de quando). */
  stopped: Record<string, string>;
  /** E-mails que pediram para não receber mais (minúsculo -> ISO). */
  emailStopped: Record<string, string>;
  /** Leads que já ganharam o item da 1ª mensagem (id do lead -> ISO). */
  firstDone: Record<string, string>;
  /** E-mail automático porque o SMS não chegou (telefone -> ISO, ou "falhou:ISO"). */
  emailedOnFail: Record<string, string>;
  /** E-mail de cada lead pelo telefone (+1...), guardado a cada sincronização (sobrevive à limpeza dos itens). */
  leadEmails: Record<string, string>;
  /** E-mail automático só vale para SMS que falhou depois disso (ISO). Antes: já tratado na mão. */
  emailOnFailSince: string | null;
  /** 1ª mensagem automática só para lead que chegou depois disso (ISO). Os de antes seguem no clique. */
  autoFirstSince: string | null;
  items: Record<string, AutopilotItem>;
  stats: AutopilotStats;
  lastTickAt: string | null;
  lastTickSummary: string;
}

export interface LeadContextEntry {
  leadId: string;
  leadName: string;
  /** Pedido-base do Copiloto montado no app (sem companyFacts, que fica em shared). */
  body: Record<string, unknown>;
  updatedAt: string;
}

export interface AutopilotContext {
  shared: Record<string, unknown>;
  leads: Record<string, LeadContextEntry>;
  updatedAt: string | null;
}

export const MAX_ITEMS = 150;
export const MAX_CONTEXT_LEADS = 300;
export const MAX_LEAD_EMAILS = 500;

/** Últimos 10 dígitos (EUA): "+1 (203) 226-8523" e "2032268523" viram o mesmo. */
export function phoneKey(phone: string): string {
  const d = (phone || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : '';
}

/** Guarda telefone -> e-mail (o mais novo fica por último; corta os mais velhos). */
export function rememberLeadEmail(state: AutopilotState, phone: string, email: string): boolean {
  const key = phoneKey(phone);
  const clean = (email || '').trim().toLowerCase();
  if (!key || !/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/.test(clean)) return false;
  if (state.leadEmails[key] === clean) return false;
  delete state.leadEmails[key];
  state.leadEmails[key] = clean;
  const keys = Object.keys(state.leadEmails);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_LEAD_EMAILS))) delete state.leadEmails[k];
  return true;
}

/** E-mail conhecido para o telefone: mapa guardado, depois qualquer item (de qualquer status) do mesmo número. */
export function knownEmailFor(state: AutopilotState, phone: string): string {
  const key = phoneKey(phone);
  if (!key) return '';
  const valid = (e: unknown) => typeof e === 'string' && /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(e.trim());
  const fromMap = state.leadEmails[key];
  if (valid(fromMap)) return fromMap.trim().toLowerCase();
  const items = Object.values(state.items)
    .filter((i) => phoneKey(i.phone) === key && valid(i.email))
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  return items[0] ? (items[0].email || '').trim().toLowerCase() : '';
}

export function emptyStats(day: string): AutopilotStats {
  return { day, autoSent: 0, perContact: {}, drafted: 0, handoffs: 0, callRequests: 0, stops: 0 };
}

export function emptyState(day: string): AutopilotState {
  return {
    settings: { ...DEFAULT_SETTINGS },
    handled: {},
    takeover: {},
    stopped: {},
    emailStopped: {},
    firstDone: {},
    emailedOnFail: {},
    leadEmails: {},
    emailOnFailSince: null,
    autoFirstSince: null,
    items: {},
    stats: emptyStats(day),
    lastTickAt: null,
    lastTickSummary: '',
  };
}

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function asStringMap(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(asRecord(v))) if (typeof val === 'string') out[k] = val;
  return out;
}

export function sanitizeSettings(raw: unknown, base: AutopilotSettings = DEFAULT_SETTINGS): AutopilotSettings {
  const r = asRecord(raw);
  const mode = r.smsMode === 'off' || r.smsMode === 'approve' || r.smsMode === 'auto_delay' ? r.smsMode : base.smsMode;
  const num = (v: unknown, def: number, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
  };
  return {
    paused: typeof r.paused === 'boolean' ? r.paused : base.paused,
    smsMode: mode,
    autoFollowUps: typeof r.autoFollowUps === 'boolean' ? r.autoFollowUps : base.autoFollowUps,
    ownerAlerts: typeof r.ownerAlerts === 'boolean' ? r.ownerAlerts : base.ownerAlerts,
    autoSendDelayMinutes: num(r.autoSendDelayMinutes, base.autoSendDelayMinutes, 1, 10),
    emailFooterAddress:
      typeof r.emailFooterAddress === 'string' ? r.emailFooterAddress.replace(/[\r\n]+/g, ' ').trim().slice(0, 160) : base.emailFooterAddress,
    windowStartHour: num(r.windowStartHour, base.windowStartHour, 9, 19),
    firstStartHour: num(r.firstStartHour, base.firstStartHour ?? 9, 7, 12),
    windowEndHour: num(r.windowEndHour, base.windowEndHour, 10, 20),
    sendOnSunday: typeof r.sendOnSunday === 'boolean' ? r.sendOnSunday : base.sendOnSunday,
    messengerEnabled: typeof r.messengerEnabled === 'boolean' ? r.messengerEnabled : base.messengerEnabled,
    autoCallOnRequest: typeof r.autoCallOnRequest === 'boolean' ? r.autoCallOnRequest : base.autoCallOnRequest,
    autoEmailOnSmsFail: typeof r.autoEmailOnSmsFail === 'boolean' ? r.autoEmailOnSmsFail : base.autoEmailOnSmsFail,
    autoFirstEmail: typeof r.autoFirstEmail === 'boolean' ? r.autoFirstEmail : base.autoFirstEmail,
    autoFirstSms: typeof r.autoFirstSms === 'boolean' ? r.autoFirstSms : base.autoFirstSms,
    dailyCap: num(r.dailyCap, base.dailyCap, 1, 300),
    perContactCap: num(r.perContactCap, base.perContactCap, 1, 3),
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : base.updatedAt,
    updatedBy: typeof r.updatedBy === 'string' ? r.updatedBy : base.updatedBy,
  };
}

export function normalizeState(raw: unknown, day: string): AutopilotState {
  const r = asRecord(raw);
  const state = emptyState(day);
  state.settings = sanitizeSettings(r.settings);
  state.handled = asStringMap(r.handled);
  state.takeover = asStringMap(r.takeover);
  state.stopped = asStringMap(r.stopped);
  state.firstDone = asStringMap(r.firstDone);
  state.emailStopped = asStringMap(r.emailStopped);
  state.emailedOnFail = asStringMap(r.emailedOnFail);
  state.leadEmails = asStringMap(r.leadEmails);
  state.autoFirstSince = typeof r.autoFirstSince === 'string' && !Number.isNaN(Date.parse(r.autoFirstSince)) ? r.autoFirstSince : null;
  state.emailOnFailSince = typeof r.emailOnFailSince === 'string' && !Number.isNaN(Date.parse(r.emailOnFailSince)) ? r.emailOnFailSince : null;
  const items = asRecord(r.items);
  for (const [id, item] of Object.entries(items)) {
    const it = asRecord(item);
    if (typeof it.phone !== 'string' || typeof it.status !== 'string') continue;
    state.items[id] = it as unknown as AutopilotItem;
  }
  const stats = asRecord(r.stats);
  if (stats.day === day) state.stats = { ...emptyStats(day), ...(stats as unknown as AutopilotStats), perContact: asRecord(stats.perContact) as Record<string, number> };
  state.lastTickAt = typeof r.lastTickAt === 'string' ? r.lastTickAt : null;
  state.lastTickSummary = typeof r.lastTickSummary === 'string' ? r.lastTickSummary : '';
  return state;
}

/** Mantém só os itens mais novos (os abertos sempre ficam). */
export function pruneItems(items: Record<string, AutopilotItem>): Record<string, AutopilotItem> {
  const list = Object.values(items);
  if (list.length <= MAX_ITEMS) return items;
  const isOpen = (i: AutopilotItem) => i.status === 'draft' || i.status === 'needs_dany' || i.status === 'sending';
  const open = list.filter(isOpen);
  const closed = list
    .filter((i) => !isOpen(i))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, Math.max(0, MAX_ITEMS - open.length));
  const out: Record<string, AutopilotItem> = {};
  for (const i of [...open, ...closed]) out[i.id] = i;
  return out;
}

export interface AutopilotStore {
  read(day: string): Promise<AutopilotState>;
  /** Lê, muda e grava de uma vez (transação no Firestore). */
  update<T>(day: string, fn: (state: AutopilotState) => T): Promise<{ state: AutopilotState; result: T }>;
  readContext(): Promise<AutopilotContext>;
  writeContext(ctx: AutopilotContext): Promise<void>;
}

export function createAutopilotStore(getDb: () => Firestore | null, wid: string): AutopilotStore {
  let memState: unknown = null;
  let memContext: AutopilotContext = { shared: {}, leads: {}, updatedAt: null };
  let queue: Promise<unknown> = Promise.resolve();

  const serialize = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };

  return {
    async read(day) {
      const db = getDb();
      if (!db) return normalizeState(memState, day);
      const snap = await privateDoc(db, wid, 'autopilot').get();
      return normalizeState(snap.exists ? snap.data() : null, day);
    },
    update(day, fn) {
      return serialize(async () => {
        const db = getDb();
        if (!db) {
          const state = normalizeState(memState, day);
          const result = fn(state);
          state.items = pruneItems(state.items);
          memState = JSON.parse(JSON.stringify(state));
          return { state, result };
        }
        const ref = privateDoc(db, wid, 'autopilot');
        return db.runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          const state = normalizeState(snap.exists ? snap.data() : null, day);
          const result = fn(state);
          state.items = pruneItems(state.items);
          tx.set(ref, JSON.parse(JSON.stringify(state)));
          return { state, result };
        });
      });
    },
    async readContext() {
      const db = getDb();
      if (!db) return memContext;
      const snap = await privateDoc(db, wid, 'autopilotContext').get();
      const data = asRecord(snap.exists ? snap.data() : null);
      return {
        shared: asRecord(data.shared),
        leads: asRecord(data.leads) as unknown as Record<string, LeadContextEntry>,
        updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
      };
    },
    async writeContext(ctx) {
      const db = getDb();
      const clean = JSON.parse(JSON.stringify(ctx)) as AutopilotContext;
      if (!db) {
        memContext = clean;
        return;
      }
      await privateDoc(db, wid, 'autopilotContext').set(clean);
    },
  };
}
