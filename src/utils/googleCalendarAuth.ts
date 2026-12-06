import {
  GoogleAuthProvider,
  User,
  onAuthStateChanged,
  signInWithPopup,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, isAuthorizedFirebaseUser } from './firebaseClient';
import { apiFetch } from './apiClient';
import {
  GOOGLE_CALENDAR_SCOPES,
  clearGoogleCalendarAccessToken,
  extractGoogleOAuthAccessToken,
  getGoogleCalendarAccessToken,
  setGoogleCalendarAccessToken,
  subscribeGoogleCalendarAccessToken,
} from './calendarTokenStore';

export {
  GOOGLE_CALENDAR_SCOPES,
  clearGoogleCalendarAccessToken,
  getGoogleCalendarAccessToken,
};

export const DEFAULT_GOOGLE_CALENDAR_EMAIL = 'danycleanenpro@gmail.com';

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
}

interface GisTokenClientError {
  type?: 'popup_failed_to_open' | 'popup_closed' | 'unknown' | string;
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: {
    prompt?: '' | 'none' | 'consent' | 'select_account';
    hint?: string;
  }) => void;
}

interface GisCodeResponse {
  code?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface GisCodeClient {
  requestCode: () => void;
}

interface GisOAuth2Namespace {
  initCodeClient?: (config: {
    client_id: string;
    scope: string;
    ux_mode?: 'popup' | 'redirect';
    select_account?: boolean;
    include_granted_scopes?: boolean;
    callback: (response: GisCodeResponse) => void;
    error_callback?: (error: GisTokenClientError) => void;
  }) => GisCodeClient;
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    include_granted_scopes?: boolean;
    callback: (response: GisTokenResponse) => void;
    error_callback?: (error: GisTokenClientError) => void;
  }) => GisTokenClient;
  revoke?: (accessToken: string, done?: () => void) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GisOAuth2Namespace;
      };
    };
  }
}

export interface CalendarSignInResult {
  accessToken: string;
  userEmail: string | null;
  method: 'gis' | 'firebase' | 'server';
}

function getGisOAuth2(): GisOAuth2Namespace | null {
  if (typeof window === 'undefined') return null;
  return window.google?.accounts?.oauth2 ?? null;
}

function createCalendarProvider(forceConsent = false): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of GOOGLE_CALENDAR_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: forceConsent ? 'consent' : 'select_account',
    include_granted_scopes: 'true',
  });
  return provider;
}

export function formatCalendarAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const message = error instanceof Error ? error.message : String(error || '');
  const combined = `${code} ${message}`;

  if (/popup_failed_to_open|auth\/popup-blocked/i.test(combined)) {
    return 'O navegador bloqueou a janela do Google. Permita pop-ups para este site (no iPhone: Ajustes > Safari > Bloquear Pop-ups desativado) e toque novamente em "Sign in with Google".';
  }
  if (/popup_closed|auth\/popup-closed-by-user/i.test(combined)) {
    return 'A janela de login do Google foi fechada antes de concluir a conexão da agenda. Tente novamente.';
  }
  if (/access_denied/i.test(combined)) {
    return 'Permissão do Google Calendar recusada. Clique em "Sign in with Google" novamente e aceite o acesso à agenda.';
  }
  if (/missing initial state|estado inicial/i.test(combined)) {
    return 'O Safari bloqueou o estado de sessão da janela do Google. Abra o aplicativo diretamente no Safari (fora de prévia/aba anônima) ou use o botão principal "Sign in with Google".';
  }
  if (/auth\/cancelled-popup-request/i.test(combined)) {
    return 'Já existe uma tentativa de conexão da agenda em andamento. Aguarde ou clique novamente.';
  }
  if (/auth\/unauthorized-domain/i.test(combined)) {
    return 'Este domínio não está autorizado no Firebase Auth para conectar o Google Calendar.';
  }
  if (/auth\/operation-not-allowed/i.test(combined)) {
    return 'O login com Google não está habilitado na configuração do projeto Firebase.';
  }
  if (/auth\/network-request-failed/i.test(combined)) {
    return 'Falha de conexão com o Google. Verifique sua internet e tente novamente.';
  }
  if (message) {
    return message;
  }
  return 'Não foi possível conectar ao Google Calendar.';
}

let isSigningIn = false;

