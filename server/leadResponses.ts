// "Respondido", segundo aviso de 3 minutos e "Resumo do dia".
//
// Para cada lead que chega (Facebook ou site) o servidor guarda só HORÁRIOS:
//   arrivedAt    quando o lead chegou (createdAt do lead)
//   alertedAt    quando saiu o 1º aviso por SMS para a Dany (se saiu)
//   respondedAt  a 1ª resposta: a hora MAIS CEDO entre o botão "Respondido",
//                o 1º SMS/e-mail enviado pelo app e o orçamento salvo na calculadora
//   respondedVia por onde foi (botao, sms, email, calculadora)
//   adName       nome do anúncio da Meta (C1/C2), para o registro da campanha
//   noReplyAt    quando saiu o 2º aviso "Lead sem resposta há 3 minutos"
// Nome e telefone NÃO ficam aqui (o resumo do dia é só números). O nome só
// entra no texto do SMS para a Dany, lido na hora do lead.
//
// Fica no Firestore workspaces/{empresa}/private/leadResponses (o navegador não lê
// nem grava direto). Sem Firestore (teste local) fica na memória.
//
// Sem "parameter properties", enum ou namespace: o servidor publicado roda com
// `node server.ts` (só remove tipos) e essa sintaxe derruba o app.

import type { Firestore } from 'firebase-admin/firestore';
import { privateDoc } from './workspaceContext.ts';

/** Segundo aviso: 3 minutos depois do 1º aviso (ou da chegada) sem "Respondido". */
export const NO_REPLY_AFTER_MS = 3 * 60_000;
/** Depois de 30 min da chegada não manda mais o 2º aviso (o texto fala em 3 minutos). */
export const NO_REPLY_MAX_AGE_MS = 30 * 60_000;
/** Só registra leads das últimas 24 h; guarda 8 dias para o resumo. */
export const REGISTER_LOOKBACK_MS = 24 * 60 * 60_000;
const KEEP_MS = 8 * 24 * 60 * 60_000;
const MAX_ENTRIES = 600;
export const BUSINESS_TIME_ZONE = 'America/New_York';

export interface LeadResponseEntry {
  arrivedAt: string;
  firstSeenAt: string;
  alertedAt?: string;
  respondedAt?: string;
  noReplyAt?: string;
  /** 2º aviso não saiu porque já passou da hora (servidor parado, por exemplo). */
  noReplySkipped?: boolean;
  /** Lead de TESTE (botão "Lead de teste"): fora do resumo do dia. */
  test?: boolean;
  /** Nome do anúncio da Meta (ex.: "AN-06.1.1 · C1 Sem julgamento"). Não é dado pessoal. */
  adName?: string;
  /** Por onde saiu a 1ª resposta: botao, sms, email, calculadora. */
  respondedVia?: string;
}

const RESPONDED_VIA = ['botao', 'sms', 'email', 'calculadora'];

/** Junta duas horas de resposta: vale a MAIS CEDO (a 1ª resposta de verdade). */
export function earliestResponse(
  a: Pick<LeadResponseEntry, 'respondedAt' | 'respondedVia'> | undefined,
  b: Pick<LeadResponseEntry, 'respondedAt' | 'respondedVia'> | undefined
): Pick<LeadResponseEntry, 'respondedAt' | 'respondedVia'> {
  const ta = a?.respondedAt ? Date.parse(a.respondedAt) : NaN;
  const tb = b?.respondedAt ? Date.parse(b.respondedAt) : NaN;
  if (!Number.isFinite(ta) && !Number.isFinite(tb)) return {};
  const pick = !Number.isFinite(tb) || (Number.isFinite(ta) && ta <= tb) ? a : b;
  const out: Pick<LeadResponseEntry, 'respondedAt' | 'respondedVia'> = { respondedAt: pick?.respondedAt };
  if (pick?.respondedVia) out.respondedVia = pick.respondedVia;
  return out;
}

function mergeEntry(prev: LeadResponseEntry | undefined, next: LeadResponseEntry): LeadResponseEntry {
  const merged: LeadResponseEntry = { ...prev, ...next };
  if (prev?.adName && !next.adName) merged.adName = prev.adName;
  const resp = earliestResponse(prev, next);
  delete merged.respondedAt;
  delete merged.respondedVia;
  return { ...merged, ...resp };
}

