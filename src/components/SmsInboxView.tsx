import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Link2,
  Loader2,
  MessageSquareText,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { CopilotAnalysisResult, LeadQuoteRecord, PricingConfig } from '../types/pricing';
import { SmsInboxState } from '../hooks/useSmsInbox';
import { apiFetch } from '../utils/apiClient';
import { isTestPhone } from '../utils/testLead';
import {
  applySentReplyToLead,
  buildCopilotRequestBody,
  CopilotApiPayload,
  toCopilotResult,
} from '../utils/copilotRequest';
import { getCurrentOwnerOrders } from '../utils/claudeOrders';
import {
  computeNegotiationPrices,
  findClientConcession,
  getLocalDateString,
  validateNegotiationCompliance,
  validatePortugueseCompliance,
} from '../utils/negotiationEngine';
import { resolveLeadPricingFromEngine } from '../utils/pricingEngine';
import { lastSmsFailureAdvice, smsFailureReason } from '../utils/conversationStatus';
import {
  buildFirstSmsDraft,
  buildSmsHistoryTurns,
  findLeadForPhone,
  findRecentSameOutbound,
  findRepeatedOutbound,
  SMS_DELIVERY_LABELS,
  smsDeliveryState,
  formatUsPhone,
  loadLeadLinks,
  loadTranslations,
  messageText,
  parseNewUsPhone,
  pendingInboundMessages,
  SMS_OPT_OUT_NOTICE,
  saveLeadLinks,
  saveTranslations,
  smsKeywordKind,
  smsSegmentInfo,
  SmsChatDraft,
  SmsMessage,
  stripOptOutNotice,
  SmsThread,
  unreadCount,
} from '../utils/smsInbox';

interface SmsInboxViewProps {
  inbox: SmsInboxState;
  /** Orçamento vindo da calculadora: abre esta conversa com o texto pronto. */
  draft?: SmsChatDraft | null;
  onDraftConsumed?: () => void;
  leads: LeadQuoteRecord[];
  config: PricingConfig;
  onUpdateLead: (updated: LeadQuoteRecord) => void;
  onOpenLead: (leadId: string) => void;
  /** Abrir esta conversa (vindo do lead ou do Mandar hoje). */
  focusPhone?: { phone: string; nonce: number } | null;
}

