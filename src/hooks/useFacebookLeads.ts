import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../utils/apiClient';
import {
  FacebookLead,
  FacebookLeadMark,
  loadLeadMarks,
  saveLeadMarks,
} from '../utils/facebookLeads';

const POLL_MS = 2 * 60_000;

export interface FacebookLeadsState {
  configured: boolean | null;
  leads: FacebookLead[];
  pending: FacebookLead[];
  loading: boolean;
  error: string | null;
  lastFetchedAt: string | null;
  refresh: (force?: boolean) => Promise<void>;
  mark: (leadId: string, mark: FacebookLeadMark) => void;
  marks: Record<string, { mark: FacebookLeadMark; at: string }>;
}

/**
 * Busca os leads do formulário instantâneo do Facebook pelo servidor a cada
 * 2 minutos enquanto o app está aberto. "Pendentes" = ainda não abertos nem
 * dispensados neste aparelho.
 */
export function useFacebookLeads(enabled: boolean): FacebookLeadsState {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [leads, setLeads] = useState<FacebookLead[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null);
  const [marks, setMarks] = useState(() => loadLeadMarks());
  const inFlight = useRef(false);

  const refresh = useCallback(
    async (force = false) => {
      if (!enabled || inFlight.current) return;
      inFlight.current = true;
      setLoading(true);
      try {
        const resp = await apiFetch(`/api/facebook-leads${force ? '?refresh=1' : ''}`);
        const payload = (await resp.json().catch(() => ({}))) as {
          configured?: boolean;
          leads?: FacebookLead[];
          error?: string;
          fetchedAt?: string;
        };
        if (!resp.ok) {
          // 404 = servidor antigo, sem esta função: fica quieto.
          if (resp.status === 404) {
            setConfigured(false);
            return;
          }
          throw new Error(payload.error || 'Não foi possível ler os leads do Facebook agora.');
        }
        setConfigured(payload.configured !== false);
        setLeads(Array.isArray(payload.leads) ? payload.leads : []);
        setLastFetchedAt(payload.fetchedAt || new Date().toISOString());
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao ler os leads do Facebook.');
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
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, refresh]);

  const mark = useCallback((leadId: string, value: FacebookLeadMark) => {
    setMarks((prev) => {
      const next = { ...prev, [leadId]: { mark: value, at: new Date().toISOString() } };
      saveLeadMarks(next);
      return next;
    });
  }, []);

  const pending = useMemo(() => leads.filter((l) => !marks[l.id]), [leads, marks]);

  return { configured, leads, pending, loading, error, lastFetchedAt, refresh, mark, marks };
}
