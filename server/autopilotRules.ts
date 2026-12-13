// Atendimento automático: regras puras (sem rede, sem banco), para dar para testar.
//
// O motor olha cada conversa de SMS e decide UMA coisa: responder, mandar
// seguimento, passar para a dona, ligar (a cliente pediu), parar (STOP) ou nada.
// Ele nunca decide preço, desconto nem horário: isso fica com o Copiloto e com a dona.
//
// Sem "parameter properties", enum ou namespace (o servidor roda com `node server.ts`).

export interface AutoMessage {
  sid: string;
  direction: 'in' | 'out';
  body: string;
  at: string;
  status: string;
  errorCode: number | null;
}

export interface AutoThread {
  /** +1... para SMS; "fb:<psid>" para Messenger. */
  phone: string;
  /** Nome que o canal mostra (Messenger). */
  name?: string;
  messages: AutoMessage[];
  optedOut: boolean;
}

export type AutoActionKind = 'reply' | 'followup' | 'handoff' | 'call_request' | 'stop' | 'failed' | 'first' | 'none';

export interface AutoDecision {
  kind: AutoActionKind;
  /** Motivos em português (para a dona ler). */
  reasons: string[];
  /** Mensagens da cliente ainda sem resposta (texto junto). */
  clientText: string;
  /** Último SMS dela (ou nosso, no seguimento) que gerou esta decisão: evita repetir. */
  basedOnSid: string;
  /** Seguimento: 1 (dia 1), 2 (dia 3), 3 (dia 7). */
  followUpStep?: 1 | 2 | 3;
  /** Resposta pronta pelo Copiloto, mas SEMPRE com o clique da dona (preço, agenda, "não"). */
  assist?: boolean;
}

// ---------- palavras da cliente ----------

/** As 7 palavras da FCC (em vigor desde 25/11/2026) e as que o Twilio também trata. */
export const STOP_KEYWORDS = new Set([
  'STOP',
  'QUIT',
  'END',
  'REVOKE',
  'OPTOUT',
  'CANCEL',
  'UNSUBSCRIBE',
  'STOPALL',
]);

