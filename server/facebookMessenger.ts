// Conversas do Messenger da Página do Facebook (Dany Clean Pro).
//
// Igual aos leads: o app BUSCA as conversas na Graph API quando está aberto
// (Conversations API), sem webhook. Assim o endereço do AI Studio pode mudar.
//
// Usa o mesmo token dos leads (META_PAGE_ACCESS_TOKEN, usuário do sistema).
// Para ler e responder, o token precisa de pages_messaging (+ pages_manage_metadata,
// pages_read_engagement, pages_show_list) e o usuário do sistema precisa da
// tarefa "Mensagens" na Página. Sem revisão da Meta: é a própria Página.
//
// Regras da Meta respeitadas aqui:
//   - Resposta só até 24 h depois da última mensagem da cliente
//     (messaging_type RESPONSE). Fora disso o servidor bloqueia.
//   - Envio só com confirmação humana (humanConfirmed) e sem repetir clique.
//
// Sem "parameter properties", enum ou namespace (o servidor roda com
// `node server.ts`, que só remove tipos).

import crypto from 'crypto';
import { getMetaConfig, graphGet, MetaApiError, resolvePageAccess } from './facebookLeads.ts';
import type { MetaConfig } from './facebookLeads.ts';
import { currentWorkspace, perWorkspace } from './workspaceContext.ts';

const GRAPH_BASE = (process.env.META_GRAPH_API_BASE_URL || 'https://graph.facebook.com').replace(/\/+$/, '');
const CACHE_MS = 15_000;
const MAX_CONVERSATIONS = 25;
const MESSENGER_FOLDERS = ['inbox', 'page_done', 'other', 'pending'] as const;
export const MESSENGER_WINDOW_MS = 24 * 60 * 60 * 1000;
export const MESSENGER_MAX_CHARS = 2000;

export interface MessengerAttachmentDto {
  kind: 'image' | 'file';
  url: string;
  name: string;
}

export interface MessengerMessageDto {
  id: string;
  at: string;
  direction: 'in' | 'out';
  text: string;
  attachments: MessengerAttachmentDto[];
  /**
   * Mensagem automática da Página (ex.: a resposta que o Facebook solta sozinho quando
   * a cliente manda o formulário do anúncio): sai "da Página" mas sem texto nem anexo.
   * Não conta como resposta nossa.
   */
  auto?: boolean;
}

export interface MessengerThreadDto {
  id: string;
  /** ID da pessoa nesta Página (PSID): é para quem a resposta vai. */
  psid: string;
  name: string;
  lastAt: string;
  lastDirection: 'in' | 'out';
  /** Última mensagem da cliente (abre a janela de 24 h). */
  lastInboundAt: string | null;
  /** Até quando dá para responder (janela de 24 h da Meta). */
  replyUntil: string | null;
  canReply: boolean;
  messages: MessengerMessageDto[];
}

interface GraphParticipant {
  id?: string;
  name?: string;
}

interface GraphAttachment {
  id?: string;
  mime_type?: string;
  name?: string;
  file_url?: string;
  image_data?: { url?: string; preview_url?: string };
}

interface GraphMessage {
  id: string;
  created_time?: string;
  message?: string;
  from?: GraphParticipant;
  attachments?: { data?: GraphAttachment[] };
}

interface GraphConversation {
  id: string;
  updated_time?: string;
  participants?: { data?: GraphParticipant[] };
  messages?: { data?: GraphMessage[] };
}

/** Erro da Meta com o subcódigo (o 2018278 é "fora da janela de 24 h"). */
export class MessengerApiError extends MetaApiError {
  readonly subcode: number | null;
  constructor(message: string, statusCode: number, metaCode: number | null, subcode: number | null) {
    super(message, statusCode, metaCode);
    this.name = 'MessengerApiError';
    this.subcode = subcode;
  }
}

function toIso(value: string | undefined): string {
  const dt = value ? new Date(value) : new Date(0);
  return Number.isNaN(dt.getTime()) ? new Date(0).toISOString() : dt.toISOString();
}

function normalizeAttachment(a: GraphAttachment): MessengerAttachmentDto | null {
  const image = a.image_data?.url || a.image_data?.preview_url || '';
  if (image) return { kind: 'image', url: image, name: a.name || 'foto' };
  if (a.file_url) return { kind: 'file', url: a.file_url, name: a.name || 'arquivo' };
  return null;
}

