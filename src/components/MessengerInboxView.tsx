import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  Facebook,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import { CopilotAnalysisResult, PricingConfig } from '../types/pricing';
import {
  MessengerInboxState,
  MessengerMessage,
  MessengerThread,
  messengerUnread,
} from '../hooks/useMessengerInbox';
import { apiFetch } from '../utils/apiClient';
import { CopilotApiPayload, toCopilotResult } from '../utils/copilotRequest';
import { getCurrentOwnerOrders } from '../utils/claudeOrders';
import { buildMessengerFormQuote, isAutoOutbound, looksLikeFormLead } from '../utils/messengerFormLead';

const MAX_CHARS = 2000;

interface MessengerInboxViewProps {
  inbox: MessengerInboxState;
  config: PricingConfig;
  /** Abrir esta conversa (vindo do lead ou do Mandar hoje). */
  focusPsid?: { psid: string; nonce: number } | null;
  /** Lead que mandou o formulário do anúncio pelo Messenger: abre na calculadora. */
  onOpenFormLead?: (formText: string, name: string, receivedAt: string) => void;
}

function formatWhen(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const sameDay = dt.toDateString() === new Date().toDateString();
  return sameDay
    ? dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : dt.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** "faltam 5 h" / "faltam 40 min" até fechar a janela de 24 h. */
function timeLeft(untilIso: string | null, now: number): string {
  if (!untilIso) return '';
  const ms = new Date(untilIso).getTime() - now;
  if (ms <= 0) return '';
  const h = Math.floor(ms / 3_600_000);
  if (h >= 1) return `faltam ${h} h`;
  return `faltam ${Math.max(1, Math.round(ms / 60_000))} min`;
}

function messageLabel(m: MessengerMessage): string {
  if (m.text) return m.text;
  if (isAutoOutbound(m)) return '(resposta automática do Facebook)';
  if (m.attachments.some((a) => a.kind === 'image')) return '(foto)';
  if (m.attachments.length > 0) return '(arquivo)';
  return '(sem texto)';
}

function newRequestId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Histórico em turnos (cliente -> resposta) para o Claude, sem as mensagens novas. */
function buildHistory(messages: MessengerMessage[], excludeIds: Set<string>) {
  const turns: Array<{ createdAt: string; clientMessageEn: string; sentReplyEn: string }> = [];
  let current: { createdAt: string; client: string[]; reply: string[] } | null = null;
  for (const m of messages) {
    if (excludeIds.has(m.id) || !m.text) continue;
    if (m.direction === 'in') {
      if (current && current.reply.length > 0) {
        turns.push({ createdAt: current.createdAt, clientMessageEn: current.client.join('\n'), sentReplyEn: current.reply.join('\n') });
        current = null;
      }
      if (!current) current = { createdAt: m.at, client: [], reply: [] };
      current.client.push(m.text);
    } else {
      if (!current) current = { createdAt: m.at, client: [], reply: [] };
      current.reply.push(m.text);
    }
  }
  if (current) {
    turns.push({ createdAt: current.createdAt, clientMessageEn: current.client.join('\n'), sentReplyEn: current.reply.join('\n') });
  }
  return turns.slice(-10);
}

export const MessengerInboxView: React.FC<MessengerInboxViewProps> = ({ inbox, config, focusPsid = null, onOpenFormLead }) => {
  const { configured, threads, loading, error, readMap, refresh, markRead } = inbox;
  const [selectedPsid, setSelectedPsid] = useState<string | null>(focusPsid?.psid ?? null);
  useEffect(() => {
    if (focusPsid?.psid) setSelectedPsid(focusPsid.psid);
  }, [focusPsid]);
  const selected = threads.find((t) => t.psid === selectedPsid) ?? null;

  useEffect(() => {
    if (selected) markRead(selected.psid);
    // marca como lida quando abre ou quando chega mensagem nova na conversa aberta
  }, [selected?.psid, selected?.lastAt, markRead]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      {configured === false && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" /> Falta ligar o Facebook no servidor
          </p>
          <p className="mt-1">O Messenger usa o mesmo token dos leads do Facebook (META_PAGE_ACCESS_TOKEN).</p>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden grid lg:grid-cols-[320px_1fr] min-h-[520px]">
        <aside className={`border-r border-slate-100 flex-col min-h-0 ${selected ? 'hidden lg:flex' : 'flex'}`}>
          <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2">
            <Facebook className="w-4 h-4 text-[#1877F2]" />
            <p className="text-sm font-bold text-slate-900 flex-1">Messenger da Página</p>
            <button
              type="button"
              onClick={() => void refresh(true)}
              disabled={loading}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-40"
              aria-label="Atualizar Messenger"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
          {error && (
            <p className="mx-3 mt-3 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">{error}</p>
          )}
          <div className="flex-1 overflow-y-auto">
            {threads.length === 0 && !error && (
              <p className="p-5 text-sm text-slate-500">
                {loading ? 'Carregando…' : 'Nenhuma conversa no Messenger da Página ainda.'}
              </p>
            )}
            {threads.map((t) => {
              const unread = messengerUnread(t, readMap);
              const last = [...t.messages].reverse().find((m) => !isAutoOutbound(m)) ?? t.messages[t.messages.length - 1];
              return (
                <button
                  key={t.psid}
                  type="button"
                  onClick={() => setSelectedPsid(t.psid)}
                  className={`w-full text-left px-4 py-3 border-b border-slate-100 transition-colors ${
                    t.psid === selectedPsid ? 'bg-[#E7F3F5]' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-sm truncate ${unread > 0 ? 'font-bold text-slate-900' : 'font-medium text-slate-800'}`}>
                      {t.name}
                    </span>
                    <span className="text-[11px] text-slate-500 shrink-0 tabular-nums">{formatWhen(t.lastAt)}</span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500 truncate">
                      {last?.direction === 'out' ? 'Você: ' : ''}
                      {last ? messageLabel(last) : ''}
                    </span>
                    {unread > 0 ? (
                      <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#1877F2] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                        {unread}
                      </span>
                    ) : !t.canReply ? (
                      <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 rounded px-1.5 shrink-0">+24 h</span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        <section className={`min-w-0 min-h-0 flex-col ${selected ? 'flex' : 'hidden lg:flex'}`}>
          {selected ? (
            <MessengerPane
              key={selected.psid}
              thread={selected}
              config={config}
              claudeConfigured={inbox.claudeConfigured}
              onOpenFormLead={onOpenFormLead}
              onBack={() => setSelectedPsid(null)}
              onSent={(message) => {
                inbox.addLocalOutbound(selected.psid, message);
                markRead(selected.psid);
                window.setTimeout(() => void refresh(true), 2500);
              }}
            />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-500">
              <Facebook className="w-10 h-10 text-slate-300 mb-3" />
              <p className="text-sm font-medium text-slate-700">Escolha uma conversa do Messenger</p>
              <p className="text-xs mt-1 max-w-sm">
                O Claude sugere a resposta. Nada sai sem você clicar em Enviar e Confirmar. A Meta só deixa
                responder até 24 h depois da última mensagem da cliente.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

const MessengerPane: React.FC<{
  thread: MessengerThread;
  config: PricingConfig;
  claudeConfigured: boolean;
  onOpenFormLead?: (formText: string, name: string, receivedAt: string) => void;
  onBack: () => void;
  onSent: (message: MessengerMessage) => void;
}> = ({ thread, config, claudeConfigured, onOpenFormLead, onBack, onSent }) => {
  const [result, setResult] = useState<CopilotAnalysisResult | null>(null);
  const [reply, setReply] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [useInbox, setUseInbox] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sentFeedback, setSentFeedback] = useState<string | null>(null);
  const [requestId, setRequestId] = useState(newRequestId);
  const [now, setNow] = useState(() => Date.now());
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [thread.messages.length]);

  const windowOpen = Boolean(thread.replyUntil && new Date(thread.replyUntil).getTime() > now);

  // Mensagens da cliente depois da última resposta da Página. A resposta automática
  // do Facebook (bolha sem texto) não conta: a cliente continua esperando a Dany.
  const pending = useMemo(() => {
    const out: MessengerMessage[] = [];
    for (let i = thread.messages.length - 1; i >= 0; i--) {
      const m = thread.messages[i];
      if (isAutoOutbound(m)) continue;
      if (m.direction === 'out') break;
      out.unshift(m);
    }
    return out;
  }, [thread.messages]);

  // Formulário do anúncio que chegou pelo Messenger e ninguém respondeu ainda:
  // a resposta certa é a 1ª mensagem com preço (a mesma da calculadora).
  const formLead = useMemo(() => {
    const hasRealOutbound = thread.messages.some((m) => m.direction === 'out' && !isAutoOutbound(m));
    if (hasRealOutbound) return null;
    return pending.find((m) => m.direction === 'in' && looksLikeFormLead(m.text)) ?? null;
  }, [thread.messages, pending]);

  const clientName = thread.name === 'Cliente do Messenger' ? '' : thread.name;

  const handleFormFirstMessage = (): boolean => {
    if (!formLead) return false;
    try {
      const quote = buildMessengerFormQuote(formLead.text, config, formLead.at, clientName);
      if (quote.missingHouseSize || !quote.english.trim() || quote.finalPrimaryPrice <= 0) return false;
      setResult({
        ...toCopilotResult(formLead.text, { replyEnglish: quote.english, replyPortuguese: quote.portuguese }),
        clientMessagePt: 'Mandou o formulário do anúncio do Facebook pelo Messenger.',
        realIntentPt: `Quer orçamento. Preço da tabela: $${quote.finalPrimaryPrice}${
          quote.finalRecurringPrice ? `, depois $${quote.finalRecurringPrice} por visita` : ''
        }.`,
      });
      setReply(quote.english);
      setRequestId(newRequestId());
      setAiNote('1ª mensagem com o preço da tabela, igual à da calculadora. Confira antes de enviar.');
      return true;
    } catch (err) {
      console.error('1ª mensagem do formulário (Messenger):', err);
      return false;
    }
  };

  const handleGenerate = async () => {
    setAiError(null);
    setAiNote(null);
    setSentFeedback(null);
    if (formLead && handleFormFirstMessage()) return;
    const clientMessage = pending.map(messageLabel).join('\n').trim();
    if (!clientMessage) {
      setAiError('Não há mensagem nova da cliente para responder. Use "Escrever eu mesmo".');
      return;
    }
    setIsGenerating(true);
    try {
      const pendingIds = new Set(pending.map((m) => m.id));
      const response = await apiFetch('/api/copilot-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: 'messenger',
          unknownContact: true,
          clientMessage,
          clientName,
          companyFacts: config.companyFacts,
          ownerOrders: getCurrentOwnerOrders(),
          stage: 'Novo',
          priceAlreadySent: false,
          twoHourPackagePrice: config.negotiation.twoHourPackagePrice,
          previousOutboundMessages: thread.messages.filter((m) => m.direction === 'out' && m.text).map((m) => m.text).slice(-6),
          conversationHistory: buildHistory(thread.messages, pendingIds),
          concessionAlreadyUsedByClient: false,
          concession: null,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as CopilotApiPayload;
      if (!response.ok || (!payload.replyEnglish && !payload.needsDaniConfirmation)) {
        throw new Error(
          payload.error ||
            (response.status === 429 || response.status === 503
              ? 'O Claude está ocupado agora. Tente de novo em 1 minuto.'
              : 'O Claude não conseguiu sugerir uma resposta agora.')
        );
      }
      const full = toCopilotResult(clientMessage, payload);
      setResult(full);
      setReply(full.replyEnglish);
      setRequestId(newRequestId());
      if (formLead) {
        setAiNote('O formulário não trouxe quartos e banheiros, então o Claude não pôs preço. Abra na calculadora para mandar o orçamento.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setAiError(
        `Não deu para o Claude escrever a resposta. ${
          /failed to fetch|network/i.test(msg) ? 'Sem conexão com o servidor.' : msg || 'Erro ao consultar o Claude.'
        } Tente de novo ou use "Escrever eu mesmo".`
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const text = reply.trim();
  const canSend = windowOpen && text.length > 0 && text.length <= MAX_CHARS && !isSending;

  const handleSend = async () => {
    if (!canSend) return;
    setIsSending(true);
    setSendError(null);
    setUseInbox(false);
    try {
      const response = await apiFetch('/api/messenger/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ psid: thread.psid, text, humanConfirmed: true, clientRequestId: requestId }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: MessengerMessage;
        useInbox?: boolean;
      };
      if (payload.useInbox) setUseInbox(true);
      if (!response.ok || !payload.ok || !payload.message) {
        throw new Error(payload.error || 'A mensagem não foi enviada. Tente de novo.');
      }
      onSent(payload.message);
      setReply('');
      setResult(null);
      setComposerOpen(false);
      setConfirming(false);
      setRequestId(newRequestId());
      setSentFeedback('Enviado pelo Messenger.');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Erro ao enviar.');
      setConfirming(false);
    } finally {
      setIsSending(false);
    }
  };

  // Plano B: copia a resposta e abre a Caixa de entrada da Meta (Business Suite),
  // onde a Dani cola e envia. Nada é enviado pelo app.
  const copyAndOpenInbox = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
    window.open('https://business.facebook.com/latest/inbox/messenger', '_blank', 'noopener');
  };

  return (
    <>
      <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="lg:hidden w-8 h-8 -ml-1 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100"
          aria-label="Voltar para a lista"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-slate-900 truncate">{thread.name}</p>
          <p className="text-xs text-slate-500 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            {windowOpen
              ? `Pode responder por aqui (${timeLeft(thread.replyUntil, now)})`
              : 'Passou de 24 h: responda pelo app do Messenger'}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-slate-50/60 max-h-[420px]">
        {thread.messages.map((m) => {
          const isIn = m.direction === 'in';
          return (
            <div key={m.id} className={`flex ${isIn ? 'justify-start' : 'justify-end'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm shadow-xs ${
                  isIn ? 'bg-white border border-slate-200 text-slate-900 rounded-bl-sm' : 'bg-[#1877F2] text-white rounded-br-sm'
                }`}
              >
                {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
                {m.attachments.map((a, i) =>
                  a.kind === 'image' ? (
                    <a key={i} href={a.url} target="_blank" rel="noopener noreferrer" className="block mt-1">
                      <img src={a.url} alt="Foto enviada pela cliente" className="max-h-48 rounded-lg" referrerPolicy="no-referrer" />
                    </a>
                  ) : (
                    <a key={i} href={a.url} target="_blank" rel="noopener noreferrer" className="block mt-1 underline text-xs">
                      {a.name}
                    </a>
                  )
                )}
                {!m.text && m.attachments.length === 0 && (
                  <p className="italic opacity-70">
                    {isAutoOutbound(m) ? 'Resposta automática do Facebook' : '(sem texto)'}
                  </p>
                )}
                <p className={`mt-1 text-[10px] tabular-nums ${isIn ? 'text-slate-400' : 'text-white/70'}`}>{formatWhen(m.at)}</p>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <div className="border-t border-slate-200 p-4 space-y-3">
        {!windowOpen && (
          <p className="text-xs text-slate-700 bg-slate-100 border border-slate-200 rounded-lg p-2.5">
            A Meta só deixa responder por aqui até 24 h depois da última mensagem da cliente. Responda pelo app
            do Messenger ou Business Suite, ou peça o telefone para seguir por SMS.
          </p>
        )}

        {windowOpen && formLead && !result && !reply && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 space-y-2">
            <p>
              <strong>Lead novo do anúncio:</strong> ela mandou o formulário por aqui. A bolha azul sem texto é a
              resposta automática do Facebook, a Dany ainda não respondeu.
            </p>
            {onOpenFormLead && (
              <button
                type="button"
                onClick={() => onOpenFormLead(formLead.text, clientName, formLead.at)}
                className="font-semibold text-emerald-800 underline"
              >
                Abrir na calculadora (salva o lead)
              </button>
            )}
          </div>
        )}

        {windowOpen && !result && !reply && !composerOpen && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={isGenerating || pending.length === 0 || (!claudeConfigured && !formLead)}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#0C232B] text-white text-sm font-semibold hover:bg-[#123844] disabled:opacity-50"
            >
              {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {isGenerating
                ? 'Claude está escrevendo…'
                : formLead
                ? 'Escrever 1ª mensagem com preço'
                : 'Pedir resposta ao Claude'}
            </button>
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="h-10 px-3 rounded-xl text-sm text-slate-600 hover:bg-slate-100"
            >
              Escrever eu mesmo
            </button>
            {pending.length > 0 && <span className="text-xs text-amber-700">A cliente está esperando resposta.</span>}
            {pending.length === 0 && (
              <span className="text-xs text-slate-500">A última mensagem é sua: o Claude espera a cliente responder.</span>
            )}
            {pending.length > 0 && !claudeConfigured && !formLead && (
              <span className="text-xs text-rose-700">O Claude não está ligado no servidor (falta a chave).</span>
            )}
          </div>
        )}

        {aiNote && <p className="text-xs text-slate-700 bg-slate-100 border border-slate-200 rounded-lg p-2.5">{aiNote}</p>}

        {aiError && <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">{aiError}</p>}
        {sentFeedback && (
          <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> {sentFeedback}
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
            {result.replyPortuguese && (
              <p>
                <span className="font-semibold text-slate-900">Resposta em português: </span>
                {result.replyPortuguese}
              </p>
            )}
            {result.needsDaniConfirmation && (
              <p className="text-amber-800">
                <strong>Confirmar com a Dani antes de responder.</strong> {result.confirmWithDaniReasonPt}
              </p>
            )}
          </div>
        )}

        {windowOpen && (result || reply || composerOpen) && (
          <div className="space-y-2">
            <textarea
              value={reply}
              onChange={(e) => {
                setReply(e.target.value);
                setConfirming(false);
              }}
              rows={4}
              className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#1877F2]/30"
              placeholder="Resposta em inglês para a cliente"
            />
            <div className="flex flex-wrap items-center gap-2">
              {!confirming ? (
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  disabled={!canSend}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#1877F2] text-white text-sm font-semibold disabled:opacity-50"
                >
                  <Send className="w-4 h-4" /> Enviar pelo Messenger
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void handleSend()}
                    disabled={!canSend}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-emerald-600 text-white text-sm font-semibold disabled:opacity-50"
                  >
                    {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    Confirmar envio
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    className="h-10 px-3 rounded-xl text-sm text-slate-600 hover:bg-slate-100"
                  >
                    Voltar
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setReply('');
                  setResult(null);
                  setAiNote(null);
                  setComposerOpen(false);
                  setConfirming(false);
                }}
                className="h-10 px-3 rounded-xl text-sm text-slate-500 hover:bg-slate-100"
              >
                Descartar
              </button>
              <span className={`text-[11px] ml-auto ${text.length > MAX_CHARS ? 'text-rose-700' : 'text-slate-400'}`}>
                {text.length}/{MAX_CHARS}
              </span>
            </div>
            {sendError && <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">{sendError}</p>}
            {sendError && useInbox && text.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyAndOpenInbox()}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold"
                >
                  <Copy className="w-4 h-4" /> Copiar e abrir a Caixa de entrada
                </button>
                {copied && <span className="text-xs text-emerald-700">Copiado. Abra a conversa de {thread.name} e cole.</span>}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
};
