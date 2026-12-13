import type { Feature } from '../../shared/plans';
import { PLATFORM_NAME } from '../../shared/brand';
import { auth, getCurrentFirebaseIdToken } from './firebaseClient';
import { peekActiveWorkspaceId } from './workspace';

let onUnauthorizedCallback: (() => void) | null = null;
let onPlanRequiredCallback: ((feature: Feature) => void) | null = null;

export function setOnUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorizedCallback = handler;
}

/** 402 plan_required: o recurso não está no plano da empresa (a tela mostra o cadeado). */
export function setOnPlanRequiredHandler(handler: ((feature: Feature) => void) | null): void {
  onPlanRequiredCallback = handler;
}

export async function apiFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const buildHeaders = async (tokenOverride?: string | null) => {
    const headers = new Headers(init.headers);
    headers.set('X-Requested-With', PLATFORM_NAME);
    const workspaceId = peekActiveWorkspaceId();
    if (workspaceId) headers.set('X-Workspace-Id', workspaceId);
    if (!headers.has('Authorization')) {
      const token =
        tokenOverride !== undefined
          ? tokenOverride
          : await getCurrentFirebaseIdToken(false);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    }
    return headers;
  };

  let response = await fetch(input, {
    ...init,
    headers: await buildHeaders(),
  });

  let refreshedToken: string | null = null;
  if (response.status === 401) {
    refreshedToken = await getCurrentFirebaseIdToken(true);
    if (refreshedToken) {
      response = await fetch(input, {
        ...init,
        headers: await buildHeaders(refreshedToken),
      });
    }
  }

  // Só derruba o login se a conta Google realmente saiu do aparelho.
  // Um 401 do servidor com a conta ainda logada (falha passageira, servidor
  // reiniciando) não pode obrigar a Dani a entrar de novo.
  if (
    response.status === 401 &&
    onUnauthorizedCallback &&
    !refreshedToken &&
    !auth.currentUser
  ) {
    onUnauthorizedCallback();
  }

  const onPlanRequired = onPlanRequiredCallback;
  if (response.status === 402 && onPlanRequired) {
    // clone: quem chamou ainda lê o corpo normalmente.
    void response
      .clone()
      .json()
      .then((body: { code?: unknown; feature?: unknown }) => {
        if (body?.code === 'plan_required' && typeof body.feature === 'string') {
          onPlanRequired(body.feature as Feature);
        }
      })
      .catch(() => undefined);
  }

  return response;
}
