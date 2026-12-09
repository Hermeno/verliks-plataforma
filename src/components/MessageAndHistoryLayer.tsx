import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  Check,
  Copy,
  MessageSquare,
  MessagesSquare,
  Users,
} from 'lucide-react';
import {
  CityFixedDayRule,
  LeadInputState,
  PriceCalculationResult,
} from '../types/pricing';
import {
  buildWhatsAppLink,
  copyTextToClipboard,
  useQuoteMessage,
} from '../hooks/useQuoteMessage';
import { formatOfficialCityName } from '../utils/cityFormatter';
import {
  WEEKDAY_CHOICES,
  normalizeWeekdayName,
  resolveDateOptionsForCity,
} from '../utils/dateOptions';
import { checkNameMismatch } from '../utils/negotiationEngine';
import { CalendarAvailabilityResult } from '../utils/googleCalendarApi';
import { VISITA_AVULSA_LABELS } from '../data/defaultPricing';
import {
  normalizeSmsForCompare,
  SMS_DELIVERY_LABELS,
  smsDeliveryState,
  SmsMessage,
} from '../utils/smsInbox';

interface MessageAndHistoryLayerProps {
  input: LeadInputState;
  calc: PriceCalculationResult;
  finalPrimaryPrice: number;
  finalRecurringPrice: number | null;
  deepCleanRangeMarginPercent: number;
  servedCities: string[];
  cityFixedDays: CityFixedDayRule[];
  calendarAvailability?: CalendarAvailabilityResult | null;
  onChangeDays: (day1: string, day2: string) => void;
  onSaveToHistory: () => void;
  onSaveAndOpenConversation?: () => void;
  onOpenLastSavedConversation?: () => void;
  justSaved: boolean;
  saveError?: string | null;
  /** Números do WhatsApp da equipe (Ajustes). */
  teamWhatsAppNumbers?: string[];
  /**
   * Abre a aba Conversas SMS com o orçamento pronto (número da empresa).
   * Nada é enviado sem os cliques Enviar SMS + Confirmar.
   */
  onSendViaChat?: (text: string) => void;
  /** null = pode usar; texto = motivo para o botão ficar desligado. */
  chatBlockedReason?: string | null;
  /** Última mensagem já enviada para este telefone (do Twilio), se houver. */
  chatLastSent?: SmsMessage | null;
}

