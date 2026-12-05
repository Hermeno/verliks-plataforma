import React, { useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  Check,
  Copy,
  MessageCircle,
  MessagesSquare,
  Smartphone,
  Users,
  Zap,
} from 'lucide-react';
import {
  CityFixedDayRule,
  LeadInputState,
  LeadOrigin,
  PriceCalculationResult,
} from '../types/pricing';
import { LEAD_ORIGIN_OPTIONS } from '../data/defaultPricing';
import { computeDeepCleanRangeMax } from '../utils/pricingEngine';
import {
  buildSmsLink,
  buildWhatsAppLink,
  copyTextToClipboard,
  useQuoteMessage,
} from '../hooks/useQuoteMessage';

interface QuickQuoteCardProps {
  input: LeadInputState;
  calc: PriceCalculationResult;
  finalPrimaryPrice: number;
  finalRecurringPrice: number | null;
  deepCleanRangeMarginPercent: number;
  servedCities: string[];
  cityFixedDays: CityFixedDayRule[];
  onChangeInput: (updater: (prev: LeadInputState) => LeadInputState) => void;
  onSaveToHistory: () => void;
  justSaved: boolean;
  saveError?: string | null;
  teamWhatsAppNumbers: string[];
  /**
   * Abre a aba Conversas SMS com o orçamento pronto para esta cliente. A
   * mensagem sai pelo número da empresa (Twilio), então a resposta dela
   * aparece no chat. Nada é enviado sem os cliques Enviar SMS + Confirmar.
   */
  onSendViaChat?: (text: string) => void;
  /** null = pode usar; texto = motivo para o botão ficar desligado. */
  chatBlockedReason?: string | null;
}

const inputClass =
  'w-full h-11 px-3 rounded-lg border border-red-300 bg-white text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B6273]/25 focus:border-[#0B6273]';