const OPT_OUT_PHRASES =
  /\b(stop (?:texting|messaging|contacting|calling)|don'?t (?:text|message|contact|call) me|do not (?:text|message|contact|call)|remove (?:me|my number)|take me off|unsubscribe|wrong number|leave me alone|no more (?:texts|messages)|lose my number)\b/i;

const CALL_REQUEST =
  /\b((?:can|could|would|will) you (?:please )?(?:call|phone|ring) me|(?:please |pls )?call me|give me a (?:call|ring)|(?:can|could) (?:we|i) (?:talk|speak) (?:on the phone|by phone|over the phone)|rather (?:talk|speak)|prefer (?:a call|to talk|calls?)|phone call|call (?:me )?(?:back|now|later|today|tomorrow)|me liga|pode me ligar|liga pra mim)\b/i;

const HANDOFF_RULES: { pattern: RegExp; reason: string; assist?: boolean }[] = [
  {
    pattern:
      /\b(discount|cheaper|lower (?:the )?price|too (?:expensive|much|high)|best price|better price|negotiat|deal\b|coupon|price match|match (?:the|their|a) price|can you do \$?\d|would you do \$?\d|budget|afford)/i,
    reason: 'objeção de preço: resposta de quebra de objeção pronta (sem desconto fora das Configurações), confira e envie',
    assist: true,
  },
  {
    pattern:
      /\b(complain|complaint|unhappy|not happy|disappoint|terrible|awful|worst|damag|broke|broken|refund|scam|rude|angry|upset|horrible|missed|no[- ]show|stole|steal)/i,
    reason: 'reclamação ou cliente chateada',
  },
  {
    pattern:
      /\b(are you (?:a )?(?:bot|robot|real|human|ai|a person|automated)|is this (?:a )?(?:bot|robot|real person|automated|ai)|real person|talk to (?:a )?(?:human|person|someone real)|chat ?gpt|artificial intelligence)\b/i,
    reason: 'perguntou se está falando com robô (a dona responde, nunca dizer que é pessoa)',
  },
  {
    pattern:
      /\b(book|schedule|appointment|reserve|can you come|come (?:on|this|next|tomorrow)|available (?:on|this|next|tomorrow)|(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|tomorrow|next week|this week|\d{1,2}(?::\d{2})?\s?(?:am|pm)\b|morning|afternoon)/i,
    reason: 'quer marcar: resposta com os horários livres da agenda pronta, confira e envie',
    assist: true,
  },
  {
    pattern:
      /\b(no thanks|no thank you|not interested|not now|maybe later|we'?re good|i'?m good|found someone|already (?:have|found|hired)|went with|decided to|never ?mind|nevermind|too far)\b/i,
    reason: 'disse não ou não agora: resposta gentil deixando a porta aberta pronta, confira e envie',
    assist: true,
  },
  {
    pattern:
      /\b(insur|bonded|licensed|license|w-?9|invoice|receipt|contract|key|lockbox|garage code|alarm|allerg|hoarder|bed ?bugs?|mold|biohazard|covid|sick|pregnan)/i,
    reason: 'pergunta que pode estar fora do manual (seguro, chave, saúde)',
  },
];

function keyword(body: string): string {
  return (body || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
}

export function isStopMessage(body: string): boolean {
  return STOP_KEYWORDS.has(keyword(body)) || OPT_OUT_PHRASES.test(body || '');
}

export function isCallRequest(body: string): boolean {
  return CALL_REQUEST.test(body || '');
}

export function handoffReasons(body: string): string[] {
  return classifyClientText(body).handoff;
}

/** handoff = só a dona (sem rascunho); assist = rascunho pronto, sempre com o clique dela. */
export function classifyClientText(body: string): { handoff: string[]; assist: string[] } {
  const text = body || '';
  const handoff: string[] = [];
  const assist: string[] = [];
  for (const rule of HANDOFF_RULES) {
    if (!rule.pattern.test(text)) continue;
    const list = rule.assist ? assist : handoff;
    if (!list.includes(rule.reason)) list.push(rule.reason);
  }
  return { handoff, assist };
}

// ---------- horário ----------

export interface SendingWindow {
  startHour: number; // 9
  endHour: number; // 20 (exclusivo: até 19:59)
  days: number[]; // 1=segunda ... 6=sábado, 0=domingo
  timeZone: string; // America/New_York
}

export const DEFAULT_WINDOW: SendingWindow = {
  startHour: 9,
  endHour: 20,
  days: [1, 2, 3, 4, 5, 6],
  timeZone: 'America/New_York',
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function localHourAndDay(date: Date, timeZone: string): { hour: number; minute: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  const hour = Number(get('hour')) % 24;
  return { hour, minute: Number(get('minute')) || 0, day: Math.max(0, WEEKDAYS.indexOf(get('weekday'))) };
}

/** Pode mandar mensagem para a cliente agora? (9h às 20h, segunda a sábado, horário de CT.) */
/** Limites da lei de Connecticut (telemarketing, inclui texto): 9h às 20h no horário da cliente. */
export const LEGAL_START_HOUR = 9;
export const LEGAL_END_HOUR = 20;

/**
 * 1ª mensagem de RESPOSTA ao pedido de orçamento (a cliente preencheu o formulário):
 * o dono pode abrir mais cedo, até 7h (decisão do Wagner, 2026-12-10). CT 42-284 exclui
 * resposta a pedido do consumidor; o piso federal (TCPA) é 8h. Seguimentos e promoções: 9h.
 */
export const FIRST_REPLY_MIN_HOUR = 7;

export function firstMessageWindow(s: {
  firstStartHour?: number;
  windowStartHour?: number;
  windowEndHour?: number;
  sendOnSunday?: boolean;
}): SendingWindow {
  const base = windowFromSettings(s);
  const wanted = Math.round(Number(s.firstStartHour) || base.startHour);
  const start = Math.min(Math.max(wanted, FIRST_REPLY_MIN_HOUR), base.endHour - 1);
  return { ...base, startHour: start };
}

/** Janela certa para o tipo de mensagem: 1ª resposta ao formulário pode abrir mais cedo. */
export function windowForKind(kind: string, s: Parameters<typeof firstMessageWindow>[0]): SendingWindow {
  return kind === 'first' ? firstMessageWindow(s) : windowFromSettings(s);
}

/** Janela das Configurações do cartão, sempre dentro do limite da lei. */
export function windowFromSettings(s: { windowStartHour?: number; windowEndHour?: number; sendOnSunday?: boolean }): SendingWindow {
  const start = Math.min(Math.max(Math.round(Number(s.windowStartHour) || LEGAL_START_HOUR), LEGAL_START_HOUR), LEGAL_END_HOUR - 1);
  const end = Math.max(Math.min(Math.round(Number(s.windowEndHour) || LEGAL_END_HOUR), LEGAL_END_HOUR), start + 1);
  return { ...DEFAULT_WINDOW, startHour: start, endHour: end, days: s.sendOnSunday ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6] };
}

export function describeWindow(w: SendingWindow): string {
  return `${w.startHour}h às ${w.endHour}h, ${w.days.includes(0) ? 'todos os dias' : 'segunda a sábado'}`;
}

/** Último SMS nosso não chegou (falhou/não entregue), a cliente não respondeu depois e foi há até 48 h. */
export function smsFailedWithoutReply(messages: AutoMessage[], now: Date): AutoMessage | null {
  const sorted = [...messages].sort((a, b) => a.at.localeCompare(b.at));
  const lastOut = [...sorted].reverse().find((m) => m.direction === 'out');
  if (!lastOut) return null;
  if (!(FAILED_STATUSES.has(lastOut.status) || lastOut.errorCode !== null)) return null;
  if (sorted.some((m) => m.direction === 'in' && m.at > lastOut.at)) return null;
  const t = Date.parse(lastOut.at);
  if (!Number.isFinite(t) || now.getTime() - t > 48 * 60 * 60_000) return null;
  return lastOut.body.trim() ? lastOut : null;
}

/** Janela para responder quem escreveu por último (fora do horário de envio). */
export const REPLY_GRACE_MS = 2 * 60 * 60_000;

/** A cliente mandou a última mensagem da conversa há até 2 h? */
export function clientWroteRecently(messages: { direction: 'in' | 'out'; at: string }[], now: Date): boolean {
  const last = [...messages].sort((a, b) => a.at.localeCompare(b.at)).pop();
  if (!last || last.direction !== 'in') return false;
  const t = Date.parse(last.at);
  return Number.isFinite(t) && now.getTime() - t <= REPLY_GRACE_MS && now.getTime() >= t - 60_000;
}

/** Próximo momento dentro do horário de envio (de 15 em 15 min, até 8 dias). */
export function nextWindowOpening(now: Date, window: SendingWindow = DEFAULT_WINDOW): Date {
  const step = 15 * 60_000;
  let t = Math.ceil(now.getTime() / step) * step;
  for (let i = 0; i < 8 * 24 * 4; i += 1, t += step) {
    if (isWithinSendingWindow(new Date(t), window)) return new Date(t);
  }
  return new Date(now.getTime() + 24 * 60 * 60_000);
}

export function isWithinSendingWindow(date: Date, window: SendingWindow = DEFAULT_WINDOW): boolean {
  const { hour, day } = localHourAndDay(date, window.timeZone);
  return window.days.includes(day) && hour >= window.startHour && hour < window.endHour;
}

// ---------- seguimento ----------

const HOUR = 60 * 60_000;
/** Dia 1, dia 3 e dia 7 depois da 1ª mensagem sem resposta. */
export const FOLLOW_UP_AFTER_HOURS: Record<1 | 2 | 3, number> = { 1: 24, 2: 72, 3: 168 };
/** Nunca manda duas mensagens com menos de 20 h entre elas (regra que já existe no app). */
export const MIN_HOURS_BETWEEN_OUTBOUND = 20;
/** Conversa parada há mais de 30 dias não recebe seguimento. */
export const MAX_STREAK_AGE_HOURS = 30 * 24;

const FAILED_STATUSES = new Set(['failed', 'undelivered']);

function ms(iso: string): number {
  const n = Date.parse(iso);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Decide o que fazer com uma conversa. `handledSid` é o último SMS que o motor
 * já tratou nesta conversa (para não decidir duas vezes a mesma coisa).
 */
export function decideForThread(thread: AutoThread, now: Date, handledSid: string | null): AutoDecision {
  const none = (reasons: string[] = []): AutoDecision => ({ kind: 'none', reasons, clientText: '', basedOnSid: '' });
  const msgs = [...thread.messages].sort((a, b) => a.at.localeCompare(b.at));
  if (msgs.length === 0) return none();
  const last = msgs[msgs.length - 1];

  if (thread.optedOut || msgs.some((m) => m.direction === 'in' && isStopMessage(m.body))) {
    // Só registra uma vez (pelo último SMS dela).
    const lastStop = [...msgs].reverse().find((m) => m.direction === 'in' && isStopMessage(m.body));
    const sid = lastStop?.sid || last.sid;
    if (handledSid === sid) return none(['STOP já registrado']);
    // Se ela mandou START depois, o Twilio libera; aqui continuamos parados por segurança.
    return { kind: 'stop', reasons: ['a cliente pediu para parar (STOP)'], clientText: lastStop?.body || '', basedOnSid: sid };
  }

  if (last.direction === 'in') {
    if (handledSid === last.sid) return none(['resposta dela já tratada']);
    // Junta todas as mensagens dela desde a nossa última.
    const pending: AutoMessage[] = [];
    for (let i = msgs.length - 1; i >= 0 && msgs[i].direction === 'in'; i -= 1) pending.unshift(msgs[i]);
    const clientText = pending
      .map((m) => (m.body || '').trim() || (m.errorCode === null ? '(foto ou mensagem sem texto)' : ''))
      .filter(Boolean)
      .join('\n');
    const base = { clientText, basedOnSid: last.sid };
    if (isCallRequest(clientText)) {
      return { kind: 'call_request', reasons: ['a cliente pediu uma ligação'], ...base };
    }
    const { handoff: reasons, assist } = classifyClientText(clientText);
    if (pending.some((m) => !(m.body || '').trim())) reasons.push('mandou foto ou mensagem sem texto');
    if (reasons.length > 0) return { kind: 'handoff', reasons: [...reasons, ...assist], ...base };
    if (assist.length > 0) return { kind: 'reply', reasons: assist, assist: true, ...base };
    return { kind: 'reply', reasons: ['a cliente respondeu'], ...base };
  }

  // Última é nossa.
  if (FAILED_STATUSES.has(last.status) || last.errorCode !== null) {
    if (handledSid === last.sid) return none(['falha já avisada']);
    return {
      kind: 'failed',
      reasons: [`o último SMS não chegou${last.errorCode ? ` (erro ${last.errorCode})` : ''}: não insistir por SMS`],
      clientText: '',
      basedOnSid: last.sid,
    };
  }

  // Sequência de mensagens nossas sem resposta.
  const streak: AutoMessage[] = [];
  for (let i = msgs.length - 1; i >= 0 && msgs[i].direction === 'out'; i -= 1) streak.unshift(msgs[i]);
  const followUpsSent = streak.length - 1;
  if (followUpsSent >= 3) return none(['já mandou os 3 seguimentos']);
  const startMs = ms(streak[0].at);
  const lastMs = ms(last.at);
  const nowMs = now.getTime();
  if (nowMs - startMs > MAX_STREAK_AGE_HOURS * HOUR) return none(['conversa parada há mais de 30 dias']);
  const step = (followUpsSent + 1) as 1 | 2 | 3;
  if (nowMs - startMs < FOLLOW_UP_AFTER_HOURS[step] * HOUR) return none(['ainda não é dia de seguimento']);
  if (nowMs - lastMs < MIN_HOURS_BETWEEN_OUTBOUND * HOUR) return none(['mensagem nossa recente']);
  if (handledSid === last.sid) return none(['seguimento já preparado']);
  return {
    kind: 'followup',
    reasons: [`sem resposta: seguimento do dia ${step === 1 ? 1 : step === 2 ? 3 : 7}`],
    clientText: '',
    basedOnSid: last.sid,
    followUpStep: step,
  };
}

// ---------- travas de envio ----------

export interface SendGuardInput {
  now: Date;
  window?: SendingWindow;
  paused: boolean;
  /** SMS automáticos já enviados hoje para este número. */
  sentTodayToContact: number;
  /** SMS automáticos já enviados hoje no total. */
  sentTodayTotal: number;
  dailyCap: number;
  perContactCap: number;
  /** Textos que já saíram para este número (não repete). */
  previousOutbound: string[];
  text: string;
  /** A conversa mudou depois que o rascunho foi feito? */
  threadChanged: boolean;
  optedOut: boolean;
  takenOver: boolean;
  /** Resposta a quem escreveu há pouco (até 2 h): não é mensagem iniciada por nós, sai fora do horário. */
  replyToRecentClient?: boolean;
}

function normalizeForCompare(text: string): string {
  return (text || '').toLowerCase().replace(/[^a-z0-9$]+/g, ' ').trim();
}

/** Motivo para NÃO enviar agora (vazio = pode enviar). */
export function sendBlockReason(input: SendGuardInput): string {
  if (input.paused) return 'Atendimento automático pausado.';
  if (input.optedOut) return 'A cliente pediu STOP.';
  if (input.takenOver) return 'A equipe assumiu esta conversa.';
  if (input.threadChanged) return 'A conversa mudou depois do rascunho.';
  if (!input.replyToRecentClient && !isWithinSendingWindow(input.now, input.window)) return `Fora do horário (${describeWindow(input.window || DEFAULT_WINDOW)}).`;
  if (input.sentTodayTotal >= input.dailyCap) return `Limite do dia atingido (${input.dailyCap}).`;
  if (input.sentTodayToContact >= input.perContactCap) return `Já foram ${input.perContactCap} mensagens automáticas hoje para ela.`;
  const text = normalizeForCompare(input.text);
  if (!text) return 'Mensagem vazia.';
  if (input.previousOutbound.some((m) => normalizeForCompare(m) === text)) return 'Mensagem igual a uma já enviada.';
  return '';
}

/** Histórico em pares (mensagem dela -> nossa resposta) para o Copiloto. */
export function buildConversationTurns(messages: AutoMessage[], beforeSid: string): { createdAt: string; clientMessageEn: string; sentReplyEn: string }[] {
  const sorted = [...messages].sort((a, b) => a.at.localeCompare(b.at));
  const cut = sorted.findIndex((m) => m.sid === beforeSid);
  const history = cut >= 0 ? sorted.slice(0, cut) : sorted;
  const turns: { createdAt: string; clientMessageEn: string; sentReplyEn: string }[] = [];
  let current: { createdAt: string; clientMessageEn: string; sentReplyEn: string } | null = null;
  for (const m of history) {
    if (m.direction === 'in') {
      if (current && current.sentReplyEn) {
        turns.push(current);
        current = null;
      }
      current = current || { createdAt: m.at, clientMessageEn: '', sentReplyEn: '' };
      current.clientMessageEn = [current.clientMessageEn, m.body].filter(Boolean).join('\n');
    } else {
      current = current || { createdAt: m.at, clientMessageEn: '', sentReplyEn: '' };
      current.sentReplyEn = [current.sentReplyEn, m.body].filter(Boolean).join('\n');
    }
  }
  if (current) turns.push(current);
  return turns.slice(-12);
}
