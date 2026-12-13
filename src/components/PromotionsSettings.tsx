import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Gift, Plus, Save, Trash2 } from 'lucide-react';
import {
  pickPromotionForLead,
  promotionProblems,
  promotionSentence,
  type PromotionConfig,
  type PromotionType,
} from '../../server/promotionRules.ts';
import { savePromotions, usePromotions } from '../utils/promotionsClient';

const TYPE_LABELS: Record<PromotionType, string> = {
  brinde: 'Brinde (ex.: geladeira por dentro)',
  percent: 'Desconto em %',
  dollar_off: 'Valor em $ off',
};

const EXTRA_LABELS: { value: PromotionConfig['skipIfExtra']; label: string }[] = [
  { value: '', label: 'Sempre oferecer' },
  { value: 'geladeira', label: 'Não oferecer se a geladeira já foi cobrada ou é move-in/out' },
  { value: 'forno', label: 'Não oferecer se o forno já foi cobrado ou é move-in/out' },
  { value: 'armarios', label: 'Não oferecer se os armários já foram cobrados ou é move-in/out' },
];

function newPromotion(index: number): PromotionConfig {
  return {
    id: `promo-${Date.now().toString(36)}-${index}`,
    name: '',
    active: false,
    type: 'brinde',
    giftEn: '',
    giftPt: '',
    percent: 0,
    amountOff: 0,
    firstCleaningOnly: true,
    leadsFrom: '',
    expiresAt: '',
    skipIfExtra: '',
  };
}

/**
 * Configurações > Promoções. É daqui que TODAS as mensagens para a cliente tiram
 * brinde e desconto (1ª mensagem, SMS, Messenger, Copiloto e o atendimento
 * automático). Sem promoção ativa, nenhuma mensagem cita brinde ou desconto.
 */
