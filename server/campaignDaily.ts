// Registro diário da campanha (para a "caixa de recados" da agência de tráfego).
//
// Só NÚMEROS de um dia (horário de Connecticut). Nada de nome, telefone,
// e-mail, endereço, texto livre, senha ou chave sai daqui. O motivo de perda
// vira UMA palavra de uma lista fixa (texto livre nunca passa).
//
// Quem chama é o GitHub Actions, com a chave CAMPAIGN_REPORT_KEY (só da empresa nº 1).
// O GitHub grava o resultado no ramo "dados-campanha" e uma tarefa agendada do
// Claude copia para a página do Claude (a agência não alcança o ai.studio).
//
// Sem "parameter properties", enum ou namespace: o servidor publicado roda com
// `node server.ts` (só remove tipos).

import crypto from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { businessDayKey, median, NO_REPLY_AFTER_MS, type LeadResponseMap } from './leadResponses.ts';
import { privateDoc } from './workspaceContext.ts';

export const AD_C1 = 'C1 Sem julgamento';
export const AD_C2 = 'C2 Garantia 24h';
export const AD_NONE = 'não registrado';

/** Anúncio pelo nome que a Meta manda (ad_name). Site, ligação etc. = não registrado. */
export function classifyAd(adName: string | undefined | null): string {
  const n = (adName || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
  if (!n.trim()) return AD_NONE;
  if (/(^|[^a-z0-9])c1([^0-9]|$)/.test(n) || n.includes('sem julgamento')) return AD_C1;
  if (/(^|[^a-z0-9])c2([^0-9]|$)/.test(n) || n.includes('garantia')) return AD_C2;
  return AD_NONE;
}

export const LOSS_WORDS = ['preço', 'concorrente', 'sumiu', 'agenda', 'desistiu', 'área', 'outro', 'semmotivo'];

/** Motivo de perda em uma palavra (lista fixa; qualquer outro texto vira "outro"). */
export function lossReasonWord(reason: string | undefined | null): string {
  const r = (reason || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
  if (!r.trim()) return 'semmotivo';
  if (r.includes('preco') || r.includes('caro') || r.includes('orcamento da cliente')) return 'preço';
  if (r.includes('outro profissional') || r.includes('outra empresa') || r.includes('ja tem')) return 'concorrente';
  if (r.includes('sem resposta') || r.includes('nao respondeu') || r.includes('sumiu')) return 'sumiu';
  if (r.includes('data') || r.includes('horario') || r.includes('agenda')) return 'agenda';
  if (r.includes('desist')) return 'desistiu';
  if (r.includes('fora da area') || r.includes('distancia') || r.includes('longe')) return 'área';
  return 'outro';
}

export interface DayLead {
  id: string;
  createdAt: string;
  adName?: string;
  origin?: string;
}

/** Registro da negociação (Firestore workspaces/.../leads), só os campos usados. */
export interface OutcomeRecord {
  id: string;
  status?: string;
  stage?: string;
  lossReason?: string;
  updatedAt?: string;
  createdAt?: string;
}

/** Primeiro dia (CT) em que cada registro apareceu em cada situação. Só id + dia. */
export interface OutcomeMemory {
  [recordId: string]: { agendado?: string; fechou?: string; perdeu?: string; motivo?: string };
}

/**
 * Anota o primeiro dia de cada situação (agendado / fechou / perdeu) para não
 * contar o mesmo cliente duas vezes em dias diferentes. Usa o dia do
 * updatedAt do registro; sem ele, o dia de hoje.
 */
export function updateOutcomeMemory(memory: OutcomeMemory, records: OutcomeRecord[], nowMs: number): OutcomeMemory {
  const next: OutcomeMemory = { ...memory };
  for (const rec of records) {
    if (!rec || typeof rec.id !== 'string' || !rec.id) continue;
    const t = Date.parse(rec.updatedAt || '') || Date.parse(rec.createdAt || '') || nowMs;
    const day = businessDayKey(Math.min(t, nowMs));
    const cur = { ...(next[rec.id] || {}) };
    let changed = false;
    const agendado = rec.stage === 'Agendado' || rec.stage === 'Cliente fixo';
    const fechou = rec.status === 'Fechou';
    const perdeu = rec.status === 'Perdeu' || rec.stage === 'Perdido';
    if (agendado && !cur.agendado) {
      cur.agendado = day;
      changed = true;
    }
    if (fechou && !cur.fechou) {
      cur.fechou = day;
      changed = true;
    }
    if (perdeu && !cur.perdeu) {
      cur.perdeu = day;
      cur.motivo = lossReasonWord(rec.lossReason);
      changed = true;
    }
    if (changed) next[rec.id] = cur;
  }
  return next;
}

export interface CampaignDayRecord {
  data: string;
  leads: number;
  leadsPorAnuncio: Record<string, number>;
  respondidos: number;
  medianaMinutosPrimeiraResposta: number | null;
  respondidosAte3min: number;
  agendados: number;
  fechados: number;
  perdidos: number;
  motivosPerda: Record<string, number>;
  geradoEm: string;
}

/** Monta o registro de UM dia. Só números; leads de teste ficam de fora. */
export function buildCampaignDay(input: {
  day: string;
  leads: DayLead[];
  responses: LeadResponseMap;
  outcomes: OutcomeMemory;
  nowMs: number;
}): CampaignDayRecord {
  const { day, responses, outcomes } = input;
  const seen = new Set<string>();
  const porAnuncio: Record<string, number> = { [AD_C1]: 0, [AD_C2]: 0, [AD_NONE]: 0 };
  let leads = 0;
  let respondidos = 0;
  let ate3 = 0;
  const waits: number[] = [];

  const count = (id: string, arrivedMs: number, adName: string | undefined) => {
    if (seen.has(id) || id.startsWith('teste-')) return;
    seen.add(id);
    if (businessDayKey(arrivedMs) !== day) return;
    leads++;
    porAnuncio[classifyAd(adName)]++;
    const r = responses[id];
    const respondedMs = r?.respondedAt ? Date.parse(r.respondedAt) : NaN;
    if (Number.isFinite(respondedMs)) {
      respondidos++;
      const wait = Math.max(0, respondedMs - arrivedMs);
      waits.push(wait / 60_000);
      if (wait <= NO_REPLY_AFTER_MS) ate3++;
    }
  };

  for (const lead of input.leads) {
    const ms = Date.parse(lead.createdAt);
    if (!lead.id || !Number.isFinite(ms)) continue;
    count(lead.id, ms, lead.origin === 'site' ? '' : lead.adName || responses[lead.id]?.adName);
  }
  // Leads que o servidor anotou mas a Meta/site não devolveu mais (ex.: formulário arquivado).
  for (const [id, entry] of Object.entries(responses)) {
    if (entry.test) continue;
    const ms = Date.parse(entry.arrivedAt);
    if (Number.isFinite(ms)) count(id, ms, entry.adName);
  }

  let agendados = 0;
  let fechados = 0;
  let perdidos = 0;
  const motivos: Record<string, number> = {};
  for (const o of Object.values(outcomes)) {
    if (o.agendado === day) agendados++;
    if (o.fechou === day) fechados++;
    if (o.perdeu === day) {
      perdidos++;
      const w = o.motivo || 'outro';
      motivos[w] = (motivos[w] || 0) + 1;
    }
  }

  const med = median(waits);
  return {
    data: day,
    leads,
    leadsPorAnuncio: porAnuncio,
    respondidos,
    medianaMinutosPrimeiraResposta: med === null ? null : Math.round(med * 10) / 10,
    respondidosAte3min: ate3,
    agendados,
    fechados,
    perdidos,
    motivosPerda: motivos,
    geradoEm: new Date(input.nowMs).toISOString(),
  };
}

export function isDayKey(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));
}

