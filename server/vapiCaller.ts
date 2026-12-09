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

/** Primeira frase da IA: diz quem é, que está retornando o pedido dela e avisa da gravação (lei de CT). */
export function buildCallFirstMessage(name: string): string {
  const first = (name || '').trim().split(/\s+/)[0] || '';
  const hi = first ? `Hi ${first}` : 'Hi';
  return `${hi}, this is the Dany Clean Pro assistant calling you back, since you asked for a call. Just so you know, this call may be recorded. Is now a good time?`;
}

export async function placeVapiCall(input: { phone: string; name: string; summary: string }): Promise<{ callId: string }> {
  const stored = await read();
  if (!stored) throw new Error('Falta colar a chave da Vapi no cartão do atendimento.');
  if (!/^\+1\d{10}$/.test(input.phone)) throw new Error('Número da cliente inválido para ligação.');
  const response = await fetch(CALL_ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${decrypt(stored.encryptedApiKey)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      assistantId: stored.assistantId,
      phoneNumberId: stored.phoneNumberId,
      customer: { number: input.phone, ...(input.name ? { name: input.name.slice(0, 40) } : {}) },
      assistantOverrides: {
        firstMessage: buildCallFirstMessage(input.name),
        variableValues: {
          customerName: input.name || '',
          callReason: 'The customer asked us to call her back about a cleaning quote.',
          conversationSummary: input.summary.slice(0, 1500),
        },
      },
    }),
  });
  const data = (await response.json().catch(() => ({}))) as { id?: string; message?: string | string[] };
  if (!response.ok || !data.id) {
    const msg = Array.isArray(data.message) ? data.message.join('; ') : data.message;
    if (response.status === 401) throw new Error('A Vapi recusou a chave. Cole a chave privada de novo no cartão.');
    throw new Error(`A Vapi não ligou: ${msg || response.status}`);
  }
  return { callId: data.id };
}
