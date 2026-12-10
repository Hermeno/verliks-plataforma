// Aviso de LEAD NOVO do Facebook por SMS para o DONO (nunca para a cliente).
//
// Como funciona: um verificador de fora (GitHub Actions, a cada ~5 min) chama
// POST /api/lead-alerts/check com a chave LEAD_ALERT_KEY. O servidor lê os
// leads recentes na Meta, vê quais ainda não foram avisados e manda um SMS
// curto pelo Twilio só para os números de LEAD_ALERT_PHONES. Assim o aviso
// chega mesmo com o app fechado.
//
// Variáveis de ambiente (nunca no código, o repo é público):
//   LEAD_ALERT_KEY     chave longa (16+ caracteres) igual à do GitHub
//   LEAD_ALERT_PHONES  números que recebem o aviso, separados por vírgula
//                      ex.: 2035550101, 2035550102
//
// Para não avisar duas vezes, os ids já avisados ficam no Firestore
// (serverOnly/leadAlerts, bloqueado para o navegador). Se o Firestore falhar,
// guarda só na memória do servidor (pode repetir um aviso se ele reiniciar).
//
// A resposta do endpoint NÃO traz nome nem telefone: o log do GitHub é público.
//
// Sem "parameter properties", enum ou namespace: o servidor publicado roda com
// `node server.ts` (só remove tipos) e essa sintaxe derruba o app.

import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';
import type { FacebookLeadDto } from './facebookLeads.ts';

/** Só avisa leads que chegaram nas últimas 3 horas (cobre atrasos do verificador). */
export const ALERT_LOOKBACK_MS = 3 * 60 * 60_000;
/** Até 3 leads viram um SMS cada; acima disso vai 1 SMS de resumo. */
export const MAX_DETAILED_ALERTS = 3;
const MAX_STORED_IDS = 300;
const MIN_CHECK_INTERVAL_MS = 45_000;
const MIN_TEST_INTERVAL_MS = 10 * 60_000;
const MAX_PHONES = 5;

export function parseAlertPhones(raw: string, normalize: (p: string) => string): string[] {
  const out: string[] = [];
  for (const part of (raw || '').split(/[,;\n]+/)) {
    const phone = normalize(part);
    if (phone && !out.includes(phone)) out.push(phone);
    if (out.length >= MAX_PHONES) break;
  }
  return out;
}

export function getLeadAlertConfig(normalize: (p: string) => string) {
  const key = (process.env.LEAD_ALERT_KEY || '').trim();
  const phones = parseAlertPhones(process.env.LEAD_ALERT_PHONES || '', normalize);
  const missing: string[] = [];
  if (key.length < 16) missing.push('LEAD_ALERT_KEY (16+ caracteres)');
  if (phones.length === 0) missing.push('LEAD_ALERT_PHONES');
  return { key, phones, missing, configured: missing.length === 0 };
}

/** Compara a chave sem vazar tempo de comparação. */
export function isValidAlertKey(expected: string, received: unknown): boolean {
  if (!expected || typeof received !== 'string' || !received) return false;
  const a = crypto.createHash('sha256').update(expected).digest();
  const b = crypto.createHash('sha256').update(received.trim()).digest();
  return crypto.timingSafeEqual(a, b);
}