/** Dia anterior (AAAA-MM-DD) ao dia de hoje em Connecticut. */
export function previousBusinessDay(nowMs: number): string {
  const today = businessDayKey(nowMs);
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// ---------- onde fica guardado ----------

export interface OutcomeStore {
  load(): Promise<OutcomeMemory>;
  save(memory: OutcomeMemory): Promise<void>;
}

function sanitizeMemory(raw: unknown): OutcomeMemory {
  const out: OutcomeMemory = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object' || id.length > 128) continue;
    const e = v as Record<string, unknown>;
    const item: OutcomeMemory[string] = {};
    if (isDayKey(e.agendado)) item.agendado = e.agendado;
    if (isDayKey(e.fechou)) item.fechou = e.fechou;
    if (isDayKey(e.perdeu)) item.perdeu = e.perdeu;
    if (typeof e.motivo === 'string') item.motivo = LOSS_WORDS.includes(e.motivo) ? e.motivo : 'outro';
    out[id] = item;
  }
  return out;
}

export function createOutcomeStore(getDb: () => Firestore | null, wid: string): OutcomeStore {
  let memory: OutcomeMemory = {};
  const ref = (db: Firestore) => privateDoc(db, wid, 'campaignOutcomes');
  return {
    async load() {
      const db = getDb();
      if (!db) return { ...memory };
      try {
        const snap = await ref(db).get();
        return sanitizeMemory(snap.exists ? (snap.data() as { records?: unknown }).records : {});
      } catch (err) {
        console.warn('Registro da campanha: Firestore indisponível.', err instanceof Error ? err.message : err);
        return { ...memory };
      }
    },
    async save(next) {
      memory = { ...next };
      const db = getDb();
      if (!db) return;
      try {
        await ref(db).set({ records: next, updatedAt: new Date().toISOString() });
      } catch (err) {
        console.warn('Registro da campanha: não gravou no Firestore.', err instanceof Error ? err.message : err);
      }
    },
  };
}

