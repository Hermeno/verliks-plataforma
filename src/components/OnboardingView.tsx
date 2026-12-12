import React, { useState } from 'react';
import { PLATFORM_NAME } from '../../shared/brand';
import { DEFAULT_PRICING_CONFIG } from '../data/defaultPricing';
import { PricingConfig } from '../types/pricing';
import { apiFetch } from '../utils/apiClient';
import { savePricingToFirestore } from '../utils/firestoreSync';
import { savePricingConfig } from '../utils/storage';
import { setActiveWorkspace, type WorkspaceMe } from '../utils/workspace';
import CalcCard from './CalcCard';

const US_STATES: Array<[string, string]> = [
  ['AL', 'Alabama'], ['AK', 'Alasca'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'Califórnia'],
  ['CO', 'Colorado'], ['CT', 'Connecticut'], ['DE', 'Delaware'], ['DC', 'Distrito de Colúmbia'],
  ['FL', 'Flórida'], ['GA', 'Geórgia'], ['HI', 'Havaí'], ['ID', 'Idaho'], ['IL', 'Illinois'],
  ['IN', 'Indiana'], ['IA', 'Iowa'], ['KS', 'Kansas'], ['KY', 'Kentucky'], ['LA', 'Luisiana'],
  ['ME', 'Maine'], ['MD', 'Maryland'], ['MA', 'Massachusetts'], ['MI', 'Michigan'],
  ['MN', 'Minnesota'], ['MS', 'Mississippi'], ['MO', 'Missouri'], ['MT', 'Montana'],
  ['NE', 'Nebraska'], ['NV', 'Nevada'], ['NH', 'Nova Hampshire'], ['NJ', 'Nova Jersey'],
  ['NM', 'Novo México'], ['NY', 'Nova York'], ['NC', 'Carolina do Norte'], ['ND', 'Dakota do Norte'],
  ['OH', 'Ohio'], ['OK', 'Oklahoma'], ['OR', 'Oregon'], ['PA', 'Pensilvânia'], ['RI', 'Rhode Island'],
  ['SC', 'Carolina do Sul'], ['SD', 'Dakota do Sul'], ['TN', 'Tennessee'], ['TX', 'Texas'],
  ['UT', 'Utah'], ['VT', 'Vermont'], ['VA', 'Virgínia'], ['WA', 'Washington'],
  ['WV', 'Virgínia Ocidental'], ['WI', 'Wisconsin'], ['WY', 'Wyoming'],
];

const US_TIME_ZONES: Array<[string, string]> = [
  ['America/New_York', 'Leste (Nova York)'],
  ['America/Chicago', 'Central (Chicago)'],
  ['America/Denver', 'Montanha (Denver)'],
  ['America/Phoenix', 'Arizona (Phoenix)'],
  ['America/Los_Angeles', 'Pacífico (Los Angeles)'],
  ['America/Anchorage', 'Alasca (Anchorage)'],
  ['Pacific/Honolulu', 'Havaí (Honolulu)'],
];

const FIELD_LABELS: Record<string, string> = {
  businessName: 'Nome da empresa',
  senderName: 'Seu primeiro nome',
  state: 'Estado',
  timezone: 'Fuso horário',
  zip: 'ZIP code',
};

const LABEL_CLASS = 'block text-sm font-medium text-slate-700';
const INPUT_CLASS =
  'w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B6273]/25 focus:border-[#0B6273]';

/** Tabela inicial: a de hoje sem os dados da Dany. Os padrões neutros completos vêm numa tarefa seguinte. */
function startingPricing(state: string, zip: string): PricingConfig {
  return {
    ...DEFAULT_PRICING_CONFIG,
    companyFacts: '',
    servedCities: [],
    cityFixedDays: [],
    serviceBaseLocation: zip ? `${state} ${zip}` : state,
  };
}

interface OnboardingViewProps {
  email: string;
  /** Empresa criada (com a resposta do servidor) ou já existente (sem ela: recarrega /api/me). */
  onDone: (me?: WorkspaceMe) => void;
  onSignOut: () => void;
}

