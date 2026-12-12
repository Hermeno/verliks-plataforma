import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  Check,
  Copy,
  MessageSquare,
  MessageSquareText,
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
  /** Ajuda para escolher os dias (ex.: dias perto da cliente), logo depois das opções de data. */
  daysHelper?: React.ReactNode;
}

// Um só botão cheio por vez; os outros ficam com borda.
const PRIMARY_BUTTON = 'bg-[#0B6273] hover:bg-[#084E5C] text-white font-semibold';
const SECONDARY_BUTTON =
  'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 font-medium';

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
  daysHelper,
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
  // Botão cheio: o chat quando ele pode enviar; senão, o copiar.
  const chatIsMain = Boolean(onSendViaChat) && !chatBlockedReason;
  const handleCopy = async () => {
    if (copyBlocked) return;
    await copyTextToClipboard(english);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };

  return (
    <section
      id="orcamento-rapido"
      className="scroll-mt-4 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <MessageSquareText
              className="w-[18px] h-[18px] shrink-0 text-slate-400"
              aria-hidden="true"
            />
            Proposta pronta
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Usa o preço final e datas reais sem feriados.
          </p>
        </div>

        <span
          className={`text-xs font-mono tabular-nums ${
            wordCount > maxWords ? 'text-red-700 font-semibold' : 'text-slate-500'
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
        <span className="text-slate-400" aria-hidden="true">
          ·
        </span>
        <span>{input.city.trim() || 'Sem cidade'}</span>
        <span className="text-slate-400" aria-hidden="true">
          ·
        </span>
        <span>{houseSizeSummary}</span>
        <span className="text-slate-400" aria-hidden="true">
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
        <div className="flex items-start gap-2 text-xs font-medium text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {missingFieldAlerts.join(' · ')} antes de copiar a mensagem.
          </span>
        </div>
      )}

      {allViolations.length > 0 && (
        <div className="text-xs font-medium text-red-700 space-y-1">
          {allViolations.map((v) => (
            <div key={v} className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{v}</span>
            </div>
          ))}
        </div>
      )}

      {nameCheck.hasMismatch && (
        <div className="flex items-start gap-2 text-xs font-medium text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>Confira o nome antes de enviar.</span>
        </div>
      )}

      {/* Opções de data */}
      {input.serviceType === 'deep_clean' ? (
        <div className="text-xs text-slate-700">
          <strong>Deep cleaning:</strong> envia a faixa de preço como &ldquo;first
          cleaning&rdquo; e pede pelo menos 3 fotos sem julgamento (ou uma visita), sem oferecer datas. Ao salvar, entra em{' '}
          <strong>Aguardando fotos</strong>.
        </div>
      ) : resolvedCityDates.isFixedCityDay ? (
        <div className="text-xs text-slate-700 space-y-1">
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
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Dia opção 1
              </label>
              <select
                id="dayOption1"
                value={day1Value}
                onChange={(e) => onChangeDays(e.target.value, day2Value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B6273]/20 focus:border-[#0B6273]"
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
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Dia opção 2
              </label>
              <select
                id="dayOption2"
                value={day2Value}
                onChange={(e) => onChangeDays(day1Value, e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B6273]/20 focus:border-[#0B6273]"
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

      {daysHelper}

      {/* Controle segmentado EN / PT */}
      <div className="space-y-2.5">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setPreviewLang('en')}
            className={`px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              previewLang === 'en'
                ? 'bg-white text-[#0B6273]'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Inglês (enviar)
          </button>
          <button
            type="button"
            onClick={() => setPreviewLang('pt')}
            className={`px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              previewLang === 'pt'
                ? 'bg-white text-[#0B6273]'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tradução PT
          </button>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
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
                  className={`text-xs flex items-start gap-1.5 ${
                    sentState === 'failed' ? 'text-red-700' : 'text-slate-600'
                  }`}
                >
                  {sentState === 'failed' ? (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <Check className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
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
                className={`w-full inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg text-sm disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${
                  chatIsMain ? PRIMARY_BUTTON : SECONDARY_BUTTON
                }`}
              >
                <MessagesSquare className="w-4 h-4" aria-hidden="true" />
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
          className={`w-full inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg text-sm disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap ${
            chatIsMain ? SECONDARY_BUTTON : PRIMARY_BUTTON
          }`}
        >
          {copied ? (
            <>
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>Mensagem copiada</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" aria-hidden="true" />
              <span>Copiar mensagem em inglês</span>
            </>
          )}
        </button>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onSaveToHistory}
            className={`inline-flex items-center justify-center gap-2 h-10 px-3 rounded-lg text-xs sm:text-sm transition-colors whitespace-nowrap ${SECONDARY_BUTTON}`}
          >
            <BookmarkCheck className="w-4 h-4" aria-hidden="true" />
            <span className="truncate">
              {justSaved ? 'Salvo como Enviado' : 'Salvar no histórico'}
            </span>
          </button>

          {onSaveAndOpenConversation && (
            <button
              type="button"
              onClick={onSaveAndOpenConversation}
              className={`inline-flex items-center justify-center gap-2 h-10 px-3 rounded-lg text-xs sm:text-sm transition-colors whitespace-nowrap ${SECONDARY_BUTTON}`}
            >
              <MessageSquare className="w-4 h-4" aria-hidden="true" />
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
              className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B6273]/20 focus:border-[#0B6273] sm:w-56"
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
            className={`w-full sm:flex-1 inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg text-sm transition-colors ${SECONDARY_BUTTON}`}
          >
            <Users className="w-4 h-4" aria-hidden="true" />
            <span>
              Enviar para a equipe
              {teamWhatsAppNumbers.length === 1 ? ` (${selectedTeamNumber})` : ''}
            </span>
          </a>
        </div>
      )}

      {saveError && (
        <div className="flex items-start gap-2 text-xs font-medium text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{saveError}</span>
        </div>
      )}

      {justSaved && onOpenLastSavedConversation && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-700">
          <span>Lead salvo com a mensagem inicial.</span>
          <button
            type="button"
            onClick={onOpenLastSavedConversation}
            className="inline-flex items-center gap-1.5 h-9 font-medium text-[#0B6273] hover:underline whitespace-nowrap shrink-0"
          >
            <MessageSquare className="w-4 h-4" aria-hidden="true" />
            <span>Abrir conversa</span>
          </button>
        </div>
      )}
    </section>
  );
};
