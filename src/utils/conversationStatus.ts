/**
 * Estado da conversa de cada lead: mandamos? chegou? ela respondeu?
 * E a decisão que sai disso: responder, mandar seguimento, esperar ou corrigir.
 *
 * Fonte: o que o Twilio já informa (status de cada SMS e as respostas) e,
 * quando dá para ligar pelo nome, o Messenger da Página. Nada é enviado aqui.
 *
 * Limite honesto: SMS não tem "visto/lido". O máximo que existe é
 * "Entregue" (chegou no celular) e "Respondeu".
 */
import { LeadQuoteRecord } from '../types/pricing';
import {
  formatDateBr,
  getLocalDateString,
  isTerminalStage,
} from './negotiationEngine';
import {
  normalizeUsPhone,
  SmsMessage,
  smsDeliveryState,
  smsKeywordKind,
  SmsThread,
} from './smsInbox';

/** Formato mínimo de uma conversa do Messenger (igual ao do hook useMessengerInbox). */
export interface MessengerThreadLike {
  psid: string;
  name: string;
  canReply: boolean;
  messages: Array<{ at: string; direction: 'in' | 'out'; auto?: boolean }>;
}

export type ConversationAction =
  | 'responder' // ela respondeu e a vez é nossa
  | 'mandar' // chegou, sem resposta, já está na hora do seguimento
  | 'esperar' // chegou (ou está chegando), ainda não é hora de mandar outra
  | 'corrigir' // não chegou: número errado, fixo, bloqueado
  | 'parar' // pediu STOP
  | 'primeira' // ainda não mandamos nada por aqui
  | 'nenhum'; // lead fechado ou perdido

export type ConversationTone = 'green' | 'blue' | 'amber' | 'red' | 'slate';