// ---------- cadeado ----------
// O repositório é público: o GitHub só guarda o registro TRANCADO. Esta é a
// chave PÚBLICA (só tranca). A chave que abre fica com a tarefa do Claude.
export const AGENCY_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAqPLnekh015MYAbgnrnhT
ivdnkGgr87zCfy/c8wcNttDM2qkr0Dw+JzX3d/BOeS1DDZxoFcqogA+zdchirNJI
qU16oDp9QmQ/+ZTjFB/2ddBA8PbsfFuFgsKBYvL2t2w/dMShi6+QBpX5X09IAIUa
R92b0ytaTjMV7JNfxJd4Fh4bapOeA3NBP4mlhRzhHS8XMXt0AOeCAZGwJgNuukti
ISqFBHEKndzRw8eGAb4AIwv06vwuehFm7XeKEcHnoF9ekh/fcKZYuAh70GKWPdG2
VzwHhm/3Zf5Yuu0YqZ3qw0a/cl3zPNTYh3aNDCcb/d+MpVeVfVdPVFFhFsoSFBUs
IduGZaqlIE+fumN68lf1ne+FYNm0SqM4LdVkwdWyyMILJBatRE4rKqie+LZ6yXZQ
WoWqf0wupBXqbPP66ozYc0UX6ezYNQZfIpwYgKKTKKxGD2hK9Yjfoqvue/XSj87K
dASlgsZp9StzpOqzrZp57s8ZCoK4mVEjdEAu0UYMCDq3AgMBAAE=
-----END PUBLIC KEY-----`;

export interface SealedPayload {
  v: 1;
  k: string;
  iv: string;
  tag: string;
  data: string;
}

/** Tranca o JSON: AES-256-GCM com chave aleatória, e a chave vai em RSA-OAEP (SHA-256). */
export function sealForAgency(value: unknown, publicKeyPem = AGENCY_PUBLIC_KEY): SealedPayload {
  const aesKey = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  const k = crypto.publicEncrypt(
    { key: publicKeyPem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
    aesKey
  );
  return {
    v: 1,
    k: k.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
}

/** Abre (usado pela tarefa do Claude e pelos testes). */
export function openSealed(sealed: SealedPayload, privateKeyPem: string): unknown {
  const aesKey = crypto.privateDecrypt(
    { key: privateKeyPem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
    Buffer.from(sealed.k, 'base64')
  );
  const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, Buffer.from(sealed.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(sealed.tag, 'base64'));
  const out = Buffer.concat([decipher.update(Buffer.from(sealed.data, 'base64')), decipher.final()]);
  return JSON.parse(out.toString('utf8'));
}

// ---------- eventos "chegou lead" (para a agência acompanhar ao longo do dia) ----------

export interface LeadEvent {
  /** Código curto do lead (hash): não dá para achar a pessoa por ele. */
  codigo: string;
  chegouEm: string;
  dia: string;
  origem: 'facebook' | 'site';
  anuncio: string;
  respondido: boolean;
  respondidoEm: string | null;
  minutosAteResposta: number | null;
  respondidoPor: string | null;
}

export function leadCode(id: string): string {
  return crypto.createHash('sha256').update(`dcp-lead:${id}`).digest('hex').slice(0, 10);
}

/** Leads das últimas `hours` horas, só com hora, origem, anúncio e se já foi respondido. */
export function buildLeadEvents(input: {
  leads: DayLead[];
  responses: LeadResponseMap;
  nowMs: number;
  hours?: number;
}): LeadEvent[] {
  const since = input.nowMs - (input.hours ?? 48) * 60 * 60_000;
  const seen = new Set<string>();
  const out: LeadEvent[] = [];
  for (const lead of input.leads) {
    const ms = Date.parse(lead.createdAt);
    if (!lead.id || seen.has(lead.id) || lead.id.startsWith('teste-') || !Number.isFinite(ms) || ms < since) continue;
    seen.add(lead.id);
    const r = input.responses[lead.id];
    const site = lead.origin === 'site';
    const respondedMs = r?.respondedAt ? Date.parse(r.respondedAt) : NaN;
    const ok = Number.isFinite(respondedMs);
    out.push({
      codigo: leadCode(lead.id),
      chegouEm: new Date(ms).toISOString(),
      dia: businessDayKey(ms),
      origem: site ? 'site' : 'facebook',
      anuncio: site ? AD_NONE : classifyAd(lead.adName || r?.adName),
      respondido: ok,
      respondidoEm: ok ? new Date(respondedMs).toISOString() : null,
      minutosAteResposta: ok ? Math.round((Math.max(0, respondedMs - ms) / 60_000) * 10) / 10 : null,
      respondidoPor: ok ? r?.respondedVia || 'botao' : null,
    });
  }
  return out.sort((a, b) => b.chegouEm.localeCompare(a.chegouEm));
}
