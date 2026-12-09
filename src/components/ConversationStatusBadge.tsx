import React from 'react';
import { AlertTriangle, CheckCheck, Clock, Hand, MessageCircle, Send, XCircle } from 'lucide-react';
import {
  CONVERSATION_TONE_CLASSES,
  ConversationAction,
  LeadConversationStatus,
  SMS_READ_RECEIPT_NOTE,
} from '../utils/conversationStatus';

const ICONS: Record<ConversationAction, React.ElementType> = {
  responder: MessageCircle,
  mandar: Send,
  esperar: Clock,
  corrigir: XCircle,
  parar: Hand,
  primeira: Send,
  nenhum: CheckCheck,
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
  const Icon = status.tone === 'amber' && status.action !== 'mandar' ? AlertTriangle : ICONS[status.action];
  const canOpen = Boolean(onOpenConversation && (status.phone || status.psid) && status.channel);
  return (
    <div className={large ? 'space-y-1' : ''}>
      <div
        className={`inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 border rounded-lg ${
          large ? 'px-3 py-2 text-sm' : 'px-2 py-1 text-xs'
        } ${CONVERSATION_TONE_CLASSES[status.tone]}`}
      >
        <Icon className={large ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
        <span className="font-semibold">{status.headline}</span>
        {status.advice && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-bold">{status.advice}</span>
          </>
        )}
        {canOpen && (
          <button
            type="button"
            onClick={() => onOpenConversation!(status)}
            className="underline font-semibold ml-1 hover:opacity-80"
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