export function normalizeConversation(conv: GraphConversation, pageId: string, now = Date.now()): MessengerThreadDto | null {
  const participants = conv.participants?.data || [];
  const person = participants.find((p) => p.id && p.id !== pageId);
  if (!person?.id) return null;
  const messages: MessengerMessageDto[] = (conv.messages?.data || [])
    .map((m) => ({
      id: m.id,
      at: toIso(m.created_time),
      direction: (m.from?.id && m.from.id === pageId ? 'out' : 'in') as 'in' | 'out',
      text: String(m.message || '').slice(0, 4000),
      attachments: (m.attachments?.data || [])
        .map(normalizeAttachment)
        .filter((a): a is MessengerAttachmentDto => a !== null),
    }))
    .map((m) => (m.direction === 'out' && !m.text.trim() && m.attachments.length === 0 ? { ...m, auto: true } : m))
    .sort((a, b) => a.at.localeCompare(b.at));
  // A resposta automática do Facebook não é "nossa vez já foi": a cliente continua esperando.
  const realMessages = messages.filter((m) => !m.auto);
  const last = messages[messages.length - 1];
  const lastReal = realMessages[realMessages.length - 1];
  const lastInbound = [...messages].reverse().find((m) => m.direction === 'in');
  const lastInboundAt = lastInbound ? lastInbound.at : null;
  const replyUntilMs = lastInboundAt ? new Date(lastInboundAt).getTime() + MESSENGER_WINDOW_MS : 0;
  return {
    id: conv.id,
    psid: person.id,
    name: person.name || 'Cliente do Messenger',
    lastAt: last ? last.at : toIso(conv.updated_time),
    lastDirection: lastReal ? lastReal.direction : 'in',
    lastInboundAt,
    replyUntil: replyUntilMs ? new Date(replyUntilMs).toISOString() : null,
    canReply: replyUntilMs > now,
    messages,
  };
}

// Conversas da empresa do pedido, por 15 s (só para não chamar a Meta a cada pedido).
const threadCaches = perWorkspace(() => ({ value: null as { at: number; pageId: string; threads: MessengerThreadDto[] } | null }));
const threadsCache = () => threadCaches(currentWorkspace().id);

export function clearMessengerCache() {
  threadsCache().value = null;
}

/** Lê as conversas recentes do Messenger da Página (até 20 mensagens cada). */
export async function loadMessengerThreads(force = false): Promise<{ threads: MessengerThreadDto[]; pageName: string }> {
  const cfg = getMetaConfig();
  if (!cfg.configured) throw new MetaApiError('Messenger não configurado.', 503, null);
  const access = await resolvePageAccess(cfg);
  const cache = threadsCache();
  if (!force && cache.value && cache.value.pageId === access.pageId && Date.now() - cache.value.at < CACHE_MS) {
    return { threads: cache.value.threads, pageName: access.pageName };
  }
  // A Caixa de Entrada da Meta separa as conversas em pastas: as marcadas
  // como "Concluído", as de "Outros" e os pedidos de mensagem novos não
  // aparecem na pasta padrão. Lê todas e junta (sem spam).
  const fields =
    'id,updated_time,participants,messages.limit(20){id,created_time,message,from,attachments{id,mime_type,name,file_url,image_data}}';
  const results = await Promise.all(
    MESSENGER_FOLDERS.map(async (folder) => {
      try {
        const params: Record<string, string> = { platform: 'messenger', fields, limit: String(MAX_CONVERSATIONS) };
        if (folder !== 'inbox') params.folder = folder;
        const r = await graphGet<{ data?: GraphConversation[] }>(cfg, access.token, `${access.pageId}/conversations`, params);
        return r.data || [];
      } catch (err) {
        if (folder === 'inbox') throw err;
        console.warn(`Messenger: pasta ${folder} não lida:`, err instanceof Error ? err.message : err);
        return [] as GraphConversation[];
      }
    })
  );
  const byId = new Map<string, GraphConversation>();
  for (const conv of results.flat()) if (conv?.id) byId.set(conv.id, conv);
  const resp = { data: [...byId.values()] };
  const now = Date.now();
  const threads = (resp.data || [])
    .map((c) => normalizeConversation(c, access.pageId, now))
    .filter((t): t is MessengerThreadDto => t !== null)
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt))
    .slice(0, 40);
  cache.value = { at: now, pageId: access.pageId, threads };
  return { threads, pageName: access.pageName };
}

async function graphPost<T>(cfg: MetaConfig, token: string, path: string, body: Record<string, unknown>): Promise<T> {
  const url = new URL(`${GRAPH_BASE}/${cfg.version}/${path.replace(/^\/+/, '')}`);
  if (cfg.appSecret) {
    url.searchParams.set('appsecret_proof', crypto.createHmac('sha256', cfg.appSecret).update(token).digest('hex'));
  }
  const resp = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const payload = (await resp.json().catch(() => ({}))) as {
    error?: { message?: string; code?: number; error_subcode?: number };
  } & T;
  if (!resp.ok || payload.error) {
    throw new MessengerApiError(
      payload.error?.message || `HTTP ${resp.status}`,
      resp.status,
      typeof payload.error?.code === 'number' ? payload.error.code : null,
      typeof payload.error?.error_subcode === 'number' ? payload.error.error_subcode : null
    );
  }
  return payload;
}

