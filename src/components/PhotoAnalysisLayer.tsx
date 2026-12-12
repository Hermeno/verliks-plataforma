import React from 'react';
import { AlertTriangle, Loader2, ScanSearch, Sparkles } from 'lucide-react';
import { CONDITION_LABELS } from '../data/defaultPricing';
import { AiPhotoAnalysis, HouseCondition, UploadedPhoto } from '../types/pricing';

interface PhotoAnalysisLayerProps {
  photos: UploadedPhoto[];
  analysis: AiPhotoAnalysis | null;
  isAnalyzing: boolean;
  error: string | null;
  isVisitaAvulsa: boolean;
  onAnalyze: () => void;
  onApplyEstado: (estado: HouseCondition) => void;
  /** Dentro do cartão "Lead avulso": sem borda própria. */
  embedded?: boolean;
}

export const PhotoAnalysisLayer: React.FC<PhotoAnalysisLayerProps> = ({
  photos,
  analysis,
  isAnalyzing,
  error,
  isVisitaAvulsa,
  onAnalyze,
  onApplyEstado,
  embedded = false,
}) => {
  const isLowConfidence = analysis !== null && analysis.confianca < 60;

  return (
    <section
      className={
        embedded
          ? 'space-y-4 border-t border-slate-100 pt-5'
          : 'bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2
            className={`flex items-center gap-2 font-semibold ${
              embedded ? 'text-sm text-slate-800' : 'text-base text-slate-900'
            }`}
          >
            <ScanSearch
              className="w-[18px] h-[18px] text-slate-400 shrink-0"
              aria-hidden="true"
            />
            Fotos da casa (IA)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Avalia estado do imóvel, justificativa e alertas. A IA nunca define
            preços.
          </p>
        </div>

        <button
          type="button"
          onClick={onAnalyze}
          disabled={photos.length === 0 || isAnalyzing}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Analisando fotos...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>Analisar fotos com IA</span>
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 text-xs font-medium text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {!analysis && !isAnalyzing && !error && (
        <p className="text-xs text-slate-500">
          {photos.length === 0
            ? 'Anexe pelo menos uma foto acima para habilitar a avaliação visual.'
            : `${photos.length} foto(s) anexada(s). Clique em "Analisar fotos com IA" para receber a avaliação técnica.`}
        </p>
      )}

      {analysis && (
        <div className="space-y-4">
          {isLowConfidence && (
            <div className="flex items-center gap-2 text-xs font-medium text-amber-700">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Fotos insuficientes, confirme com a cliente.</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <span className="block text-xs text-slate-500 mb-1">
                Estado identificado
              </span>
              <span className="text-sm font-semibold text-slate-900">
                {CONDITION_LABELS[analysis.estado]}
              </span>
            </div>

            <div>
              <span className="block text-xs text-slate-500 mb-1">
                Confiança da análise
              </span>
              <span
                className={`text-sm font-semibold font-mono tabular-nums ${
                  isLowConfidence ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {analysis.confianca}%
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="block text-xs text-slate-500 mb-0.5">
                  Ação manual
                </span>
                <span className="text-xs text-slate-600">
                  {isVisitaAvulsa ? 'Não aplicável' : 'Aplicar estado'}
                </span>
              </div>
              {!isVisitaAvulsa && (
                <button
                  type="button"
                  onClick={() => onApplyEstado(analysis.estado)}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Aplicar
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <h3 className="text-xs font-semibold text-slate-700">
              Justificativa
            </h3>
            <p className="text-sm text-slate-700 leading-relaxed">
              {analysis.justificativa}
            </p>
          </div>

          {analysis.alertas.length > 0 && (
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold text-slate-700">
                Alertas operacionais
              </h3>
              <ul className="space-y-1">
                {analysis.alertas.map((alerta, index) => (
                  <li
                    key={`${alerta}-${index}`}
                    className="flex items-start gap-2 text-xs text-amber-700"
                  >
                    <span className="font-bold">·</span>
                    <span>{alerta}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