export function initGoogleCalendarAuth(
  onAuthSuccess?: (user: User, token: string, source: 'auth' | 'token') => void,
  onAuthFailure?: () => void
) {
  const emitCurrentState = (
    user: User | null,
    source: 'auth' | 'token'
  ) => {
    const token = getGoogleCalendarAccessToken();
    if (user && isAuthorizedFirebaseUser(user)) {
      if (token) {
        onAuthSuccess?.(user, token, source);
      } else if (!isSigningIn) {
        onAuthFailure?.();
      }
    } else if (!isSigningIn) {
      clearGoogleCalendarAccessToken();
      onAuthFailure?.();
    }
  };

  const unsubscribeAuth = onAuthStateChanged(auth, (user: User | null) => {
    emitCurrentState(user, 'auth');
    if (user && isAuthorizedFirebaseUser(user)) {
      // Agenda conectada no servidor: pega um token novo sem janela nem clique.
      void restoreServerCalendarToken();
    } else {
      stopServerTokenTimer();
    }
  });

  const unsubscribeToken = subscribeGoogleCalendarAccessToken((token) => {
    if (isSigningIn) return;
    if (token && auth.currentUser && isAuthorizedFirebaseUser(auth.currentUser)) {
      onAuthSuccess?.(auth.currentUser, token, 'token');
    } else if (!token) {
      onAuthFailure?.();
    }
  });

  return () => {
    unsubscribeAuth();
    unsubscribeToken();
  };
}

/**
 * Conecta diretamente via Google Identity Services (OAuth 2.0 Token Client).
 * Evita o handler cross-origin firebaseapp.com/__/auth/handler que falha no
 * Safari do iPhone com "falta do estado inicial" (storage particionado / ITP),
 * e não altera a sessão principal do Firebase Auth nem do Firestore.
 *
 * IMPORTANTE: A chamada a requestAccessToken() acontece de forma 100% síncrona
 * dentro do clique do usuário para que o Safari iOS não bloqueie o pop-up.
 */
function requestTokenViaGis(
  forceConsent = false
): Promise<CalendarSignInResult> | null {
  const oauth2 = getGisOAuth2();
  const clientId = (firebaseConfig.oAuthClientId || '').trim();
  if (!oauth2 || !clientId) {
    return null;
  }

  return new Promise<CalendarSignInResult>((resolve, reject) => {
    let settled = false;
    const finishResolve = (val: CalendarSignInResult) => {
      if (settled) return;
      settled = true;
      isSigningIn = false;
      resolve(val);
    };
    const finishReject = (err: unknown) => {
      if (settled) return;
      settled = true;
      isSigningIn = false;
      reject(new Error(formatCalendarAuthError(err)));
    };

    try {
      isSigningIn = true;
      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: GOOGLE_CALENDAR_SCOPES.join(' '),
        include_granted_scopes: true,
        callback: (response: GisTokenResponse) => {
          if (response.error) {
            finishReject(
              new Error(
                response.error_description ||
                  response.error ||
                  'access_denied'
              )
            );
            return;
          }

          const token = (response.access_token || '').trim();
          if (!token) {
            finishReject(
              new Error(
                'Não foi possível obter a permissão do Google Calendar. Tente novamente e aceite o acesso à agenda.'
              )
            );
            return;
          }

          setGoogleCalendarAccessToken(token);
          finishResolve({
            accessToken: token,
            userEmail: auth.currentUser?.email || null,
            method: 'gis',
          });
        },
        error_callback: (err: GisTokenClientError) => {
          finishReject(new Error(err?.type || err?.message || 'popup_closed'));
        },
      });

      // Chamada síncrona imediata dentro do gesto do usuário (essencial no Safari iOS).
      tokenClient.requestAccessToken({
        prompt: forceConsent ? 'consent' : 'select_account',
      });
    } catch (err) {
      finishReject(err);
    }
  });
}

/**
 * Fluxo alternativo via Firebase Auth signInWithPopup (caso GIS não carregue
 * ou o domínio não esteja na lista de origens JS do OAuth client).
 */
