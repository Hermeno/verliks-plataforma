import { useCallback, useEffect, useState } from 'react';

/**
 * Tema da tela: escuro (padrão) ou claro. Só aparência.
 * Fica salvo neste aparelho e põe/tira a classe "tema-escuro" no <html>.
 */
export type Tema = 'escuro' | 'claro';

const STORAGE_KEY = 'dcp_tema_v1';

export function lerTemaSalvo(): Tema {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'claro' ? 'claro' : 'escuro';
  } catch {
    return 'escuro';
  }
}

export function aplicarTema(tema: Tema): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('tema-escuro', tema === 'escuro');
}

export function useTema(): { tema: Tema; alternarTema: () => void } {
  const [tema, setTema] = useState<Tema>(() => lerTemaSalvo());

  useEffect(() => {
    aplicarTema(tema);
    try {
      localStorage.setItem(STORAGE_KEY, tema);
    } catch {
      // Sem espaço/privado: o tema vale só até fechar a página.
    }
  }, [tema]);

  const alternarTema = useCallback(() => {
    setTema((atual) => (atual === 'escuro' ? 'claro' : 'escuro'));
  }, []);

  return { tema, alternarTema };
}
