/**
 * Conversas por SMS (Twilio): tipos e regras usados pela tela "Conversas SMS".
 * As mensagens ficam no próprio Twilio (fonte da verdade); aqui guardamos no
 * aparelho só o que é de interface: o que já foi lido, traduções e vínculos.
 */
import { LeadQuoteRecord } from '../types/pricing';

export interface SmsMessage {
  sid: string;
  direction: 'in' | 'out';
  body: string;
  at: string;
  status: string;
  errorCode: number | null;
  numMedia: number;
}

export interface SmsThread {
  phone: string;
  messages: SmsMessage[];
  lastAt: string;
  lastDirection: 'in' | 'out';
  optedOut: boolean;
}

export interface SmsStatus {
  twilioConfigured: boolean;
  missing: string[];
  phoneLast4: string;
  sendsVia: 'messaging_service' | 'phone_number';
  webhookSignatureCheck: boolean;
  suggestedWebhookUrl: string;
  lastWebhookAt: string | null;
  claudeConfigured: boolean;
  claudeModel: string;
}

/** Orçamento que a calculadora manda para a aba Conversas SMS (ainda não enviado). */
export interface SmsChatDraft {
  phone: string;
  body: string;
  nonce: number;
}

/** Aviso de opt-out exigido na primeira mensagem para um número (A2P 10DLC / TCPA). */
export const SMS_OPT_OUT_NOTICE = 'Reply STOP to opt out.';
const OPT_OUT_NOTICE_RE = /\s*reply\s+stop\s+to\s+(opt\s*out|unsubscribe|stop)\.?\s*$/i;

/** Tira o aviso de STOP do fim do texto (para as regras de tamanho da mensagem). */
export function stripOptOutNotice(text: string): string {
  return text.replace(OPT_OUT_NOTICE_RE, '').trim();
}

/**
 * Primeira mensagem para a cliente: o texto já se apresenta como Dany Clean Pro;
 * aqui só garante o "Reply STOP to opt out." no final.
 */
export function buildFirstSmsDraft(text: string, firstMessage: boolean): string {
  const clean = text.trim();
  if (!firstMessage || OPT_OUT_NOTICE_RE.test(clean)) return clean;
  return `${clean}\n\n${SMS_OPT_OUT_NOTICE}`;
}

export function normalizeUsPhone(raw: string | null | undefined): string {
  const trimmed = (raw ?? '').trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  if (trimmed.startsWith('+') && digits.length >= 8 && digits.length <= 15) {
    return `+${digits}`;
  }
  return '';
}

export function formatUsPhone(e164: string): string {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164;
}

