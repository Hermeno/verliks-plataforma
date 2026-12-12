import type { ReactNode } from 'react';

/**
 * Moldura de um cartão (Calculadora, Leads novos, Mandar hoje, Automático).
 * Só aparência: fundo do cartão, borda fina, sem sombra e sem cor própria.
 * O estilo fica em index.css (.calc-card / .calc-easy).
 */
export default function CalcCard({ children }: { children: ReactNode }) {
  return <div className="calc-card">{children}</div>;
}
