import React, { useState } from 'react';
import { BarChart3, Bell, Facebook, FlaskConical, Loader2, RefreshCw, Trash2, X, Zap } from 'lucide-react';
import { askNotificationPermission, notificationsSupported } from '../utils/newLeadAlert';
import { FacebookLeadsState } from '../hooks/useFacebookLeads';
import { FacebookLead, formatLeadAge } from '../utils/facebookLeads';
import { isTestLead } from '../utils/testLead';
import { LeadResponsesState } from '../hooks/useLeadResponses';
import { LeadRespondedButton } from './LeadRespondedButton';
import { DaySummaryPanel } from './DaySummaryPanel';

interface FacebookLeadsCardProps {
  state: FacebookLeadsState;
  /** Preenche a calculadora com o lead (o orçamento aparece no cartão abaixo). */
  onOpenLead: (lead: FacebookLead) => void;
  /** Lead que está aberto agora na calculadora, para destacar. */
  openLeadId: string | null;
  /** "Respondido" e 2º aviso de 3 minutos. */
  responses: LeadResponsesState;
}

/** Abre/fecha a tela "Resumo do dia" (só números). */
const DaySummaryButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button
    type="button"
    onClick={onClick}
    title="Números de hoje: leads, respondidos em até 3 minutos, tempo mediano e sem resposta"
    className="inline-flex items-center gap-1 font-medium text-[#0B6273] hover:underline"
  >
    <BarChart3 className="w-3.5 h-3.5" />
    Resumo do dia
  </button>
);

const MAX_VISIBLE = 5;

/** Botão para o navegador deixar mostrar "Lead novo" na tela (só aparece se ainda não pediu). */
const EnableNotificationsButton: React.FC = () => {
  const [permission, setPermission] = useState(() =>
    notificationsSupported() ? Notification.permission : 'unsupported'
  );
  if (permission !== 'default') return null;
  return (
    <button
      type="button"
      onClick={async () => setPermission(await askNotificationPermission())}
      title="Mostra um aviso na tela quando chegar lead novo (com o app aberto)"
      className="inline-flex items-center gap-1 font-medium text-[#0B6273] hover:underline"
    >
      <Bell className="w-3.5 h-3.5" />
      Ativar aviso
    </button>
  );
};

/** Cria um lead fictício só neste aparelho, para treinar o fluxo. */
const CreateTestLeadButton: React.FC<{ onCreate: () => void }> = ({ onCreate }) => (
  <button
    type="button"
    onClick={onCreate}
    title="Cria o lead fictício 'Teste Cliente' só neste aparelho. Nenhum SMS é enviado para ele."
    className="inline-flex items-center gap-1 font-medium text-amber-700 hover:underline"
  >
    <FlaskConical className="w-3.5 h-3.5" />
    Lead de teste
  </button>
);

/**
 * Leads novos do formulário instantâneo do Facebook. Um toque em
 * "Fazer orçamento" preenche a calculadora; daí a Dani usa
 * "Enviar pelo chat" no cartão de orçamento. Nada é enviado daqui.
 */