export function OnboardingView({ email, onDone, onSignOut }: OnboardingViewProps) {
  const [businessName, setBusinessName] = useState('');
  const [senderName, setSenderName] = useState('');
  const [state, setState] = useState('');
  const [timezone, setTimezone] = useState(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York'
  );
  const [zip, setZip] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const zones = US_TIME_ZONES.some(([id]) => id === timezone)
    ? US_TIME_ZONES
    : [[timezone, timezone] as [string, string], ...US_TIME_ZONES];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const response = await apiFetch('/api/workspaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: businessName.trim(),
          senderName: senderName.trim(),
          state,
          timezone,
          ...(zip.trim() ? { zip: zip.trim() } : {}),
        }),
      });
      const body = (await response.json().catch(() => ({}))) as Partial<WorkspaceMe> & {
        error?: string;
        code?: string;
        field?: string;
      };
      if (response.status === 409 && body.code === 'already_has_workspace') {
        onDone();
        return;
      }
      if (response.status === 400 && body.code === 'invalid') {
        setError(`Confira o campo ${FIELD_LABELS[body.field || ''] || body.field || 'destacado'}.`);
        return;
      }
      if (!response.ok || !body.workspace) {
        setError(body.error || 'Não foi possível criar a empresa agora. Tente de novo.');
        return;
      }
      const me = body as WorkspaceMe;
      setActiveWorkspace(me.workspace.id);
      const pricing = startingPricing(state, zip.trim());
      savePricingConfig(pricing);
      // A empresa já existe; sem a tabela na nuvem, ela é gravada no primeiro "Salvar" das Configurações.
      await savePricingToFirestore(pricing).catch((err) =>
        console.warn('Tabela inicial não foi para a nuvem agora:', err)
      );
      onDone(me);
    } catch (err) {
      setError(
        err instanceof TypeError
          ? 'Sem conexão com o servidor. Tente de novo.'
          : 'Não foi possível criar a empresa agora. Tente de novo.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F6F7] flex items-center justify-center p-5 sm:p-10">
      <div className="w-full max-w-lg">
        <CalcCard>
          <section className="p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <p className="text-sm text-slate-500">{PLATFORM_NAME}</p>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Cadastre a sua empresa</h1>
              <p className="text-sm text-slate-500 leading-relaxed">
                Estes dados aparecem nas suas telas e nas mensagens para as clientes. Dá para mudar depois.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm font-medium text-red-700"
              >
                {error}
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="onb-business" className={LABEL_CLASS}>
                  Nome da empresa
                </label>
                <input
                  id="onb-business"
                  type="text"
                  autoComplete="organization"
                  required
                  minLength={2}
                  maxLength={80}
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="onb-sender" className={LABEL_CLASS}>
                  Seu primeiro nome
                </label>
                <input
                  id="onb-sender"
                  type="text"
                  autoComplete="given-name"
                  required
                  maxLength={40}
                  aria-describedby="onb-sender-hint"
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  className={INPUT_CLASS}
                />
                <p id="onb-sender-hint" className="text-xs text-slate-500">
                  É o nome que assina as mensagens para as clientes.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="onb-state" className={LABEL_CLASS}>
                    Estado
                  </label>
                  <select
                    id="onb-state"
                    required
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    className={INPUT_CLASS}
                  >
                    <option value="" disabled>
                      Escolha
                    </option>
                    {US_STATES.map(([code, name]) => (
                      <option key={code} value={code}>
                        {name} ({code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="onb-zip" className={LABEL_CLASS}>
                    ZIP code (opcional)
                  </label>
                  <input
                    id="onb-zip"
                    type="text"
                    inputMode="numeric"
                    autoComplete="postal-code"
                    pattern="[0-9]{5}"
                    maxLength={5}
                    title="5 números"
                    value={zip}
                    onChange={(e) => setZip(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="onb-timezone" className={LABEL_CLASS}>
                  Fuso horário
                </label>
                <select
                  id="onb-timezone"
                  required
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className={INPUT_CLASS}
                >
                  {zones.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-12 px-5 rounded-xl bg-[#0B6273] text-white text-sm font-semibold hover:bg-[#084E5C] disabled:opacity-60 transition-colors"
              >
                {isSubmitting ? 'Criando...' : 'Criar empresa'}
              </button>
            </form>

            <p className="text-sm text-slate-500 text-center">
              Conta: {email}.{' '}
              <button
                type="button"
                onClick={onSignOut}
                className="font-semibold text-[#0B6273] hover:underline"
              >
                Sair
              </button>
            </p>
          </section>
        </CalcCard>
      </div>
    </div>
  );
}
