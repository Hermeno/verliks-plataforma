import React, { useMemo, useState } from 'react';
import { CalendarClock, Clock, MessageCircle, Send, X } from 'lucide-react';
import { LeadQuoteRecord } from '../types/pricing';
import {
  addDaysToDateString,
  followUpDayLabel,
  formatDateBr,
  getLocalDateString,
  isTerminalStage,
} from '../utils/negotiationEngine';
import { LeadConversationStatus, SMS_READ_RECEIPT_NOTE } from '../utils/conversationStatus';
import { ConversationStatusBadge } from './ConversationStatusBadge';

/**
 * Cartão "Mandar hoje": leads que não responderam e têm seguimento marcado
 * para hoje (ou atrasado). Dia 1, Dia 3 e Dia 7 depois do orçamento.
 *
 * "Escrever e enviar" abre o lead na aba Leads e já escreve a mensagem.
 * O envio continua só com clique. A sequência para sozinha quando a cliente
 * responde, fecha ou é marcada como perdida.
 *
 * Cada linha mostra o estado da conversa (entregue, respondeu, falhou) lido
 * do Twilio/Messenger. Quem respondeu sai da lista e vai para "Responderam".
 */

interface FollowUpsTodayCardProps {
  leads: LeadQuoteRecord[];
  onOpenLead: (id: string) => void;
  onUpdateLead: (updated: LeadQuoteRecord) => void;
  /** Estado da conversa por id do lead (SMS/Messenger). */
  statuses?: Record<string, LeadConversationStatus>;
  onOpenConversation?: (status: LeadConversationStatus) => void;
}

const CT_TIME_ZONE = 'America/New_York';

function connecticutHour(now = new Date()): number {
  const h = new Intl.DateTimeFormat('en-US', {
    timeZone: CT_TIME_ZONE,
    hour: 'numeric',
    hourCycle: 'h23',
  }).format(now);
  return Number(h);
}

/** A cliente respondeu depois da nossa última mensagem? */
function clientRepliedLast(lead: LeadQuoteRecord): boolean {
  if (!lead.lastInboundAt) return false;
  if (!lead.lastOutboundAt) return true;
  return new Date(lead.lastInboundAt).getTime() > new Date(lead.lastOutboundAt).getTime();
}

export function getFollowUpsDue(
  leads: LeadQuoteRecord[],
  today = getLocalDateString(),
  statuses: Record<string, LeadConversationStatus> = {}
): LeadQuoteRecord[] {
  return leads
    .filter(
      (lead) =>
        !isTerminalStage(lead.stage) &&
        lead.stage !== 'Hibernar' &&
        lead.stage !== 'Novo' &&
        lead.followUpStep !== 'hibernar' &&
        lead.followUpStep !== 0 &&
        Boolean(lead.nextFollowUpDate) &&
        lead.nextFollowUpDate! <= today &&
        !(lead.blockedUntilDate && lead.blockedUntilDate > today) &&
        !clientRepliedLast(lead) &&
        // Respondeu pelo SMS/Messenger (mesmo sem anotar no lead) ou pediu STOP: não é seguimento.
        statuses[lead.id]?.action !== 'responder' &&
        statuses[lead.id]?.action !== 'parar'
    )
    .sort((a, b) => (a.nextFollowUpDate! < b.nextFollowUpDate! ? -1 : 1));
}

/** Leads em aberto que responderam e esperam a nossa resposta. */
export function getRepliesWaiting(
  leads: LeadQuoteRecord[],
  statuses: Record<string, LeadConversationStatus>
): LeadQuoteRecord[] {
  return leads.filter(
    (lead) => !isTerminalStage(lead.stage) && statuses[lead.id]?.action === 'responder'
  );
}

const MAX_VISIBLE = 6;

