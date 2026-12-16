import { useEffect, useId, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  COMING_SOON,
  effectivePlanStatus,
  PLAN_FEATURES,
  PLAN_LABELS,
  PLAN_LIMITS,
  PLAN_MONTHLY_PRICE_USD,
  type Feature,
  type PlanId,
  type PlanStatus,
} from '../../shared/plans';
import { BillingError, openBillingPortal, startCheckout } from '../utils/billing';
import type { WorkspaceMe } from '../utils/workspace';
import CalcCard from './CalcCard';

const PLAN_IDS = Object.keys(PLAN_LABELS) as PlanId[];
const DAY_MS = 24 * 60 * 60 * 1000;
const PRIMARY_BUTTON =
  'h-10 px-4 rounded-lg bg-[#0B6273] text-white text-sm font-semibold hover:bg-[#084E5C] disabled:opacity-60';
const BANNER_BUTTON =
  'inline-flex items-center h-9 px-3.5 rounded-xl bg-[#0B6273] text-white text-xs font-semibold hover:bg-[#084E5C] disabled:opacity-60 shrink-0';

/** "30 de dezembro"; o ano só aparece quando não é o atual. */
function formatDay(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  });
}

/** "US$ 39" ou "US$ 79,99": centavos só quando o preço tem. */
function formatPrice(plan: PlanId): string {
  const price = PLAN_MONTHLY_PRICE_USD[plan];
  return price.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: Number.isInteger(price) ? 0 : 2,
  });
}

/** O que o plano libera, tirado de PLAN_LIMITS e PLAN_FEATURES. */
function planPerks(plan: PlanId): string[] {
  const { members, aiActionsPerMonth } = PLAN_LIMITS[plan];
  const featureNames: Record<Feature, string> = {
    ai: `${aiActionsPerMonth.toLocaleString('pt-BR')} ações de IA por mês`,
    leadIntake: 'Captação de leads',
    calendar: 'Google Agenda',
    team: 'Equipe: convites, papéis e escala',
    automations: 'Atendimento automático',
    sms: 'Conversas por SMS',
  };
  const soon = (text: string, ready: boolean) => (ready ? text : `${text} (em breve)`);
  return [
    members === 1 ? '1 usuária' : soon(`Até ${members} usuárias`, !COMING_SOON.includes('team')),
    ...PLAN_FEATURES[plan].map((feature) => soon(featureNames[feature], !COMING_SOON.includes(feature))),
  ];
}

/** O status que vale agora: o teste grátis pode ter vencido com o app aberto (o /api/me é de antes). */
function statusNow({ planStatus, trialEndsAt, billing }: WorkspaceMe['workspace']): PlanStatus {
  const trialEndMs = trialEndsAt ? Date.parse(trialEndsAt) : null;
  return effectivePlanStatus(planStatus, trialEndMs, billing.subscribed, Date.now()) as PlanStatus;
}

/** A situação do plano numa frase; no pagamento pendente, a equipe é mandada falar com a dona. */
function planSummary(workspace: WorkspaceMe['workspace'], role: WorkspaceMe['role']): string {
  const { plan, trialEndsAt, billing } = workspace;
  const name = PLAN_LABELS[plan];
  const until = trialEndsAt ? ` até ${formatDay(trialEndsAt)}` : '';
  const ending = billing.cancelAt ? `, termina em ${formatDay(billing.cancelAt)}.` : null;
  switch (statusNow(workspace)) {
    case 'trialing':
      return billing.subscribed
        ? `Plano ${name}, teste grátis${until}${ending ?? ': a primeira cobrança é nesse dia.'}`
        : `Teste grátis do ${name}${until}.`;
    case 'active':
      return `Plano ${name} ativo${
        ending ?? (billing.currentPeriodEnd ? `. Próxima cobrança em ${formatDay(billing.currentPeriodEnd)}.` : '.')
      }`;
    case 'past_due':
      return role === 'owner'
        ? `Pagamento pendente do plano ${name}: atualize o cartão para não perder o acesso.`
        : `Pagamento pendente do plano ${name}: avise a dona da empresa.`;
    default:
      return 'Sem plano ativo: a IA e os recursos pagos estão bloqueados.';
  }
}

/** Pede a URL da Stripe e vai para ela; o botão fica ocupado até a página trocar. */
function useStripeRedirect(onRefreshMe: () => Promise<unknown>) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [alreadySubscribed, setAlreadySubscribed] = useState(false);
  useEffect(() => {
    // Voltar da Stripe pelo botão do navegador pode restaurar a página como saiu: botão ocupado e plano antigo.
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setBusy(null);
      void onRefreshMe();
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, [onRefreshMe]);
  const go = async (key: string, getUrl: () => Promise<string>) => {
    setBusy(key);
    setError(null);
    try {
      window.location.assign(await getUrl());
    } catch (err) {
      const billingError = err instanceof BillingError ? err : new BillingError();
      if (billingError.code === 'already_subscribed') {
        setAlreadySubscribed(true);
        // O servidor já gravou a assinatura que achou na Stripe: o resto do app (abas, aviso) passa a vê-la.
        void onRefreshMe();
      }
      setError(billingError.message);
      setBusy(null);
    }
  };
  return { busy, error, alreadySubscribed, go };
}