/** Leads recentes que ainda não foram avisados, do mais antigo para o mais novo. */
export function selectNewLeads(leads: FacebookLeadDto[], alreadyAlerted: Set<string>, nowMs: number): FacebookLeadDto[] {
  return leads
    .filter((lead) => {
      if (!lead.id || alreadyAlerted.has(lead.id)) return false;
      const created = Date.parse(lead.createdAt);
      return Number.isFinite(created) && nowMs - created <= ALERT_LOOKBACK_MS && created <= nowMs + 5 * 60_000;
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function formatPhoneForSms(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  const ten = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (ten.length === 10) return `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`;
  return raw.trim();
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-US', {
      timeZone: 'America/New_York',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function clip(text: string, max: number): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** Texto curto (cabe em ~2 SMS) com o essencial para ligar/responder rápido. */
export function buildLeadAlertText(lead: FacebookLeadDto): string {
  const from = lead.origin === 'site' ? `do site${lead.originLabel ? ` (${lead.originLabel})` : ''}` : 'do Facebook';
  const lines = [`Dany Clean Pro: LEAD NOVO ${from}`];
  lines.push(clip(lead.name || 'Sem nome', 40));
  if (lead.phone) lines.push(formatPhoneForSms(lead.phone));
  const place = [lead.city, lead.zip ? `ZIP ${lead.zip}` : ''].filter(Boolean).join(' ');
  if (place) lines.push(clip(place, 40));
  const answers = (lead.answers || [])
    .slice(0, 2)
    .map((a) => clip(a.answer, 40))
    .filter(Boolean);
  if (answers.length) lines.push(answers.join(' | '));
  const time = formatTime(lead.createdAt);
  lines.push(`Chegou ${time ? `às ${time}` : 'agora'}. Abra a calculadora para responder.`);
  return lines.join('\n');
}

export function buildSummaryText(count: number): string {
  return `Dany Clean Pro: ${count} LEADS NOVOS. Abra a calculadora para responder.`;
}

// ---------- memória dos ids já avisados ----------

export interface AlertStore {
  load(): Promise<string[]>;
  save(ids: string[]): Promise<void>;
}

export function createMemoryStore(): AlertStore {
  let ids: string[] = [];
  return {
    async load() {
      return [...ids];
    },
    async save(next) {
      ids = [...next];
    },
  };
}

/** Firestore com plano B na memória (não deixa de avisar se o Firestore falhar). */
export function createFirestoreStore(getDb: () => Firestore | null): AlertStore {
  const fallback = createMemoryStore();
  let warned = false;
  const warn = (err: unknown) => {
    if (warned) return;
    warned = true;
    console.warn('Aviso de lead: Firestore indisponível, usando memória.', err instanceof Error ? err.message : err);
  };
  return {
    async load() {
      const db = getDb();
      if (!db) return fallback.load();
      try {
        const snap = await db.collection('serverOnly').doc('leadAlerts').get();
        const data = snap.exists ? (snap.data() as { ids?: unknown }) : {};
        const ids = Array.isArray(data.ids) ? data.ids.filter((x): x is string => typeof x === 'string') : [];
        const mem = await fallback.load();
        return [...new Set([...ids, ...mem])];
      } catch (err) {
        warn(err);
        return fallback.load();
      }
    },
    async save(ids) {
      await fallback.save(ids);
      const db = getDb();
      if (!db) return;
      try {
        await db.collection('serverOnly').doc('leadAlerts').set({ ids, updatedAt: new Date().toISOString() });
      } catch (err) {
        warn(err);
      }
    },
  };
}

// ---------- verificação ----------

export interface LeadAlertDeps {
  phones: string[];
  loadLeads: () => Promise<FacebookLeadDto[]>;
  sendSms: (to: string, body: string) => Promise<void>;
  store: AlertStore;
  now?: () => number;
  /** Chamado com os ids que receberam o 1º aviso (para contar os 3 minutos do 2º aviso). */
  onAlerted?: (ids: string[], atIso: string) => Promise<void>;
}

export interface LeadAlertResult {
  checked: number;
  newLeads: number;
  smsSent: number;
  smsFailed: number;
  skipped?: string;
}

let lastCheckAt = 0;
let lastResult: LeadAlertResult | null = null;
let running: Promise<LeadAlertResult> | null = null;
let lastTestAt = 0;

/** Só para os testes automáticos. */
export function resetLeadAlertState() {
  lastCheckAt = 0;
  lastResult = null;
  running = null;
  lastTestAt = 0;
}

export async function runLeadAlertCheck(deps: LeadAlertDeps): Promise<LeadAlertResult> {
  const now = (deps.now || Date.now)();
  // Chamadas seguidas (ou alguém insistindo com a chave) não geram SMS repetido.
  if (running) return running;
  if (lastResult && now - lastCheckAt < MIN_CHECK_INTERVAL_MS) {
    return { ...lastResult, skipped: 'verificado há menos de 1 minuto' };
  }
  running = (async () => {
    const leads = await deps.loadLeads();
    const stored = await deps.store.load();
    const alerted = new Set(stored);
    const fresh = selectNewLeads(leads, alerted, now);
    let smsSent = 0;
    let smsFailed = 0;
    if (fresh.length > 0) {
      const bodies =
        fresh.length <= MAX_DETAILED_ALERTS ? fresh.map(buildLeadAlertText) : [buildSummaryText(fresh.length)];
      for (const body of bodies) {
        for (const phone of deps.phones) {
          try {
            await deps.sendSms(phone, body);
            smsSent++;
          } catch (err) {
            smsFailed++;
            console.error(
              `Aviso de lead: falha ao enviar para ***${phone.slice(-4)}:`,
              err instanceof Error ? err.message : err
            );
          }
        }
      }
      // Se nenhum SMS saiu (ex.: Twilio fora), tenta de novo na próxima rodada.
      if (smsSent > 0) {
        const nextIds = [...fresh.map((l) => l.id), ...stored].slice(0, MAX_STORED_IDS);
        await deps.store.save(nextIds);
        if (deps.onAlerted) {
          await deps.onAlerted(fresh.map((l) => l.id), new Date(now).toISOString()).catch((err) =>
            console.warn('Aviso de lead: não consegui marcar a hora do aviso.', err instanceof Error ? err.message : err)
          );
        }
      }
    }
    const result: LeadAlertResult = { checked: leads.length, newLeads: fresh.length, smsSent, smsFailed };
    console.log(
      `Aviso de lead: ${leads.length} leads lidos, ${fresh.length} novos, ${smsSent} SMS enviados, ${smsFailed} falhas.`
    );
    lastCheckAt = now;
    lastResult = result;
    return result;
  })();
  try {
    return await running;
  } finally {
    running = null;
  }
}

/** SMS de teste para conferir se os números recebem (no máximo 1 a cada 10 min). */
export async function sendLeadAlertTest(deps: Pick<LeadAlertDeps, 'phones' | 'sendSms' | 'now'>) {
  const now = (deps.now || Date.now)();
  if (now - lastTestAt < MIN_TEST_INTERVAL_MS) {
    return { smsSent: 0, smsFailed: 0, skipped: 'teste já enviado há menos de 10 minutos' };
  }
  lastTestAt = now;
  let smsSent = 0;
  let smsFailed = 0;
  for (const phone of deps.phones) {
    try {
      await deps.sendSms(
        phone,
        'Dany Clean Pro: teste do aviso de lead. Quando chegar lead novo do Facebook, você recebe um SMS assim.'
      );
      smsSent++;
    } catch (err) {
      smsFailed++;
      console.error(`Aviso de lead (teste): falha para ***${phone.slice(-4)}:`, err instanceof Error ? err.message : err);
    }
  }
  return { smsSent, smsFailed };
}
