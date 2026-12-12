import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../utils/apiClient';
import { announceNoReply } from '../utils/newLeadAlert';
import { wsKey } from '../utils/workspace';

const TICK_MS = 60_000;
const SEEN_KEY = 'dcp_no_reply_seen_v1';

function loadSeen(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(wsKey(SEEN_KEY)) || '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function saveSeen(seen: Set<string>) {
  try {
    localStorage.setItem(wsKey(SEEN_KEY), JSON.stringify([...seen].slice(-100)));
  } catch {
    // sem espaço: segue
  }
}

export interface LeadResponsesState {
  /** id do lead -> data/hora da PRIMEIRA resposta (ISO). */
  responded: Record<string, string>;
  /** Leads sem "Respondido" 3 minutos depois do aviso. */
  noReply: string[];
  /** Ids que estão gravando agora. */
  saving: Record<string, boolean>;
  error: string | null;
  markResponded: (lead: { id: string; createdAt: string }, test?: boolean) => Promise<void>;
  registerTestLead: (lead: { id: string; createdAt: string }) => Promise<string | null>;
  forgetTestLead: (leadId: string) => void;
}

/**
 * "Respondido" + 2º aviso de 3 minutos. Com o app aberto, pede ao servidor uma
 * rodada a cada 1 minuto (o servidor manda o SMS para a Dany) e toca um aviso
 * na tela quando um lead fica 3 minutos sem "Respondido".
 */
export function useLeadResponses(enabled: boolean): LeadResponsesState {
  const [responded, setResponded] = useState<Record<string, string>>({});
  const [noReply, setNoReply] = useState<string[]>([]);
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const seen = useRef<Set<string>>(loadSeen());

  const tick = useCallback(async () => {
    if (!enabled || inFlight.current) return;
    inFlight.current = true;
    try {
      const resp = await apiFetch('/api/lead-responses/tick', { method: 'POST' });
      if (resp.status === 404) return; // servidor antigo
      const data = (await resp.json().catch(() => ({}))) as {
        responded?: Record<string, string>;
        noReply?: string[];
      };
      if (!resp.ok) return;
      const nextResponded = data.responded && typeof data.responded === 'object' ? data.responded : {};
      setResponded((prev) => ({ ...prev, ...nextResponded }));
      const list = Array.isArray(data.noReply) ? data.noReply.filter((id) => !nextResponded[id]) : [];
      setNoReply(list);
      const fresh = list.filter((id) => !seen.current.has(id));
      if (fresh.length > 0) {
        fresh.forEach((id) => seen.current.add(id));
        saveSeen(seen.current);
        announceNoReply(fresh.length);
      }
    } catch {
      // sem internet: tenta de novo no próximo minuto
    } finally {
      inFlight.current = false;
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    void tick();
    const timer = window.setInterval(() => void tick(), TICK_MS);
    return () => window.clearInterval(timer);
  }, [enabled, tick]);

  const markResponded = useCallback(async (lead: { id: string; createdAt: string }, test = false) => {
    setSaving((s) => ({ ...s, [lead.id]: true }));
    setError(null);
    try {
      const resp = await apiFetch('/api/lead-responses/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadId: lead.id, createdAt: lead.createdAt, test }),
      });
      const data = (await resp.json().catch(() => ({}))) as { respondedAt?: string; error?: string };
      if (!resp.ok || !data.respondedAt) throw new Error(data.error || 'Não consegui gravar agora. Tente de novo.');
      const at = data.respondedAt;
      setResponded((prev) => ({ ...prev, [lead.id]: prev[lead.id] || at }));
      setNoReply((list) => list.filter((id) => id !== lead.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui gravar agora.');
    } finally {
      setSaving((s) => {
        const next = { ...s };
        delete next[lead.id];
        return next;
      });
    }
  }, []);

  const registerTestLead = useCallback(async (lead: { id: string; createdAt: string }) => {
    try {
      const resp = await apiFetch('/api/lead-responses/test-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadId: lead.id, createdAt: lead.createdAt }),
      });
      const data = (await resp.json().catch(() => ({}))) as { smsSent?: number; skipped?: string };
      if (!resp.ok) return null;
      if (data.smsSent && data.smsSent > 0) return 'Aviso de teste enviado por SMS para a Dany. Em 3 minutos sem "Respondido" chega o 2º aviso.';
      return data.skipped ? `Sem SMS de teste agora (${data.skipped}). O aviso na tela continua valendo.` : null;
    } catch {
      return null;
    }
  }, []);

  const forgetTestLead = useCallback((leadId: string) => {
    void apiFetch('/api/lead-responses/test-lead/remove', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ leadId }),
    }).catch(() => undefined);
    setNoReply((list) => list.filter((id) => id !== leadId));
  }, []);

  return { responded, noReply, saving, error, markResponded, registerTestLead, forgetTestLead };
}
