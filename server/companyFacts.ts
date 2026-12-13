// Fatos da empresa no prompt do Claude: tira as frases com promessa que os donos não aprovaram.
// Fora do server.ts para o teste de referência (tenant1Golden) comparar sem subir o servidor.

/** Empresa sem Fatos cadastrados: a IA não afirma nenhuma política e marca a resposta para confirmação. */
export const NO_COMPANY_FACTS =
  'NENHUMA POLÍTICA CADASTRADA: a empresa ainda não preencheu os Fatos da empresa. Não afirme serviço, número, forma de pagamento, cancelamento nem qualquer outra política. Se a cliente perguntar algo assim, marque a resposta para confirmação.';

const UNAPPROVED_PROMISE_PATTERNS: RegExp[] = [
  /\b(?:within|in|up\s+to)\s+24\s*h(?:ours?)?\b|\b24[-\s]?hour\s+(?:guarantee|warranty|re-?clean|reclean|return|touch[-\s]?up)\b/i,
  /\b(?:(?:come|go|head|swing)\s+back|return)\b[^.!?\n]{0,80}\b(?:fix|correct|redo|re-?clean|reclean|touch\s*up|no\s+(?:extra\s+)?(?:charge|cost)|at\s+no\s+cost|for\s+free|free\s+of\s+charge|without\s+charg(?:e|ing))\b/i,
  /\b(?:fix|correct|redo|re-?clean|reclean|touch\s*up)\b[^.!?\n]{0,70}\b(?:no\s+(?:extra\s+)?(?:charge|cost)|at\s+no\s+cost|for\s+free|free\s+of\s+charge|without\s+charg(?:e|ing))\b/i,
  /\b(?:no\s+(?:extra\s+)?(?:charge|cost)|at\s+no\s+cost|for\s+free|free\s+of\s+charge|without\s+charg(?:e|ing))\b[^.!?\n]{0,70}\b(?:come\s+back|return|fix|correct|redo|re-?clean|reclean|touch\s*up)\b/i,
  /\bfree\s+(?:re-?clean|reclean|touch[-\s]?up|return(?:\s+visit)?)\b/i,
  /\b(?:satisfaction|service|cleaning|re-?clean|quality|money[-\s]?back)\s+guarantee\b/i,
  /\bsatisfaction\s+guaranteed\b/i,
  /\b(?:(?:em\s+)?at[eé]|em|dentro\s+de)\s+24\s*h(?:oras?)?\b|\bgarantia\s+de\s+24\s*h(?:oras?)?\b/i,
  /\b(?:volt(?:ar|o|amos|aremos)|retorn(?:ar|o|amos|aremos))\b[^.!?\n]{0,80}\b(?:corrigir|arrumar|refazer|sem\s+custo|sem\s+cobrar|nada\s+a\s+mais|gratuit\w*|gr[aá]tis)\b/i,
  /\b(?:corrigir|arrumar|refazer|re-?limp\w*)\b[^.!?\n]{0,70}\b(?:sem\s+custo|sem\s+cobrar|nada\s+a\s+mais|gratuit\w*|gr[aá]tis)\b/i,
  /\b(?:sem\s+custo|sem\s+cobrar|gratuit\w*|gr[aá]tis)\b[^.!?\n]{0,70}\b(?:volt(?:ar|o|amos|aremos)|retorn(?:ar|o|amos|aremos)|corrigir|arrumar|refazer|re-?limp\w*)\b/i,
  /\b(?:re-?limpeza|retorno)\s+(?:gratuit[ao]|gr[aá]tis|sem\s+custo)\b/i,
  /\bgarantia\s+(?:de\s+satisfa[cç][aã]o|de\s+24\s*h(?:oras?)?|do\s+servi[cç]o|de\s+qualidade|de\s+re-?limpeza)\b/i,
];

export function matchesUnapprovedPromise(text: string): boolean {
  return UNAPPROVED_PROMISE_PATTERNS.some((rx) => rx.test(text));
}

export function sanitizeCompanyFactsForPrompt(rawFacts: string): string {
  const sentences = (rawFacts || '')
    .trim()
    .split(/(?<=[.!?\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const kept = sentences.filter(
    (s) => !/\b24\s*h(?:oras?|ours?)?\b/i.test(s) && !matchesUnapprovedPromise(s)
  );
  const facts = kept
    .join(' ')
    .trim()
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+\./g, '.')
    .trim();
  return facts || NO_COMPANY_FACTS;
}