export const PromotionsSettings: React.FC<{ readOnly?: boolean }> = ({ readOnly = false }) => {
  const state = usePromotions();
  const [draft, setDraft] = useState<PromotionConfig[]>(state.promotions);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!dirty) setDraft(state.promotions);
  }, [state.promotions, dirty]);

  const update = (index: number, patch: Partial<PromotionConfig>) => {
    setDraft((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
    setDirty(true);
    setSaved(false);
    setError(null);
  };

  const remove = (index: number) => {
    setDraft((prev) => prev.filter((_, i) => i !== index));
    setDirty(true);
    setSaved(false);
  };

  const add = () => {
    setDraft((prev) => [...prev, newPromotion(prev.length + 1)]);
    setDirty(true);
    setSaved(false);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await savePromotions(draft);
      setDirty(false);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui salvar.');
    } finally {
      setSaving(false);
    }
  };

  // Mostra como fica hoje a frase na 1ª mensagem de um lead novo de $200.
  const preview = useMemo(() => {
    const promo = pickPromotionForLead(draft, { leadCreatedAt: null });
    if (!promo) return null;
    return { promo, sentence: promotionSentence(promo, { finalPrimary: 200, singleVisit: false }) };
  }, [draft]);

  return (
    <section
      id="promocoesMensagens"
      className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Gift className="w-4 h-4 text-emerald-600" />
            Promoções (usadas nas mensagens)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Todas as mensagens para a cliente usam só o que está ligado aqui. Sem
            promoção ligada, nenhuma mensagem fala de brinde ou desconto. Se mais de
            uma valer, entra a primeira da lista.
          </p>
        </div>
        <button
          type="button"
          onClick={add}
          disabled={draft.length >= state.max}
          className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700 hover:text-emerald-800 disabled:opacity-40 shrink-0"
        >
          <Plus className="w-4 h-4" /> Nova
        </button>
      </div>

      {draft.length === 0 && (
        <p className="text-sm text-slate-500">Nenhuma promoção. As mensagens saem sem brinde e sem desconto.</p>
      )}

      <div className="space-y-4">
        {draft.map((promo, index) => {
          const problems = promotionProblems(promo);
          return (
            <div
              key={promo.id}
              className={`rounded-lg border p-3 sm:p-4 space-y-3 ${
                promo.active ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/50'
              }`}
            >
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={promo.active}
                    onChange={(e) => update(index, { active: e.target.checked })}
                  />
                  {promo.active ? 'Ligada' : 'Desligada'}
                </label>
                <input
                  type="text"
                  value={promo.name}
                  placeholder="Nome (ex.: Geladeira por dentro)"
                  onChange={(e) => update(index, { name: e.target.value })}
                  className="flex-1 min-w-[180px] rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                />
                <button
                  type="button"
                  onClick={() => remove(index)}
                  className="text-slate-400 hover:text-red-600"
                  aria-label="Apagar promoção"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs font-medium text-slate-600 space-y-1">
                  <span>Tipo</span>
                  <select
                    value={promo.type}
                    onChange={(e) => update(index, { type: e.target.value as PromotionType })}
                    className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                  >
                    {(Object.keys(TYPE_LABELS) as PromotionType[]).map((t) => (
                      <option key={t} value={t}>
                        {TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </label>

                {promo.type === 'percent' && (
                  <label className="text-xs font-medium text-slate-600 space-y-1">
                    <span>Desconto (%)</span>
                    <input
                      type="number"
                      min={0}
                      max={90}
                      value={promo.percent || ''}
                      onChange={(e) => update(index, { percent: Number(e.target.value) || 0 })}
                      className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  </label>
                )}
                {promo.type === 'dollar_off' && (
                  <label className="text-xs font-medium text-slate-600 space-y-1">
                    <span>Valor off ($)</span>
                    <input
                      type="number"
                      min={0}
                      value={promo.amountOff || ''}
                      onChange={(e) => update(index, { amountOff: Number(e.target.value) || 0 })}
                      className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  </label>
                )}
                {promo.type === 'brinde' && (
                  <label className="text-xs font-medium text-slate-600 space-y-1">
                    <span>Quando não oferecer</span>
                    <select
                      value={promo.skipIfExtra}
                      onChange={(e) =>
                        update(index, { skipIfExtra: e.target.value as PromotionConfig['skipIfExtra'] })
                      }
                      className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                    >
                      {EXTRA_LABELS.map((o) => (
                        <option key={o.value || 'none'} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {promo.type === 'brinde' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="text-xs font-medium text-slate-600 space-y-1">
                    <span>Brinde em inglês (como entra na frase)</span>
                    <input
                      type="text"
                      value={promo.giftEn}
                      placeholder="the inside of your fridge"
                      onChange={(e) => update(index, { giftEn: e.target.value })}
                      className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-600 space-y-1">
                    <span>Brinde em português</span>
                    <input
                      type="text"
                      value={promo.giftPt}
                      placeholder="a geladeira por dentro"
                      onChange={(e) => update(index, { giftPt: e.target.value })}
                      className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  </label>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="text-xs font-medium text-slate-600 space-y-1">
                  <span>Leads a partir de</span>
                  <input
                    type="date"
                    value={promo.leadsFrom}
                    onChange={(e) => update(index, { leadsFrom: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
                <label className="text-xs font-medium text-slate-600 space-y-1">
                  <span>Último dia (vazio = sem fim)</span>
                  <input
                    type="date"
                    value={promo.expiresAt}
                    onChange={(e) => update(index, { expiresAt: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer sm:mt-5">
                  <input
                    type="checkbox"
                    checked={promo.firstCleaningOnly}
                    onChange={(e) => update(index, { firstCleaningOnly: e.target.checked })}
                  />
                  Só na primeira limpeza
                </label>
              </div>

              {promo.active && problems.length > 0 && (
                <p className="text-xs text-amber-700 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> Falta: {problems.join(', ')}.
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-sm text-slate-700">
        {preview ? (
          <>
            <p className="font-medium text-slate-800">Como entra hoje na 1ª mensagem (exemplo de $200):</p>
            <p className="mt-1 italic">{preview.sentence.en.trim() || '(sem frase)'}</p>
            <p className="text-xs text-slate-500 mt-1">{preview.sentence.pt.trim()}</p>
          </>
        ) : (
          <p>Nenhuma promoção vale para um lead novo hoje. As mensagens saem sem brinde e sem desconto.</p>
        )}
      </div>

      {!readOnly && <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={!dirty || saving}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
        >
          <Save className="w-4 h-4" /> {saving ? 'Salvando...' : 'Salvar promoções'}
        </button>
        {saved && !dirty && (
          <span className="text-sm text-emerald-700 inline-flex items-center gap-1">
            <Check className="w-4 h-4" /> Salvo. Vale para as próximas mensagens.
          </span>
        )}
        {error && <span className="text-sm text-red-600">{error}</span>}
        {state.isDefault && !dirty && (
          <span className="text-xs text-slate-500">Nenhuma promoção salva: as mensagens não oferecem brinde nem desconto.</span>
        )}
      </div>}
    </section>
  );
};
