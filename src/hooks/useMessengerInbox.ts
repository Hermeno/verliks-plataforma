import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../utils/apiClient';
import { wsKey } from '../utils/workspace';

export interface MessengerAttachment {
  kind: 'image' | 'file';
  url: string;
  name: string;
}

export interface MessengerMessage {
  id: string;
  at: string;
  direction: 'in' | 'out';
  text: string;
  attachments: MessengerAttachment[];
  /** Resposta automática da Página (sem texto): não conta como resposta nossa. */
  auto?: boolean;
}

export interface MessengerThread {
  id: string;
  psid: string;
  name: string;
  lastAt: string;
  lastDirection: 'in' | 'out';
  lastInboundAt: string | null;
  replyUntil: string | null;
  canReply: boolean;
  messages: MessengerMessage[];
}

export interface MessengerInboxState {
  configured: boolean | null;
  claudeConfigured: boolean;
  pageName: string;
  threads: MessengerThread[];
  loading: boolean;
  error: string | null;
  lastFetchedAt: string | null;
  totalUnread: number;
  readMap: Record<string, string>;
  refresh: (force?: boolean) => Promise<void>;
  markRead: (psid: string) => void;
  addLocalOutbound: (psid: string, message: MessengerMessage) => void;
}

const READ_KEY = 'dcp_messenger_read_v1';
const POLL_ACTIVE_MS = 20_000;
const POLL_BACKGROUND_MS = 120_000;

function loadReadMap(): Record<string, string> | null {
  try {
    const raw = localStorage.getItem(wsKey(READ_KEY));
    return raw ? (JSON.parse(raw) as Record<string, string>) : null;
  } catch {
    return null;
  }
}

function saveReadMap(map: Record<string, string>) {
  try {
    localStorage.setItem(wsKey(READ_KEY), JSON.stringify(map));
  } catch {
    // sem espaço: segue sem guardar
  }
}

/** Mensagens da cliente que chegaram depois da última vez que a conversa foi aberta. */
export function messengerUnread(thread: MessengerThread, readMap: Record<string, string>): number {
  const known = readMap[thread.psid];
  // Conversa que este aparelho nunca viu: só conta como não lida se a cliente
  // escreveu por último e ainda dá para responder (24 h). Assim as conversas
  // antigas de outras pastas da Meta não enchem o selo.
  if (!known && (thread.lastDirection !== 'in' || !thread.canReply)) return 0;
  const readAt = known || '';
  return thread.messages.filter((m) => m.direction === 'in' && m.at > readAt).length;
}

/**
 * Lê o Messenger da Página pelo servidor. A cada 20 s com a tela aberta e a
 * cada 2 min em segundo plano (só para o contador). Sem webhook.
 */
export function useMessengerInbox(enabled: boolean, screenOpen: boolean): MessengerInboxState {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [claudeConfigured, setClaudeConfigured] = useState(false);
  const [pageName, setPageName] = useState('');
  const [threads, setThreads] = useState<MessengerThread[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null);
  const [readMap, setReadMap] = useState<Record<string, string>>(() => loadReadMap() || {});
  const inFlight = useRef(false);
  // Primeiro uso neste aparelho: conversas antigas não contam como "não lidas".
  const firstUse = useRef(loadReadMap() === null);

  const refresh = useCallback(
    async (force = false) => {
      if (!enabled || inFlight.current) return;
      inFlight.current = true;
      setLoading(true);
      try {
        const resp = await apiFetch(`/api/messenger/threads${force ? '?refresh=1' : ''}`);
        const payload = (await resp.json().catch(() => ({}))) as {
          configured?: boolean;
          claudeConfigured?: boolean;
          pageName?: string;
          threads?: MessengerThread[];
          error?: string;
          code?: string;
          fetchedAt?: string;
        };
        // Não liberado para esta empresa: para de consultar (a tela mostra o motivo).
        if (payload.code === 'not_available') setConfigured(false);
        if (!resp.ok) throw new Error(payload.error || 'Não foi possível ler o Messenger agora.');
        setConfigured(payload.configured !== false);
        setClaudeConfigured(payload.claudeConfigured === true);
        setPageName(payload.pageName || '');
        const loaded = Array.isArray(payload.threads) ? payload.threads : [];
        if (firstUse.current && payload.configured !== false) {
          firstUse.current = false;
          const initial = Object.fromEntries(loaded.map((t) => [t.psid, t.lastAt]));
          saveReadMap(initial);
          setReadMap(initial);
        }
        setThreads(loaded);
        setLastFetchedAt(payload.fetchedAt || new Date().toISOString());
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao ler o Messenger.');
      } finally {
        inFlight.current = false;
        setLoading(false);
      }
    },
    [enabled]
  );

  useEffect(() => {
    if (!enabled) return;
    void refresh();
  }, [enabled, refresh]);

  useEffect(() => {
    if (!enabled || configured === false) return;
    const interval = window.setInterval(
      () => {
        if (document.visibilityState === 'visible') void refresh();
      },
      screenOpen ? POLL_ACTIVE_MS : POLL_BACKGROUND_MS
    );
    if (screenOpen) void refresh();
    return () => window.clearInterval(interval);
  }, [enabled, configured, screenOpen, refresh]);

  const markRead = useCallback((psid: string) => {
    setReadMap((prev) => {
      const next = { ...prev, [psid]: new Date().toISOString() };
      saveReadMap(next);
      return next;
    });
  }, []);

  const addLocalOutbound = useCallback((psid: string, message: MessengerMessage) => {
    setThreads((prev) =>
      prev.map((t) =>
        t.psid === psid && !t.messages.some((m) => m.id === message.id)
          ? { ...t, messages: [...t.messages, message], lastAt: message.at, lastDirection: 'out' }
          : t
      )
    );
  }, []);

  const totalUnread = useMemo(
    () => threads.reduce((sum, t) => sum + messengerUnread(t, readMap), 0),
    [threads, readMap]
  );

  return {
    configured,
    claudeConfigured,
    pageName,
    threads,
    loading,
    error,
    lastFetchedAt,
    totalUnread,
    readMap,
    refresh,
    markRead,
    addLocalOutbound,
  };
}
