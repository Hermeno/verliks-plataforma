// Ligação da IA (Vapi) quando a cliente PEDE para ligar.
//
// A chave privada da Vapi NÃO vai nos Secrets (o AI Studio está com os 10 cheios):
// o Wagner cola uma vez no cartão do atendimento e ela fica CRIPTOGRAFADA no
// Firestore do servidor (serverOnly/vapiCaller), com a mesma criptografia da agenda.
// Nunca volta para o navegador.

import { decrypt, encrypt, getServerFirestore } from './googleCalendarOAuth.ts';

const CALL_ENDPOINT = 'https://api.vapi.ai/call';
/** Assistente "Dany Clean Pro" e número 218 que já atendem as ligações. */
export const DEFAULT_ASSISTANT_ID = 'c7d33dd4-3da6-4ef9-8297-45034e513fd7';
export const DEFAULT_PHONE_NUMBER_ID = 'ae7807db-40ab-4bfa-ab82-aeb7929da19e';

interface StoredVapi {
  encryptedApiKey: string;
  assistantId: string;
  phoneNumberId: string;
  savedBy: string;
  savedAt: string;
}

function ref() {
  const db = getServerFirestore();
  if (!db) throw new Error('Firestore do servidor indisponível.');
  return db.collection('serverOnly').doc('vapiCaller');
}