export const MessageAndHistoryLayer: React.FC<MessageAndHistoryLayerProps> = ({
  input,
  calc,
  finalPrimaryPrice,
  finalRecurringPrice,
  deepCleanRangeMarginPercent,
  servedCities,
  cityFixedDays,
  calendarAvailability,
  onChangeDays,
  onSaveToHistory,
  onSaveAndOpenConversation,
  onOpenLastSavedConversation,
  justSaved,
  saveError,
  teamWhatsAppNumbers = [],
  onSendViaChat,
  chatBlockedReason = null,
  chatLastSent = null,
}) => {
  const [copied, setCopied] = useState(false);
  const [teamIndex, setTeamIndex] = useState(0);
  const [previewLang, setPreviewLang] = useState<'en' | 'pt'>('en');
  // Já existe envio para este número: o 1º clique só pede confirmação.
  const [confirmResend, setConfirmResend] = useState(false);
  useEffect(() => {
    if (!confirmResend) return;
    const t = window.setTimeout(() => setConfirmResend(false), 8000);
    return () => window.clearTimeout(t);
  }, [confirmResend]);

  const {
    calendarVerified,
    english,
    portuguese,
    wordCount,
    maxWords,
    allViolations,
    missingName,
    missingFieldAlerts,
    copyBlocked,
  } = useQuoteMessage({
    input,
    calc,
    finalPrimaryPrice,
    finalRecurringPrice,
    deepCleanRangeMarginPercent,
    servedCities,
    cityFixedDays,
    calendarAvailability,
  });

  const resolvedCityDates = resolveDateOptionsForCity(
    input.city,
    cityFixedDays,
    input.dayOption1,
    input.dayOption2
  );
  const [resolvedDate1, resolvedDate2] = resolvedCityDates.dates;
  const day1Value = normalizeWeekdayName(input.dayOption1, 'Tuesday');
  const day2Value = normalizeWeekdayName(input.dayOption2, 'Thursday');

  const nameCheck = missingName
    ? { hasMismatch: false, expectedFirstName: '' }
    : checkNameMismatch(input.clientName, english);
  const houseSizeSummary = calc.isVisitaAvulsa
    ? `Visita avulsa · ${VISITA_AVULSA_LABELS[input.visitaAvulsaOption]}`
    : `${calc.effectiveTier.label}${
        calc.parsedSqFt ? ` · ${calc.parsedSqFt} sq ft` : ''
      }`;

  const blockedTitle = copyBlocked
    ? [...missingFieldAlerts, ...allViolations].join(' · ')
    : undefined;
  const selectedTeamNumber =
    teamWhatsAppNumbers[Math.min(teamIndex, teamWhatsAppNumbers.length - 1)] ??
    '';
  const handleCopy = async () => {
    if (copyBlocked) return;
    await copyTextToClipboard(english);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };

  return (
    <section
      id="orcamento-rapido"
      className="scroll-mt-4 bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Proposta pronta
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Usa o preço final e datas reais sem feriados.
          </p>
        </div>

        <span
          className={`text-xs font-mono tabular-nums ${
            wordCount > maxWords ? 'text-red-600 font-semibold' : 'text-slate-500'
          }`}
        >
          {wordCount}/{maxWords} palavras
        </span>
      </div>

      {/* Resumo compacto de checagem */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
        <span className="font-medium text-slate-900">
          {input.clientName.trim() || 'Sem nome'}
        </span>
        <span className="text-slate-300" aria-hidden="true">
          ·
        </span>
        <span>{input.city.trim() || 'Sem cidade'}</span>
        <span className="text-slate-300" aria-hidden="true">
          ·
        </span>
        <span>{houseSizeSummary}</span>
        <span className="text-slate-300" aria-hidden="true">
          ·
        </span>
        <span>
          {input.origin
            ? input.origin === 'Facebook' && input.adCode.trim()
              ? `Facebook (${input.adCode.trim()})`
              : input.origin
            : 'Sem origem'}
        </span>
      </div>

      {missingFieldAlerts.length > 0 && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2 text-xs font-medium text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            {missingFieldAlerts.join(' · ')} antes de copiar a mensagem.
          </span>
        </div>
      )}

      {allViolations.length > 0 && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700 space-y-1">
          {allViolations.map((v) => (
            <div key={v} className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{v}</span>
            </div>
          ))}
        </div>
      )}

      {nameCheck.hasMismatch && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2 text-xs font-medium text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Confira o nome antes de enviar.</span>
        </div>
      )}

      {/* Opções de data */}
      {input.serviceType === 'deep_clean' ? (
        <div className="p-3 rounded-xl bg-[#EAF4F6]/70 border border-[#0B6273]/20 text-xs text-slate-700">
          <strong>Deep cleaning:</strong> envia a faixa de preço como &ldquo;first
          cleaning&rdquo; e pede pelo menos 3 fotos sem julgamento (ou uma visita), sem oferecer datas. Ao salvar, entra em{' '}
          <strong>Aguardando fotos</strong>.
        </div>
      ) : resolvedCityDates.isFixedCityDay ? (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
          <div>
            <strong>
              Dia fixo ({formatOfficialCityName(input.city)}):{' '}
              {resolvedCityDates.fixedWeekdayPt}.
            </strong>{' '}
            {calendarVerified && calendarAvailability?.verifiedSlots.length
              ? 'Livres no Google Calendar:'
              : 'Datas de referência (a confirmar):'}{' '}
            {calendarVerified && calendarAvailability?.verifiedSlots.length ? (
              <span className="font-medium text-slate-900">
                {calendarAvailability.verifiedSlots.map((s) => s.pt).join(' · ')}
              </span>
            ) : (
              <>
                <span className="font-medium text-slate-900">
                  {resolvedDate1.en}
                </span>{' '}
                ou{' '}
                <span className="font-medium text-slate-900">
                  {resolvedDate2.en}
                </span>
                .
              </>
            )}
          </div>
          {!calendarVerified && (
            <div className="text-[11px] text-slate-500">
              Agenda desconectada ou sem horário livre confirmado: o rascunho
              pergunta a preferência e avisa que a disponibilidade será
              confirmada.
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="dayOption1"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Dia opção 1
              </label>
              <select
                id="dayOption1"
                value={day1Value}
                onChange={(e) => onChangeDays(e.target.value, day2Value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B6273]/20 focus:border-[#0B6273]"
              >
                {WEEKDAY_CHOICES.map((choice) => (
                  <option key={choice.value} value={choice.value}>
                    {choice.labelPt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="dayOption2"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Dia opção 2
              </label>
              <select
                id="dayOption2"
                value={day2Value}
                onChange={(e) => onChangeDays(day1Value, e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B6273]/20 focus:border-[#0B6273]"
              >
                {WEEKDAY_CHOICES.map((choice) => (
                  <option key={choice.value} value={choice.value}>
                    {choice.labelPt}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            {calendarVerified && calendarAvailability?.verifiedSlots.length ? (
              <>
                Livres no Google Calendar:{' '}
                <span className="font-medium text-slate-700">
                  {calendarAvailability.verifiedSlots
                    .map((s) => s.en)
                    .join(' ou ')}
                </span>
                .
              </>
            ) : (
              <>
                Referência: {resolvedDate1.en} ou {resolvedDate2.en}. Sem
                horário confirmado na agenda, o texto pergunta a preferência e
                informa que vai confirmar disponibilidade.
              </>
            )}
          </p>
        </div>
      )}

      {/* Controle segmentado EN / PT */}
      <div className="space-y-2.5">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => setPreviewLang('en')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              previewLang === 'en'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Inglês (enviar)
          </button>
          <button
            type="button"
            onClick={() => setPreviewLang('pt')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              previewLang === 'pt'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tradução PT
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <pre className="whitespace-pre-wrap break-words font-sans text-sm text-slate-900 leading-relaxed">
            {previewLang === 'en' ? english : portuguese}
          </pre>
        </div>
      </div>

      {/* Ações principais */}
      <div className="space-y-2.5 pt-1">
        {/* Enviar pelo chat (número da empresa): a resposta cai em Conversas SMS */}
        {onSendViaChat && (() => {
          const sentState = chatLastSent ? smsDeliveryState(chatLastSent.status) : null;
          const sameAsSent =
            Boolean(chatLastSent) &&
            normalizeSmsForCompare(chatLastSent!.body) === normalizeSmsForCompare(english);
          const sentWhen = chatLastSent
            ? new Date(chatLastSent.at).toLocaleString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              })
            : '';
          const handleChatClick = () => {
            if (chatLastSent && !confirmResend) {
              setConfirmResend(true);
              return;
            }
            setConfirmResend(false);
            onSendViaChat(english);
          };
          return (
            <div className="space-y-1.5">
              {chatLastSent && (
                <div
                  className={`rounded-lg border p-2.5 text-xs flex items-start gap-1.5 ${
                    sentState === 'failed'
                      ? 'border-rose-200 bg-rose-50 text-rose-800'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  }`}
                >
                  {sentState === 'failed' ? (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  ) : (
                    <Check className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {sameAsSent ? 'Este orçamento já foi enviado' : 'Já existe mensagem enviada'} para este número
                    em {sentWhen}
                    {sentState && SMS_DELIVERY_LABELS[sentState] ? ` · ${SMS_DELIVERY_LABELS[sentState]}` : ''}.
                    {sentState === 'failed' ? ' Pode tentar de novo.' : ''}
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={handleChatClick}
                disabled={copyBlocked || Boolean(chatBlockedReason)}
                title={blockedTitle}
                className={`w-full inline-flex items-center justify-center gap-2 h-12 px-4 rounded-xl text-white text-sm font-semibold disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors ${
                  confirmResend ? 'bg-amber-600 hover:bg-amber-700' : 'bg-[#0C232B] hover:bg-[#123844]'
                }`}
              >
                <MessagesSquare className="w-5 h-5" />
                <span>
                  {confirmResend
                    ? 'Clique de novo para abrir e enviar outra'
                    : chatLastSent
                    ? 'Enviar outra mensagem pelo chat'
                    : 'Enviar pelo chat (número da empresa)'}
                </span>
              </button>
              <p className="text-xs text-slate-500">
                {chatBlockedReason && !copyBlocked
                  ? chatBlockedReason
                  : 'Este botão só abre a conversa com o texto pronto (ainda não envia). Lá você clica em Enviar SMS e Confirmar. A resposta da cliente aparece em Conversas SMS.'}
              </p>
            </div>
          );
        })()}

        <button
          type="button"
          onClick={handleCopy}
          disabled={copyBlocked}
          title={
            copyBlocked
              ? [...missingFieldAlerts, ...allViolations].join(' · ')
              : 'Copiar mensagem em inglês'
          }
          className="w-full inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-[#0B6273] text-white text-sm font-semibold hover:bg-[#084E5C] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
        >
          {copied ? (
            <>
              <Check className="w-4 h-4" />
              <span>Mensagem copiada</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" />
              <span>Copiar mensagem em inglês</span>
            </>
          )}
        </button>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onSaveToHistory}
            className="inline-flex items-center justify-center gap-2 h-10 px-3 rounded-xl border border-slate-300 text-slate-800 bg-white text-xs sm:text-sm font-medium hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <BookmarkCheck className="w-4 h-4 text-[#0B6273]" />
            <span className="truncate">
              {justSaved ? 'Salvo como Enviado' : 'Salvar no histórico'}
            </span>
          </button>

          {onSaveAndOpenConversation && (
            <button
              type="button"
              onClick={onSaveAndOpenConversation}
              className="inline-flex items-center justify-center gap-2 h-10 px-3 rounded-xl border border-[#0B6273]/30 text-[#0B6273] bg-[#EAF4F6]/60 text-xs sm:text-sm font-medium hover:bg-[#EAF4F6] transition-colors whitespace-nowrap"
            >
              <MessageSquare className="w-4 h-4" />
              <span>Salvar e abrir conversa</span>
            </button>
          )}
        </div>
      </div>

      {/* Enviar para o WhatsApp da equipe (números vêm de Ajustes) */}
      {teamWhatsAppNumbers.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-2.5">
          {teamWhatsAppNumbers.length > 1 && (
            <select
              aria-label="Número da equipe"
              value={Math.min(teamIndex, teamWhatsAppNumbers.length - 1)}
              onChange={(e) => setTeamIndex(Number(e.target.value))}
              className="h-11 px-3 rounded-xl border border-slate-300 bg-white text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B6273]/25 focus:border-[#0B6273] sm:w-56"
            >
              {teamWhatsAppNumbers.map((num, idx) => (
                <option key={num} value={idx}>
                  {num}
                </option>
              ))}
            </select>
          )}
          <a
            href={buildWhatsAppLink(selectedTeamNumber, english)}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:flex-1 inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl border-2 border-[#25D366] text-[#128C4A] bg-white text-sm font-semibold hover:bg-[#25D366]/10 transition-colors"
          >
            <Users className="w-4 h-4" />
            <span>
              Enviar para a equipe
              {teamWhatsAppNumbers.length === 1 ? ` (${selectedTeamNumber})` : ''}
            </span>
          </a>
        </div>
      )}

      {saveError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2 text-xs font-medium text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {justSaved && onOpenLastSavedConversation && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
          <span>Lead salvo com a mensagem inicial.</span>
          <button
            type="button"
            onClick={onOpenLastSavedConversation}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#0B6273] text-white font-medium hover:bg-[#084E5C] whitespace-nowrap shrink-0"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Abrir conversa</span>
          </button>
        </div>
      )}
    </section>
  );
};
