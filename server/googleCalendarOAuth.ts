// Agenda do Google sempre conectada.
//
// Fluxo: o navegador pede um "código" ao Google (janela de login, uma vez só),
// o servidor troca esse código por um refresh token e o guarda CRIPTOGRAFADO no
// Firestore da empresa (private/googleCalendar, fechado para o navegador). Depois
// disso o servidor entrega ao app, quando ele abre, um token de acesso novo (vale
// ~1h), sem janela e sem clique. O refresh token nunca sai do servidor.
//
// Precisa da variável GOOGLE_OAUTH_CLIENT_SECRET (segredo do mesmo cliente OAuth
// usado no app) e da TENANT_SECRETS_KEY (cifra os segredos de cada empresa).
// Sem o segredo do Google tudo continua como antes (conexão manual).

import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { perWorkspace, privateDoc } from './workspaceContext.ts';

const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';

export const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events',
];

interface StoredCalendarGrant {
  encryptedRefreshToken: string;
  keyId: string;
  connectedByEmail: string;
  calendarEmail: string | null;
  scope: string;
  connectedAt: string;
}

export interface CalendarAccessToken {
  accessToken: string;
  expiresAt: number;
  calendarEmail: string | null;
}

export class CalendarReconnectNeededError extends Error {
  readonly reconnect = true;
}

interface OAuthConfig {
  clientId: string;
  clientSecret: string;
}

// O Firestore único do servidor (getDb do server.ts), injetado no início.
let getDb: () => Firestore | null = () => null;
let defaultClientId = '';
// Token de acesso de cada empresa (vale ~1h) e a renovação em andamento.
const accessTokens = perWorkspace(() => ({
  cached: null as CalendarAccessToken | null,
  pending: null as Promise<CalendarAccessToken> | null,
}));

export function initCalendarOAuth(options: { clientId: string; getDb: () => Firestore | null }): void {
  defaultClientId = (options.clientId || '').trim();
  getDb = options.getDb;
}

export function getOAuthConfig(): OAuthConfig | null {
  const clientId = (process.env.GOOGLE_OAUTH_CLIENT_ID || '').trim() || defaultClientId;
  const clientSecret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function isCalendarOAuthConfigured(): boolean {
  return Boolean(getOAuthConfig() && getDb());
}

export function getCalendarOAuthClientId(): string {
  return getOAuthConfig()?.clientId || '';
}

// ---------- segredos das empresas (AES-256-GCM com a TENANT_SECRETS_KEY) ----------
// O keyId gravado junto diz que chave cifrou: com outra chave, pede para reconectar.

/** A chave da plataforma (32 bytes em base64) e o id dela. Sem chave válida, lança erro. */
export function tenantSecretsKey(): { key: Buffer; keyId: string } {
  const key = Buffer.from((process.env.TENANT_SECRETS_KEY || '').trim(), 'base64');
  if (key.length !== 32) {
    throw new Error('TENANT_SECRETS_KEY ausente ou inválida: use 32 bytes em base64 (openssl rand -base64 32).');
  }
  return { key, keyId: crypto.createHash('sha256').update(key).digest('hex').slice(0, 16) };
}

/** Grave os dois campos: o texto cifrado e o keyId. */
export function encrypt(plain: string): { encrypted: string; keyId: string } {
  const { key, keyId } = tenantSecretsKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { encrypted: ['v1', iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join('.'), keyId };
}

/** null se foi cifrado com outra chave ou está estragado: a empresa precisa conectar de novo. */
export function decrypt(payload: string, keyId: unknown): string | null {
  const { key, keyId: currentKeyId } = tenantSecretsKey();
  if (keyId !== currentKeyId) return null;
  const [version, ivB64, tagB64, dataB64] = payload.split('.');
  if (version !== 'v1' || !ivB64 || !tagB64 || !dataB64) return null;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

// ---------- armazenamento (um documento por empresa) ----------

function storeRef(wid: string) {
  const db = getDb();
  if (!db) throw new Error('Firestore do servidor indisponível.');
  return privateDoc(db, wid, 'googleCalendar');
}

async function readGrant(wid: string): Promise<StoredCalendarGrant | null> {
  const snap = await storeRef(wid).get();
  if (!snap.exists) return null;
  const data = snap.data() as Partial<StoredCalendarGrant> | undefined;
  if (!data?.encryptedRefreshToken) return null;
  return data as StoredCalendarGrant;
}

async function deleteGrant(wid: string): Promise<void> {
  accessTokens(wid).cached = null;
  await storeRef(wid).delete().catch(() => undefined);
}

// ---------- conversa com o Google ----------

interface GoogleTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
}

export async function postToken(params: Record<string, string>): Promise<GoogleTokenResponse> {
  const response = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  });
  const data = (await response.json().catch(() => ({}))) as GoogleTokenResponse;
  if (!response.ok && !data.error) {
    data.error = `http_${response.status}`;
  }
  return data;
}

function hasCalendarScopes(scope: string | undefined): boolean {
  const granted = new Set((scope || '').split(/\s+/).filter(Boolean));
  return CALENDAR_SCOPES.every((s) => granted.has(s));
}

export function emailFromIdToken(idToken: string | undefined): string | null {
  if (!idToken) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(idToken.split('.')[1] || '', 'base64url').toString('utf8')
    ) as { email?: string };
    return payload.email ? payload.email.toLowerCase() : null;
  } catch {
    return null;
  }
}

