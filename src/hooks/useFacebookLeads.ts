import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../utils/apiClient';
import {
  FacebookLead,
  FacebookLeadMark,
  loadLeadMarks,
  saveLeadMarks,
} from '../utils/facebookLeads';
import { announceNewLeads, findNewlyArrived } from '../utils/newLeadAlert';
import { buildTestLead, isTestLead, loadTestLead, saveTestLead } from '../utils/testLead';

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
  /** Cria um lead de TESTE só neste aparelho (substitui o anterior). */
  createTestLead: () => FacebookLead;
  /** Apaga o lead de teste deste aparelho. */
  removeTestLead: () => void;
}

/**
 * Busca os leads do formulário instantâneo do Facebook pelo servidor a cada
 * 2 minutos enquanto o app está aberto (toca aviso quando chega lead novo). "Pendentes" = ainda não abertos nem
 * dispensados neste aparelho.
 */
export function useFacebookLeads(enabled: boolean): FacebookLeadsState {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [leads, setLeads] = useState<FacebookLead[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null);
  const [marks, setMarks] = useState(() => loadLeadMarks());
  // Lead de teste: só local, fora do aviso de lead novo e de qualquer envio.
  const [testLead, setTestLead] = useState(() => loadTestLead());
  const inFlight = useRef(false);
  const knownIds = useRef<Set<string> | null>(null);
  const marksRef = useRef(marks);
  marksRef.current = marks;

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
          siteError?: string | null;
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
        const nextLeads = Array.isArray(payload.leads) ? payload.leads : [];
        // Lead que acabou de chegar (e ainda não foi aberto aqui): toca aviso.
        const arrived = findNewlyArrived(nextLeads, knownIds.current, Date.now()).filter(
          (l) => !marksRef.current[l.id]
        );
        knownIds.current = new Set([...(knownIds.current || []), ...nextLeads.map((l) => l.id)]);
        announceNewLeads(arrived);
        setLeads(nextLeads);
        setLastFetchedAt(payload.fetchedAt || new Date().toISOString());
        // Um lado com problema (Facebook ou site) não esconde o outro.
        setError([payload.error, payload.siteError].filter(Boolean).join(' ') || null);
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
    // Continua olhando com o app em segundo plano (aba aberta), para a
    // notificação aparecer; o navegador pode espaçar as consultas.
    const timer = window.setInterval(() => {
      void refresh();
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

  const createTestLead = useCallback(() => {
    const lead = buildTestLead();
    saveTestLead(lead);
    setTestLead(lead);
    return lead;
  }, []);

  const removeTestLead = useCallback(() => {
    saveTestLead(null);
    setTestLead(null);
  }, []);

  const allLeads = useMemo(
    () => (testLead ? [testLead, ...leads.filter((l) => !isTestLead(l))] : leads),
    [leads, testLead]
  );
  const pending = useMemo(() => allLeads.filter((l) => !marks[l.id]), [allLeads, marks]);

  return {
    configured,
    leads: allLeads,
    pending,
    loading,
    error,
    lastFetchedAt,
    refresh,
    mark,
    marks,
    createTestLead,
    removeTestLead,
  };
}
