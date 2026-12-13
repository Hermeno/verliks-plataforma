// Nome da plataforma nas telas de login: provisório até os donos decidirem (docs/plataforma/PLANO.md).
export const PLATFORM_NAME = 'Verliks';

/** Quem assina os textos para as clientes: o primeiro nome e o nome da empresa (settings/profile). */
export interface SenderNames {
  senderName: string;
  businessName: string;
}

/** Erro de grafia mais comum do primeiro nome: y e i trocados no fim (Kathy vira Kathi). Vazio se não houver. */
export function misspelledSenderName(senderName: string): string {
  const name = senderName.trim();
  const swap: Record<string, string> = { y: 'i', i: 'y', Y: 'I', I: 'Y' };
  const last = name.slice(-1);
  return name.length > 1 && swap[last] ? name.slice(0, -1) + swap[last] : '';
}

/** Texto literal dentro de uma RegExp (o nome vem do cadastro da empresa). */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