export const QuickQuoteCard: React.FC<QuickQuoteCardProps> = ({
  input,
  calc,
  finalPrimaryPrice,
  finalRecurringPrice,
  deepCleanRangeMarginPercent,
  servedCities,
  cityFixedDays,
  onChangeInput,
  onSaveToHistory,
  justSaved,
  saveError,
  teamWhatsAppNumbers,
  onSendViaChat,
  chatBlockedReason = null,
}) => {
  const [copied, setCopied] = useState(false);
  const [teamIndex, setTeamIndex] = useState(0);

  const {
    english,
    allViolations,
    missingName,
    missingOrigin,
    missingCity,
    copyBlocked,
  } = useQuoteMessage({
    input,
    calc,
    finalPrimaryPrice,
    finalRecurringPrice,
    deepCleanRangeMarginPercent,
    servedCities,
    cityFixedDays,
  });

  const isDeepClean = input.serviceType === 'deep_clean';
  const deepCleanMax = isDeepClean
    ? Math.max(
        finalPrimaryPrice,
        computeDeepCleanRangeMax(finalPrimaryPrice, deepCleanRangeMarginPercent)
      )
    : null;

  const hasPhone = input.phone.replace(/\D/g, '').length > 0;
  const whatsappHref = buildWhatsAppLink(input.phone, english);
  const smsHref = buildSmsLink(input.phone, english);
  const selectedTeamNumber =
    teamWhatsAppNumbers[Math.min(teamIndex, teamWhatsAppNumbers.length - 1)] ??
    '';
  const teamHref = selectedTeamNumber
    ? buildWhatsAppLink(selectedTeamNumber, english)
    : '';

  const handleCopy = async () => {
    if (copyBlocked) return;
    await copyTextToClipboard(english);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };

  const blockedLinkProps = (href: string) =>
    copyBlocked
      ? {
          'aria-disabled': true,
          onClick: (e: React.MouseEvent) => e.preventDefault(),
          className:
            'pointer-events-none bg-slate-300 text-slate-500 cursor-not-allowed',
        }
      : {
          href,
          target: href.startsWith('http') ? '_blank' : undefined,
          rel: 'noopener noreferrer',
          className: '',
        };

  const wa = blockedLinkProps(whatsappHref);
  const sms = blockedLinkProps(smsHref);

  return (
    <section className="bg-white border-2 border-[#0B6273] rounded-xl p-4 sm:p-6 space-y-4">
      <div className="flex items-center gap-2">
        <Zap className="w-4 h-4 text-[#0B6273]" />
        <span className="text-xs font-medium text-[#0B6273]">
          Orçamento em 30 segundos
        </span>
      </div>

      {/* Preço */}
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <p className="text-xs text-slate-500">
            {isDeepClean ? 'Faixa de preço' : calc.primaryLabel}
          </p>
          <p className="text-4xl sm:text-5xl font-bold text-slate-900 tabular-nums leading-tight">
            {isDeepClean
              ? `$${finalPrimaryPrice} a $${deepCleanMax}`
              : `$${finalPrimaryPrice}`}
          </p>
        </div>
        {finalRecurringPrice !== null && (
          <div>
            <p className="text-xs text-slate-500">
              {calc.recurringLabel ?? 'Manutenção'}
            </p>
            <p className="text-2xl sm:text-3xl font-semibold text-[#0B6273] tabular-nums leading-tight">
              ${finalRecurringPrice}
              <span className="text-sm font-normal text-slate-500">
                {' '}
                por visita
              </span>
            </p>
          </div>
        )}
      </div>

      {/* Campos que faltam para liberar o envio */}
      {(missingName || missingCity || missingOrigin) && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 space-y-2.5">
          <p className="flex items-center gap-2 text-xs font-semibold text-red-700">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Falta só isso para liberar o envio:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {missingName && (
              <input
                type="text"
                aria-label="Nome do cliente"
                placeholder="Nome do cliente"
                className={inputClass}
                onBlur={(e) => {
                  const value = e.target.value.trim();
                  if (value)
                    onChangeInput((prev) => ({ ...prev, clientName: value }));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                }}
              />
            )}
            {missingCity && (
              <input
                type="text"
                aria-label="Cidade"
                placeholder="Cidade"
                className={inputClass}
                onBlur={(e) => {
                  const value = e.target.value.trim();
                  if (value) onChangeInput((prev) => ({ ...prev, city: value }));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                }}
              />
            )}
            {missingOrigin && (
              <select
                aria-label="Origem do lead"
                value=""
                className={inputClass}
                onChange={(e) =>
                  onChangeInput((prev) => ({
                    ...prev,
                    origin: e.target.value as LeadOrigin,
                  }))
                }
              >
                <option value="">Origem do lead...</option>
                {LEAD_ORIGIN_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      )}

      {allViolations.length > 0 && (
        <div className="p-2.5 rounded-lg bg-red-50 border border-red-300 text-xs font-semibold text-red-700 space-y-1">
          {allViolations.map((v) => (
            <div key={v} className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{v}</span>
            </div>
          ))}
        </div>
      )}

      {/* Mensagem pronta */}
      <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60">
        <h3 className="text-xs font-semibold text-[#0B6273] mb-1.5">
          Mensagem pronta (Inglês)
        </h3>
        <pre className="whitespace-pre-wrap break-words font-sans text-sm text-slate-900 leading-relaxed">
          {english}
        </pre>
      </div>

      {/* Enviar pelo chat (número da empresa): a resposta da cliente cai na aba Conversas SMS */}
      {onSendViaChat && (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => onSendViaChat(english)}
            disabled={copyBlocked || Boolean(chatBlockedReason)}
            className="w-full inline-flex items-center justify-center gap-2 h-12 px-4 rounded-lg bg-[#0C232B] text-white text-sm font-semibold hover:bg-[#123844] disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors"
          >
            <MessagesSquare className="w-5 h-5" />
            <span>Enviar pelo chat (número da empresa)</span>
          </button>
          <p className="text-xs text-slate-500">
            {chatBlockedReason && !copyBlocked
              ? chatBlockedReason
              : 'Abre a conversa com o texto pronto. Você confere e clica em Enviar SMS. A resposta da cliente aparece em Conversas SMS.'}
          </p>
        </div>
      )}

      {/* Ações */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <a
          {...wa}
          className={`inline-flex items-center justify-center gap-2 h-12 px-4 rounded-lg text-sm font-semibold transition-colors ${
            wa.className || 'bg-[#25D366] text-white hover:bg-[#1EB656]'
          }`}
        >
          <MessageCircle className="w-5 h-5" />
          <span>Enviar no WhatsApp</span>
        </a>
        <a
          {...sms}
          className={`inline-flex items-center justify-center gap-2 h-12 px-4 rounded-lg text-sm font-semibold transition-colors ${
            sms.className || 'bg-[#0B6273] text-white hover:bg-[#084E5C]'
          }`}
        >
          <Smartphone className="w-5 h-5" />
          <span>Enviar por SMS</span>
        </a>
        <button
          type="button"
          onClick={handleCopy}
          disabled={copyBlocked}
          className="inline-flex items-center justify-center gap-2 h-12 px-4 rounded-lg border border-[#0B6273] text-[#0B6273] bg-white text-sm font-semibold hover:bg-[#EAF4F6] disabled:border-slate-300 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors"
        >
          {copied ? (
            <>
              <Check className="w-5 h-5" />
              <span>Copiado</span>
            </>
          ) : (
            <>
              <Copy className="w-5 h-5" />
              <span>Copiar mensagem</span>
            </>
          )}
        </button>
      </div>

      {/* Enviar para o WhatsApp da equipe (números vêm de Ajustes) */}
      {teamWhatsAppNumbers.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-2.5">
          {teamWhatsAppNumbers.length > 1 && (
            <select
              aria-label="Número da equipe"
              value={Math.min(teamIndex, teamWhatsAppNumbers.length - 1)}
              onChange={(e) => setTeamIndex(Number(e.target.value))}
              className="h-12 px-3 rounded-lg border border-slate-300 bg-white text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B6273]/25 focus:border-[#0B6273] sm:w-56"
            >
              {teamWhatsAppNumbers.map((num, idx) => (
                <option key={num} value={idx}>
                  {num}
                </option>
              ))}
            </select>
          )}
          <a
            href={teamHref}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:flex-1 inline-flex items-center justify-center gap-2 h-12 shrink-0 px-4 rounded-lg border-2 border-[#25D366] text-[#128C4A] bg-white text-sm font-semibold hover:bg-[#25D366]/10 transition-colors"
          >
            <Users className="w-5 h-5" />
            <span>
              Enviar para a equipe
              {teamWhatsAppNumbers.length === 1
                ? ` (${selectedTeamNumber})`
                : ''}
            </span>
          </a>
        </div>
      )}

      {saveError && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-300 flex items-center gap-2 text-xs font-semibold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          {hasPhone
            ? `Envia para ${input.phone.trim()}.`
            : 'Sem telefone no lead: o WhatsApp e o SMS vão pedir o contato.'}
        </span>
        <button
          type="button"
          onClick={onSaveToHistory}
          className="inline-flex items-center gap-1.5 font-medium text-[#0B6273] hover:underline py-1"
        >
          <BookmarkCheck className="w-4 h-4" />
          <span>{justSaved ? 'Salvo como Enviado' : 'Salvar no histórico'}</span>
        </button>
      </div>
    </section>
  );
};
