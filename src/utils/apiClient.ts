import { auth, getCurrentFirebaseIdToken } from './firebaseClient';

let onUnauthorizedCallback: (() => void) | null = null;

export function setOnUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorizedCallback = handler;
}

export async function apiFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const buildHeaders = async (tokenOverride?: string | null) => {
    const headers = new Headers(init.headers);
    headers.set('X-Requested-With', 'DanyCleanPro');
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

  return response;
}
