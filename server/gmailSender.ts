// E-mail do atendimento pelo Gmail da empresa.
//
// Mesmo jeito da agenda: a Dany conecta o Gmail UMA vez (janela do Google), o
// servidor guarda o refresh token CRIPTOGRAFADO em private/gmailSender da empresa
// e manda e-mail pela API do Gmail. Só a permissão "enviar e-mail" (gmail.send):
// o app não lê a caixa de entrada. Nenhum Secret novo (usa o mesmo cliente OAuth).

import {
  decrypt,
  emailFromIdToken,
  encrypt,
  getOAuthConfig,
  getServerFirestore,
  postToken,
  tenantSecretsKey,
} from './googleCalendarOAuth.ts';
import { integrationsFor } from './integrations.ts';
import { perWorkspace, privateDoc } from './workspaceContext.ts';

export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
export const GMAIL_SCOPES = ['openid', 'email', GMAIL_SEND_SCOPE];
const SEND_ENDPOINT = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

interface StoredGmailGrant {
  encryptedRefreshToken: string;
  keyId: string;
  senderEmail: string;
  connectedByEmail: string;
  connectedAt: string;
}

export class GmailReconnectNeededError extends Error {
  readonly reconnect = true;
}

// Token de acesso de cada empresa (vale ~1h).
const accessTokens = perWorkspace(() => ({ cached: null as { accessToken: string; expiresAt: number } | null }));

function storeRef(wid: string) {
  const db = getServerFirestore();
  if (!db) throw new Error('Firestore do servidor indisponível.');
  return privateDoc(db, wid, 'gmailSender');
}

async function readGrant(wid: string): Promise<StoredGmailGrant | null> {
  const snap = await storeRef(wid).get();
  const data = (snap.exists ? snap.data() : null) as Partial<StoredGmailGrant> | null;
  return data?.encryptedRefreshToken ? (data as StoredGmailGrant) : null;
}

export function isGmailConfigured(): boolean {
  return Boolean(getOAuthConfig() && getServerFirestore());
}

export async function getGmailStatus(wid: string): Promise<{
  configured: boolean;
  connected: boolean;
  senderEmail: string | null;
  clientId: string;
}> {
  const cfg = getOAuthConfig();
  if (!cfg || !getServerFirestore() || !(await integrationsFor(wid)).gmail) {
    return { configured: false, connected: false, senderEmail: null, clientId: '' };
  }
  const grant = await readGrant(wid).catch(() => null);
  return { configured: true, connected: Boolean(grant), senderEmail: grant?.senderEmail || null, clientId: cfg.clientId };
}

export async function connectGmailWithCode(
  wid: string,
  code: string,
  options: { connectedByEmail: string; origin: string | null }
): Promise<{ senderEmail: string }> {
  const cfg = getOAuthConfig();
  if (!cfg || !getServerFirestore()) throw new Error('Conexão do Google não configurada no servidor.');
  if (!(await integrationsFor(wid)).gmail) throw new Error('O e-mail pelo Gmail não está disponível para a sua empresa.');
  // Antes de gastar o código: sem a chave, o refresh token do 1º aceite se perderia.
  tenantSecretsKey();
  const redirects = ['postmessage'];
  if (options.origin) redirects.push(options.origin);
  let tokens: Awaited<ReturnType<typeof postToken>> = {};
  for (const redirectUri of redirects) {
    tokens = await postToken({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    });
    if (tokens.error !== 'redirect_uri_mismatch') break;
  }
  if (tokens.error || !tokens.access_token) {
    console.error('Google recusou o código do Gmail:', tokens.error, tokens.error_description);
    throw new Error('O Google não aceitou a conexão do Gmail. Tente de novo.');
  }
  const granted = new Set((tokens.scope || '').split(/\s+/));
  if (!granted.has(GMAIL_SEND_SCOPE)) {
    throw new Error('Faltou marcar "Enviar e-mail em seu nome" na janela do Google. Conecte de novo e marque a caixa.');
  }
  if (!tokens.refresh_token) {
    throw new Error(
      'O Google não mandou a autorização permanente. Abra myaccount.google.com/permissions, remova o acesso do app e conecte o Gmail de novo.'
    );
  }
  const senderEmail = emailFromIdToken(tokens.id_token) || '';
  if (!senderEmail) throw new Error('Não consegui ler qual Gmail foi conectado. Tente de novo.');
  const { encrypted, keyId } = encrypt(tokens.refresh_token);
  const grant: StoredGmailGrant = {
    encryptedRefreshToken: encrypted,
    keyId,
    senderEmail,
    connectedByEmail: options.connectedByEmail,
    connectedAt: new Date().toISOString(),
  };
  await storeRef(wid).set(grant);
  accessTokens(wid).cached = { accessToken: tokens.access_token, expiresAt: Date.now() + (Number(tokens.expires_in) || 3600) * 1000 };
  return { senderEmail };
}