export async function googleCalendarSignInViaFirebase(
  forceConsent = false
): Promise<CalendarSignInResult> {
  try {
    isSigningIn = true;
    const provider = createCalendarProvider(forceConsent);
    const result = await signInWithPopup(auth, provider);
    if (!isAuthorizedFirebaseUser(result.user)) {
      clearGoogleCalendarAccessToken();
      await auth.signOut().catch(() => undefined);
      throw new Error(
        `A conta ${result.user?.email || ''} não está autorizada. Conecte a agenda usando uma conta autorizada do Dany Clean Pro.`
      );
    }

    const accessToken = extractGoogleOAuthAccessToken(result);
    if (!accessToken) {
      throw new Error(
        'Não foi possível obter a permissão do Google Calendar. Clique em "Sign in with Google" novamente e marque todas as permissões da agenda.'
      );
    }

    setGoogleCalendarAccessToken(accessToken);
    return {
      accessToken,
      userEmail: result.user.email || result.user.displayName || null,
      method: 'firebase',
    };
  } catch (error) {
    console.error('Google Calendar Firebase sign in error:', error);
    throw new Error(formatCalendarAuthError(error));
  } finally {
    isSigningIn = false;
  }
}

/**
 * Fluxo principal de conexão do Google Calendar:
 * Usa GIS diretamente (síncrono no toque/clique — imune ao erro "falta do estado inicial"
 * do Safari iOS), com fallback automático para Firebase Auth se o script GIS não estiver pronto.
 */
export function googleCalendarSignIn(
  options: { forceConsent?: boolean } = {}
): Promise<CalendarSignInResult> {
  // Conexão permanente (o servidor guarda a autorização): usa quando estiver ligada.
  const serverPromise = requestPermanentConnectionViaGis();
  if (serverPromise) {
    return serverPromise;
  }
  const gisPromise = requestTokenViaGis(Boolean(options.forceConsent));
  if (gisPromise) {
    return gisPromise;
  }
  return googleCalendarSignInViaFirebase(Boolean(options.forceConsent));
}

// Desconectar a agenda: apaga o token em memória e, se a conexão permanente
// estiver ativa, também a autorização guardada no servidor.
// Sair do aplicativo NÃO chama isto, então a agenda continua ligada.
export async function googleCalendarLogout(): Promise<void> {
  stopServerTokenTimer();
  clearGoogleCalendarAccessToken();
  if (serverCalendarState.connected) {
    serverCalendarState.connected = false;
    await apiFetch('/api/calendar/disconnect', { method: 'POST' }).catch(
      () => undefined
    );
  }
}

// ==========================================================
// Conexão permanente: o servidor guarda a autorização do Google
// (refresh token criptografado) e entrega tokens de 1h ao app.
// ==========================================================

const serverCalendarState: {
  checked: boolean;
  configured: boolean;
  connected: boolean;
  clientId: string;
  calendarEmail: string | null;
} = {
  checked: false,
  configured: false,
  connected: false,
  clientId: '',
  calendarEmail: null,
};

let serverTokenTimer: ReturnType<typeof setTimeout> | null = null;
let restoreInFlight: Promise<boolean> | null = null;
let visibilityListenerAttached = false;
let serverTokenExpiresAt = 0;

function stopServerTokenTimer(): void {
  if (serverTokenTimer) {
    clearTimeout(serverTokenTimer);
    serverTokenTimer = null;
  }
}

function scheduleServerTokenRefresh(expiresAt: number): void {
  stopServerTokenTimer();
  serverTokenExpiresAt = expiresAt;
  // Renova 5 minutos antes de vencer (mínimo 30 s).
  const delay = Math.max(30_000, expiresAt - Date.now() - 5 * 60 * 1000);
  serverTokenTimer = setTimeout(() => {
    void restoreServerCalendarToken();
  }, delay);

  if (!visibilityListenerAttached && typeof document !== 'undefined') {
    visibilityListenerAttached = true;
    // Celular/computador que "dormiu": ao voltar, confere se o token venceu.
    document.addEventListener('visibilitychange', () => {
      if (
        document.visibilityState === 'visible' &&
        serverCalendarState.connected &&
        serverTokenExpiresAt - Date.now() < 5 * 60 * 1000
      ) {
        void restoreServerCalendarToken();
      }
    });
  }
}

export function isPermanentCalendarConnectionActive(): boolean {
  return serverCalendarState.connected;
}

export function getPermanentCalendarEmail(): string | null {
  return serverCalendarState.connected ? serverCalendarState.calendarEmail : null;
}