export const FacebookLeadsCard: React.FC<FacebookLeadsCardProps> = ({ state, onOpenLead, openLeadId, responses }) => {
  const [showAll, setShowAll] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [testNotice, setTestNotice] = useState<string | null>(null);
  const { configured, pending, loading, error, refresh, mark, removeTestLead } = state;

  // Lead de teste: também conta os 3 minutos no servidor (aviso só para a Dany, nunca para cliente).
  const createTestLead = () => {
    pending.filter(isTestLead).forEach((l) => responses.forgetTestLead(l.id));
    const lead = state.createTestLead();
    setTestNotice(null);
    void responses.registerTestLead(lead).then((msg) => setTestNotice(msg));
  };
  const summary = showSummary ? <DaySummaryPanel onClose={() => setShowSummary(false)} /> : null;

  // Ainda não ligado no servidor: não ocupa espaço na tela da Dani.
  if (configured !== true && !pending.some(isTestLead)) return null;
  if (pending.length === 0 && !error) {
    return (
      <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 rounded-xl border border-slate-200 bg-white text-sm text-slate-600">
        <span className="flex items-center gap-2 font-semibold text-slate-800">
          <Facebook className="w-4 h-4 text-[#1877F2]" />
          Leads novos: nenhum agora
        </span>
        <span className="flex flex-wrap items-center gap-3">
          <DaySummaryButton onClick={() => setShowSummary((v) => !v)} />
          <CreateTestLeadButton onCreate={createTestLead} />
          <EnableNotificationsButton />
          <button
            type="button"
            onClick={() => void refresh(true)}
            disabled={loading}
            className="inline-flex items-center gap-1 font-medium text-[#0B6273] hover:underline disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Atualizar
          </button>
        </span>
      </div>
      {summary}
      </div>
    );
  }

  const visible = showAll ? pending : pending.slice(0, MAX_VISIBLE);

  return (
    <section
      aria-label="Leads novos do Facebook e do site"
      className="bg-white border-2 border-[#1877F2]/70 rounded-xl p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="calc-card-title flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Facebook className="w-5 h-5 text-[#1877F2]" />
          Leads novos
          {pending.length > 0 && (
            <span className="min-w-6 h-6 px-2 inline-flex items-center justify-center rounded-full bg-[#1877F2] text-white text-xs font-bold">
              {pending.length}
            </span>
          )}
        </p>
        <span className="flex flex-wrap items-center justify-end gap-3 text-xs">
          <DaySummaryButton onClick={() => setShowSummary((v) => !v)} />
          <CreateTestLeadButton onCreate={createTestLead} />
          <EnableNotificationsButton />
          <button
            type="button"
            onClick={() => void refresh(true)}
            disabled={loading}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0B6273] hover:underline disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Atualizar
          </button>
        </span>
      </div>

      {summary}

      {error && (
        <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
      {responses.error && (
        <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {responses.error}
        </p>
      )}
      {testNotice && (
        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{testNotice}</p>
      )}

      <ul className="space-y-2">
        {visible.map((lead) => {
          const place = [lead.city, lead.zip].filter(Boolean).join(' ');
          const details = lead.answers.map((a) => a.answer).filter(Boolean).join(' · ');
          const isOpen = openLeadId === lead.id;
          const isTest = isTestLead(lead);
          return (
            <li
              key={lead.id}
              className={`rounded-lg border p-3 ${
                isOpen ? 'border-[#0B6273] bg-[#0B6273]/5' : isTest ? 'border-amber-300 bg-amber-50/60' : 'border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 min-w-0">
                    <span className="truncate">{lead.name || lead.phone || 'Sem nome'}</span>
                    {isTest ? (
                      <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-200 text-amber-900">
                        TESTE
                      </span>
                    ) : (
                      <span
                        className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          lead.origin === 'site' ? 'bg-emerald-50 text-emerald-800' : 'bg-[#1877F2]/10 text-[#1877F2]'
                        }`}
                      >
                        {lead.origin === 'site' ? `Site · ${lead.originLabel || 'Formulário'}` : 'Facebook'}
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-slate-600">
                    {[place || 'cidade não informada', formatLeadAge(lead.createdAt)].filter(Boolean).join(' · ')}
                  </p>
                  {details && <p className="mt-1 text-xs text-slate-500 line-clamp-2">{details}</p>}
                  {isTest && (
                    <p className="mt-1 text-[11px] font-medium text-amber-800">
                      Lead fictício, só neste aparelho. Nenhum SMS é enviado para ele.
                    </p>
                  )}
                </div>
                {isTest ? (
                  <button
                    type="button"
                    onClick={() => {
                      responses.forgetTestLead(lead.id);
                      setTestNotice(null);
                      removeTestLead();
                    }}
                    aria-label="Apagar lead de teste"
                    title="Apagar lead de teste"
                    className="shrink-0 p-1.5 rounded-md text-amber-700 hover:text-red-700 hover:bg-amber-100"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                ) : (
                <button
                  type="button"
                  onClick={() => mark(lead.id, 'dispensado')}
                  aria-label={`Dispensar lead ${lead.name || ''}`.trim()}
                  title="Dispensar (some da lista neste aparelho)"
                  className="shrink-0 p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
                )}
              </div>
              <div className="mt-2 flex flex-col sm:flex-row sm:flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onOpenLead(lead)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-[#0B6273] text-white text-sm font-semibold hover:bg-[#094f5c]"
              >
                <Zap className="w-4 h-4" />
                Fazer orçamento
              </button>
              <LeadRespondedButton
                respondedAt={responses.responded[lead.id]}
                saving={responses.saving[lead.id]}
                late={responses.noReply.includes(lead.id)}
                onRespond={() => void responses.markResponded(lead, isTest)}
              />
              </div>
            </li>
          );
        })}
      </ul>

      {pending.length > MAX_VISIBLE && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="text-xs font-medium text-[#0B6273] hover:underline"
        >
          {showAll ? 'Mostrar menos' : `Ver todos (${pending.length})`}
        </button>
      )}
    </section>
  );
};
