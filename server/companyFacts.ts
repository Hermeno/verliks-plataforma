// Fatos da empresa no prompt do Claude: tira as frases com promessa que os donos não aprovaram.
// Fora do server.ts para o teste de referência (tenant1Golden) comparar sem subir o servidor.

const DEFAULT_COMPANY_FACTS = [
  'Serviços: limpeza residencial recorrente (weekly, every other week, monthly), primeira limpeza, deep cleaning, move-in/move-out (casa vazia), Airbnb entre hóspedes, escritório e pequena loja, pós-obra, organização (sob orçamento). Extras: forno, geladeira e armários por dentro, janelas por dentro, roupa de cama. NÃO fazemos limpeza industrial.',
  'A limpeza regular inclui: tirar pó, aspirar e passar pano no chão, banheiros (vaso, pia, box, espelho), cozinha (bancada, pia, fogão por cima, eletrodomésticos por fora), micro-ondas por dentro, arrumar camas e tirar o lixo.',
  'Políticas: pagamento no dia, depois da limpeza, por Zelle, Venmo ou dinheiro. Cancelamento ou reagendamento sem custo com 3 dias de antecedência; cancelamento com menos de 3 dias tem taxa de $60. Levamos produtos e equipamentos. Pets sem problema (não recolhemos fezes). Aceitamos chave ou código da porta. Avisamos ao chegar e ao terminar. Mais de 2.000 limpezas em Connecticut.',
].join('\n');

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
  const source = (rawFacts || '').trim() || DEFAULT_COMPANY_FACTS;
  const sentences = source
    .split(/(?<=[.!?\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const kept = sentences.filter(
    (s) => !/\b24\s*h(?:oras?|ours?)?\b/i.test(s) && !matchesUnapprovedPromise(s)
  );
  return (kept.join(' ').trim() || DEFAULT_COMPANY_FACTS)
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+\./g, '.')
    .trim();
}
