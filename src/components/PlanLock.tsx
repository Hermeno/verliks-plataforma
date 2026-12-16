import { useId } from 'react';
import { Lock } from 'lucide-react';
import { COMING_SOON, PLAN_FEATURES, PLAN_LABELS, type Feature } from '../../shared/plans';
import CalcCard from './CalcCard';

const FEATURE_LABELS: Record<Feature, string> = {
  // Masculino singular onde a frase diz "não está liberado" ou "faz parte".
  ai: 'O uso da inteligência artificial',
  leadIntake: 'A captação de leads',
  calendar: 'A Google Agenda',
  team: 'A equipe',
  automations: 'O atendimento automático',
  sms: 'O SMS com clientes',
};

/** Recurso fora do plano da empresa: na aba bloqueada ou depois de um 402 do servidor. */
export function PlanLock({
  feature,
  onClose,
  onSeePlans,
}: {
  feature: Feature;
  onClose?: () => void;
  /** Só para a dona (leva aos planos); sem ele, a tela pede para falar com a dona. */
  onSeePlans?: () => void;
}) {
  const titleId = useId();
  const label = FEATURE_LABELS[feature] ?? 'Este recurso';
  // Recurso que o plano de entrada também tem só fica bloqueado com o plano inativo.
  const proOnly = !PLAN_FEATURES.inicial.includes(feature);
  // Ainda não funciona em empresa nova (Fase 5): avisa e não leva para a venda.
  const comingSoon = COMING_SOON.includes(feature);
  const seePlans = comingSoon ? undefined : onSeePlans;
  return (
    <CalcCard>
      <section
        role={onClose ? 'dialog' : undefined}
        aria-modal={onClose ? true : undefined}
        aria-labelledby={titleId}
        className="p-5 sm:p-6 space-y-3"
      >
        <h2 id={titleId} className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <Lock className="w-[18px] h-[18px] text-slate-400 shrink-0" aria-hidden="true" />
          {comingSoon
            ? `Em breve no plano ${PLAN_LABELS.pro}`
            : proOnly
              ? `Disponível no plano ${PLAN_LABELS.pro}`
              : 'Fora do seu plano agora'}
        </h2>
        <p className="text-sm text-slate-600">
          {comingSoon
            ? `${label} chega em breve ao plano ${PLAN_LABELS.pro}.`
            : proOnly
              ? `${label} faz parte do plano ${PLAN_LABELS.pro}.`
              : `${label} não está liberado no plano da sua empresa agora.`}
          {!comingSoon && !seePlans && ' Peça para a dona da empresa mudar o plano.'}
        </p>
        {(onClose || seePlans) && (
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            {onClose && (
              <button
                type="button"
                autoFocus
                onClick={onClose}
                className="h-10 px-4 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Entendi
              </button>
            )}
            {seePlans && (
              <button
                type="button"
                onClick={seePlans}
                className="h-10 px-4 rounded-lg bg-[#0B6273] text-white text-sm font-semibold hover:bg-[#084E5C]"
              >
                Ver planos
              </button>
            )}
          </div>
        )}
      </section>
    </CalcCard>
  );
}