async function fetchCalendarEmail(accessToken: string): Promise<string | null> {
  try {
    const response = await fetch(
      'https://www.googleapis.com/calendar/v3/calendars/primary',
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!response.ok) return null;
    const data = (await response.json()) as { id?: string };
    return data.id ? data.id.toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * Troca o código do Google por tokens e guarda o refresh token.
 * redirect_uri: no modo popup do Google Identity Services o valor aceito é
 * "postmessage"; se o Google recusar, tenta a origem da página.
 */
export async function connectCalendarWithCode(
  wid: string,
  code: string,
  options: { connectedByEmail: string; origin: string | null }
): Promise<CalendarAccessToken> {
  const cfg = getOAuthConfig();
  if (!cfg || !getDb()) {
    throw new Error('Conexão permanente da agenda não configurada no servidor.');
  }
  // Antes de gastar o código: sem a chave, o refresh token do 1º aceite se perderia.
  tenantSecretsKey();

  const redirectCandidates = ['postmessage'];
  if (options.origin) redirectCandidates.push(options.origin);

  let tokens: GoogleTokenResponse = {};
  for (const redirectUri of redirectCandidates) {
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
    console.error('Google recusou o código da agenda:', tokens.error, tokens.error_description);
    throw new Error(
      tokens.error === 'invalid_client' || tokens.error === 'unauthorized_client'
        ? 'O segredo do Google (GOOGLE_OAUTH_CLIENT_SECRET) não confere com o cliente OAuth do app.'
        : 'O Google não aceitou a conexão da agenda. Tente de novo.'
    );
  }

  if (!hasCalendarScopes(tokens.scope)) {
    throw new Error(
      'Faltou marcar a permissão da agenda na janela do Google. Conecte de novo e marque todas as caixas.'
    );
  }

  if (!tokens.refresh_token) {
    // O Google só manda o refresh token no primeiro aceite. Se não veio,
    // a conta já tinha dado acesso antes: precisa remover e conectar de novo.
    throw new Error(
      'O Google não mandou a autorização permanente. Abra myaccount.google.com/permissions na conta da agenda, remova o acesso do app e conecte de novo.'
    );
  }

  const calendarEmail =
    emailFromIdToken(tokens.id_token) || (await fetchCalendarEmail(tokens.access_token));

  const { encrypted, keyId } = encrypt(tokens.refresh_token);
  const grant: StoredCalendarGrant = {
    encryptedRefreshToken: encrypted,
    keyId,
    connectedByEmail: options.connectedByEmail,
    calendarEmail,
    scope: tokens.scope || '',
    connectedAt: new Date().toISOString(),
  };
  await storeRef(wid).set(grant);

  const token = {
    accessToken: tokens.access_token,
    expiresAt: Date.now() + (Number(tokens.expires_in) || 3600) * 1000,
    calendarEmail,
  };
  accessTokens(wid).cached = token;
  return token;
}

async function refreshAccessToken(wid: string): Promise<CalendarAccessToken> {
  const cfg = getOAuthConfig();
  if (!cfg) throw new CalendarReconnectNeededError('Agenda não configurada.');

  const grant = await readGrant(wid);
  if (!grant) throw new CalendarReconnectNeededError('Agenda ainda não conectada.');

  const refreshToken = decrypt(grant.encryptedRefreshToken, grant.keyId);
  if (refreshToken === null) {
    await deleteGrant(wid);
    throw new CalendarReconnectNeededError('Conecte a agenda de novo.');
  }

  const tokens = await postToken({
    refresh_token: refreshToken,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: 'refresh_token',
  });

  if (tokens.error === 'invalid_grant') {
    // Acesso removido, senha trocada ou app em modo "Teste" (expira em 7 dias).
    await deleteGrant(wid);
    throw new CalendarReconnectNeededError(
      'O Google desligou a conexão da agenda. Conecte de novo.'
    );
  }
  if (tokens.error || !tokens.access_token) {
    throw new Error('Não foi possível renovar o acesso à agenda agora.');
  }

  return {
    accessToken: tokens.access_token,
    expiresAt: Date.now() + (Number(tokens.expires_in) || 3600) * 1000,
    calendarEmail: grant.calendarEmail,
  };
}

/** Token de acesso da empresa, válido por pelo menos ~5 minutos. */
export async function getCalendarAccessToken(wid: string, forceRefresh = false): Promise<CalendarAccessToken> {
  const state = accessTokens(wid);
  if (!forceRefresh && state.cached && state.cached.expiresAt - Date.now() > 5 * 60 * 1000) {
    return state.cached;
  }
  if (!state.pending) {
    state.pending = refreshAccessToken(wid)
      .then((token) => {
        state.cached = token;
        return token;
      })
      .finally(() => {
        state.pending = null;
      });
  }
  return state.pending;
}

export async function getCalendarConnectionStatus(wid: string): Promise<{
  configured: boolean;
  connected: boolean;
  calendarEmail: string | null;
  connectedAt: string | null;
}> {
  if (!isCalendarOAuthConfigured()) {
    return { configured: false, connected: false, calendarEmail: null, connectedAt: null };
  }
  const grant = await readGrant(wid).catch(() => null);
  return {
    configured: true,
    connected: Boolean(grant),
    calendarEmail: grant?.calendarEmail || null,
    connectedAt: grant?.connectedAt || null,
  };
}

export async function disconnectCalendar(wid: string): Promise<void> {
  const grant = await readGrant(wid).catch(() => null);
  if (grant) {
    try {
      const refreshToken = decrypt(grant.encryptedRefreshToken, grant.keyId);
      if (refreshToken) {
        await fetch(REVOKE_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: refreshToken }).toString(),
        });
      }
    } catch {
      // Revogar é cortesia; apagar do banco é o que importa.
    }
  }
  await deleteGrant(wid);
}

/** Firestore do servidor (o getDb do server.ts), para o Gmail e a Vapi. */
export function getServerFirestore(): Firestore | null {
  return getDb();
}
