import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Hand,
  Mail,
  MessageSquare,
  Pause,
  Phone,
  Play,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import { apiFetch } from '../utils/apiClient';
import { formatUsPhone } from '../utils/smsInbox';
import { useGmailStatus } from '../utils/gmailConnect';
import { OWNER_ONLY_NOTE } from '../utils/workspace';

type SmsMode = 'off' | 'approve' | 'auto_delay';

interface AutopilotSettings {
  paused: boolean;
  smsMode: SmsMode;
  autoFollowUps: boolean;
  ownerAlerts: boolean;
  autoSendDelayMinutes: number;
  emailFooterAddress: string;
  messengerEnabled: boolean;
  windowStartHour: number;
  firstStartHour?: number;
  windowEndHour: number;
  sendOnSunday: boolean;
  autoCallOnRequest: boolean;
  autoEmailOnSmsFail?: boolean;
  autoFirstEmail?: boolean;
  autoFirstSms?: boolean;
  dailyCap: number;
  perContactCap: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

interface AutopilotItem {
  id: string;
  phone: string;
  kind: 'reply' | 'followup' | 'handoff' | 'call_request' | 'stop' | 'failed' | 'first' | 'none';
  status: 'draft' | 'needs_dany' | 'sending' | 'sent' | 'discarded' | 'resolved' | 'superseded';
  reasons: string[];
  clientText: string;
  clientTextPt: string;
  followUpStep: number | null;
  draftEn: string;
  draftPt: string;
  leadName: string;
  email?: string;
  emailSentAt?: string;
  leadCreatedAt?: string;
  leadSource?: string;
  callId?: string;
  callAt?: string;
  sendAfter: string | null;
  scheduledBy?: string;
  autoBlockedReason: string;
  sentBy: string;
  error: string;
  createdAt: string;
  updatedAt: string;
}

interface AutopilotStateDto {
  settings: AutopilotSettings;
  items: AutopilotItem[];
  stats: { autoSent: number; drafted: number; handoffs: number; callRequests: number; stops: number };
  lastTickAt: string | null;
  lastTickSummary: string;
  withinWindow: boolean;
  withinFirstWindow?: boolean;
  windowLabel?: string;
  problem: string;
  contextUpdatedAt: string | null;
  contextLeads: number;
}

const MODE_LABELS: Record<SmsMode, string> = {
  off: 'Desligado',
  approve: 'Aprovar com 1 clique',
  auto_delay: 'Automático (com espera)',
};

const KIND_LABELS: Record<AutopilotItem['kind'], string> = {
  reply: 'Resposta pronta',
  followup: 'Seguimento pronto',
  handoff: 'Precisa de você',
  call_request: 'Pediu ligação',
  stop: 'Pediu STOP',
  failed: 'SMS não chegou',
  first: 'Lead novo: 1ª mensagem',
  none: '',
};

const KIND_STYLES: Record<AutopilotItem['kind'], string> = {
  reply: 'bg-emerald-100 text-emerald-800',
  followup: 'bg-sky-100 text-sky-800',
  handoff: 'bg-amber-100 text-amber-900',
  call_request: 'bg-fuchsia-100 text-fuchsia-800',
  stop: 'bg-slate-200 text-slate-700',
  failed: 'bg-red-100 text-red-800',
  first: 'bg-violet-100 text-violet-800',
  none: '',
};

const STATE_POLL_MS = 30_000;
const TICK_EVERY_MS = 120_000;

function timeLabel(iso: string | null): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

interface AutopilotCardProps {
  enabled: boolean;
  onOpenSmsConversation: (phone: string) => void;
  /** Só informa (para o número no menu): quantas esperam você e se está pausado. */
  onSummary?: (summary: { openCount: number; paused: boolean }) => void;
  /** Equipe (staff): responde os itens, mas não muda modo, horário, Gmail nem Vapi (rotas só da dona). */
  readOnly?: boolean;
}

/**
 * Cartão "Atendimento automático (SMS)". O motor prepara as respostas e os
 * seguimentos; aqui a Dany confere e envia com 1 clique, passa para ela mesma
 * ("Eu assumo") ou descarta. "Pausar tudo" para o motor na hora.
 */
export const AutopilotCard: React.FC<AutopilotCardProps> = ({ enabled, onOpenSmsConversation, onSummary, readOnly = false }) => {
  const [state, setState] = useState<AutopilotStateDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const gmail = useGmailStatus(enabled);
  const [footerDraft, setFooterDraft] = useState<string | null>(null);
  const [vapi, setVapi] = useState<{ configured: boolean; hasKey: boolean } | null>(null);
  const [vapiKeyDraft, setVapiKeyDraft] = useState('');
  const [vapiMsg, setVapiMsg] = useState<string | null>(null);
  const [testPhone, setTestPhone] = useState('');
  const [testConfirm, setTestConfirm] = useState(false);
  const testCall = async () => {
    setVapiMsg(null);
    try {
      const r = await apiFetch('/api/vapi/test-call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: testPhone, humanConfirmed: true }),
      });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(d.error || 'Não consegui ligar.');
      setVapiMsg('Ligação de teste feita: atenda e faça de conta que é o Michael, lead do Facebook pedindo deep clean.');
    } catch (err) {
      setVapiMsg(err instanceof Error ? err.message : 'Não consegui ligar.');
    } finally {
      setTestConfirm(false);
    }
  };
  useEffect(() => {
    if (!enabled) return;
    apiFetch('/api/vapi/status')
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (r.ok) setVapi(d);
        else setVapiMsg(d.error || 'Não consegui ler a ligação da IA agora.');
      })
      .catch(() => setVapiMsg('Não consegui ler a ligação da IA agora.'));
  }, [enabled]);
  const saveVapiKey = async (remove = false) => {
    setVapiMsg(null);
    try {
      const r = await apiFetch('/api/vapi/key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(remove ? { remove: true } : { apiKey: vapiKeyDraft.trim() }),
      });
      const d = (await r.json().catch(() => ({}))) as { error?: string; configured?: boolean; hasKey?: boolean };
      if (!r.ok) throw new Error(d.error || 'Não consegui salvar.');
      setVapi({ configured: Boolean(d.configured), hasKey: Boolean(d.hasKey) });
      setVapiKeyDraft('');
      setVapiMsg(remove ? 'Chave removida.' : 'Chave salva no servidor.');
    } catch (err) {
      setVapiMsg(err instanceof Error ? err.message : 'Não consegui salvar.');
    }
  };
  const lastTick = useRef(0);

  const load = useCallback(async () => {
    try {
      const response = await apiFetch('/api/autopilot/state');
      const payload = (await response.json().catch(() => ({}))) as AutopilotStateDto & { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Erro ao ler o atendimento automático.');
      setState(payload);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Erro ao ler o atendimento automático.');
    }
  }, []);

  const runTick = useCallback(async () => {
    lastTick.current = Date.now();
    setChecking(true);
    try {
      await apiFetch('/api/autopilot/tick-app', { method: 'POST' });
    } catch {
      // A próxima rodada tenta de novo.
    } finally {
      setChecking(false);
      await load();
    }
  }, [load]);

  useEffect(() => {
    if (!enabled) return;
    load();
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      load();
    }, STATE_POLL_MS);
    return () => window.clearInterval(timer);
  }, [enabled, load]);

  // Com o app aberto, o próprio app pede uma rodada a cada 2 min (o agendador de fora faz o resto).
  useEffect(() => {
    if (!enabled || !state) return;
    if (state.settings.paused || state.settings.smsMode === 'off') return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastTick.current < TICK_EVERY_MS - 5000) return;
      runTick();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [enabled, state, runTick]);

  useEffect(() => {
    if (!state || !onSummary) return;
    onSummary({
      openCount: (state.items || []).filter(
        (i) => i.status === 'draft' || i.status === 'needs_dany' || i.status === 'sending'
      ).length,
      paused: Boolean(state.settings?.paused),
    });
  }, [state, onSummary]);

  const saveSettings = async (patch: Partial<AutopilotSettings>) => {
    setBusy('settings');
    setActionError(null);
    try {
      const response = await apiFetch('/api/autopilot/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Não consegui salvar.');
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Não consegui salvar.');
    } finally {
      setBusy(null);
    }
  };

  const changeMode = (mode: SmsMode) => {
    if (mode === 'auto_delay') {
      const ok = window.confirm(
        `Ligar o modo AUTOMÁTICO?\n\nAs respostas simples vão sair SOZINHAS para as clientes, ${state?.settings.autoSendDelayMinutes ?? 2} minuto(s) depois de prontas, a QUALQUER hora quando a cliente acabou de escrever. 1ª mensagem, seguimentos e ligação da IA só no horário de envio (${state?.windowLabel || '9h às 20h, seg a sáb'}, lei de CT). Desconto, reclamação, agendamento, "me liga" e STOP continuam com você.\n\nVocê pode voltar para "Aprovar com 1 clique" ou "Pausar tudo" a qualquer hora.`
      );
      if (!ok) return;
    }
    saveSettings({ smsMode: mode });
  };

  const act = async (
    item: AutopilotItem,
    action: 'send' | 'send_email' | 'email_stop' | 'call_ai' | 'discard' | 'resolve' | 'takeover'
  ) => {
    setBusy(item.id);
    setActionError(null);
    try {
      const text = edits[item.id] ?? item.draftEn;
      const response = await apiFetch(`/api/autopilot/items/${encodeURIComponent(item.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          action === 'send' || action === 'send_email' || action === 'call_ai'
            ? { action, text, humanConfirmed: true }
            : { action }
        ),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string; reconnect?: boolean };
      if (payload.reconnect) void gmail.reload();
      if (!response.ok) throw new Error(payload.error || 'Não consegui concluir.');
      setConfirmingId(null);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Não consegui concluir.');
    } finally {
      setBusy(null);
    }
  };

  if (!enabled) return null;

  const settings = state?.settings;
  const open = (state?.items || []).filter(
    (i) => i.status === 'draft' || i.status === 'needs_dany' || i.status === 'sending'
  );
  const recent = (state?.items || []).filter((i) => i.status === 'sent').slice(0, 3);
  const paused = Boolean(settings?.paused);
  const settingsLocked = busy === 'settings' || readOnly;

  return (
    <section id="atendimentoAutomatico" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Bot className="w-5 h-5 text-emerald-700" /> Atendimento automático (SMS)
          </h2>
          <p className="text-sm text-slate-600">
            {settings
              ? paused
                ? 'PAUSADO: nada é preparado nem enviado.'
                : settings.smsMode === 'off'
                ? 'Desligado.'
                : settings.smsMode === 'approve'
                ? 'Prepara as respostas. Nada sai sem o seu clique.'
                : `Cliente escreveu: responde sozinho em ${settings.autoSendDelayMinutes ?? 2} min, a qualquer hora. 1ª mensagem, seguimentos e ligação da IA: só ${state?.windowLabel || '9h às 20h'} (lei de CT).`
              : loadError || 'Carregando…'}
          </p>
        </div>
        {settings && (
          <button
            type="button"
            id="autopilotPauseAll"
            onClick={() => saveSettings({ paused: !paused })}
            disabled={settingsLocked}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold text-white ${
              paused ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'
            } disabled:opacity-50`}
          >
            {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            {paused ? 'Retomar' : 'Pausar tudo'}
          </button>
        )}
      </div>

      {loadError && settings && <p className="text-sm text-red-600">{loadError}</p>}
      {state?.problem && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> O motor não roda: {state.problem}.
        </p>
      )}
      {settings && readOnly && <p className="text-xs text-slate-500">{OWNER_ONLY_NOTE}</p>}
      {state && !state.contextUpdatedAt && (
        <p className="text-xs text-slate-500">Enviando os preços e as configurações da calculadora para o motor…</p>
      )}

      {settings && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="inline-flex items-center gap-2">
            <span className="font-medium text-slate-700">Modo:</span>
            <select
              id="autopilotMode"
              value={settings.smsMode}
              disabled={settingsLocked}
              onChange={(e) => changeMode(e.target.value as SmsMode)}
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            >
              {(Object.keys(MODE_LABELS) as SmsMode[]).map((m) => (
                <option key={m} value={m}>
                  {MODE_LABELS[m]}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.ownerAlerts}
              disabled={settingsLocked}
              onChange={(e) => saveSettings({ ownerAlerts: e.target.checked })}
            />
            Me avisar por SMS quando precisar de mim
          </label>
          <label className="inline-flex items-center gap-2">
            <span className="font-medium text-slate-700">Espera antes de enviar:</span>
            <select
              id="autopilotDelay"
              value={settings.autoSendDelayMinutes ?? 2}
              disabled={settingsLocked}
              onChange={(e) => saveSettings({ autoSendDelayMinutes: Number(e.target.value) })}
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            >
              {[1, 2, 3, 5, 10].map((m) => (
                <option key={m} value={m}>
                  {m} min
                </option>
              ))}
            </select>
          </label>
          <label className="inline-flex items-center gap-2" title="Lei de Connecticut: mensagem e ligação de venda só das 9h às 20h no horário da cliente.">
            <span className="font-medium text-slate-700">Horário para mensagens que nós começamos:</span>
            <select
              id="autopilotWindowStart"
              value={settings.windowStartHour ?? 9}
              disabled={settingsLocked}
              onChange={(e) => saveSettings({ windowStartHour: Number(e.target.value) })}
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            >
              {[9, 10, 11, 12].map((h) => (
                <option key={h} value={h}>
                  {h}h
                </option>
              ))}
            </select>
            <span>às</span>
            <select
              id="autopilotWindowEnd"
              value={settings.windowEndHour ?? 20}
              disabled={settingsLocked}
              onChange={(e) => saveSettings({ windowEndHour: Number(e.target.value) })}
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            >
              {[17, 18, 19, 20].map((h) => (
                <option key={h} value={h}>
                  {h}h
                </option>
              ))}
            </select>
            <span className="text-xs text-slate-500">(seguimento, promoção e ligação; lei de CT: 9h às 20h no máximo. Resposta a quem escreveu sai a qualquer hora.)</span>
          </label>
          <label className="inline-flex items-center gap-2 flex-wrap">
            <span className="font-medium text-slate-700">1ª resposta a quem pediu orçamento no formulário, a partir das:</span>
            <select
              id="autopilotFirstStart"
              value={settings.firstStartHour ?? 9}
              disabled={settingsLocked}
              onChange={(e) => saveSettings({ firstStartHour: Number(e.target.value) })}
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            >
              {[7, 8, 9, 10].map((h) => (
                <option key={h} value={h}>
                  {h}h
                </option>
              ))}
            </select>
            {(settings.firstStartHour ?? 9) < 9 && (
              <span className="text-xs text-amber-700">
                Antes das 9h é decisão do dono: a regra de CT é 9h e o mínimo federal é 8h. Vale só para a 1ª resposta ao pedido; seguimentos continuam a partir das 9h.
              </span>
            )}
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(settings.sendOnSunday)}
              disabled={settingsLocked}
              onChange={(e) => saveSettings({ sendOnSunday: e.target.checked })}
            />
            Enviar também no domingo
          </label>
          {settings.smsMode === 'auto_delay' && (
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoFollowUps}
                disabled={settingsLocked}
                onChange={(e) => saveSettings({ autoFollowUps: e.target.checked })}
              />
              Seguimentos (dia 1, 3, 7) também sozinhos
            </label>
          )}
          <button
            type="button"
            onClick={runTick}
            disabled={checking || paused || settings.smsMode === 'off'}
            className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 disabled:opacity-40"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} /> Verificar agora
          </button>
        </div>
      )}

      {state && (
        <p className="text-xs text-slate-500">
          Hoje: {state.stats.drafted} preparadas, {state.stats.autoSent} enviadas sozinhas, {state.stats.handoffs} para você
          {state.stats.callRequests ? `, ${state.stats.callRequests} ${state.stats.callRequests === 1 ? 'pediu' : 'pediram'} ligação` : ''}
          {state.stats.stops ? `, ${state.stats.stops} STOP` : ''}.
          {state.lastTickAt ? ` Última verificação ${timeLabel(state.lastTickAt)}.` : ''}
          {!state.withinWindow ? ` Agora: só responde quem escreveu; 1ª mensagem e seguimento esperam ${state.windowLabel || '9h às 20h, seg a sáb'}.` : ''}
        </p>
      )}

      {settings && (
        <fieldset disabled={readOnly} className="min-w-0 rounded-lg border border-slate-200 bg-white/70 p-3 space-y-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Mail className="w-4 h-4 text-slate-600" />
            <span className="font-medium text-slate-700">E-mail:</span>
            {gmail.status?.connected ? (
              <>
                <span className="text-emerald-800">sai do {gmail.status.senderEmail}</span>
                <button
                  type="button"
                  onClick={() => gmail.disconnect()}
                  disabled={gmail.busy}
                  className="text-xs text-slate-500 underline"
                >
                  Desconectar
                </button>
              </>
            ) : gmail.status && !gmail.status.configured ? (
              <span className="text-slate-500">ainda não conectado.</span>
            ) : (
              <button
                type="button"
                id="autopilotConnectGmail"
                onClick={gmail.connect}
                disabled={gmail.busy || !gmail.status}
                className="rounded-lg bg-slate-800 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
              >
                Conectar o Gmail da empresa
              </button>
            )}
          </div>
          {gmail.error && <p className="text-xs text-red-600">{gmail.error}</p>}
          <label className="flex flex-wrap items-center gap-2">
            <span className="text-slate-700">Endereço no rodapé do e-mail (exigido por lei):</span>
            <input
              id="autopilotEmailFooter"
              type="text"
              value={footerDraft ?? settings.emailFooterAddress ?? ''}
              onChange={(e) => setFooterDraft(e.target.value)}
              placeholder="Ex.: 123 Main St, Danbury, CT 06810 (pode ser caixa postal)"
              className="min-w-[16rem] flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm"
            />
            {footerDraft !== null && footerDraft !== (settings.emailFooterAddress ?? '') && (
              <button
                type="button"
                onClick={async () => {
                  await saveSettings({ emailFooterAddress: footerDraft });
                  setFooterDraft(null);
                }}
                disabled={settingsLocked}
                className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
              >
                Salvar endereço
              </button>
            )}
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              id="autopilotMessenger"
              checked={Boolean(settings.messengerEnabled)}
              disabled={settingsLocked}
              onChange={(e) => saveSettings({ messengerEnabled: e.target.checked })}
            />
            <span>
              Responder também no <strong>Messenger</strong>{' '}
              <span className="text-xs text-slate-500">(só envia depois que a Meta aprovar o app; até lá dá erro no envio)</span>
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Phone className="w-4 h-4 text-slate-600" />
            <span className="font-medium text-slate-700">Ligação da IA:</span>
            {vapi?.hasKey ? (
              <>
                <span className="text-emerald-800">chave da Vapi salva</span>
                <button type="button" onClick={() => saveVapiKey(true)} className="text-xs text-slate-500 underline">
                  Remover chave
                </button>
                <input
                  id="autopilotTestCallPhone"
                  inputMode="tel"
                  value={testPhone}
                  onChange={(e) => {
                    setTestPhone(e.target.value);
                    setTestConfirm(false);
                  }}
                  placeholder="Seu número para teste"
                  className="w-40 rounded-md border border-slate-300 px-2 py-1 text-sm"
                />
                <button
                  type="button"
                  onClick={() => (testConfirm ? void testCall() : setTestConfirm(true))}
                  disabled={testPhone.replace(/\D/g, '').length < 10}
                  className="rounded-lg bg-fuchsia-700 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {testConfirm ? 'Confirmar ligação de teste' : 'Testar ligação no meu número'}
                </button>
              </>
            ) : vapi && (
              <>
                <input
                  id="autopilotVapiKey"
                  type="password"
                  autoComplete="off"
                  value={vapiKeyDraft}
                  onChange={(e) => setVapiKeyDraft(e.target.value)}
                  placeholder="Cole a chave PRIVADA da Vapi"
                  className="min-w-[14rem] rounded-md border border-slate-300 px-2 py-1 text-sm"
                />
                <button
                  type="button"
                  onClick={() => saveVapiKey(false)}
                  disabled={!vapiKeyDraft.trim()}
                  className="rounded-lg bg-slate-800 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Salvar chave
                </button>
              </>
            )}
          </div>
          {vapiMsg && <p className="text-xs text-slate-600">{vapiMsg}</p>}
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              id="autopilotFirstEmail"
              checked={settings.autoFirstEmail !== false}
              disabled={settingsLocked}
              onChange={(e) => saveSettings({ autoFirstEmail: e.target.checked })}
            />
            Lead novo com e-mail: a 1ª mensagem vai por e-mail sozinha, na hora, a qualquer hora (1 vez por lead)
            {!(gmail.status?.connected && settings.emailFooterAddress) && (
              <span className="text-xs text-amber-700">· precisa do Gmail conectado e do endereço do rodapé</span>
            )}
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              id="autopilotFirstSms"
              checked={Boolean(settings.autoFirstSms)}
              disabled={settingsLocked}
              onChange={(e) => saveSettings({ autoFirstSms: e.target.checked })}
            />
            Lead novo com telefone: a 1ª mensagem vai por SMS sozinha, sem clique (9h às 20h; chegou de madrugada, sai às 9h)
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              id="autopilotEmailOnFail"
              checked={settings.autoEmailOnSmsFail !== false}
              disabled={settingsLocked}
              onChange={(e) => saveSettings({ autoEmailOnSmsFail: e.target.checked })}
            />
            SMS não chegou e o lead tem e-mail: manda o mesmo texto por e-mail sozinho (1 vez por lead)
            {!(gmail.status?.connected && settings.emailFooterAddress) && (
              <span className="text-xs text-amber-700">· precisa do Gmail conectado e do endereço do rodapé</span>
            )}
          </label>
          {vapi?.hasKey && settings.smsMode === 'auto_delay' && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                id="autopilotAutoCall"
                checked={Boolean(settings.autoCallOnRequest)}
                disabled={settingsLocked}
                onChange={(e) => saveSettings({ autoCallOnRequest: e.target.checked })}
              />
              Quando a cliente pedir ligação, a IA liga sozinha (no horário de envio)
            </label>
          )}
        </fieldset>
      )}

      {actionError && <p className="text-sm text-red-600">{actionError}</p>}

      {state && open.length === 0 && (
        <p className="text-sm text-slate-600 bg-white/70 border border-slate-200 rounded-lg p-3">
          Nada esperando você agora.
        </p>
      )}

      <div className="space-y-3">
        {open.map((item) => {
          const text = edits[item.id] ?? item.draftEn;
          const isDraft = item.status === 'draft';
          const isMessenger = item.phone.startsWith('fb:');
          const contact = isMessenger ? 'Messenger' : item.phone ? formatUsPhone(item.phone) : item.email || '';
          const who = item.leadName ? `${item.leadName} · ${contact}` : contact;
          const emailReady = Boolean(gmail.status?.connected && settings?.emailFooterAddress);
          // Resposta a quem escreveu há pouco (até 2 h) sai na hora, mesmo fora do horário (o servidor confere).
          const recentReply = item.kind === 'reply' && Date.now() - Date.parse(item.createdAt) < 2 * 60 * 60_000;
          const openNow = item.kind === 'first' ? state?.withinFirstWindow ?? state?.withinWindow : state?.withinWindow;
          const smsBlockedByHour = Boolean(state && !openNow) && !recentReply;
          const canEmail = isDraft && item.kind === 'first' && Boolean(item.email) && !item.emailSentAt;
          return (
            <div key={item.id} className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4 space-y-2 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`text-xs font-bold rounded-full px-2 py-0.5 ${KIND_STYLES[item.kind]}`}>
                  {item.status === 'sending' ? 'Enviando…' : KIND_LABELS[item.kind]}
                </span>
                <span className="font-semibold text-slate-900">{who}</span>
                <span className="text-xs text-slate-500">{timeLabel(item.createdAt)}</span>
              </div>
              {item.reasons.length > 0 && <p className="text-sm text-slate-700">Motivo: {item.reasons.join('; ')}.</p>}
              {item.kind === 'first' && item.leadCreatedAt && (
                <p className="text-xs text-slate-500">
                  Pediu orçamento: {item.leadSource || 'formulário'}, {new Date(item.leadCreatedAt).toLocaleString('pt-BR', { timeZone: 'America/New_York', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} (horário de CT)
                </p>
              )}
              {item.clientText && (
                <div className="text-sm bg-slate-50 rounded-lg p-2">
                  <p className="text-slate-800">“{item.clientText}”</p>
                  {item.clientTextPt && <p className="text-xs text-slate-500 mt-1">{item.clientTextPt}</p>}
                </div>
              )}
              {isDraft && (
                <>
                  <textarea
                    value={text}
                    onChange={(e) => {
                      setEdits((prev) => ({ ...prev, [item.id]: e.target.value }));
                      setConfirmingId(null);
                    }}
                    rows={item.kind === 'first' ? 7 : 3}
                    className="w-full rounded-lg border border-slate-300 p-2 text-sm"
                  />
                  {item.draftPt && <p className="text-xs text-slate-500">{item.draftPt}</p>}
                  {item.sendAfter && (
                    <p className="text-xs font-semibold text-emerald-800">
                      {item.scheduledBy ? 'Agendada: sai' : 'Sai'} sozinha às {timeLabel(item.sendAfter)} se nada mudar
                      {item.scheduledBy ? ', mesmo com o app fechado' : ''}. Para impedir, clique em Descartar.
                    </p>
                  )}
                  {item.autoBlockedReason && (
                    <p className="text-xs text-amber-800">Não saiu sozinho: {item.autoBlockedReason}</p>
                  )}
                </>
              )}
              {item.error && <p className="text-xs text-red-600">{item.error}</p>}
              {item.kind === 'first' && item.email && (
                <p className="text-xs text-slate-600">
                  E-mail da cliente: {item.email}
                  {item.emailSentAt && item.emailSentAt !== 'sending' ? ` (e-mail enviado ${timeLabel(item.emailSentAt)})` : ''}
                  {canEmail && !emailReady && ' · para mandar por e-mail, conecte o Gmail e preencha o endereço do rodapé acima'}
                  {canEmail && emailReady && item.phone && ' · se quiser os dois, mande o e-mail antes do SMS'}
                </p>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                {canEmail && emailReady &&
                  (confirmingId === `${item.id}:email` ? (
                    <button
                      type="button"
                      onClick={() => act(item, 'send_email')}
                      disabled={busy === item.id || !text.trim()}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-700 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" /> Confirmar e-mail
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingId(`${item.id}:email`)}
                      disabled={busy === item.id || !text.trim()}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      <Mail className="w-4 h-4" /> Enviar e-mail
                    </button>
                  ))}
                {isDraft && item.phone &&
                  (confirmingId === item.id ? (
                    <button
                      type="button"
                      onClick={() => act(item, 'send')}
                      disabled={busy === item.id || !text.trim()}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" /> {smsBlockedByHour ? 'Confirmar agendamento' : 'Confirmar envio'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingId(item.id)}
                      disabled={busy === item.id || !text.trim()}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />{' '}
                      {smsBlockedByHour
                        ? `${item.scheduledBy ? 'Reagendar' : 'Agendar'} para as ${item.kind === 'first' ? settings?.firstStartHour ?? 9 : settings?.windowStartHour ?? 9}h`
                        : 'Enviar'}
                    </button>
                  ))}
                {item.kind === 'call_request' && !isMessenger && vapi?.hasKey && !item.callAt &&
                  (confirmingId === `${item.id}:call` ? (
                    <button
                      type="button"
                      onClick={() => act(item, 'call_ai')}
                      disabled={busy === item.id}
                      className="inline-flex items-center gap-1 rounded-lg bg-fuchsia-800 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" /> Confirmar ligação da IA
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingId(`${item.id}:call`)}
                      disabled={busy === item.id}
                      className="inline-flex items-center gap-1 rounded-lg bg-fuchsia-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      <Bot className="w-4 h-4" /> IA liga agora
                    </button>
                  ))}
                {item.callAt && item.callAt !== 'calling' && (
                  <span className="text-xs font-semibold text-fuchsia-800 self-center">A IA ligou às {timeLabel(item.callAt)}</span>
                )}
                {item.kind === 'call_request' && !isMessenger && (
                  <a
                    href={`tel:${item.phone}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-fuchsia-600 px-3 py-1.5 text-sm font-semibold text-white"
                  >
                    <Phone className="w-4 h-4" /> Ligar
                  </a>
                )}
                {item.phone && (
                <button
                  type="button"
                  onClick={() => onOpenSmsConversation(item.phone)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700"
                >
                  <MessageSquare className="w-4 h-4" /> Ver conversa
                </button>
                )}
                {item.kind === 'first' && item.email && !item.emailSentAt && (
                  <button
                    type="button"
                    onClick={() => act(item, 'email_stop')}
                    disabled={busy === item.id}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-500"
                    title="Pediu para não receber e-mail"
                  >
                    Não mandar e-mail
                  </button>
                )}
                {item.phone && (
                <button
                  type="button"
                  onClick={() => act(item, 'takeover')}
                  disabled={busy === item.id}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700"
                  title="O motor fica 7 dias sem mexer nesta conversa"
                >
                  <Hand className="w-4 h-4" /> Eu assumo
                </button>
                )}
                <button
                  type="button"
                  onClick={() => act(item, isDraft ? 'discard' : 'resolve')}
                  disabled={busy === item.id || item.status === 'sending'}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-500"
                >
                  <X className="w-4 h-4" /> {isDraft ? 'Descartar' : 'Resolvido'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {recent.length > 0 && (
        <p className="text-xs text-slate-500">
          Últimas enviadas:{' '}
          {recent.map((i) => `${i.leadName || formatUsPhone(i.phone)} (${i.sentBy || '—'}, ${timeLabel(i.updatedAt)})`).join(' · ')}
        </p>
      )}
    </section>
  );
};
