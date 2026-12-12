import React from 'react';
import {
  ConversationTone,
  LeadConversationStatus,
  SMS_READ_RECEIPT_NOTE,
} from '../utils/conversationStatus';

/** Bolinha de 6px com a cor do estado; o texto fica neutro. "Esperar" fica cinza. */
const DOT: Record<ConversationTone, string> = {
  green: 'bg-emerald-500',
  blue: 'bg-slate-400',
  amber: 'bg-amber-500',
  red: 'bg-red-500',
  slate: 'bg-slate-400',
};

interface Props {
  status: LeadConversationStatus | null | undefined;
  /** "Ver conversa" ao lado do estado (abre SMS ou Messenger). */
  onOpenConversation?: (status: LeadConversationStatus) => void;
  /** Versão grande (dentro do lead) mostra o aviso de que SMS não tem "lido". */
  large?: boolean;
}

/** Linha "Entregue há 2 dias, sem resposta · Mandar seguimento". */
export const ConversationStatusBadge: React.FC<Props> = ({ status, onOpenConversation, large = false }) => {
  if (!status || !status.headline) return null;
  const canOpen = Boolean(onOpenConversation && (status.phone || status.psid) && status.channel);
  return (
    <div className={large ? 'space-y-1' : ''}>
      <div
        className={`inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-slate-600 ${
          large ? 'text-sm' : 'text-xs'
        }`}
      >
        <span aria-hidden="true" className={`w-1.5 h-1.5 shrink-0 rounded-full ${DOT[status.tone]}`} />
        <span>{status.headline}</span>
        {status.advice && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-slate-900">{status.advice}</span>
          </>
        )}
        {canOpen && (
          <button
            type="button"
            onClick={() => onOpenConversation!(status)}
            className="ml-1 font-medium text-[#0B6273] hover:underline"
          >
            Ver conversa
          </button>
        )}
      </div>
      {large && status.channel === 'sms' && (
        <p className="text-xs text-slate-500">{SMS_READ_RECEIPT_NOTE}</p>
      )}
    </div>
  );
};

export default ConversationStatusBadge;