export type LeadResponseMap = Record<string, LeadResponseEntry>;

export interface ArrivedLead {
  id: string;
  createdAt: string;
  adName?: string;
}

function cleanAdName(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, 160) : '';
}

function validIso(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

export function cleanLeadId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const id = raw.trim();
  if (!id || id.length > 120 || !/^[A-Za-z0-9_:.\-]+$/.test(id)) return null;
  return id;
}

/** Junta os leads novos ao mapa (não mexe em quem já está lá). Devolve só as entradas novas. */
export function registerArrivals(map: LeadResponseMap, leads: ArrivedLead[], nowMs: number): LeadResponseMap {
  const added: LeadResponseMap = {};
  const nowIso = new Date(nowMs).toISOString();
  for (const lead of leads) {
    const id = cleanLeadId(lead.id);
    const arrivedAt = validIso(lead.createdAt);
    if (!id || !arrivedAt || map[id] || added[id]) continue;
    const age = nowMs - Date.parse(arrivedAt);
    if (age > REGISTER_LOOKBACK_MS || age < -5 * 60_000) continue;
    added[id] = { arrivedAt, firstSeenAt: nowIso };
    const adName = cleanAdName(lead.adName);
    if (adName) added[id].adName = adName;
  }
  return added;
}

/** Leads que precisam do 2º aviso agora (e os que passaram da hora, para não tentar mais). */
export function selectNoReplyDue(map: LeadResponseMap, nowMs: number): { due: string[]; tooLate: string[] } {
  const due: string[] = [];
  const tooLate: string[] = [];
  for (const [id, entry] of Object.entries(map)) {
    if (entry.respondedAt || entry.noReplyAt || entry.noReplySkipped) continue;
    const arrived = Date.parse(entry.arrivedAt);
    if (!Number.isFinite(arrived)) continue;
    // Conta 3 minutos a partir do 1º aviso; sem 1º aviso, a partir de quando o lead apareceu.
    const baseIso = entry.alertedAt || entry.firstSeenAt || entry.arrivedAt;
    const base = Math.max(arrived, Date.parse(baseIso) || arrived);
    if (nowMs - base < NO_REPLY_AFTER_MS) continue;
    if (nowMs - arrived > NO_REPLY_MAX_AGE_MS) tooLate.push(id);
    else due.push(id);
  }
  return { due, tooLate };
}

