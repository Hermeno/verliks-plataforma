import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../utils/apiClient';
import {
  hasReadMap,
  loadReadMap,
  saveReadMap,
  SmsMessage,
  SmsStatus,
  SmsThread,
  unreadCount,
} from '../utils/smsInbox';

const POLL_ACTIVE_MS = 15_000;
const POLL_BACKGROUND_MS = 60_000;

export interface SmsInboxState {
  status: SmsStatus | null;
  threads: SmsThread[];
  loading: boolean;
  error: string | null;
  lastFetchedAt: string | null;
  totalUnread: number;
  readMap: Record<string, string>;
  refresh: (force?: boolean) => Promise<void>;
  markRead: (phone: string) => void;
  addLocalOutbound: (phone: string, message: SmsMessage) => void;
}

/**
 * Lê as conversas do Twilio pelo servidor. Atualiza a cada 15 s com a tela
 * aberta e a cada 1 min em segundo plano (só para o contador de não lidas).
 */
export function useSmsInbox(enabled: boolean, screenOpen: boolean): SmsInboxState {
  const [status, setStatus] = useState<SmsStatus | null>(null);
  const [threads, setThreads] = useState<SmsThread[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null);
  const [readMap, setReadMap] = useState<Record<string, string>>(() => loadReadMap());
  const inFlight = useRef(false);
  // Primeiro uso neste aparelho: o histórico antigo não conta como "não lido".
  const firstUse = useRef(!hasReadMap());

  const loadStatus = useCallback(async () => {
    try {
      const resp = await apiFetch('/api/sms/status');
      const payload = (await resp.json().catch(() => ({}))) as SmsStatus & { error?: string };
      if (!resp.ok) throw new Error(payload.error || 'Não foi possível ler o SMS agora.');
      setStatus(payload);
      return payload;
    } catch (err) {
      // Sem status a tela mostraria "Carregando" para sempre: o erro vai para a tela.
      setError(err instanceof Error ? err.message : 'Não foi possível ler o SMS agora.');
      return null;
    }
  }, []);

  const refresh = useCallback(
    async (force = false) => {
      if (!enabled || inFlight.current) return;
      inFlight.current = true;
      setLoading(true);
      try {
        const resp = await apiFetch(`/api/sms/threads${force ? '?refresh=1' : ''}`);
        const payload = (await resp.json().catch(() => ({}))) as {
          configured?: boolean;
          threads?: SmsThread[];
          error?: string;
          fetchedAt?: string;
        };
        if (!resp.ok) {
          throw new Error(payload.error || 'Não foi possível ler as conversas agora.');
        }
        const loaded = Array.isArray(payload.threads) ? payload.threads : [];
        if (firstUse.current) {
          firstUse.current = false;
          const initial = Object.fromEntries(loaded.map((t) => [t.phone, t.lastAt]));
          saveReadMap(initial);
          setReadMap(initial);
        }
        setThreads(loaded);
        setLastFetchedAt(payload.fetchedAt || new Date().toISOString());
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao ler as conversas.');
      } finally {
        inFlight.current = false;
        setLoading(false);
      }
    },
    [enabled]
  );

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      const st = await loadStatus();
      if (!cancelled && st?.twilioConfigured) await refresh();
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, loadStatus, refresh]);

  useEffect(() => {
    if (!enabled || !status?.twilioConfigured) return;
    const interval = window.setInterval(
      () => {
        if (document.visibilityState === 'visible') void refresh();
      },
      screenOpen ? POLL_ACTIVE_MS : POLL_BACKGROUND_MS
    );
    if (screenOpen) void refresh();
    return () => window.clearInterval(interval);
  }, [enabled, status?.twilioConfigured, screenOpen, refresh]);

  const markRead = useCallback((phone: string) => {
    setReadMap((prev) => {
      const next = { ...prev, [phone]: new Date().toISOString() };
      saveReadMap(next);
      return next;
    });
  }, []);

  const addLocalOutbound = useCallback((phone: string, message: SmsMessage) => {
    setThreads((prev) => {
      const idx = prev.findIndex((t) => t.phone === phone);
      if (idx === -1) {
        return [
          { phone, messages: [message], lastAt: message.at, lastDirection: 'out', optedOut: false },
          ...prev,
        ];
      }
      const t = prev[idx];
      if (t.messages.some((m) => m.sid === message.sid)) return prev;
      const updated: SmsThread = {
        ...t,
        messages: [...t.messages, message],
        lastAt: message.at,
        lastDirection: 'out',
      };
      return [updated, ...prev.filter((_, i) => i !== idx)];
    });
  }, []);

  const totalUnread = useMemo(
    () => threads.reduce((sum, t) => sum + unreadCount(t, readMap), 0),
    [threads, readMap]
  );

  return {
    status,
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