async function loadServerCalendarStatus(): Promise<void> {
  try {
    const response = await apiFetch('/api/calendar/status');
    if (!response.ok) return;
    const data = (await response.json()) as {
      configured?: boolean;
      connected?: boolean;
      clientId?: string;
      calendarEmail?: string | null;
    };
    serverCalendarState.checked = true;
    serverCalendarState.configured = Boolean(data.configured && data.clientId);
    serverCalendarState.connected = Boolean(data.configured && data.connected);
    serverCalendarState.clientId = (data.clientId || '').trim();
    serverCalendarState.calendarEmail = data.calendarEmail || null;
  } catch {
    // Sem servidor: continua no modo manual.
  }
}

/**
 * Busca no servidor um token de acesso novo para a agenda.
 * Retorna true se a agenda ficou conectada sem precisar de clique.
 */
let lastForcedRestoreAt = 0;

export function restoreServerCalendarToken(
  options: { force?: boolean } = {}
): Promise<boolean> {
  if (restoreInFlight) return restoreInFlight;
  const force = Boolean(options.force);
  if (force) {
    // Evita repetir sem parar se o Google recusar o token recém-renovado.
    if (Date.now() - lastForcedRestoreAt < 60_000) {
      return Promise.resolve(false);
    }
    lastForcedRestoreAt = Date.now();
  }
  restoreInFlight = (async () => {
    await loadServerCalendarStatus();
    if (!serverCalendarState.connected) return false;
    try {
      const response = await apiFetch('/api/calendar/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force }),
      });
      if (response.status === 409) {
        serverCalendarState.connected = false;
        stopServerTokenTimer();
        return false;
      }
      if (!response.ok) {
        // Falha temporária: tenta de novo em 1 minuto.
        scheduleServerTokenRefresh(Date.now() + 6 * 60 * 1000);
        return false;
      }
      const data = (await response.json()) as {
        accessToken?: string;
        expiresAt?: number;
        calendarEmail?: string | null;
      };
      if (!data.accessToken) return false;
      setGoogleCalendarAccessToken(data.accessToken);
      scheduleServerTokenRefresh(Number(data.expiresAt) || Date.now() + 3600_000);
      return true;
    } catch {
      return false;
    }
  })().finally(() => {
    restoreInFlight = null;
  });
  return restoreInFlight;
}

/**
 * Abre a janela do Google pedindo um código (uma vez só). O servidor troca o
 * código por uma autorização permanente. A chamada requestCode() é síncrona
 * dentro do clique para o Safari do iPhone não bloquear a janela.
 */
function requestPermanentConnectionViaGis(): Promise<CalendarSignInResult> | null {
  const oauth2 = getGisOAuth2();
  if (
    !oauth2?.initCodeClient ||
    !serverCalendarState.configured ||
    !serverCalendarState.clientId
  ) {
    return null;
  }

  return new Promise<CalendarSignInResult>((resolve, reject) => {
    let settled = false;
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      isSigningIn = false;
      reject(new Error(formatCalendarAuthError(err)));
    };

    try {
      isSigningIn = true;
      const codeClient = oauth2.initCodeClient!({
        client_id: serverCalendarState.clientId,
        scope: GOOGLE_CALENDAR_SCOPES.join(' '),
        ux_mode: 'popup',
        select_account: true,
        include_granted_scopes: true,
        callback: (response: GisCodeResponse) => {
          if (response.error || !response.code) {
            fail(
              new Error(
                response.error_description || response.error || 'access_denied'
              )
            );
            return;
          }
          void (async () => {
            try {
              const result = await apiFetch('/api/calendar/connect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code: response.code }),
              });
              const data = (await result.json().catch(() => ({}))) as {
                accessToken?: string;
                expiresAt?: number;
                calendarEmail?: string | null;
                error?: string;
              };
              if (!result.ok || !data.accessToken) {
                throw new Error(
                  data.error || 'Não foi possível conectar a agenda.'
                );
              }
              serverCalendarState.connected = true;
              serverCalendarState.calendarEmail = data.calendarEmail || null;
              if (settled) return;
              settled = true;
              isSigningIn = false;
              setGoogleCalendarAccessToken(data.accessToken);
              scheduleServerTokenRefresh(
                Number(data.expiresAt) || Date.now() + 3600_000
              );
              resolve({
                accessToken: data.accessToken,
                userEmail:
                  data.calendarEmail || auth.currentUser?.email || null,
                method: 'server',
              });
            } catch (err) {
              fail(err);
            }
          })();
        },
        error_callback: (err: GisTokenClientError) => {
          fail(new Error(err?.type || err?.message || 'popup_closed'));
        },
      });
      codeClient.requestCode();
    } catch (err) {
      fail(err);
    }
  });
}
