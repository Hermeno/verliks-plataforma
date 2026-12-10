import React from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';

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
        className="inline-flex items-center gap-1.5 h-10 px-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold"
        title="Data e hora da primeira resposta"
      >
        <CheckCircle2 className="w-4 h-4" />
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
      className={`inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border-2 text-sm font-semibold disabled:opacity-60 ${
        late
          ? 'border-red-500 bg-red-50 text-red-700 hover:bg-red-100'
          : 'border-emerald-600 bg-white text-emerald-700 hover:bg-emerald-50'
      }`}
    >
      {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
      Respondido
      {late && <span className="text-xs font-bold">(3 min sem resposta)</span>}
    </button>
  );
};