export function buildNoReplyText(name: string, test = false): string {
  const who = (name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return [
    `Dany Clean Pro: ${test ? 'TESTE - ' : ''}Lead sem resposta há 3 minutos.`,
    who,
    'Abra a calculadora, responda e toque em "Respondido".',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildTestArrivalText(): string {
  return 'Dany Clean Pro: TESTE - lead novo (fictício, "Teste Cliente"). Se ninguém tocar em "Respondido" em 3 minutos, chega o 2º aviso.';
}

/** Dia (AAAA-MM-DD) no horário de Connecticut. */
export function businessDayKey(ms: number): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export interface DaySummary {
  day: string;
  arrived: number;
  answeredWithin3Min: number;
  /** Mediana em segundos da chegada até "Respondido" (null se ninguém foi respondido). */
  medianSecondsToFirstReply: number | null;
  stillUnanswered: number;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Só números: nenhum nome, telefone ou e-mail sai daqui. Leads de teste não contam. */
export function buildDaySummary(map: LeadResponseMap, nowMs: number): DaySummary {
  const day = businessDayKey(nowMs);
  let arrived = 0;
  let within = 0;
  let unanswered = 0;
  const waits: number[] = [];
  for (const entry of Object.values(map)) {
    if (entry.test) continue;
    const arrivedMs = Date.parse(entry.arrivedAt);
    if (!Number.isFinite(arrivedMs) || businessDayKey(arrivedMs) !== day) continue;
    arrived++;
    const respondedMs = entry.respondedAt ? Date.parse(entry.respondedAt) : NaN;
    if (!Number.isFinite(respondedMs)) {
      unanswered++;
      continue;
    }
    const wait = Math.max(0, respondedMs - arrivedMs);
    waits.push(Math.round(wait / 1000));
    if (wait <= NO_REPLY_AFTER_MS) within++;
  }
  const med = median(waits);
  return {
    day,
    arrived,
    answeredWithin3Min: within,
    medianSecondsToFirstReply: med === null ? null : Math.round(med),
    stillUnanswered: unanswered,
  };
}

/** Tira entradas antigas (mais de 8 dias) e limita o tamanho do documento. */
export function pruneMap(map: LeadResponseMap, nowMs: number): LeadResponseMap {
  const entries = Object.entries(map)
    .filter(([, e]) => nowMs - (Date.parse(e.arrivedAt) || 0) <= KEEP_MS)
    .sort((a, b) => b[1].arrivedAt.localeCompare(a[1].arrivedAt))
    .slice(0, MAX_ENTRIES);
  return Object.fromEntries(entries);
}

// ---------- onde fica guardado ----------

export interface LeadResponseStore {
  load(): Promise<LeadResponseMap>;
  /** Grava só as entradas indicadas (as outras ficam como estão). */
  merge(patch: LeadResponseMap): Promise<void>;
  remove(id: string): Promise<void>;
  /** Grava respondedAt só se ainda não existir. Devolve o horário que vale. */
  markResponded(id: string, arrivedAt: string | null, nowIso: string, test: boolean): Promise<string>;
}

function sanitizeMap(raw: unknown): LeadResponseMap {
  const out: LeadResponseMap = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const v = value as Record<string, unknown>;
    const arrivedAt = validIso(v.arrivedAt);
    if (!arrivedAt) continue;
    const entry: LeadResponseEntry = { arrivedAt, firstSeenAt: validIso(v.firstSeenAt) || arrivedAt };
    const alertedAt = validIso(v.alertedAt);
    const respondedAt = validIso(v.respondedAt);
    const noReplyAt = validIso(v.noReplyAt);
    if (alertedAt) entry.alertedAt = alertedAt;
    if (respondedAt) entry.respondedAt = respondedAt;
    if (noReplyAt) entry.noReplyAt = noReplyAt;
    if (v.noReplySkipped === true) entry.noReplySkipped = true;
    if (v.test === true) entry.test = true;
    const adName = cleanAdName(v.adName);
    if (adName) entry.adName = adName;
    if (respondedAt && typeof v.respondedVia === 'string' && RESPONDED_VIA.includes(v.respondedVia)) {
      entry.respondedVia = v.respondedVia;
    }
    out[id] = entry;
  }
  return out;
}

function respondedEntry(
  current: LeadResponseEntry | undefined,
  arrivedAt: string | null,
  nowIso: string,
  test: boolean
): LeadResponseEntry {
  if (current) return current.respondedAt ? current : { ...current, respondedAt: nowIso, respondedVia: 'botao' };
  const base = arrivedAt || nowIso;
  const entry: LeadResponseEntry = { arrivedAt: base, firstSeenAt: nowIso, respondedAt: nowIso, respondedVia: 'botao' };
  if (test) entry.test = true;
  return entry;
}

export function createMemoryResponseStore(): LeadResponseStore {
  let map: LeadResponseMap = {};
  return {
    async load() {
      return JSON.parse(JSON.stringify(map)) as LeadResponseMap;
    },
    async merge(patch) {
      for (const [id, entry] of Object.entries(patch)) map[id] = mergeEntry(map[id], entry);
      map = pruneMap(map, Date.now());
    },
    async remove(id) {
      delete map[id];
    },
    async markResponded(id, arrivedAt, nowIso, test) {
      map[id] = respondedEntry(map[id], arrivedAt, nowIso, test);
      return map[id].respondedAt as string;
    },
  };
}

export function createFirestoreResponseStore(getDb: () => Firestore | null, wid: string): LeadResponseStore {
  const fallback = createMemoryResponseStore();
  let warned = false;
  const warn = (err: unknown) => {
    if (warned) return;
    warned = true;
    console.warn('Respondido: Firestore indisponível, usando memória.', err instanceof Error ? err.message : err);
  };
  const ref = (db: Firestore) => privateDoc(db, wid, 'leadResponses');
  return {
    async load() {
      const db = getDb();
      if (!db) return fallback.load();
      try {
        const snap = await ref(db).get();
        const data = snap.exists ? (snap.data() as { leads?: unknown }) : {};
        return sanitizeMap(data.leads);
      } catch (err) {
        warn(err);
        return fallback.load();
      }
    },
    async merge(patch) {
      if (Object.keys(patch).length === 0) return;
      await fallback.merge(patch);
      const db = getDb();
      if (!db) return;
      try {
        await db.runTransaction(async (tx) => {
          const snap = await tx.get(ref(db));
          const current = sanitizeMap(snap.exists ? (snap.data() as { leads?: unknown }).leads : {});
          for (const [id, entry] of Object.entries(patch)) {
            // respondedAt: vale sempre a hora MAIS CEDO (botão, SMS, e-mail ou calculadora).
            current[id] = mergeEntry(current[id], entry);
          }
          tx.set(ref(db), { leads: pruneMap(current, Date.now()), updatedAt: new Date().toISOString() });
        });
      } catch (err) {
        warn(err);
      }
    },
    async remove(id) {
      await fallback.remove(id);
      const db = getDb();
      if (!db) return;
      try {
        await db.runTransaction(async (tx) => {
          const snap = await tx.get(ref(db));
          const current = sanitizeMap(snap.exists ? (snap.data() as { leads?: unknown }).leads : {});
          if (!current[id]) return;
          delete current[id];
          tx.set(ref(db), { leads: current, updatedAt: new Date().toISOString() });
        });
      } catch (err) {
        warn(err);
      }
    },
    async markResponded(id, arrivedAt, nowIso, test) {
      const db = getDb();
      if (!db) return fallback.markResponded(id, arrivedAt, nowIso, test);
      try {
        return await db.runTransaction(async (tx) => {
          const snap = await tx.get(ref(db));
          const current = sanitizeMap(snap.exists ? (snap.data() as { leads?: unknown }).leads : {});
          const entry = respondedEntry(current[id], arrivedAt, nowIso, test);
          if (entry !== current[id]) {
            current[id] = entry;
            tx.set(ref(db), { leads: pruneMap(current, Date.now()), updatedAt: new Date().toISOString() });
          }
          return entry.respondedAt as string;
        });
      } catch (err) {
        warn(err);
        return fallback.markResponded(id, arrivedAt, nowIso, test);
      }
    },
  };
}

// ---------- rodada do 2º aviso ----------

export interface NoReplyDeps {
  /** Empresa da rodada: uma rodada por vez em cada empresa. */
  workspaceId: string;
  store: LeadResponseStore;
  phones: string[];
  sendSms: (to: string, body: string) => Promise<void>;
  /** Nome do lead para o SMS (lido na hora; pode faltar). */
  nameFor: (id: string) => string;
  now?: () => number;
}

const noReplyRunning = new Map<string, Promise<{ sent: number; failed: number }>>();

export async function runNoReplyCheck(deps: NoReplyDeps): Promise<{ sent: number; failed: number }> {
  const current = noReplyRunning.get(deps.workspaceId);
  if (current) return current;
  const run = (async () => {
    const now = (deps.now || Date.now)();
    const map = await deps.store.load();
    const { due, tooLate } = selectNoReplyDue(map, now);
    const patch: LeadResponseMap = {};
    for (const id of tooLate) patch[id] = { ...map[id], noReplySkipped: true };
    let sent = 0;
    let failed = 0;
    for (const id of due) {
      const body = buildNoReplyText(deps.nameFor(id), map[id].test === true);
      let ok = 0;
      for (const phone of deps.phones) {
        try {
          await deps.sendSms(phone, body);
          ok++;
          sent++;
        } catch (err) {
          failed++;
          console.error(`2º aviso: falha para ***${phone.slice(-4)}:`, err instanceof Error ? err.message : err);
        }
      }
      // Sem números ou Twilio fora: marca mesmo assim para não ficar tentando (o app aberto também avisa).
      if (ok > 0 || deps.phones.length === 0) patch[id] = { ...map[id], noReplyAt: new Date(now).toISOString() };
    }
    await deps.store.merge(patch);
    if (due.length > 0) console.log(`2º aviso (sem resposta em 3 min): ${due.length} leads, ${sent} SMS, ${failed} falhas.`);
    return { sent, failed };
  })();
  noReplyRunning.set(deps.workspaceId, run);
  try {
    return await run;
  } finally {
    noReplyRunning.delete(deps.workspaceId);
  }
}

/** Só para os testes automáticos. */
export function resetNoReplyState() {
  noReplyRunning.clear();
}
