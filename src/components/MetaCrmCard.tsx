import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { LeadQuoteRecord } from '../types/pricing';
import {
  countFacebookFunnel,
  fetchMetaCrmStatus,
  getMetaLeadIdFromRecord,
  MetaCrmMode,
  MetaCrmStatus,
  saveMetaCrmSettings,
  sendMetaCrmTest,
  syncMetaCrmForRecord,
} from '../utils/metaCrm';
import { OWNER_ONLY_NOTE } from '../utils/workspace';

interface MetaCrmCardProps {
  records: LeadQuoteRecord[];
  /** Equipe (staff): só vê; modo e teste são rotas da dona. */
  readOnly?: boolean;
}

const MODE_LABELS: Record<MetaCrmMode, string> = {
  off: 'Desligado',
  test: 'Teste',
  live: 'Ligado',
};

const BACKFILL_DAYS = 28;

/**
 * Cartão "Resultados para a Meta": contagem simples dos leads do Facebook e o
 * botão que liga o envio de Fechou / Perdeu para a Meta aprender.
 */
export const MetaCrmCard: React.FC<MetaCrmCardProps> = ({ records, readOnly = false }) => {
  const counts = useMemo(() => countFacebookFunnel(records), [records]);
  const [status, setStatus] = useState<MetaCrmStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [testCodeDraft, setTestCodeDraft] = useState('');
  const [confirmLive, setConfirmLive] = useState(false);
  const backfilledRef = useRef(false);

  useEffect(() => {
    let alive = true;
    fetchMetaCrmStatus()
      .then((st) => {
        if (!alive) return;
        setStatus(st);
        setTestCodeDraft(st.testCode || '');
      })
      .catch((err) => alive && setLoadError(err instanceof Error ? err.message : 'Erro ao ler o status.'));
    return () => {
      alive = false;
    };
  }, []);

  // Ligado: manda as etapas dos leads do Facebook dos últimos 28 dias que
  // ainda não foram (a Meta só usa o que acontece até 28 dias após o lead).
  useEffect(() => {
    if (status?.mode !== 'live' || backfilledRef.current) return;
    backfilledRef.current = true;
    const cutoff = Date.now() - BACKFILL_DAYS * 24 * 60 * 60 * 1000;
    const recent = records.filter(
      (r) => getMetaLeadIdFromRecord(r) && new Date(r.createdAt).getTime() >= cutoff
    );
    void (async () => {
      for (const rec of recent) {
        await syncMetaCrmForRecord(rec);
      }
    })();
  }, [status?.mode, records]);

  const applyMode = async (mode: MetaCrmMode) => {
    setBusy(true);
    setNotice(null);
    try {
      const next = await saveMetaCrmSettings({ mode, testCode: testCodeDraft.trim() });
      setStatus(next);
      setConfirmLive(false);
      setNotice(`Envio para a Meta: ${MODE_LABELS[next.mode]}.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Não foi possível salvar.');
    } finally {
      setBusy(false);
    }
  };

  const runTest = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const saved = await saveMetaCrmSettings({ testCode: testCodeDraft.trim() });
      setStatus(saved);
      const message = await sendMetaCrmTest();
      setNotice(`${message} Confira em Gerenciador de Eventos > Eventos de teste.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'O teste falhou.');
    } finally {
      setBusy(false);
    }
  };

  const mode = status?.mode || 'off';
  const locked = busy || !status || readOnly;
  const modeColor =
    mode === 'live' ? 'bg-emerald-600 text-white' : mode === 'test' ? 'bg-amber-500 text-white' : 'bg-slate-200 text-slate-700';

  return (
    <section
      id="metaCrmCard"
      className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden"
    >
      <div className="px-5 py-4 sm:px-6 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Resultados para a Meta</h2>
          <p className="text-sm text-slate-600">
            Leads do formulário do Facebook. Marque Fechou ou Perdeu no histórico abaixo.
          </p>
        </div>
        <span className={`px-3 py-1 rounded-full text-sm font-semibold ${modeColor}`}>
          Envio: {MODE_LABELS[mode]}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-slate-100">
        <div className="p-4 sm:px-6">
          <span className="block text-sm text-slate-500">Leads</span>
          <span className="text-3xl font-bold tabular-nums text-[#0B6273]">{counts.leads}</span>
        </div>
        <div className="p-4 sm:px-6">
          <span className="block text-sm text-slate-500">Fechados</span>
          <span className="text-3xl font-bold tabular-nums text-emerald-700">{counts.closed}</span>
        </div>
        <div className="p-4 sm:px-6">
          <span className="block text-sm text-slate-500">Perdidos</span>
          <span className="text-3xl font-bold tabular-nums text-rose-700">{counts.lost}</span>
        </div>
        <div className="p-4 sm:px-6">
          <span className="block text-sm text-slate-500">Taxa de fechamento</span>
          <span className="text-3xl font-bold tabular-nums text-slate-900">{counts.ratePercent}%</span>
        </div>
      </div>

      <div className="px-5 py-4 sm:px-6 border-t border-slate-100 space-y-3">
        <p className="text-sm text-slate-600">
          Em aberto: <strong>{counts.open}</strong>
          {counts.revenue > 0 && (
            <>
              {' '}· Valor fechado: <strong>${counts.revenue.toLocaleString('en-US')}</strong>
            </>
          )}
        </p>

        {loadError && <p className="text-sm text-rose-700">{loadError}</p>}
        {status && !status.configured && <p className="text-sm text-slate-600">A Meta ainda não está conectada.</p>}
        {readOnly && <p className="text-xs text-slate-500">{OWNER_ONLY_NOTE}</p>}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={locked}
            onClick={() => void applyMode('off')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold border ${mode === 'off' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-800 border-slate-300'}`}
          >
            Desligado
          </button>
          <button
            type="button"
            disabled={locked}
            onClick={() => void applyMode('test')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold border ${mode === 'test' ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-slate-800 border-slate-300'}`}
          >
            Teste
          </button>
          {confirmLive ? (
            <button
              type="button"
              disabled={locked}
              onClick={() => void applyMode('live')}
              className="px-4 py-2 rounded-xl text-sm font-semibold border bg-emerald-600 text-white border-emerald-600"
            >
              Confirmar: ligar de verdade
            </button>
          ) : (
            <button
              type="button"
              disabled={locked || mode === 'live'}
              onClick={() => setConfirmLive(true)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold border ${mode === 'live' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-800 border-slate-300'}`}
            >
              Ligado
            </button>
          )}
        </div>

        {mode !== 'live' && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={testCodeDraft}
              disabled={readOnly}
              onChange={(e) => setTestCodeDraft(e.target.value)}
              placeholder="Código de teste (ex.: TEST12345)"
              className="flex-1 min-w-[180px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <button
              type="button"
              disabled={locked || !testCodeDraft.trim()}
              onClick={() => void runTest()}
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-[#0B6273] text-white disabled:opacity-50"
            >
              Mandar evento de teste
            </button>
          </div>
        )}

        {notice && <p className="text-sm font-medium text-slate-800">{notice}</p>}
        {status?.lastError && <p className="text-sm text-rose-700">Último erro: {status.lastError}</p>}
        {status && status.sentCount > 0 && (
          <p className="text-xs text-slate-500">
            Etapas enviadas à Meta: {status.sentCount}
            {status.lastSentAt ? ` · última em ${new Date(status.lastSentAt).toLocaleString('pt-BR')}` : ''}
          </p>
        )}
        <p className="text-xs text-slate-500">
          Vai só o número do lead da Meta e a etapa (recebido, orçamento, respondeu, agendado, fechou com valor,
          perdeu). Nome, telefone e e-mail não vão. Leads do site, ligação e SMS ficam só aqui.
        </p>
      </div>
    </section>
  );
};
