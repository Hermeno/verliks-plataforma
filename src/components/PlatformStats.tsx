import type { ComponentType } from 'react';
import { CheckCircle2, FileText, Inbox, Send } from 'lucide-react';

/**
 * Faixa de indicadores no topo da Calculadora (estilo painel de plataforma).
 * Só mostra números que o app já tem; não muda nada nos dados.
 */
export interface PlatformStatItem {
  label: string;
  value: number;
  hint: string;
  icon: ComponentType<{ className?: string }>;
  tone: 'laranja' | 'verde' | 'petroleo' | 'indigo';
  onClick?: () => void;
}

const toneClasses: Record<PlatformStatItem['tone'], string> = {
  laranja: 'bg-orange-50 text-orange-600 ring-orange-100',
  verde: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
  petroleo: 'bg-[#EAF4F6] text-[#0B6273] ring-[#D3E8EC]',
  indigo: 'bg-indigo-50 text-indigo-600 ring-indigo-100',
};

export function PlatformStats({ items }: { items: PlatformStatItem[] }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      {items.map((item) => {
        const Icon = item.icon;
        const Tag = item.onClick ? 'button' : 'div';
        return (
          <Tag
            key={item.label}
            type={item.onClick ? 'button' : undefined}
            onClick={item.onClick}
            data-tone={item.tone}
            className={`platform-stat text-left bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-start justify-between gap-3 min-w-0 ${
              item.onClick
                ? 'hover:border-slate-300 hover:shadow-[0_4px_12px_rgba(15,23,42,0.06)] transition-all cursor-pointer'
                : ''
            }`}
          >
            <div className="min-w-0">
              <div className="text-[12px] sm:text-[13px] font-medium text-slate-500 leading-snug">
                {item.label}
              </div>
              <div className="platform-stat-value mt-1.5 font-display text-2xl sm:text-[28px] font-bold tracking-tight text-slate-900 tabular-nums leading-none">
                {item.value}
              </div>
              <div className="hidden sm:block mt-1.5 text-xs text-slate-400 truncate">
                {item.hint}
              </div>
            </div>
            <span
              className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl ring-1 flex items-center justify-center shrink-0 ${toneClasses[item.tone]}`}
            >
              <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
            </span>
          </Tag>
        );
      })}
    </div>
  );
}

export const platformStatIcons = { Inbox, Send, FileText, CheckCircle2 };