export interface LeadConversationStatus {
  channel: 'sms' | 'messenger' | null;
  action: ConversationAction;
  /** O que aconteceu. Ex.: "Entregue há 2 dias, sem resposta". */
  headline: string;
  /** O que fazer. Ex.: "Mandar seguimento" / "Esperar até 12/12". */
  advice: string;
  tone: ConversationTone;
  phone: string | null;
  psid: string | null;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** Nunca sugerir outra mensagem antes disso desde o último envio. */
const MIN_GAP_MS = 20 * HOUR_MS;

export function timeAgoPt(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const diff = Math.max(0, now - t);
  const min = Math.round(diff / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(diff / HOUR_MS);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(diff / DAY_MS);
  return d === 1 ? 'há 1 dia' : `há ${d} dias`;
}

/** Motivo de falha em português, pelos códigos de erro mais comuns do Twilio. */
export function smsFailureReason(code: number | null): string {
  switch (code) {
    case 21211:
    case 30005:
      return 'número não existe';
    case 30006:
      return 'parece telefone fixo';
    case 30003:
      return 'celular desligado, sem sinal ou que não recebe SMS';
    case 30004:
    case 21610:
      return 'a pessoa bloqueou ou pediu STOP';
    case 30007:
      return 'a operadora barrou a mensagem';
    case 30034:
      return 'número da empresa sem registro A2P';
    default:
      return code ? `erro ${code} do Twilio` : 'a operadora não entregou';
  }
}

/**
 * O que fazer quando o último SMS para o número falhou. Falha com código de
 * operadora (30003 etc.) não é defeito do app: mandar de novo logo em seguida
 * quase sempre falha igual. Devolve null se o último SMS nosso não falhou.
 */
export function lastSmsFailureAdvice(
  messages: { direction: 'in' | 'out'; status: string; errorCode: number | null; at: string }[]
): { reason: string; code: number | null; advice: string; failedCount: number } | null {
  const outs = messages.filter((m) => m.direction === 'out');
  const last = outs[outs.length - 1];
  if (!last || !['failed', 'undelivered'].includes((last.status || '').toLowerCase())) return null;
  let failedCount = 0;
  for (let i = outs.length - 1; i >= 0; i--) {
    if (['failed', 'undelivered'].includes((outs[i].status || '').toLowerCase())) failedCount++;
    else break;
  }
  const code = last.errorCode;
  let advice: string;
  switch (code) {
    case 30003:
      advice =
        'A operadora da cliente não conseguiu entregar. Não é erro do app: outros clientes estão recebendo. Ligue para ela, ou fale pelo e-mail ou Messenger. Mandar de novo agora quase sempre falha igual; tente só mais tarde (umas horas).';
      break;
    case 30006:
      advice = 'Parece telefone fixo, que não recebe SMS. Ligue para ela ou use e-mail ou Messenger.';
      break;
    case 21211:
    case 30005:
      advice = 'O número parece não existir. Confira o número no lead; se estiver certo, use e-mail ou Messenger.';
      break;
    case 30004:
    case 21610:
      advice = 'A cliente bloqueou ou pediu STOP. Não mande mais SMS.';
      break;
    case 30007:
      advice = 'A operadora barrou a mensagem (filtro). Ligue para ela e evite repetir o mesmo texto.';
      break;
    default:
      advice = 'Não chegou. Ligue para ela ou use e-mail ou Messenger antes de tentar de novo.';
  }
  return { reason: smsFailureReason(code), code, advice, failedCount };
}

/** Conversa SMS deste lead (pelo telefone ou pelo vínculo feito na aba Conversas). */
export function findSmsThreadForLead(
  lead: LeadQuoteRecord,
  threads: SmsThread[],
  manualLinks: Record<string, string>
): SmsThread | null {
  const linkedPhone = Object.keys(manualLinks).find((p) => manualLinks[p] === lead.id);
  if (linkedPhone) {
    const t = threads.find((x) => x.phone === linkedPhone);
    if (t) return t;
  }
  const phone = normalizeUsPhone(lead.phone);
  if (!phone) return null;
  return threads.find((t) => t.phone === phone) ?? null;
}

function normalizeName(name: string): string {
  return (name || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Messenger não tem telefone: liga só quando o nome completo é igual
 * (nome e sobrenome) e só existe uma conversa com esse nome.
 */
export function findMessengerThreadForLead(
  lead: LeadQuoteRecord,
  threads: MessengerThreadLike[]
): MessengerThreadLike | null {
  const target = normalizeName(lead.clientName);
  if (!target || !target.includes(' ')) return null;
  const matches = threads.filter((t) => normalizeName(t.name) === target);
  return matches.length === 1 ? matches[0] : null;
}

function realInbound(messages: SmsMessage[]): SmsMessage[] {
  return messages.filter((m) => m.direction === 'in' && !smsKeywordKind(m.body));
}

function lastOf<T extends { at: string }>(list: T[]): T | null {
  return list.length ? list.reduce((a, b) => (b.at > a.at ? b : a)) : null;
}

/** Hora de mandar outra? Usa a data do seguimento (Dia 1/3/7) e nunca menos de 20 h. */
function followUpTiming(
  lead: LeadQuoteRecord,
  lastOutAt: string,
  now: number
): { due: boolean; waitText: string } {
  const sinceOut = now - new Date(lastOutAt).getTime();
  const today = getLocalDateString(new Date(now));
  if (sinceOut < MIN_GAP_MS) {
    const sentToday = getLocalDateString(new Date(lastOutAt)) === today;
    const next = lead.nextFollowUpDate && lead.nextFollowUpDate > today ? lead.nextFollowUpDate : null;
    return {
      due: false,
      waitText: next
        ? `Esperar até ${formatDateBr(next)}`
        : sentToday
        ? 'Esperar até amanhã'
        : 'Esperar mais um pouco',
    };
  }
  if (lead.nextFollowUpDate) {
    if (lead.nextFollowUpDate <= today) return { due: true, waitText: '' };
    return { due: false, waitText: `Esperar até ${formatDateBr(lead.nextFollowUpDate)}` };
  }
  if (lead.followUpStep === 'hibernar') {
    return {
      due: false,
      waitText: lead.hibernateUntilDate
        ? `Em pausa até ${formatDateBr(lead.hibernateUntilDate)}`
        : 'Em pausa',
    };
  }
  return { due: true, waitText: '' };
}

function smsStatus(
  lead: LeadQuoteRecord,
  thread: SmsThread,
  now: number
): LeadConversationStatus | null {
  const base = { channel: 'sms' as const, phone: thread.phone, psid: null };
  const closed = isTerminalStage(lead.stage);

  if (thread.optedOut) {
    return {
      ...base,
      action: 'parar',
      headline: 'Pediu para parar (STOP)',
      advice: 'Não mandar mais SMS',
      tone: 'red',
    };
  }

  const outs = thread.messages.filter((m) => m.direction === 'out');
  const lastOut = lastOf(outs);
  const lastIn = lastOf(realInbound(thread.messages));

  if (!lastOut && !lastIn) return null;

  // Ela escreveu depois da nossa última mensagem: a vez é nossa.
  if (lastIn && (!lastOut || lastIn.at > lastOut.at)) {
    return {
      ...base,
      action: closed ? 'nenhum' : 'responder',
      headline: `Respondeu ${timeAgoPt(lastIn.at, now)}`,
      advice: closed ? 'Ver conversa' : 'Responder primeiro',
      tone: 'green',
    };
  }

  if (!lastOut) return null;
  const state = smsDeliveryState(lastOut.status);
  const ago = timeAgoPt(lastOut.at, now);
  const repliedBefore = Boolean(lastIn);

  if (state === 'failed') {
    return {
      ...base,
      action: 'corrigir',
      headline: `Não chegou (${smsFailureReason(lastOut.errorCode)})`,
      advice: 'Conferir o número antes de mandar outra',
      tone: 'red',
    };
  }

  if (state === 'sending' || state === 'sent' || state === 'unknown') {
    const stuck = now - new Date(lastOut.at).getTime() > 2 * HOUR_MS;
    return {
      ...base,
      action: closed ? 'nenhum' : 'esperar',
      headline: stuck
        ? `Enviado ${ago}, a operadora não confirmou a entrega`
        : `Enviado ${ago}, esperando confirmar a entrega`,
      advice: closed ? '' : 'Esperar. Não mandar outra ainda',
      tone: stuck ? 'amber' : 'slate',
    };
  }

  // Entregue, sem resposta depois disso.
  const headline = repliedBefore
    ? `Entregue ${ago}. Ela não respondeu a última`
    : `Entregue ${ago}, sem resposta`;
  if (closed) {
    return { ...base, action: 'nenhum', headline, advice: '', tone: 'slate' };
  }
  const timing = followUpTiming(lead, lastOut.at, now);
  return timing.due
    ? { ...base, action: 'mandar', headline, advice: 'Mandar seguimento', tone: 'amber' }
    : { ...base, action: 'esperar', headline, advice: timing.waitText, tone: 'blue' };
}

function messengerStatus(
  lead: LeadQuoteRecord,
  thread: MessengerThreadLike,
  now: number
): LeadConversationStatus | null {
  const base = { channel: 'messenger' as const, phone: null, psid: thread.psid };
  const closed = isTerminalStage(lead.stage);
  // A resposta automática do Facebook (sem texto) não é mensagem da Dany.
  const lastOut = lastOf(thread.messages.filter((m) => m.direction === 'out' && !m.auto));
  const lastIn = lastOf(thread.messages.filter((m) => m.direction === 'in'));
  if (!lastOut && !lastIn) return null;

  if (lastIn && (!lastOut || lastIn.at > lastOut.at)) {
    return {
      ...base,
      action: closed ? 'nenhum' : thread.canReply ? 'responder' : 'mandar',
      headline: `Respondeu no Messenger ${timeAgoPt(lastIn.at, now)}`,
      advice: closed
        ? 'Ver conversa'
        : thread.canReply
        ? 'Responder primeiro'
        : 'Passou de 24 h: responder por SMS',
      tone: 'green',
    };
  }

  // Messenger não informa "entregue" nem "visto" para o app.
  const headline = `Mandado no Messenger ${timeAgoPt(lastOut!.at, now)}, sem resposta`;
  if (closed) return { ...base, action: 'nenhum', headline, advice: '', tone: 'slate' };
  const timing = followUpTiming(lead, lastOut!.at, now);
  if (!timing.due) return { ...base, action: 'esperar', headline, advice: timing.waitText, tone: 'blue' };
  return {
    ...base,
    action: 'mandar',
    headline,
    advice: thread.canReply ? 'Mandar seguimento' : 'Messenger fechou (24 h): seguimento por SMS',
    tone: 'amber',
  };
}

/**
 * Junta SMS e Messenger e devolve o estado do canal com a novidade mais recente.
 * Sem conversa em nenhum canal: usa o que o lead registrou no app.
 */
export function getLeadConversationStatus(
  lead: LeadQuoteRecord,
  smsThread: SmsThread | null,
  messengerThread: MessengerThreadLike | null,
  now = Date.now()
): LeadConversationStatus {
  const sms = smsThread ? smsStatus(lead, smsThread, now) : null;
  const msg = messengerThread ? messengerStatus(lead, messengerThread, now) : null;

  const newest = (t: { messages: Array<{ at: string }> } | null) =>
    t ? t.messages.reduce((a, m) => (m.at > a ? m.at : a), '') : '';

  let chosen: LeadConversationStatus | null = null;
  if (sms && msg) {
    // STOP no SMS sempre aparece; resposta vem antes; senão vale o canal mais recente.
    if (sms.action === 'parar') chosen = sms;
    else if (msg.action === 'responder') chosen = msg;
    else if (sms.action === 'responder') chosen = sms;
    else chosen = newest(messengerThread) > newest(smsThread) ? msg : sms;
  } else {
    chosen = sms || msg;
  }

  // A Dany às vezes manda do celular dela: se o lead foi marcado como enviado
  // bem depois do último registro do app, o estado do app ficou velho.
  const markedOut = lead.lastOutboundAt ? new Date(lead.lastOutboundAt).getTime() : 0;
  const channelNewest = Math.max(
    sms ? new Date(newest(smsThread) || 0).getTime() : 0,
    msg ? new Date(newest(messengerThread) || 0).getTime() : 0
  );
  const staleByPersonalPhone =
    chosen && chosen.action !== 'parar' && chosen.action !== 'responder' &&
    markedOut - channelNewest > 10 * 60 * 1000;
  if (chosen && !staleByPersonalPhone) return chosen;

  const phone = normalizeUsPhone(lead.phone) || null;
  if (isTerminalStage(lead.stage)) {
    return { channel: null, action: 'nenhum', headline: '', advice: '', tone: 'slate', phone, psid: null };
  }
  if (lead.lastInboundAt && (!lead.lastOutboundAt || lead.lastInboundAt > lead.lastOutboundAt)) {
    return {
      channel: null,
      action: 'responder',
      headline: `Respondeu ${timeAgoPt(lead.lastInboundAt, now)} (anotado no app)`,
      advice: 'Responder primeiro',
      tone: 'green',
      phone,
      psid: null,
    };
  }
  if (lead.lastOutboundAt) {
    const timing = followUpTiming(lead, lead.lastOutboundAt, now);
    return {
      channel: null,
      action: timing.due ? 'mandar' : 'esperar',
      headline: `Mandado ${timeAgoPt(lead.lastOutboundAt, now)} fora do SMS do app, sem resposta anotada`,
      advice: timing.due ? 'Mandar seguimento' : timing.waitText,
      tone: timing.due ? 'amber' : 'slate',
      phone,
      psid: null,
    };
  }
  return {
    channel: null,
    action: 'primeira',
    headline: 'Ainda não mandou mensagem pelo app',
    advice: phone ? 'Mandar a primeira mensagem' : 'Falta o telefone',
    tone: 'slate',
    phone,
    psid: null,
  };
}

export const CONVERSATION_TONE_CLASSES: Record<ConversationTone, string> = {
  green: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  blue: 'bg-sky-50 text-sky-800 border-sky-200',
  amber: 'bg-orange-50 text-orange-800 border-orange-200',
  red: 'bg-red-50 text-red-700 border-red-200',
  slate: 'bg-slate-50 text-slate-700 border-slate-200',
};

/** Aviso fixo mostrado junto do estado: SMS não mostra "visto". */
export const SMS_READ_RECEIPT_NOTE =
  'SMS não mostra se a pessoa leu. O máximo é "Entregue" (chegou no celular) e "Respondeu".';
