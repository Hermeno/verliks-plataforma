import { useId } from 'react';
import { Lock } from 'lucide-react';
import { PLAN_FEATURES, PLAN_LABELS, type Feature } from '../../shared/plans';
import CalcCard from './CalcCard';

const FEATURE_LABELS: Record<Feature, string> = {
  ai: 'A inteligência artificial',
  leadIntake: 'A captação de leads',
  calendar: 'A Google Agenda',
  team: 'A equipe',
  automations: 'O atendimento automático',
  sms: 'As conversas por SMS',
};

/** Recurso fora do plano da empresa: na aba bloqueada ou depois de um 402 do servidor. */
export function PlanLock({ feature, onClose }: { feature: Feature; onClose?: () => void }) {
  const titleId = useId();
  const label = FEATURE_LABELS[feature] ?? 'Este recurso';
  // Recurso que o plano de entrada também tem só fica bloqueado com o plano inativo.
  const proOnly = !PLAN_FEATURES.inicial.includes(feature);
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
          {proOnly ? `Disponível no plano ${PLAN_LABELS.pro}` : 'Fora do seu plano agora'}
        </h2>
        <p className="text-sm text-slate-600">
          {proOnly
            ? `${label} faz parte do plano ${PLAN_LABELS.pro}.`
            : `${label} não está liberado no plano da sua empresa agora.`}{' '}
          Ainda não dá para mudar de plano pelo app: fale com o suporte.
        </p>
        {onClose && (
          <div className="flex justify-end pt-1">
            <button
              type="button"
              autoFocus
              onClick={onClose}
              className="h-10 px-4 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Entendi
            </button>
          </div>
        )}
      </section>
    </CalcCard>
  );
}