function formatWhen(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const sameDay = dt.toDateString() === new Date().toDateString();
  return sameDay
    ? dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : dt.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** Etiqueta do status de entrega que o Twilio informa (atualiza a cada 15 s). */
const DeliveryBadge: React.FC<{ status: string; light?: boolean }> = ({ status, light = false }) => {
  const state = smsDeliveryState(status);
  const label = SMS_DELIVERY_LABELS[state] || status;
  const tone = light
    ? state === 'failed'
      ? 'bg-rose-100 text-rose-800'
      : state === 'delivered'
      ? 'bg-emerald-100 text-emerald-800'
      : 'bg-slate-100 text-slate-700'
    : state === 'failed'
    ? 'bg-rose-500 text-white'
    : state === 'delivered'
    ? 'bg-emerald-400/90 text-emerald-950'
    : 'bg-white/20 text-white';
  return (
    <span className={`inline-flex items-center rounded-full px-1.5 py-px font-semibold ${tone}`} title={`Twilio: ${status}`}>
      {label}
    </span>
  );
};

function newRequestId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const SmsInboxView: React.FC<SmsInboxViewProps> = ({
  inbox,
  draft = null,
  onDraftConsumed,
  leads,
  config,
  onUpdateLead,
  onOpenLead,
  focusPhone = null,
}) => {
  const { status, threads, loading, error, readMap, refresh, markRead, addLocalOutbound } = inbox;
  const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
  const [leadLinks, setLeadLinks] = useState<Record<string, string>>(() => loadLeadLinks());
  const [translations, setTranslations] = useState<Record<string, string>>(() => loadTranslations());

  // Conversa nova (cliente do anúncio que ainda não recebeu SMS) e texto pronto da calculadora.
  const [newThreadPhone, setNewThreadPhone] = useState<string | null>(null);
  const [activeDraft, setActiveDraft] = useState<SmsChatDraft | null>(null);
  // Chave da conversa aberta: muda só quando chega um texto novo da calculadora.
  // (Antes mudava também depois do envio e o aviso "SMS enviado" sumia na hora.)
  const [paneNonce, setPaneNonce] = useState(0);
  // Botão "Nova conversa": digitar um número novo e começar a conversa por aqui.
  const [startOpen, setStartOpen] = useState(false);
  const [newContact, setNewContact] = useState<NewContactInfo | null>(null);

  const openNewConversation = (info: NewContactInfo, leadId: string) => {
    if (leadId && !leadLinks[info.phone]) linkLead(info.phone, leadId);
    const exists = threads.some((t) => t.phone === info.phone);
    if (!exists) setNewThreadPhone(info.phone);
    setNewContact(exists ? null : info);
    setActiveDraft(null);
    setSelectedPhone(info.phone);
    setPaneNonce(Date.now());
    setStartOpen(false);
  };

  useEffect(() => {
    if (!draft) return;
    setSelectedPhone(draft.phone);
    setNewThreadPhone(draft.phone);
    setActiveDraft(draft);
    setPaneNonce(draft.nonce);
    onDraftConsumed?.();
  }, [draft, onDraftConsumed]);

  useEffect(() => {
    if (focusPhone?.phone) setSelectedPhone(focusPhone.phone);
  }, [focusPhone]);

  const selectedThread = useMemo<SmsThread | null>(() => {
    const found = threads.find((t) => t.phone === selectedPhone);
    if (found) return found;
    if (selectedPhone && selectedPhone === newThreadPhone) {
      return {
        phone: selectedPhone,
        messages: [],
        lastAt: new Date().toISOString(),
        lastDirection: 'out',
        optedOut: false,
      };
    }
    return null;
  }, [threads, selectedPhone, newThreadPhone]);

  const draftForSelected =
    activeDraft && selectedThread && activeDraft.phone === selectedThread.phone ? activeDraft : null;

  // Marca como lida a conversa aberta sempre que chegar algo novo nela.
  useEffect(() => {
    if (selectedThread && unreadCount(selectedThread, readMap) > 0) {
      markRead(selectedThread.phone);
    }
  }, [selectedThread, readMap, markRead]);

  const rememberTranslations = (entries: Record<string, string>) => {
    setTranslations((prev) => {
      const next = { ...prev, ...entries };
      saveTranslations(next);
      return next;
    });
  };

  const linkLead = (phone: string, leadId: string) => {
    setLeadLinks((prev) => {
      const next = { ...prev };
      if (leadId) next[phone] = leadId;
      else delete next[phone];
      saveLeadLinks(next);
      return next;
    });
  };

  if (!status) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600 flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> Carregando conversas…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SetupNotice status={status} />

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] min-h-[560px]">
        {/* Lista de conversas */}
        <aside
          className={`min-w-0 lg:border-r border-slate-200 flex-col min-h-0 ${
            selectedThread || startOpen ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="h-12 px-4 flex items-center justify-between gap-2 border-b border-slate-100">
            <p className="text-sm font-semibold text-slate-900 truncate">
              Conversas{status.phoneLast4 ? ` · número final ${status.phoneLast4}` : ''}
            </p>
            <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setStartOpen(true)}
              disabled={!status.twilioConfigured}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg whitespace-nowrap bg-[#0B6273] text-white text-xs font-semibold hover:bg-[#09525F] disabled:opacity-40"
              id="novaConversaSms"
            >
              <Plus className="w-3.5 h-3.5" /> Nova conversa
            </button>
            <button
              type="button"
              onClick={() => void refresh(true)}
              disabled={loading || !status.twilioConfigured}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-40"
              aria-label="Atualizar conversas"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            </div>
          </div>
          {error && (
            <p className="mx-3 mt-3 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
              {error}
            </p>
          )}
          <div className="flex-1 overflow-y-auto">
            {threads.length === 0 && (
              <p className="p-5 text-sm text-slate-500">
                {status.twilioConfigured
                  ? 'Nenhuma mensagem ainda. Quando uma cliente mandar SMS para o número do negócio, a conversa aparece aqui.'
                  : 'As conversas aparecem aqui depois que o Twilio for ligado no servidor.'}
              </p>
            )}
            {threads.map((t) => {
              const lead = findLeadForPhone(leads, t.phone, leadLinks);
              const unread = unreadCount(t, readMap);
              const last = t.messages[t.messages.length - 1];
              const isActive = t.phone === selectedPhone;
              return (
                <button
                  key={t.phone}
                  type="button"
                  onClick={() => {
                    setStartOpen(false);
                    setSelectedPhone(t.phone);
                  }}
                  className={`w-full text-left px-4 py-3 border-b border-slate-100 transition-colors ${
                    isActive ? 'bg-[#E7F3F5]' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-sm truncate ${unread > 0 ? 'font-bold text-slate-900' : 'font-medium text-slate-800'}`}>
                      {lead?.clientName || formatUsPhone(t.phone)}
                    </span>
                    <span className="text-[11px] text-slate-500 shrink-0 tabular-nums">{formatWhen(t.lastAt)}</span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500 truncate">
                      {last?.direction === 'out' ? 'Você: ' : ''}
                      {last ? messageText(last) : ''}
                    </span>
                    {t.optedOut ? (
                      <span className="text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded px-1.5 shrink-0">
                        STOP
                      </span>
                    ) : unread > 0 ? (
                      <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#0B6273] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                        {unread}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Conversa aberta */}
        <section className={`min-w-0 min-h-0 flex-col ${selectedThread || startOpen ? 'flex' : 'hidden lg:flex'}`}>
          {startOpen ? (
            <NewConversationForm
              threads={threads}
              leads={leads}
              leadLinks={leadLinks}
              onCancel={() => setStartOpen(false)}
              onOpen={openNewConversation}
            />
          ) : selectedThread ? (
            <ConversationPane
              key={`${selectedThread.phone}-${paneNonce}`}
              thread={selectedThread}
              initialDraft={draftForSelected?.body ?? ''}
              newContact={newContact && newContact.phone === selectedThread.phone ? newContact : null}
              leads={leads}
              config={config}
              status={status}
              lead={findLeadForPhone(leads, selectedThread.phone, leadLinks)}
              manuallyLinked={Boolean(leadLinks[selectedThread.phone])}
              translations={translations}
              onRememberTranslations={rememberTranslations}
              onLinkLead={(leadId) => linkLead(selectedThread.phone, leadId)}
              onBack={() => {
                setSelectedPhone(null);
                setActiveDraft(null);
              }}
              onUpdateLead={onUpdateLead}
              onOpenLead={onOpenLead}
              onSent={(message) => {
                setActiveDraft(null);
                addLocalOutbound(selectedThread.phone, message);
                markRead(selectedThread.phone);
                window.setTimeout(() => void refresh(true), 2500);
              }}
            />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-500">
              <MessageSquareText className="w-10 h-10 text-slate-300 mb-3" />
              <p className="text-sm font-medium text-slate-700">Escolha uma conversa</p>
              <p className="text-xs mt-1 max-w-sm">
                O Claude lê a mensagem da cliente, sugere a resposta em inglês e mostra tudo em
                português. Nada é enviado sem você clicar em Enviar.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};


/** Número novo digitado no botão "Nova conversa" (nome e recado ajudam o Claude na 1ª mensagem). */
interface NewContactInfo {
  phone: string;
  name: string;
  note: string;
}

const NewConversationForm: React.FC<{
  threads: SmsThread[];
  leads: LeadQuoteRecord[];
  leadLinks: Record<string, string>;
  onCancel: () => void;
  onOpen: (info: NewContactInfo, leadId: string) => void;
}> = ({ threads, leads, leadLinks, onCancel, onOpen }) => {
  const [rawPhone, setRawPhone] = useState('');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const parsed = parseNewUsPhone(rawPhone);
  const existing = parsed.phone ? threads.find((t) => t.phone === parsed.phone) ?? null : null;
  const lead = parsed.phone ? findLeadForPhone(leads, parsed.phone, leadLinks) : null;
  const showError = touched && rawPhone.trim().length > 0 && parsed.error;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!parsed.phone) return;
    onOpen({ phone: parsed.phone, name: name.trim() || lead?.clientName || '', note: note.trim() }, lead?.id ?? '');
  };

  return (
    <form onSubmit={submit} className="flex-1 p-5 space-y-4 max-w-lg" id="novaConversaForm">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="lg:hidden w-8 h-8 -ml-1 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100"
          aria-label="Voltar para a lista"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <p className="text-base font-bold text-slate-900">Nova conversa por SMS</p>
          <p className="text-xs text-slate-500">Sai pelo número da empresa. Nada é enviado sem você confirmar.</p>
        </div>
      </div>

      <label className="block">
        <span className="text-sm font-semibold text-slate-900">Número da cliente (EUA)</span>
        <input
          type="tel"
          inputMode="tel"
          autoFocus
          value={rawPhone}
          onChange={(e) => setRawPhone(e.target.value)}
          onBlur={() => setTouched(true)}
          placeholder="(203) 555-0123"
          className={`mt-1 w-full h-12 rounded-xl border bg-white px-3 text-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0B6273]/40 ${
            showError ? 'border-rose-400' : 'border-slate-300'
          }`}
        />
        {showError ? (
          <span className="mt-1 block text-xs text-rose-700">{parsed.error}</span>
        ) : parsed.phone ? (
          <span className="mt-1 block text-xs text-emerald-700">Número certo: {formatUsPhone(parsed.phone)}</span>
        ) : null}
      </label>

      {existing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <p className="font-semibold">Já existe conversa com este número.</p>
          <p>Vou abrir a conversa que já existe, sem criar outra.</p>
        </div>
      )}
      {existing?.optedOut && (
        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
          Este número respondeu STOP. O envio continua bloqueado até ele mandar START.
        </p>
      )}
      {lead && (
        <div className="rounded-xl border border-[#0B6273]/20 bg-[#E7F3F5] p-3 text-xs text-slate-800">
          <p className="font-semibold text-[#0B6273]">Este número é de um lead: {lead.clientName || 'sem nome'}</p>
          <p>
            {lead.city || 'cidade não informada'} · {lead.stage}. A conversa fica ligada a esse lead. Para mandar
            o preço, use a Proposta pronta do lead.
          </p>
        </div>
      )}

      {!existing && (
        <>
          <label className="block">
            <span className="text-sm font-semibold text-slate-900">Nome (opcional)</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={lead?.clientName || 'Ex.: Maria'}
              className="mt-1 w-full h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6273]/40"
            />
          </label>
          <label className="block">
            <span className="text-sm font-semibold text-slate-900">Sobre o que é? (opcional, ajuda o Claude)</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="Ex.: pediu orçamento no grupo do Facebook, casa de 3 quartos"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6273]/40"
            />
          </label>
        </>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={!parsed.phone}
          className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-[#0B6273] text-white text-sm font-semibold hover:bg-[#09525F] disabled:opacity-50"
        >
          <MessageSquareText className="w-4 h-4" /> {existing ? 'Abrir conversa' : 'Começar conversa'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="h-11 px-3 rounded-xl text-sm text-slate-600 hover:bg-slate-100"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
};

const SetupNotice: React.FC<{ status: NonNullable<SmsInboxState['status']> }> = ({ status }) => {
  if (status.twilioConfigured && status.claudeConfigured) return null;
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 space-y-1.5">
      <p className="font-semibold flex items-center gap-2">
        <AlertTriangle className="w-4 h-4" /> Falta ligar no servidor
      </p>
      {!status.twilioConfigured && (
        <p>
          Twilio (receber e enviar SMS): configure {status.missing.join(', ')} nas variáveis de
          ambiente do servidor.
        </p>
      )}
      {!status.claudeConfigured && (
        <p>
          Claude (sugestões de resposta): configure ANTHROPIC_API_KEY nas variáveis de ambiente do
          servidor.
        </p>
      )}
      <p className="text-xs text-amber-800">
        As chaves ficam só no servidor, nunca no código. Enquanto isso, nenhuma mensagem é enviada.
      </p>
    </div>
  );
};

interface ConversationPaneProps {
  thread: SmsThread;
  leads: LeadQuoteRecord[];
  config: PricingConfig;
  status: NonNullable<SmsInboxState['status']>;
  lead: LeadQuoteRecord | null;
  manuallyLinked: boolean;
  translations: Record<string, string>;
  onRememberTranslations: (entries: Record<string, string>) => void;
  onLinkLead: (leadId: string) => void;
  onBack: () => void;
  onUpdateLead: (updated: LeadQuoteRecord) => void;
  onOpenLead: (leadId: string) => void;
  onSent: (message: SmsMessage) => void;
  /** Texto do orçamento vindo da calculadora (já abre no campo de resposta). */
  initialDraft?: string;
  /** Número novo do botão "Nova conversa" (nome e recado para a 1ª mensagem). */
  newContact?: NewContactInfo | null;
}

const ConversationPane: React.FC<ConversationPaneProps> = ({
  thread,
  leads,
  config,
  status,
  lead,
  manuallyLinked,
  translations,
  onRememberTranslations,
  onLinkLead,
  onBack,
  onUpdateLead,
  onOpenLead,
  onSent,
  initialDraft = '',
  newContact = null,
}) => {
  const endRef = useRef<HTMLDivElement | null>(null);
  const [result, setResult] = useState<CopilotAnalysisResult | null>(null);
  const [replyEn, setReplyEn] = useState(initialDraft);
  const fromCalculator = Boolean(initialDraft);
  const [replyPt, setReplyPt] = useState('');
  const [suggestedEn, setSuggestedEn] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [scheduleOffer, setScheduleOffer] = useState<string | null>(null);
  const [sentFeedback, setSentFeedback] = useState<string | null>(null);
  const [lastSentSid, setLastSentSid] = useState<string | null>(null);
  const [allowRepeat, setAllowRepeat] = useState(false);
  const [requestId, setRequestId] = useState(newRequestId);
  const [basedOnSids, setBasedOnSids] = useState<string[]>([]);
  const [composerOpen, setComposerOpen] = useState(Boolean(initialDraft));

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [thread.messages.length]);

  const pending = useMemo(() => pendingInboundMessages(thread), [thread]);
  const recentLeads = useMemo(
    () => [...leads].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 80),
    [leads]
  );

  const edited = Boolean(suggestedEn) && replyEn.trim() !== suggestedEn.trim();
  // O aviso "Reply STOP to opt out." é obrigatório e não conta nas regras de tamanho.
  const compliance = validateNegotiationCompliance(stripOptOutNotice(replyEn));
  const ptIssues = replyPt && !edited ? validatePortugueseCompliance(replyPt) : [];
  const violations = Array.from(new Set([...compliance.violations, ...ptIssues]));
  // Primeira mensagem para este número: o aviso de STOP vai no final (A2P/TCPA).
  const isFirstMessage = !thread.messages.some((m) => m.direction === 'out');
  const finalText = replyEn.trim() ? buildFirstSmsDraft(replyEn, isFirstMessage) : '';
  const segments = smsSegmentInfo(finalText);
  // Mesma mensagem já enviada para este número nas últimas 24 h: só envia de novo
  // se a pessoa marcar que quer repetir (evita SMS duplicado por clique repetido).
  const sameRecent = useMemo(() => findRecentSameOutbound(thread, replyEn), [thread, replyEn]);
  const repeatedGroups = useMemo(() => findRepeatedOutbound(thread), [thread]);
  const lastFailure = useMemo(() => lastSmsFailureAdvice(thread.messages), [thread.messages]);
  // Texto pronto (da calculadora ou escrito) que ainda não saiu: avisa antes de fechar.
  const hasUnsentText = replyEn.trim().length > 0 && !isSending;
  const handleBack = () => {
    if (
      hasUnsentText &&
      !window.confirm('Este SMS AINDA NÃO FOI ENVIADO. Quer sair mesmo assim? (Para enviar: Enviar SMS e depois Confirmar.)')
    ) {
      return;
    }
    onBack();
  };
  const lastSentMessage = lastSentSid ? thread.messages.find((m) => m.sid === lastSentSid) : undefined;
  useEffect(() => {
    setAllowRepeat(false);
  }, [replyEn, thread.phone]);
  const canSend =
    status.twilioConfigured &&
    !thread.optedOut &&
    replyEn.trim().length > 0 &&
    !isSending &&
    (sameRecent.length === 0 || allowRepeat);

  const resetDraft = () => {
    setResult(null);
    setReplyEn('');
    setReplyPt('');
    setSuggestedEn('');
    setAiError(null);
    setConfirming(false);
    setSendError(null);
    setScheduleOffer(null);
    setRequestId(newRequestId());
    setBasedOnSids([]);
    setComposerOpen(false);
  };

  const handleGenerate = async () => {
    setAiError(null);
    setSentFeedback(null);
    setLastSentSid(null);
    setSendError(null);
    setConfirming(false);
    if (pending.length === 0) {
      setAiError('Ainda não há mensagem da cliente para responder.');
      return;
    }
    const clientMessage = pending.map(messageText).join('\n');
    const pendingSids = new Set(pending.map((m) => m.sid));
    const history = buildSmsHistoryTurns(thread.messages, pendingSids);
    const previousOutbound = thread.messages
      .filter((m) => m.direction === 'out')
      .map((m) => m.body.trim())
      .filter(Boolean)
      .slice(-6);

    let body: Record<string, unknown>;
    if (lead) {
      const pricing = resolveLeadPricingFromEngine(lead, config);
      const prices = computeNegotiationPrices(lead, config);
      body = buildCopilotRequestBody({
        lead,
        config,
        pricing,
        clientMessage,
        conversationHistory: [
          ...(lead.interactionHistory ?? []).filter((t) => t.kind !== 'client_note').slice(-6),
          ...history,
        ],
        previousOutboundMessages: [
          ...(lead.lastGeneratedMessage?.english ? [lead.lastGeneratedMessage.english] : []),
          ...previousOutbound,
        ],
        calendarAvailability: null,
        existingClientConcession: findClientConcession(lead, leads),
        idealPrice: prices.idealPrice,
        competitivePrice: prices.competitivePrice,
        minimumPrice: prices.minimumPrice,
        channel: 'sms',
      });
    } else {
      body = {
        channel: 'sms',
        unknownContact: true,
        clientMessage,
        clientName: '',
        companyFacts: config.companyFacts,
        ownerOrders: getCurrentOwnerOrders(),
        stage: 'Novo',
        priceAlreadySent: false,
        twoHourPackagePrice: config.negotiation.twoHourPackagePrice,
        previousOutboundMessages: previousOutbound,
        conversationHistory: history,
        concessionAlreadyUsedByClient: false,
        concession: null,
      };
    }

    setIsGenerating(true);
    try {
      const response = await apiFetch('/api/copilot-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = (await response.json().catch(() => ({}))) as CopilotApiPayload;
      if (!response.ok || (!payload.replyEnglish && !payload.needsDaniConfirmation)) {
        throw new Error(payload.error || 'O Claude não conseguiu sugerir uma resposta agora.');
      }
      const full = toCopilotResult(clientMessage, payload);
      setResult(full);
      setReplyEn(full.replyEnglish);
      setReplyPt(full.replyPortuguese);
      setSuggestedEn(full.replyEnglish);
      setBasedOnSids(pending.map((m) => m.sid));
      setRequestId(newRequestId());
      if (full.clientMessagePt && pending.length > 0) {
        onRememberTranslations({ [pending[pending.length - 1].sid]: full.clientMessagePt });
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Erro ao consultar o Claude.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleFirstMessage = async () => {
    setAiError(null);
    setSentFeedback(null);
    setLastSentSid(null);
    setSendError(null);
    setConfirming(false);
    setIsGenerating(true);
    try {
      const response = await apiFetch('/api/sms/first-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientName: lead?.clientName || newContact?.name || '',
          city: lead?.city || '',
          origin: lead?.origin || '',
          note: newContact?.note || '',
          companyFacts: config.companyFacts,
          ownerOrders: getCurrentOwnerOrders(),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        replyEnglish?: string;
        replyPortuguese?: string;
        error?: string;
      };
      if (!response.ok || !payload.replyEnglish) {
        throw new Error(payload.error || 'O Claude não conseguiu sugerir a mensagem agora.');
      }
      const en = buildFirstSmsDraft(payload.replyEnglish, true);
      setReplyEn(en);
      setSuggestedEn(en);
      setReplyPt(payload.replyPortuguese || '');
      setRequestId(newRequestId());
      setComposerOpen(true);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Erro ao consultar o Claude.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSend = async (schedule = false) => {
    if (!canSend) return;
    if (isTestPhone(thread.phone)) {
      // Lead de teste: número fictício, nada sai daqui.
      setSendError('Lead de TESTE: número fictício, o SMS NÃO foi enviado.');
      return;
    }
    setIsSending(true);
    setSendError(null);
    const textEn = finalText;
    try {
      const response = await apiFetch('/api/sms/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: thread.phone,
          body: textEn,
          humanConfirmed: true,
          clientRequestId: schedule ? `${requestId}-agendar` : requestId,
          ...(schedule ? { schedule: true, leadName: lead?.clientName || '' } : {}),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: SmsMessage;
        outsideWindow?: boolean;
        scheduled?: boolean;
        scheduledFor?: string;
      };
      if (response.status === 409 && payload.outsideWindow) {
        setScheduleOffer(payload.error || 'Fora do horário de envio.');
        setConfirming(false);
        return;
      }
      if (response.ok && payload.scheduled) {
        const at = payload.scheduledFor ? new Date(payload.scheduledFor) : null;
        resetDraft();
        setScheduleOffer(null);
        setSentFeedback(
          `Agendado: sai sozinho ${at ? at.toLocaleString('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : 'quando abrir o horário'}, mesmo com o app fechado. Se a cliente escrever antes, não sai. Para cancelar, use Descartar no cartão Atendimento automático.`
        );
        return;
      }
      if (!response.ok || !payload.ok || !payload.message) {
        throw new Error(payload.error || 'O SMS não foi enviado. Tente de novo.');
      }

      if (replyPt && !edited) {
        onRememberTranslations({ [payload.message.sid]: replyPt });
      }

      if (lead) {
        const basedOn = thread.messages.filter((m) => basedOnSids.includes(m.sid));
        const { updatedLead } = applySentReplyToLead({
          lead,
          config,
          today: getLocalDateString(),
          clientMessageEn: basedOn.map(messageText).join('\n'),
          result,
          replyEn: textEn,
          replyPt: edited ? '' : replyPt,
        });
        onUpdateLead(updatedLead);
      }

      onSent(payload.message);
      setLastSentSid(payload.message.sid);
      resetDraft();
      setSentFeedback(
        lead
          ? 'SMS enviado e registrado na conversa do lead.'
          : 'SMS enviado.'
      );
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Erro ao enviar o SMS.');
      setConfirming(false);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <>
      {/* Cabeçalho */}
      <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="button"
          onClick={handleBack}
          className="lg:hidden w-8 h-8 -ml-1 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100"
          aria-label="Voltar para a lista"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-slate-900 truncate">
            {lead?.clientName || formatUsPhone(thread.phone)}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {formatUsPhone(thread.phone)}
            {lead ? ` · ${lead.city || 'cidade não informada'} · ${lead.stage}` : ' · sem lead na calculadora'}
          </p>
        </div>
        {lead && (
          <button
            type="button"
            onClick={() => onOpenLead(lead.id)}
            className="text-xs font-semibold text-[#0B6273] hover:underline"
          >
            Abrir lead
          </button>
        )}
        <label className="flex items-center gap-1.5 text-xs text-slate-600">
          <Link2 className="w-3.5 h-3.5" />
          <select
            value={manuallyLinked && lead ? lead.id : ''}
            onChange={(e) => onLinkLead(e.target.value)}
            className="max-w-[180px] h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
            aria-label="Vincular a um lead"
          >
            <option value="">{lead && !manuallyLinked ? 'Vinculado pelo telefone' : 'Vincular a um lead…'}</option>
            {recentLeads.map((l) => (
              <option key={l.id} value={l.id}>
                {l.clientName || 'Sem nome'} · {l.city || '—'}
              </option>
            ))}
          </select>
        </label>
      </div>

      {thread.optedOut && (
        <div className="mx-4 mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          Esta cliente respondeu STOP e não quer mais receber SMS. O envio fica bloqueado até ela
          mandar START.
        </div>
      )}

      {repeatedGroups.length > 0 && (
        <div className="mx-4 mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <div>
            <p className="font-semibold">Mensagem repetida para este número (últimos 7 dias).</p>
            {repeatedGroups.map((g) => (
              <p key={g[0].sid}>
                {g.length} vezes o mesmo texto: {g.map((m) => formatWhen(m.at)).join(', ')}. Confira antes de
                enviar outra.
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Mensagens */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-slate-50/60 max-h-[420px]">
        {thread.messages.map((m) => {
          const kind = smsKeywordKind(m.body);
          const isIn = m.direction === 'in';
          const pt = translations[m.sid];
          return (
            <div key={m.sid} className={`flex ${isIn ? 'justify-start' : 'justify-end'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm shadow-xs ${
                  isIn
                    ? 'bg-white border border-slate-200 text-slate-900 rounded-bl-sm'
                    : 'bg-[#0B6273] text-white rounded-br-sm'
                }`}
              >
                <p className="whitespace-pre-wrap break-words">{messageText(m) || '(sem texto)'}</p>
                {pt && (
                  <p className={`mt-1.5 pt-1.5 border-t text-xs whitespace-pre-wrap ${isIn ? 'border-slate-100 text-slate-600' : 'border-white/20 text-white/85'}`}>
                    <span className="font-semibold">PT:</span> {pt}
                  </p>
                )}
                {kind && (
                  <p className={`mt-1 text-[11px] font-semibold ${isIn ? 'text-rose-700' : ''}`}>
                    {kind === 'opt_out'
                      ? 'Pediu para parar de receber SMS (o Twilio já respondeu automaticamente).'
                      : kind === 'opt_in'
                      ? 'Voltou a aceitar SMS.'
                      : 'Pediu ajuda (o Twilio já respondeu automaticamente).'}
                  </p>
                )}
                <p className={`mt-1 text-[10px] tabular-nums flex flex-wrap items-center gap-1 ${isIn ? 'text-slate-400' : 'text-white/70'}`}>
                  <span>{formatWhen(m.at)}</span>
                  {!isIn && m.status && <DeliveryBadge status={m.status} />}
                  {m.errorCode ? <span>· erro {m.errorCode} ({smsFailureReason(m.errorCode)})</span> : null}
                </p>
              </div>
            </div>
          );
        })}
        {thread.messages.length === 0 && (
          <p className="text-center text-xs text-slate-500 py-6">
            Nenhuma mensagem com este número ainda. A primeira sai daqui, pelo número da empresa.
          </p>
        )}
        <div ref={endRef} />
      </div>

      {/* Resposta */}
      <div className="border-t border-slate-200 p-4 space-y-3">
        {lastFailure && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 flex gap-2" data-testid="sms-last-failure">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>
                {lastFailure.failedCount > 1
                  ? `Os últimos ${lastFailure.failedCount} SMS não chegaram`
                  : 'O último SMS não chegou'}
                : {lastFailure.reason}
                {lastFailure.code ? ` (erro ${lastFailure.code})` : ''}.
              </strong>{' '}
              {lastFailure.advice}
            </span>
          </div>
        )}
        {!result && !composerOpen && (
          <div className="flex flex-wrap items-center gap-2">
            {isFirstMessage && pending.length === 0 ? (
            <button
              type="button"
              onClick={() => void handleFirstMessage()}
              disabled={isGenerating || !status.claudeConfigured || thread.optedOut}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#0C232B] text-white text-sm font-semibold hover:bg-[#123844] disabled:opacity-50"
            >
              {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {isGenerating ? 'Claude está escrevendo…' : 'Claude escreve a 1ª mensagem'}
            </button>
            ) : (
            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={
                isGenerating || pending.length === 0 || !status.claudeConfigured || thread.optedOut
              }
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#0C232B] text-white text-sm font-semibold hover:bg-[#123844] disabled:opacity-50"
            >
              {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {isGenerating ? 'Claude está escrevendo…' : 'Pedir resposta ao Claude'}
            </button>
            )}
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="h-10 px-3 rounded-xl text-sm text-slate-600 hover:bg-slate-100"
            >
              Escrever eu mesmo
            </button>
            {thread.lastDirection === 'in' && !thread.optedOut && (
              <span className="text-xs text-amber-700">A cliente está esperando resposta.</span>
            )}
          </div>
        )}

        {aiError && <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">{aiError}</p>}
        {sentFeedback && (
          <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> {sentFeedback}
            {lastSentMessage && (
              <span className="ml-1">
                Status agora: <DeliveryBadge status={lastSentMessage.status} light />
              </span>
            )}
          </p>
        )}

        {result && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs text-slate-700">
            {result.clientMessagePt && (
              <p>
                <span className="font-semibold text-slate-900">A cliente disse: </span>
                {result.clientMessagePt}
              </p>
            )}
            {result.realIntentPt && (
              <p>
                <span className="font-semibold text-slate-900">O que ela quer: </span>
                {result.realIntentPt}
              </p>
            )}
            {result.nextMoveHintPt && (
              <p>
                <span className="font-semibold text-slate-900">Dica: </span>
                {result.nextMoveHintPt}
              </p>
            )}
          </div>
        )}

        {result?.needsDaniConfirmation && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>Confirmar com a Dani antes de responder.</strong>{' '}
              {result.confirmWithDaniReasonPt || 'A pergunta da cliente não está nos Fatos da Empresa.'}{' '}
              O Claude não escreveu resposta para não inventar. Se quiser, escreva você mesmo abaixo.
            </span>
          </div>
        )}

        {fromCalculator && !result && composerOpen && (
          <p className="text-xs text-[#0B6273] bg-[#E7F3F5] border border-[#0B6273]/20 rounded-lg p-2.5">
            <strong className="block text-rose-700">Ainda NÃO enviado.</strong>
            Orçamento da calculadora pronto. Confira o texto e clique em <strong>Enviar SMS</strong> e depois em <strong>Confirmar</strong>.
            Ele sai pelo número da empresa e a resposta da cliente aparece aqui.
            {thread.messages.length === 0 && ' Primeira mensagem para este número: o aviso "Reply STOP to opt out." vai no final.'}
          </p>
        )}

        {(result || composerOpen) && (
          <div className="space-y-2">
            <label className="block">
              <span className="text-xs font-semibold text-slate-900">
                Resposta em inglês (é isto que vai para a cliente)
              </span>
              <textarea
                value={replyEn}
                onChange={(e) => {
                  setReplyEn(e.target.value);
                  setConfirming(false);
                }}
                rows={fromCalculator ? 9 : 4}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6273]/40"
                placeholder="Escreva ou ajuste a resposta em inglês"
              />
            </label>
            <div className="flex flex-wrap justify-between gap-2 text-[11px] text-slate-500">
              <span>
                {segments.chars} caracteres · {segments.segments} {segments.segments === 1 ? 'SMS' : 'SMS cobrados'}
                {segments.unicode ? ' (tem acento ou emoji, cada SMS leva menos texto)' : ''}
              </span>
              {suggestedEn && <span>Sugerido pelo Claude</span>}
            </div>
            {isFirstMessage && finalText !== replyEn.trim() && (
              <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-2">
                Primeira mensagem para este número: "{SMS_OPT_OUT_NOTICE}" vai no final automaticamente.
              </p>
            )}

            {replyPt && (
              <div className="rounded-xl border border-[#0B6273]/20 bg-[#E7F3F5] p-3 text-sm text-slate-800">
                <p className="text-xs font-semibold text-[#0B6273] mb-1">Em português, para você conferir</p>
                <p className="whitespace-pre-wrap">{replyPt}</p>
                {edited && (
                  <p className="mt-1.5 text-[11px] text-amber-800">
                    Você mudou o texto em inglês. Esta tradução é da sugestão original do Claude.
                  </p>
                )}
              </div>
            )}

            {violations.length > 0 && (
              <ul className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5 space-y-0.5 list-disc list-inside">
                {violations.map((v) => (
                  <li key={v}>{v}</li>
                ))}
              </ul>
            )}

            {sendError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                {sendError}
                {!isTestPhone(thread.phone) && ' Confira a conversa acima antes de tentar de novo.'}
              </p>
            )}

            {scheduleOffer && (
              <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5 space-y-2">
                <p className="font-semibold">{scheduleOffer}</p>
                <button
                  type="button"
                  onClick={() => void handleSend(true)}
                  disabled={!canSend}
                  className="inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700 disabled:opacity-50"
                >
                  {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Confirmar: agendar para quando abrir o horário
                </button>
              </div>
            )}

            {sameRecent.length > 0 && (
              <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5 space-y-1.5">
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" /> Esta mesma mensagem já foi enviada para este número
                  {' '}({sameRecent.map((m) => formatWhen(m.at)).join(', ')}).
                </p>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={allowRepeat}
                    onChange={(e) => setAllowRepeat(e.target.checked)}
                  />
                  Sim, quero enviar de novo
                </label>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {!confirming ? (
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  disabled={!canSend}
                  className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#0B6273] text-white text-sm font-semibold hover:bg-[#09525F] disabled:opacity-50"
                >
                  <Send className="w-4 h-4" /> Enviar SMS
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void handleSend()}
                    disabled={!canSend}
                    className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    {isSending ? 'Enviando…' : `Confirmar envio para ${formatUsPhone(thread.phone)}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    disabled={isSending}
                    className="h-10 px-3 rounded-xl text-sm text-slate-600 hover:bg-slate-100"
                  >
                    Voltar
                  </button>
                </>
              )}
              {!result && isFirstMessage && suggestedEn && (
                <button
                  type="button"
                  onClick={() => void handleFirstMessage()}
                  disabled={isSending || isGenerating}
                  className="inline-flex items-center gap-1 h-10 px-3 rounded-xl text-sm text-slate-600 hover:bg-slate-100"
                >
                  {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  Outra versão
                </button>
              )}
              {result && (
                <button
                  type="button"
                  onClick={() => void handleGenerate()}
                  disabled={isSending || isGenerating}
                  className="inline-flex items-center gap-1 h-10 px-3 rounded-xl text-sm text-slate-600 hover:bg-slate-100"
                >
                  {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  Outra versão
                </button>
              )}
              <button
                type="button"
                onClick={resetDraft}
                disabled={isSending}
                className="inline-flex items-center gap-1 h-10 px-3 rounded-xl text-sm text-slate-500 hover:bg-slate-100 ml-auto"
              >
                <X className="w-4 h-4" /> Descartar
              </button>
            </div>
            {!status.twilioConfigured && (
              <p className="text-[11px] text-slate-500">O botão Enviar só funciona depois que o Twilio for ligado no servidor.</p>
            )}
          </div>
        )}
      </div>
    </>
  );
};
