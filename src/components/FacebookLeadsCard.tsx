import React, { useState } from 'react';
import { BarChart3, Bell, FlaskConical, Inbox, Loader2, RefreshCw, Trash2, X, Zap } from 'lucide-react';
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
    className="inline-flex items-center gap-1.5 h-9 font-medium text-slate-600 hover:text-slate-900"
  >
    <BarChart3 className="w-4 h-4" aria-hidden="true" />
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
      className="inline-flex items-center gap-1.5 h-9 font-medium text-slate-600 hover:text-slate-900"
    >
      <Bell className="w-4 h-4" aria-hidden="true" />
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
    className="inline-flex items-center gap-1.5 h-9 font-medium text-amber-700 hover:underline"
  >
    <FlaskConical className="w-4 h-4" aria-hidden="true" />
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
      <div className="p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
        <span className="calc-card-title flex items-center gap-2 text-base font-semibold text-slate-900">
          <Inbox className="w-[18px] h-[18px] text-slate-400 shrink-0" aria-hidden="true" />
          Leads novos: nenhum agora
        </span>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <DaySummaryButton onClick={() => setShowSummary((v) => !v)} />
          <CreateTestLeadButton onCreate={createTestLead} />
          <EnableNotificationsButton />
          <button
            type="button"
            onClick={() => void refresh(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 h-9 font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
            )}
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
      className="p-5 sm:p-6 space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="calc-card-title flex items-center gap-2 text-base font-semibold text-slate-900">
          <Inbox className="w-[18px] h-[18px] text-slate-400 shrink-0" aria-hidden="true" />
          Leads novos
          {pending.length > 0 && (
            <span className="font-normal text-slate-500 tabular-nums">
              {pending.length}
            </span>
          )}
        </p>
        <span className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-xs">
          <DaySummaryButton onClick={() => setShowSummary((v) => !v)} />
          <CreateTestLeadButton onCreate={createTestLead} />
          <EnableNotificationsButton />
          <button
            type="button"
            onClick={() => void refresh(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 h-9 font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
            )}
            Atualizar
          </button>
        </span>
      </div>

      {summary}

      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
      {responses.error && (
        <p role="alert" className="text-xs text-red-700">
          {responses.error}
        </p>
      )}
      {testNotice && (
        <p className="text-xs text-amber-700">{testNotice}</p>
      )}

      {/* -mx-3 + px-3: as linhas e o fundo do lead aberto vão um pouco além do texto. */}
      <ul className="-mx-3 divide-y divide-slate-100 border-t border-slate-100 empty:hidden">
        {visible.map((lead) => {
          const place = [lead.city, lead.zip].filter(Boolean).join(' ');
          const details = lead.answers.map((a) => a.answer).filter(Boolean).join(' · ');
          const isOpen = openLeadId === lead.id;
          const isTest = isTestLead(lead);
          return (
            <li
              key={lead.id}
              className={`px-3 py-3 ${isOpen ? 'bg-slate-50' : ''}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 min-w-0">
                    <span className="truncate">{lead.name || lead.phone || 'Sem nome'}</span>
                    {isTest ? (
                      <span className="shrink-0 text-[10px] font-bold text-amber-700">
                        TESTE
                      </span>
                    ) : (
                      <span className="shrink-0 text-[10px] font-semibold text-slate-500">
                        {lead.origin === 'site' ? `Site · ${lead.originLabel || 'Formulário'}` : 'Facebook'}
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-slate-600">
                    {[place || 'cidade não informada', formatLeadAge(lead.createdAt)].filter(Boolean).join(' · ')}
                  </p>
                  {details && <p className="mt-1 text-xs text-slate-500 line-clamp-2">{details}</p>}
                  {isTest && (
                    <p className="mt-1 text-[11px] font-medium text-amber-700">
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
                    className="shrink-0 h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                ) : (
                <button
                  type="button"
                  onClick={() => mark(lead.id, 'dispensado')}
                  aria-label={`Dispensar lead ${lead.name || ''}`.trim()}
                  title="Dispensar (some da lista neste aparelho)"
                  className="shrink-0 h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
                )}
              </div>
              <div className="mt-2 flex flex-col sm:flex-row sm:flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onOpenLead(lead)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-slate-300 bg-white text-[#0B6273] text-sm font-semibold hover:bg-slate-50"
              >
                <Zap className="w-4 h-4" aria-hidden="true" />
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
          className="h-9 text-xs font-medium text-[#0B6273] hover:underline"
        >
          {showAll ? 'Mostrar menos' : `Ver todos (${pending.length})`}
        </button>
      )}
    </section>
  );
};