const OPT_OUT = new Set(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT', 'OPTOUT', 'REVOKE']);
const OPT_IN = new Set(['START', 'YES', 'UNSTOP']);
const HELP = new Set(['HELP', 'INFO']);

export type SmsKeywordKind = 'opt_out' | 'opt_in' | 'help' | null;

export function smsKeywordKind(body: string): SmsKeywordKind {
  const kw = (body || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (OPT_OUT.has(kw)) return 'opt_out';
  if (OPT_IN.has(kw)) return 'opt_in';
  if (HELP.has(kw)) return 'help';
  return null;
}

/** Mensagens da cliente que ainda não tiveram resposta (depois do último envio). */
export function pendingInboundMessages(thread: SmsThread): SmsMessage[] {
  const pending: SmsMessage[] = [];
  for (let i = thread.messages.length - 1; i >= 0; i--) {
    const m = thread.messages[i];
    if (m.direction === 'out') break;
    if (smsKeywordKind(m.body)) continue;
    pending.unshift(m);
  }
  if (pending.length > 0) return pending;
  // Sem nada pendente: usa o último bloco da cliente como referência.
  const lastIn = [...thread.messages]
    .reverse()
    .find((m) => m.direction === 'in' && !smsKeywordKind(m.body));
  return lastIn ? [lastIn] : [];
}

export function messageText(m: SmsMessage): string {
  const text = m.body.trim();
  if (m.numMedia > 0) {
    return text ? `${text} [cliente enviou ${m.numMedia} foto(s)]` : `[cliente enviou ${m.numMedia} foto(s)]`;
  }
  return text;
}

/** Agrupa a conversa em turnos "cliente disse / respondemos" para o Copiloto. */
export function buildSmsHistoryTurns(messages: SmsMessage[], excludeSids: Set<string>) {
  const turns: Array<{ createdAt: string; clientMessageEn: string; sentReplyEn: string }> = [];
  let current: { createdAt: string; client: string[]; reply: string[] } | null = null;
  for (const m of messages) {
    if (excludeSids.has(m.sid) || smsKeywordKind(m.body)) continue;
    const text = messageText(m);
    if (!text) continue;
    if (m.direction === 'in') {
      if (current && current.reply.length > 0) {
        turns.push({
          createdAt: current.createdAt,
          clientMessageEn: current.client.join('\n'),
          sentReplyEn: current.reply.join('\n'),
        });
        current = null;
      }
      if (!current) current = { createdAt: m.at, client: [], reply: [] };
      current.client.push(text);
    } else {
      if (!current) current = { createdAt: m.at, client: [], reply: [] };
      current.reply.push(text);
    }
  }
  if (current) {
    turns.push({
      createdAt: current.createdAt,
      clientMessageEn: current.client.join('\n'),
      sentReplyEn: current.reply.join('\n'),
    });
  }
  return turns.slice(-12);
}

export function findLeadForPhone(
  leads: LeadQuoteRecord[],
  phone: string,
  manualLinks: Record<string, string>
): LeadQuoteRecord | null {
  const linkedId = manualLinks[phone];
  if (linkedId) {
    const linked = leads.find((l) => l.id === linkedId);
    if (linked) return linked;
  }
  const matches = leads.filter((l) => normalizeUsPhone(l.phone) === phone);
  if (matches.length === 0) return null;
  return [...matches].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))[0];
}

/** Segmentos de SMS (cada um é cobrado). GSM-7: 160/153; com acento ou emoji: 70/67. */
const GSM7 =
  /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;

export function smsSegmentInfo(text: string): { segments: number; unicode: boolean; chars: number } {
  const chars = Array.from(text).length;
  const unicode = !GSM7.test(text);
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  const segments = chars === 0 ? 0 : chars <= single ? 1 : Math.ceil(chars / multi);
  return { segments, unicode, chars };
}

// ---- Estado local (aparelho) ----
const READ_KEY = 'dany_clean_pro_sms_read_v1';
const TRANSLATIONS_KEY = 'dany_clean_pro_sms_translations_v1';
const LINKS_KEY = 'dany_clean_pro_sms_lead_links_v1';

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // armazenamento cheio ou bloqueado: segue sem salvar
  }
}

export function hasReadMap(): boolean {
  try {
    return localStorage.getItem(READ_KEY) !== null;
  } catch {
    return true;
  }
}

export function loadReadMap(): Record<string, string> {
  return loadJson<Record<string, string>>(READ_KEY, {});
}

export function saveReadMap(map: Record<string, string>) {
  saveJson(READ_KEY, map);
}

export function unreadCount(thread: SmsThread, readMap: Record<string, string>): number {
  const lastRead = readMap[thread.phone] || '';
  return thread.messages.filter((m) => m.direction === 'in' && m.at > lastRead).length;
}

export function loadTranslations(): Record<string, string> {
  return loadJson<Record<string, string>>(TRANSLATIONS_KEY, {});
}

export function saveTranslations(map: Record<string, string>) {
  const entries = Object.entries(map);
  saveJson(TRANSLATIONS_KEY, Object.fromEntries(entries.slice(-600)));
}

export function loadLeadLinks(): Record<string, string> {
  return loadJson<Record<string, string>>(LINKS_KEY, {});
}

export function saveLeadLinks(map: Record<string, string>) {
  saveJson(LINKS_KEY, map);
}