/**
 * Responde uma cliente pelo Messenger. Confere a janela de 24 h com dados
 * frescos da Meta antes de enviar (a própria Meta também recusa fora dela).
 */
export async function sendMessengerReply(psid: string, text: string): Promise<{ messageId: string; thread: MessengerThreadDto }> {
  const cfg = getMetaConfig();
  if (!cfg.configured) throw new MetaApiError('Messenger não configurado.', 503, null);
  const { threads } = await loadMessengerThreads(true);
  const thread = threads.find((t) => t.psid === psid);
  if (!thread) {
    throw new MessengerApiError('Conversa não encontrada no Messenger da Página.', 404, null, null);
  }
  if (!thread.canReply) {
    throw new MessengerApiError('Fora da janela de 24 h.', 409, 10, 2018278);
  }
  const access = await resolvePageAccess(cfg);
  const sent = await graphPost<{ message_id?: string }>(cfg, access.token, `${access.pageId}/messages`, {
    recipient: { id: psid },
    messaging_type: 'RESPONSE',
    message: { text },
  });
  clearMessengerCache();
  return { messageId: sent.message_id || '', thread };
}

/** Código da Meta no fim da mensagem, para saber a causa exata pela foto da tela. */
function metaTag(err: MetaApiError): string {
  const sub = err instanceof MessengerApiError && err.subcode ? `/${err.subcode}` : '';
  return err.metaCode !== null ? ` (Meta ${err.metaCode}${sub})` : '';
}

export function describeMessengerError(err: unknown): {
  status: number;
  message: string;
  outsideWindow?: boolean;
  useInbox?: boolean;
} {
  const outsideSubcodes = [2018278, 2534022, 2018065];
  if (err instanceof MessengerApiError && ((err.subcode !== null && outsideSubcodes.includes(err.subcode)) || err.statusCode === 409)) {
    return {
      status: 409,
      outsideWindow: true,
      message:
        'Passou de 24 h desde a última mensagem da cliente. A Meta não deixa responder por aqui. Responda pelo app do Messenger ou peça o telefone para seguir por SMS.',
    };
  }
  if (err instanceof MessengerApiError && err.statusCode === 404) {
    return { status: 404, message: err.message };
  }
  if (err instanceof MetaApiError) {
    if (err.statusCode === 503) return { status: 503, message: err.message };
    if (err.metaCode === 190) {
      return { status: 500, message: 'A Meta recusou o token (expirado ou inválido). Gere um token novo e troque META_PAGE_ACCESS_TOKEN.' };
    }
    // App em modo de desenvolvimento: a Meta só deixa enviar para quem tem
    // função no app (admin, desenvolvedor, testador). Para clientes, precisa da
    // revisão do app (Advanced Access de pages_messaging) e app Ativo.
    const sub = err instanceof MessengerApiError ? err.subcode : null;
    if (
      (err.metaCode === 200 && (sub === 2018028 || sub === null || /admins, developers or testers/i.test(err.message))) ||
      /admins, developers or testers/i.test(err.message)
    ) {
      return {
        status: 403,
        useInbox: true,
        message: `A Meta ainda não deixa o app enviar para clientes (app em teste, falta a revisão da Meta). Por enquanto: toque em "Copiar e abrir a Caixa de entrada" e cole a resposta lá.${metaTag(err)}`,
      };
    }
    if (err.metaCode === 10 || (err.metaCode !== null && err.metaCode >= 200 && err.metaCode < 300)) {
      return {
        status: 403,
        useInbox: true,
        message: `A Meta recusou o envio por permissão. Use "Copiar e abrir a Caixa de entrada" e mande foto desta tela para o Claude.${metaTag(err)}`,
      };
    }
    if (err.metaCode === 551) {
      return { status: 409, message: `Esta pessoa não está disponível no Messenger agora (bloqueou ou saiu).${metaTag(err)}` };
    }
    if (err.metaCode === 4 || err.metaCode === 17 || err.metaCode === 32 || err.metaCode === 613) {
      return { status: 429, message: 'A Meta pediu para esperar um pouco (limite de consultas). Tente em alguns minutos.' };
    }
    return { status: 502, message: `Meta: ${err.message}${err.metaCode ? ` (código ${err.metaCode})` : ''}` };
  }
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return { status: 504, message: 'A Meta demorou para responder. Tente de novo.' };
  }
  return { status: 500, message: err instanceof Error ? err.message : 'Erro ao ler o Messenger.' };
}