interface PlanSectionProps {
  me: WorkspaceMe;
  /** Recado da volta da Stripe ("Atualizando a sua assinatura…", "Assinatura confirmada."). */
  notice: string | null;
  /** runWithSettingsGuard do App: com Ajustes não salvos, pergunta antes de sair da página. */
  guard: (action: () => void) => void;
  /** Relê o /api/me sem desmontar o app. */
  onRefreshMe: () => Promise<unknown>;
}

/** Plano e assinatura, no topo das Configurações: a dona assina ou abre o Portal da Stripe; a equipe só vê. */
export function PlanSection({ me, notice, guard, onRefreshMe }: PlanSectionProps) {
  const titleId = useId();
  const { workspace } = me;
  const status = statusNow(workspace);
  const { busy, error, alreadySubscribed, go } = useStripeRedirect(onRefreshMe);
  // Pelo guarda do App, e não pelo aviso do navegador: cancelado lá, o botão ficaria preso em "Abrindo…".
  const open = (key: string, getUrl: () => Promise<string>) => guard(() => void go(key, getUrl));
  // 409 already_subscribed: a assinatura existe, mesmo que este /api/me ainda não saiba.
  const subscribed = workspace.billing.subscribed || alreadySubscribed;
  // Ativo sem assinatura na Stripe é cortesia (como a empresa nº 1): não há o que assinar.
  const courtesy = status === 'active' && !subscribed;
  return (
    <CalcCard>
      <section aria-labelledby={titleId} className="p-4 sm:p-6 space-y-4">
        <div>
          <h2 id={titleId} className="text-lg font-semibold text-slate-900">
            Plano e assinatura
          </h2>
          <p className="text-sm text-slate-600 mt-1">{planSummary(workspace, me.role)}</p>
        </div>
        {notice && (
          <p role="status" className="text-sm font-medium text-[#0B6273]">
            {notice}
          </p>
        )}
        {me.role !== 'owner' ? (
          <p className="text-sm text-slate-600">Só a dona da empresa muda o plano.</p>
        ) : subscribed ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <button
              type="button"
              disabled={busy !== null}
              aria-busy={busy === 'portal'}
              onClick={() => open('portal', openBillingPortal)}
              className={PRIMARY_BUTTON}
            >
              {busy === 'portal' ? 'Abrindo…' : 'Gerenciar assinatura'}
            </button>
            <span className="text-sm text-slate-500">Trocar de plano, cartão, faturas ou cancelar.</span>
          </div>
        ) : courtesy ? null : (
          <>
            {status === 'trialing' && workspace.trialEndsAt && (
              <p className="text-sm text-slate-600">
                Você só paga quando o teste grátis terminar ({formatDay(workspace.trialEndsAt)}).
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {PLAN_IDS.map((plan) => (
                <div key={plan} className="rounded-lg border border-slate-200 p-4 flex flex-col gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">{PLAN_LABELS[plan]}</h3>
                    <p className="text-sm text-slate-600">
                      <span className="text-xl font-semibold text-slate-900">{formatPrice(plan)}</span> por mês
                    </p>
                  </div>
                  <ul className="flex-1 list-disc pl-5 space-y-1 text-sm text-slate-600">
                    {planPerks(plan).map((perk) => (
                      <li key={perk}>{perk}</li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    disabled={busy !== null}
                    aria-busy={busy === plan}
                    onClick={() => open(plan, () => startCheckout(plan))}
                    className={`w-full ${PRIMARY_BUTTON}`}
                  >
                    {busy === plan ? 'Abrindo…' : `Assinar ${PLAN_LABELS[plan]}`}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
        {error && (
          <p role="alert" className="text-sm font-medium text-amber-800">
            {error}
          </p>
        )}
      </section>
    </CalcCard>
  );
}

/** Aviso no topo do app, só para a dona: pagamento pendente, sem plano ou teste grátis no fim (até 3 dias). */
export function PlanBanner({
  me,
  onSeePlans,
  onRefreshMe,
}: {
  me: WorkspaceMe;
  onSeePlans: () => void;
  onRefreshMe: () => Promise<unknown>;
}) {
  const { busy, error, go } = useStripeRedirect(onRefreshMe);
  const { trialEndsAt, billing } = me.workspace;
  const planStatus = statusNow(me.workspace);
  const trialEnding =
    planStatus === 'trialing' &&
    !billing.subscribed &&
    trialEndsAt !== null &&
    Date.parse(trialEndsAt) - Date.now() <= 3 * DAY_MS;
  const message =
    planStatus === 'past_due'
      ? 'Pagamento pendente: atualize o cartão para não perder o acesso.'
      : planStatus === 'canceled'
        ? 'Sem plano ativo: a IA e os recursos pagos estão bloqueados.'
        : trialEnding
          ? `Seu teste grátis termina em ${formatDay(trialEndsAt)}.`
          : null;
  if (me.role !== 'owner' || !message) return null;
  return (
    <div className="mb-5 p-3.5 rounded-2xl bg-amber-50 border border-amber-300 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
          <span>{message}</span>
        </div>
        {planStatus === 'past_due' ? (
          <button
            type="button"
            disabled={busy !== null}
            aria-busy={busy !== null}
            onClick={() => void go('portal', openBillingPortal)}
            className={BANNER_BUTTON}
          >
            {busy ? 'Abrindo…' : 'Atualizar cartão'}
          </button>
        ) : (
          <button type="button" onClick={onSeePlans} className={BANNER_BUTTON}>
            Ver planos
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs sm:text-sm font-medium text-amber-900">
          {error}
        </p>
      )}
    </div>
  );
}
