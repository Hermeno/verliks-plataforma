import type { ReactNode } from 'react';

/**
 * Moldura colorida de um cartão da aba Calcular.
 * Só muda a aparência: cada cartão ganha uma faixa de cor no topo e um
 * fundo levemente colorido, para ficar fácil separar um do outro.
 * O estilo fica em index.css (.calc-card / .calc-easy).
 */
export type CalcCardTone =
  | 'laranja'
  | 'rosa'
  | 'roxo'
  | 'azul'
  | 'verde'
  | 'amarelo'
  | 'petroleo'
  | 'indigo';

export default function CalcCard({
  tone,
  children,
}: {
  tone: CalcCardTone;
  children: ReactNode;
}) {
  return (
    <div className="calc-card" data-tone={tone}>
      {children}
    </div>
  );
}
