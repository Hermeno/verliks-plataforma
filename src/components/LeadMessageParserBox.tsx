import React from 'react';
import { AlertTriangle, CheckCircle2, ClipboardPaste, Eraser, Loader2, Sparkles } from 'lucide-react';

interface LeadMessageParserBoxProps {
  text: string;
  isParsing: boolean;
  error: string | null;
  parsedSummary: string | null;
  parseSourceBadge: string | null;
  onChangeText: (value: string) => void;
  onParse: () => void;
  onClear: () => void;
  /** Dentro do cartão "Lead avulso": sem borda própria, título menor. */
  embedded?: boolean;
  /** Origem atual do lead (para marcar o botão escolhido). */
  origin?: string;
  /** Botões rápidos de origem para lead avulso. */
  onPickOrigin?: (origin: AvulsoOrigin) => void;
}

export type AvulsoOrigin = 'Facebook' | 'Grupo do Facebook' | 'WhatsApp' | 'SMS' | 'Indicação';

// "Facebook" é o anúncio (formulário instantâneo); a mensagem diz "our Facebook ad".
// "Grupo do Facebook" só para quem pediu num grupo de verdade.
const AVULSO_ORIGINS: AvulsoOrigin[] = [
  'Facebook',
  'Grupo do Facebook',
  'WhatsApp',
  'SMS',
  'Indicação',
];

/** Nome do botão para a Dany: "Facebook" aparece como "Anúncio do Facebook". */
export function originLabelPt(origin: string): string {
  return origin === 'Facebook' ? 'Anúncio do Facebook' : origin;
}

export const LeadMessageParserBox: React.FC<LeadMessageParserBoxProps> = ({
  text,
  isParsing,
  error,
  parsedSummary,
  parseSourceBadge,
  onChangeText,
  onParse,
  onClear,
  embedded = false,
  origin,
  onPickOrigin,
}) => {
  const Wrapper = embedded ? 'div' : 'section';
  return (
    <Wrapper
      className={
        embedded
          ? 'space-y-4'
          : 'bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4'
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            className={
              embedded
                ? 'flex items-center gap-2 text-sm font-semibold text-slate-900'
                : 'flex items-center gap-2 text-base font-semibold text-slate-900'
            }
          >
            <ClipboardPaste className="w-[18px] h-[18px] text-slate-400 shrink-0" aria-hidden="true" />
            Colar mensagem do lead
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Cole um formulário do Facebook, WhatsApp ou SMS para preencher os
            campos automaticamente.
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500">
          {parseSourceBadge && !error && (
            <span>
              {parseSourceBadge}
            </span>
          )}
          {parseSourceBadge && !error && text.trim().length > 0 && (
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
          )}
          {text.trim().length > 0 && (
            <button
              type="button"
              onClick={onClear}
              disabled={isParsing}
              className="inline-flex items-center gap-1.5 h-9 font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Eraser className="w-4 h-4" aria-hidden="true" />
              <span>Limpar</span>
            </button>
          )}
        </div>
      </div>

      <textarea
        id="leadPasteMessage"
        rows={3}
        value={text}
        onChange={(e) => onChangeText(e.target.value)}
        placeholder="Cole aqui a mensagem recebida do lead..."
        className="w-full p-3.5 rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B6273]/20 focus:border-[#0B6273] resize-y transition-colors"
      />

      {onPickOrigin && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-700">
            De onde veio?
          </span>
          {AVULSO_ORIGINS.map((opt) => {
            const active = origin === opt;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => onPickOrigin(opt)}
                aria-pressed={active}
                className={`h-9 px-3 rounded-lg border text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#0B6273] border-[#0B6273] text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {originLabelPt(opt)}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <button
          type="button"
          onClick={onParse}
          disabled={!text.trim() || isParsing}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-[#0B6273] text-white text-sm font-medium hover:bg-[#084E5C] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
        >
          {isParsing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Preenchendo...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>Preencher automaticamente</span>
            </>
          )}
        </button>

        {parsedSummary && !error && (
          <div className="flex items-start gap-2 text-xs text-slate-600">
            <CheckCircle2 className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{parsedSummary}</span>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 text-xs font-medium text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
    </Wrapper>
  );
};
