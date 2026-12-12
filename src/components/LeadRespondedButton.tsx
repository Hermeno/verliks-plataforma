import React from 'react';
import { Check, CheckCircle2, Loader2 } from 'lucide-react';

interface LeadRespondedButtonProps {
  respondedAt?: string;
  saving?: boolean;
  /** Lead está sem "Respondido" há 3 minutos depois do aviso. */
  late?: boolean;
  onRespond: () => void;
}

function formatRespondedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return sameDay ? `hoje às ${time}` : `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${time}`;
}

/** Botão "Respondido": grava a data e a hora da PRIMEIRA resposta (depois só mostra). */
export const LeadRespondedButton: React.FC<LeadRespondedButtonProps> = ({ respondedAt, saving, late, onRespond }) => {
  if (respondedAt) {
    return (
      <span
        className="inline-flex items-center gap-1.5 h-10 text-sm font-medium text-emerald-700"
        title="Data e hora da primeira resposta"
      >
        <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
        Respondido {formatRespondedAt(respondedAt)}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onRespond}
      disabled={saving}
      title="Toque depois de responder a cliente. Grava a hora da primeira resposta."
      className={`inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-slate-300 bg-white text-sm font-medium hover:bg-slate-50 disabled:opacity-50 ${
        late
          ? 'text-red-700'
          : 'text-slate-700'
      }`}
    >
      {saving ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="w-4 h-4" aria-hidden="true" />}
      Respondido
      {late && <span className="text-xs font-semibold">(3 min sem resposta)</span>}
    </button>
  );
};
