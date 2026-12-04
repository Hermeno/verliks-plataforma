// ==========================================================
// Cliente único do Claude (Anthropic) para todo o servidor.
//
// Todas as funções de IA da calculadora (análise de fotos, leitura do lead,
// mensagens de negociação, copiloto, resumo da região e o chat por SMS)
// passam por aqui. A chave vem SEMPRE da variável de ambiente
// ANTHROPIC_API_KEY — nunca do código.
// ==========================================================
import Anthropic from '@anthropic-ai/sdk';
import type {
  BetaContentBlockParam,
  BetaMessage,
  BetaToolUnion,
} from '@anthropic-ai/sdk/resources/beta/messages/messages';

/** Modelo padrão. Pode ser trocado sem mexer no código com CLAUDE_MODEL. */
export const CLAUDE_MODEL =
  (process.env.CLAUDE_MODEL || '').trim() || 'claude-sonnet-5-5';

export const AI_BUSY_MESSAGE =
  'A IA está ocupada agora. Tente de novo em 1 minuto ou preencha os campos manualmente.';

export const AI_NOT_CONFIGURED_MESSAGE =
  'A inteligência (Claude) ainda não está configurada no servidor: falta a chave ANTHROPIC_API_KEY. Preencha os campos manualmente por enquanto.';

export const AI_AUTH_MESSAGE =
  'A chave do Claude (ANTHROPIC_API_KEY) é inválida ou está sem permissão. Confira a chave nas configurações do servidor.';

// Se o Claude recusar um pedido por política de segurança, a API refaz o
// mesmo pedido em outro modelo automaticamente (sem custo extra de código).
const REFUSAL_FALLBACK_BETA = 'server-side-fallback-2026-07-01';

export class ClaudeNotConfiguredError extends Error {
  constructor() {
    super(AI_NOT_CONFIGURED_MESSAGE);
    this.name = 'ClaudeNotConfiguredError';
  }
}

/** O Claude respondeu, mas sem um resultado utilizável (recusa, corte, vazio). */
export class ClaudeEmptyResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ClaudeEmptyResponseError';
  }
}

let cachedClient: Anthropic | null = null;
let cachedKey = '';

export function isClaudeConfigured(): boolean {
  return Boolean((process.env.ANTHROPIC_API_KEY || '').trim());
}

/** Devolve o cliente do Claude, ou lança ClaudeNotConfiguredError se faltar a chave. */
export function getClaudeClient(): Anthropic {
  const apiKey = (process.env.ANTHROPIC_API_KEY || '').trim();
  if (!apiKey) throw new ClaudeNotConfiguredError();
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new Anthropic({
      apiKey,
      // O SDK já repete sozinho em 429/5xx/529 (ocupado) com espera crescente.
      maxRetries: 3,
      timeout: 90_000,
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

type Effort = 'low' | 'medium' | 'high';

export interface AskClaudeOptions {
  system: string;
  /** Texto simples ou blocos (texto + imagens). */
  content: string | BetaContentBlockParam[];
  effort?: Effort;
  maxTokens?: number;
  tools?: BetaToolUnion[];
  /** JSON Schema para resposta estruturada (structured outputs). */
  jsonSchema?: Record<string, unknown>;
}

/** Chamada básica ao Claude. Devolve a mensagem completa. */
export async function askClaude(options: AskClaudeOptions): Promise<BetaMessage> {
  const client = getClaudeClient();
  const response = await client.beta.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: options.maxTokens ?? 16000,
    betas: [REFUSAL_FALLBACK_BETA],
    fallbacks: 'default',
    system: options.system,
    messages: [{ role: 'user', content: options.content }],
    output_config: {
      effort: options.effort ?? 'medium',
      ...(options.jsonSchema
        ? { format: { type: 'json_schema', schema: options.jsonSchema } }
        : {}),
    },
    ...(options.tools ? { tools: options.tools } : {}),
  });

  if (response.stop_reason === 'refusal') {
    throw new ClaudeEmptyResponseError(
      'A IA não pôde responder a este pedido. Ajuste o texto e tente novamente.'
    );
  }
  if (response.stop_reason === 'max_tokens') {
    throw new ClaudeEmptyResponseError(
      'A resposta da IA ficou incompleta. Tente novamente.'
    );
  }
  return response;
}

/** Junta todo o texto da resposta. */
export function getResponseText(response: BetaMessage): string {
  return response.content
    .map((block) => (block.type === 'text' ? block.text : ''))
    .join('')
    .trim();
}

/** Chamada com resposta em JSON garantido pelo schema. */
export async function askClaudeJson<T>(
  options: AskClaudeOptions & { jsonSchema: Record<string, unknown> }
): Promise<T> {
  const response = await askClaude(options);
  const rawText = getResponseText(response);
  if (!rawText) {
    throw new ClaudeEmptyResponseError('A IA devolveu uma resposta vazia. Tente novamente.');
  }
  return parseJsonSafely<T>(rawText);
}

export function parseJsonSafely<T>(rawText: string): T {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new ClaudeEmptyResponseError('Formato de resposta inválido recebido da IA.');
  }
}

export function isClaudeBusyError(err: unknown): boolean {
  return (
    err instanceof Anthropic.RateLimitError ||
    err instanceof Anthropic.InternalServerError ||
    err instanceof Anthropic.APIConnectionError ||
    (err instanceof Anthropic.APIError &&
      typeof err.status === 'number' &&
      (err.status === 529 || err.status === 503 || err.status === 502 || err.status === 504))
  );
}

export function isClaudeAuthError(err: unknown): boolean {
  return (
    err instanceof Anthropic.AuthenticationError ||
    err instanceof Anthropic.PermissionDeniedError
  );
}

export function isClaudeBadRequest(err: unknown): boolean {
  return err instanceof Anthropic.BadRequestError;
}

/**
 * Converte qualquer erro do Claude numa resposta HTTP clara em português.
 * Retorna null quando o erro não é do Claude (o chamador decide o 500).
 */
export function claudeErrorToHttp(
  err: unknown
): { status: number; error: string; code?: string } | null {
  if (err instanceof ClaudeNotConfiguredError) {
    return { status: 503, error: AI_NOT_CONFIGURED_MESSAGE, code: 'ai_not_configured' };
  }
  if (isClaudeAuthError(err)) {
    // 502 (e não 403) para o app não confundir com falta de login do usuário.
    return { status: 502, error: AI_AUTH_MESSAGE, code: 'ai_auth' };
  }
  if (isClaudeBusyError(err)) {
    return { status: 503, error: AI_BUSY_MESSAGE, code: 'ai_busy' };
  }
  if (err instanceof ClaudeEmptyResponseError) {
    return { status: 502, error: err.message, code: 'ai_empty' };
  }
  return null;
}
