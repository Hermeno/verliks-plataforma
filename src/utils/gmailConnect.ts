// Conectar o Gmail da empresa (uma vez) para o e-mail do atendimento.
// Mesma janela do Google da agenda; a permissão pedida é só "enviar e-mail".
import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from './apiClient';

const GMAIL_SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/gmail.send'];

export interface GmailStatus {
  configured: boolean;
  connected: boolean;
  senderEmail: string | null;
  clientId: string;
}

interface CodeClientConfig {
  client_id: string;
  scope: string;
  ux_mode: 'popup';
  select_account?: boolean;
  include_granted_scopes?: boolean;
  login_hint?: string;
  callback: (r: { code?: string; error?: string; error_description?: string }) => void;
  error_callback?: (e: { type?: string; message?: string }) => void;
}

function codeClientFactory(): ((cfg: CodeClientConfig) => { requestCode: () => void }) | null {
  const oauth2 = (window as unknown as { google?: { accounts?: { oauth2?: { initCodeClient?: unknown } } } }).google?.accounts
    ?.oauth2;
  return typeof oauth2?.initCodeClient === 'function'
    ? (oauth2.initCodeClient as (cfg: CodeClientConfig) => { requestCode: () => void })
    : null;
}

export function useGmailStatus(enabled: boolean) {
  const [status, setStatus] = useState<GmailStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch('/api/gmail/status');
      const data = (await r.json().catch(() => ({}))) as GmailStatus & { error?: string };
      if (!r.ok) {
        // 404 = servidor antigo. 403/402/5xx: sem Gmail aqui, com o motivo na tela.
        setStatus({ configured: false, connected: false, senderEmail: null, clientId: '' });
        if (r.status !== 404) setError(data.error || 'Não consegui ler o Gmail agora.');
        return;
      }
      setStatus(data);
    } catch {
      setError('Não consegui ler o Gmail agora.');
    }
  }, []);

  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  /** Precisa ser chamado dentro do clique (o Safari bloqueia a janela fora dele). */
  const connect = useCallback(() => {
    setError(null);
    const factory = codeClientFactory();
    if (!factory || !status?.clientId) {
      setError('A janela do Google ainda não carregou. Atualize a página e tente de novo.');
      return;
    }
    setBusy(true);
    try {
      factory({
        client_id: status.clientId,
        scope: GMAIL_SCOPES.join(' '),
        ux_mode: 'popup',
        select_account: true,
        include_granted_scopes: false,
        callback: (resp) => {
          if (resp.error || !resp.code) {
            setBusy(false);
            setError('O Google não autorizou. Tente de novo e marque "Enviar e-mail em seu nome".');
            return;
          }
          void (async () => {
            try {
              const r = await apiFetch('/api/gmail/connect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code: resp.code }),
              });
              const data = (await r.json().catch(() => ({}))) as { error?: string };
              if (!r.ok) throw new Error(data.error || 'Não consegui conectar o Gmail.');
              await load();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Não consegui conectar o Gmail.');
            } finally {
              setBusy(false);
            }
          })();
        },
        error_callback: () => {
          setBusy(false);
          setError('A janela do Google foi fechada antes de terminar.');
        },
      }).requestCode();
    } catch {
      setBusy(false);
      setError('Não consegui abrir a janela do Google.');
    }
  }, [status, load]);

  const disconnect = useCallback(async () => {
    setBusy(true);
    try {
      await apiFetch('/api/gmail/disconnect', { method: 'POST' });
      await load();
    } finally {
      setBusy(false);
    }
  }, [load]);

  return { status, error, busy, connect, disconnect, reload: load };
}