export const FollowUpsTodayCard: React.FC<FollowUpsTodayCardProps> = ({
  leads,
  onOpenLead,
  onUpdateLead,
  statuses = {},
  onOpenConversation,
}) => {
  const today = getLocalDateString();
  const due = useMemo(() => getFollowUpsDue(leads, today, statuses), [leads, today, statuses]);
  const replies = useMemo(() => getRepliesWaiting(leads, statuses), [leads, statuses]);
  // O número no título conta só quem dá para mandar agora (sem "esperar" nem "não chegou").
  const readyCount = due.filter((l) => {
    const a = statuses[l.id]?.action;
    return a !== 'esperar' && a !== 'corrigir';
  }).length;
  const [confirmStopId, setConfirmStopId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const hour = connecticutHour();
  const outsideHours = hour < 8 || hour >= 21;

  const postpone = (lead: LeadQuoteRecord) => {
    onUpdateLead({ ...lead, nextFollowUpDate: addDaysToDateString(today, 1) });
  };

  const stop = (lead: LeadQuoteRecord) => {
    onUpdateLead({
      ...lead,
      stage: 'Perdido',
      status: 'Perdeu',
      lossReason: lead.lossReason || 'Não respondeu ao seguimento',
      nextFollowUpDate: null,
    });
    setConfirmStopId(null);
  };

  const visible = showAll ? due : due.slice(0, MAX_VISIBLE);

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-[#0B6273]" />
            Mandar hoje
            {readyCount > 0 && (
              <span className="text-sm font-bold px-2 py-0.5 rounded-full bg-orange-100 text-orange-800">
                {readyCount}
              </span>
            )}
          </h2>
          <p className="text-sm text-slate-600">
            Quem recebeu orçamento e não respondeu. O app já deixa a mensagem pronta: Dia 1, Dia 3 e
            Dia 7. Para sozinho quando a cliente responde.
          </p>
          <p className="text-xs text-slate-500 mt-0.5">{SMS_READ_RECEIPT_NOTE}</p>
        </div>
      </div>

      {outsideHours && due.length > 0 && (
        <p className="text-sm px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
          Agora é fora do horário em Connecticut. Mande entre 8h e 21h de lá.
        </p>
      )}

      {replies.length > 0 && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 space-y-2">
          <p className="text-sm font-bold text-emerald-900 flex items-center gap-1.5">
            <MessageCircle className="w-4 h-4" />
            Responderam: responder primeiro ({replies.length})
          </p>
          <ul className="space-y-2">
            {replies.map((lead) => {
              const st = statuses[lead.id];
              const firstName = lead.clientName.trim().split(/\s+/)[0] || 'Sem nome';
              return (
                <li
                  key={lead.id}
                  className="bg-white border border-emerald-200 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold text-slate-900 truncate">
                      {firstName}
                      {lead.city ? <span className="font-normal text-slate-500"> · {lead.city}</span> : null}
                    </p>
                    <ConversationStatusBadge status={st} />
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    {st?.channel && onOpenConversation ? (
                      <button
                        type="button"
                        onClick={() => onOpenConversation(st)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800"
                      >
                        <MessageCircle className="w-4 h-4" /> Ver conversa
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onOpenLead(lead.id)}
                      className="px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      Abrir lead
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {due.length === 0 ? (
        <p className="text-sm text-slate-500">Nenhum seguimento para hoje.</p>
      ) : (
        <ul className="space-y-2">
          {visible.map((lead) => {
            const late = lead.nextFollowUpDate! < today;
            const st = statuses[lead.id];
            const holdBack = st?.action === 'esperar' || st?.action === 'corrigir';
            const firstName = lead.clientName.trim().split(/\s+/)[0] || 'Sem nome';
            return (
              <li
                key={lead.id}
                className="border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">
                    {firstName}
                    {lead.city ? <span className="font-normal text-slate-500"> · {lead.city}</span> : null}
                  </p>
                  <p className="text-sm text-slate-600 flex items-center gap-1.5 flex-wrap">
                    <span className="font-medium text-[#0B6273]">{followUpDayLabel(lead.followUpStep)}</span>
                    {lead.finalPricePrimary ? <span>· ${lead.finalPricePrimary}</span> : null}
                    {late && (
                      <span className="inline-flex items-center gap-1 text-orange-700">
                        <Clock className="w-3.5 h-3.5" /> atrasado desde {formatDateBr(lead.nextFollowUpDate)}
                      </span>
                    )}
                  </p>
                  {st && st.action !== 'primeira' && (
                    <div className="mt-1">
                      <ConversationStatusBadge status={st} onOpenConversation={onOpenConversation} />
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenLead(lead.id)}
                    className={
                      holdBack
                        ? 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50'
                        : 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B6273] text-white text-sm font-semibold hover:bg-[#094f5c]'
                    }
                  >
                    <Send className="w-4 h-4" />{' '}
                    {st?.action === 'corrigir' ? 'Abrir e conferir número' : st?.action === 'esperar' ? 'Abrir mesmo assim' : 'Escrever e enviar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => postpone(lead)}
                    className="px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    Amanhã
                  </button>
                  {confirmStopId === lead.id ? (
                    <>
                      <button
                        type="button"
                        onClick={() => stop(lead)}
                        className="px-3 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700"
                      >
                        Parar (perdido)
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmStopId(null)}
                        aria-label="Cancelar"
                        className="px-2 py-2 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmStopId(lead.id)}
                      className="px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      Parar
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {due.length > MAX_VISIBLE && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="text-sm font-medium text-[#0B6273] hover:underline"
        >
          {showAll ? 'Mostrar menos' : `Ver todos (${due.length})`}
        </button>
      )}
    </section>
  );
};

export default FollowUpsTodayCard;