export async function disconnectGmail(wid: string): Promise<void> {
  accessTokens(wid).cached = null;
  await storeRef(wid).delete().catch(() => undefined);
}

async function accessToken(wid: string): Promise<{ token: string; senderEmail: string }> {
  const grant = await readGrant(wid);
  if (!grant) throw new GmailReconnectNeededError('Gmail ainda não conectado.');
  const state = accessTokens(wid);
  if (state.cached && state.cached.expiresAt - Date.now() > 60_000) return { token: state.cached.accessToken, senderEmail: grant.senderEmail };
  const cfg = getOAuthConfig();
  if (!cfg) throw new GmailReconnectNeededError('Google não configurado.');
  const refreshToken = decrypt(grant.encryptedRefreshToken, grant.keyId);
  if (refreshToken === null) {
    await disconnectGmail(wid);
    throw new GmailReconnectNeededError('Conecte o Gmail de novo.');
  }
  const tokens = await postToken({
    refresh_token: refreshToken,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: 'refresh_token',
  });
  if (tokens.error === 'invalid_grant') {
    await disconnectGmail(wid);
    throw new GmailReconnectNeededError('O Google desligou a conexão do Gmail. Conecte de novo.');
  }
  if (tokens.error || !tokens.access_token) throw new Error('Não consegui renovar o acesso ao Gmail agora.');
  state.cached = { accessToken: tokens.access_token, expiresAt: Date.now() + (Number(tokens.expires_in) || 3600) * 1000 };
  return { token: tokens.access_token, senderEmail: grant.senderEmail };
}

// ---------- montagem do e-mail (puro) ----------

function encodeHeader(value: string): string {
  // eslint-disable-next-line no-control-regex
  return /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

function cleanHeader(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@<>"]+@[^\s@<>"]+\.[A-Za-z]{2,}$/.test(value.trim());
}

/** Mensagem MIME em base64url, como a API do Gmail pede. */
export function buildRawEmail(input: { from: string; fromName: string; to: string; subject: string; text: string }): string {
  const from = cleanHeader(input.from);
  const to = cleanHeader(input.to);
  const lines = [
    `From: ${encodeHeader(cleanHeader(input.fromName))} <${from}>`,
    `To: ${to}`,
    `Subject: ${encodeHeader(cleanHeader(input.subject))}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    `List-Unsubscribe: <mailto:${from}?subject=unsubscribe>`,
    '',
    Buffer.from(input.text.replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n'),
  ];
  return Buffer.from(lines.join('\r\n'), 'utf8').toString('base64url');
}

export async function sendGmail(
  wid: string,
  input: { to: string; subject: string; text: string; fromName?: string }
): Promise<{ id: string; from: string }> {
  if (!isValidEmail(input.to)) throw new Error('E-mail da cliente inválido.');
  const { token, senderEmail } = await accessToken(wid);
  const raw = buildRawEmail({
    from: senderEmail,
    fromName: input.fromName || 'Dany Clean Pro',
    to: input.to,
    subject: input.subject,
    text: input.text,
  });
  const response = await fetch(SEND_ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw }),
  });
  const data = (await response.json().catch(() => ({}))) as { id?: string; error?: { message?: string; status?: string } };
  if (!response.ok || !data.id) {
    if (response.status === 401 || response.status === 403) {
      accessTokens(wid).cached = null;
      throw new GmailReconnectNeededError('O Gmail recusou o envio. Conecte o Gmail de novo.');
    }
    throw new Error(`Gmail não enviou: ${data.error?.message || response.status}`);
  }
  return { id: data.id, from: senderEmail };
}