async function read(): Promise<StoredVapi | null> {
  const snap = await ref().get();
  const data = (snap.exists ? snap.data() : null) as Partial<StoredVapi> | null;
  return data?.encryptedApiKey ? (data as StoredVapi) : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getVapiStatus(): Promise<{ configured: boolean; hasKey: boolean; savedAt: string | null }> {
  if (!getServerFirestore()) return { configured: false, hasKey: false, savedAt: null };
  const stored = await read().catch(() => null);
  return { configured: true, hasKey: Boolean(stored), savedAt: stored?.savedAt || null };
}

export async function saveVapiKey(input: { apiKey: string; savedBy: string; assistantId?: string; phoneNumberId?: string }): Promise<void> {
  const key = (input.apiKey || '').trim();
  if (!UUID.test(key)) throw new Error('A chave privada da Vapi tem o formato xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.');
  const assistantId = UUID.test(input.assistantId || '') ? input.assistantId! : DEFAULT_ASSISTANT_ID;
  const phoneNumberId = UUID.test(input.phoneNumberId || '') ? input.phoneNumberId! : DEFAULT_PHONE_NUMBER_ID;
  await ref().set({
    encryptedApiKey: encrypt(key),
    assistantId,
    phoneNumberId,
    savedBy: input.savedBy,
    savedAt: new Date().toISOString(),
  } satisfies StoredVapi);
}

export async function removeVapiKey(): Promise<void> {
  await ref().delete().catch(() => undefined);
}

export type CallReason = 'callback' | 'form';

/** De onde veio o lead, em inglês natural para a fala. */
export function describeLeadSource(origin: string): string {
  const o = (origin || '').toLowerCase();
  if (o.includes('facebook') || o.includes('messenger') || o.includes('instagram')) return 'the form on our Facebook ad';
  if (o.includes('site') || o.includes('web')) return 'the form on our website';
  return 'your request';
}

function serviceWords(service: string): string {
  const s = (service || '').toLowerCase();
  if (s.includes('deep')) return 'deep cleaning';
  if (s.includes('move')) return 'move-out cleaning';
  if (s.includes('regular') || s.includes('standard') || s.includes('recorr')) return 'house cleaning';
  return 'cleaning';
}

/** Primeira frase da IA: quem é, por que está ligando (formulário/pedido) e aviso de gravação (lei de CT). */
export function buildCallFirstMessage(name: string, reason: CallReason = 'callback', origin = '', service = ''): string {
  const first = (name || '').trim().split(/\s+/)[0] || '';
  const hi = first ? `Hi ${first}` : 'Hi';
  const what = serviceWords(service);
  const source = describeLeadSource(origin);
  const why =
    reason === 'callback'
      ? `you asked us to give you a call about the ${what} quote`
      : source === 'your request'
        ? `you asked us about a ${what} quote`
        : `you filled out ${source} asking about a ${what} quote`;
  return `${hi}, this is the Dany Clean Pro assistant. I'm calling because ${why}, and I'd like to understand a little better what you need. Just so you know, this call may be recorded. Is now a good time?`;
}

/** Regras da ligação de SAÍDA, somadas ao prompt do assistente só nesta ligação. */
export function buildOutboundCallRules(reason: CallReason, source: string, summary: string): string {
  return [
    'OUTBOUND CALL (this overrides any instruction that assumes the customer called you):',
    `- You are calling the customer. ${reason === 'callback' ? 'She asked us to call her back.' : `She filled out ${source} asking for a cleaning quote.`} Never ask why she called.`,
    '- Start from what we already know (details below). Confirm it briefly and ask only for what is missing: bedrooms, bathrooms, condition of the home, pets, preferred day.',
    '- Use the customer name only in the greeting and at most once more in the whole call. Do not repeat "thank you" after every answer; vary short acknowledgments (got it, perfect, that helps) and often just continue.',
    '- Tone: polite, warm and confident, like an experienced professional. Short sentences, one question at a time, let her talk.',
    '- Objections: answer in one or two natural sentences, then move forward with one question. Price: explain what is included and the value (supplies, trained team, insured, attention to detail); only mention promotions listed below, never invent discounts. "I need to think": ask what would help her decide and offer to text the details. "Not now": respect it, offer to text the quote and ask for a better time. Never push more than once on the same point.',
    '- Deep cleaning: politely ask her to text at least 3 photos (kitchen, one bathroom and the living room) to the number we texted from, so the price is fair.',
    '- If dates are listed below, offer two of them. Do not promise any date that is not listed; say Dany will confirm the exact time by text.',
    '- Never say you are a person. If asked, say you are the Dany Clean Pro virtual assistant.',
    summary ? `WHAT WE KNOW:\n${summary}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

interface VapiModel {
  messages?: { role: string; content: string }[];
  [key: string]: unknown;
}

/** Busca o modelo do assistente para somar as regras de saída ao prompt dele (sem mudar nada na Vapi). */
async function loadAssistantModel(apiKey: string, assistantId: string): Promise<VapiModel | null> {
  try {
    const r = await fetch(`https://api.vapi.ai/assistant/${encodeURIComponent(assistantId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!r.ok) return null;
    const data = (await r.json()) as { model?: VapiModel };
    return data.model && typeof data.model === 'object' ? data.model : null;
  } catch {
    return null;
  }
}

export function withOutboundRules(model: VapiModel, rules: string): VapiModel {
  const messages = Array.isArray(model.messages) ? [...model.messages] : [];
  const i = messages.findIndex((m) => m && m.role === 'system');
  if (i >= 0) messages[i] = { ...messages[i], content: `${messages[i].content}\n\n${rules}` };
  else messages.unshift({ role: 'system', content: rules });
  return { ...model, messages };
}

export async function placeVapiCall(input: {
  phone: string;
  name: string;
  summary: string;
  reason?: CallReason;
  origin?: string;
  service?: string;
}): Promise<{ callId: string }> {
  const stored = await read();
  if (!stored) throw new Error('Falta colar a chave da Vapi no cartão do atendimento.');
  if (!/^\+1\d{10}$/.test(input.phone)) throw new Error('Número da cliente inválido para ligação.');
  const reason = input.reason || 'callback';
  const apiKey = decrypt(stored.encryptedApiKey);
  const rules = buildOutboundCallRules(reason, describeLeadSource(input.origin || ''), input.summary.slice(0, 1500));
  const model = await loadAssistantModel(apiKey, stored.assistantId);
  const call = (withModel: boolean) => fetch(CALL_ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      assistantId: stored.assistantId,
      phoneNumberId: stored.phoneNumberId,
      customer: { number: input.phone, ...(input.name ? { name: input.name.slice(0, 40) } : {}) },
      assistantOverrides: {
        firstMessage: buildCallFirstMessage(input.name, reason, input.origin || '', input.service || ''),
        ...(withModel && model ? { model: withOutboundRules(model, rules) } : {}),
        variableValues: {
          customerName: input.name || '',
          callReason: reason === 'callback' ? 'The customer asked us to call her back about a cleaning quote.' : 'The customer filled out our form asking for a cleaning quote.',
          conversationSummary: input.summary.slice(0, 1500),
        },
      },
    }),
  });
  let response = await call(true);
  // Se a Vapi recusar o prompt somado, liga mesmo assim só com a abertura nova.
  if (model && response.status === 400) response = await call(false);
  const data = (await response.json().catch(() => ({}))) as { id?: string; message?: string | string[] };
  if (!response.ok || !data.id) {
    const msg = Array.isArray(data.message) ? data.message.join('; ') : data.message;
    if (response.status === 401) throw new Error('A Vapi recusou a chave. Cole a chave privada de novo no cartão.');
    throw new Error(`A Vapi não ligou: ${msg || response.status}`);
  }
  return { callId: data.id };
}
