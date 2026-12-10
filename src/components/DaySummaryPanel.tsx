import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw, X } from 'lucide-react';
import { apiFetch } from '../utils/apiClient';

interface DaySummary {
  day: string;
  arrived: number;
  answeredWithin3Min: number;
  medianSecondsToFirstReply: number | null;
  stillUnanswered: number;
}

export function formatMedian(seconds: number | null): string {
  if (seconds === null) return '—';
  if (seconds < 60) return `${seconds} s`;
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  if (min >= 60) {
    const h = Math.floor(min / 60);
    return `${h} h ${min % 60} min`;
  }
  return sec ? `${min} min ${sec} s` : `${min} min`;
}

/** Resumo do dia: SÓ números (nenhum nome, telefone ou e-mail). Lead de teste não conta. */
export const DaySummaryPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [data, setData] = useState<DaySummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await apiFetch('/api/lead-responses/summary');
      const json = (await resp.json().catch(() => ({}))) as DaySummary & { error?: string };
      if (!resp.ok) throw new Error(json.error || 'Não consegui montar o resumo agora.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui montar o resumo agora.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const items: Array<{ label: string; value: string; tone: string }> = data
    ? [
        { label: 'Leads que chegaram', value: String(data.arrived), tone: 'text-slate-900' },
        { label: 'Respondidos em até 3 minutos', value: String(data.answeredWithin3Min), tone: 'text-emerald-700' },
        {
          label: 'Tempo mediano até a 1ª resposta',
          value: formatMedian(data.medianSecondsToFirstReply),
          tone: 'text-[#0B6273]',
        },
        { label: 'Ainda sem resposta', value: String(data.stillUnanswered), tone: data.stillUnanswered ? 'text-red-700' : 'text-slate-900' },
      ]
    : [];

  return (
    <section aria-label="Resumo do dia" className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">
          Resumo do dia
          {data?.day && (
            <span className="ml-2 text-xs font-normal text-slate-500">
              {data.day.split('-').reverse().join('/')} (horário de CT)
            </span>
          )}
        </p>
        <span className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            aria-label="Atualizar resumo"
            className="p-1.5 rounded-md text-[#0B6273] hover:bg-white disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar resumo"
            className="p-1.5 rounded-md text-slate-500 hover:bg-white"
          >
            <X className="w-4 h-4" />
          </button>
        </span>
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
      {data && (
        <div className="grid grid-cols-2 gap-2">
          {items.map((it) => (
            <div key={it.label} className="rounded-lg bg-white border border-slate-200 px-3 py-3">
              <p className={`text-2xl font-bold ${it.tone}`}>{it.value}</p>
              <p className="text-xs text-slate-600 leading-snug">{it.label}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
