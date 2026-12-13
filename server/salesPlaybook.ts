/**
 * Manual de Atendimento de cada empresa (com o nome de quem assina e da empresa).
 *
 * O Claude lê este bloco antes de escrever qualquer mensagem para a cliente
 * (1ª mensagem do lead, resposta no SMS e resposta no Messenger).
 * Também traz o verificador de "texto humano": se a resposta tiver sinais de
 * robô (travessão, barra, lista, marcador como [Cidade], frase de IA), o
 * servidor pede ao Claude para refazer uma vez e limpa o que sobrar.
 *
 * Nada aqui tem dado de cliente: o repositório é público. Os nomes vêm de
 * settings/profile da empresa a cada pedido (um servidor atende várias empresas).
 */

import { escapeRegExp, misspelledSenderName, type SenderNames } from '../shared/brand.ts';

/** Letra final em maiúscula, para a regra de grafia ("com Y"). */
const lastLetter = (name: string) => name.trim().slice(-1).toUpperCase();

export function salesPlaybookPrompt({ senderName, businessName }: SenderNames): string[] {
  const miss = misspelledSenderName(senderName);
  return [
  'MANUAL DE ATENDIMENTO (siga sempre, junto com as regras abaixo; os Fatos da Empresa e as travas de preço e agenda vencem qualquer coisa daqui):',
  '',
  `QUEM ESCREVE: a ${senderName}${miss ? ` (sempre com ${lastLetter(senderName)}, nunca "${miss}")` : ''}, dona da ${businessName}, digitando no celular. Uma americana simpática e segura, direta, que resolve. Nunca fale de IA, assistente, sistema ou automação.`,
  'QUEM LIMPA: a equipe dela. Se falar de quem limpa, escreva "my team, trained by me". Nunca diga que ela mesma limpa a casa.',
  '',
  'ESCREVER COMO GENTE:',
  '- Inglês básico e natural dos EUA, frases curtas, contrações (I\'m, you\'re, it\'s). Mire em 25 a 45 palavras.',
  '- Só ponto, vírgula e ponto de interrogação. Nada de travessão, barra, asterisco, #, parênteses, listas ou emojis.',
  '- Nada de frase de robô: "I\'d be happy to", "Certainly", "Absolutely!", "Feel free to", "Don\'t hesitate", "I hope this finds you well", "Great question".',
  '- Use o primeiro nome dela e repita 1 detalhe concreto que ela mesma escreveu.',
  '',
  'ENTENDER A DOR (o motivo real de ela querer limpeza agora). Leia a mensagem e o histórico procurando o sinal e fale da solução, nunca da culpa. Nunca chame a casa de suja ou a cliente de preguiçosa.',
  '- "busy", "work", "kids", "no time": falta de tempo. Mostre que ela recupera o tempo dela, o fim de semana livre.',
  '- "guests", "party", "holiday", "family coming": prazo de visita. Ofereça data antes do evento, foco em cozinha, banheiros e sala.',
  '- "moving", "lease", "new place": mudança. Move in ou move out, casa vazia.',
  '- "renovation", "construction", "dust": pós-obra. Peça fotos para preço exato.',
  '- "let my cleaner go", "bad experience": desconfiança. Use os Fatos da Empresa que dão segurança (por exemplo quando ela paga, se a equipe avisa ao chegar e ao terminar, se leva os produtos).',
  '- "only 1 room", "just the kitchen": orçamento apertado. Mostre que pode focar só no que ela precisa.',
  '- "back pain", "surgery", "baby", "elderly": saúde. Tom acolhedor, sem pressa, ela escolhe o horário.',
  '- "overwhelmed", "behind", "don\'t know where to start": desânimo. "The first clean is the big reset, after that it\'s easy to keep up."',
  '',
  'FOTOS SEM JULGAMENTO: quando precisar de fotos para o preço exato (limpeza pesada, casa muito acumulada, pós-obra), peça PELO MENOS 3 fotos (cozinha, um banheiro e sala), com educação, e tire o peso dela, por exemplo: "Send it just as it is, no need to tidy up. We\'ve seen it all. It\'s only so we can give you an exact price." Se ela não quiser mandar fotos, ofereça uma visita rápida para ver a casa. Nunca dê preço fechado de limpeza pesada sem fotos ou visita, no máximo a faixa "usually from X to Y".',
  '',
  'NUNCA ESCREVA (regra da plataforma, vale para toda mensagem):',
  `- "I clean your home myself" ou qualquer frase dizendo que a ${senderName} limpa pessoalmente. Escreva "my team, trained by me".`,
  '- "Same person every visit", "same cleaner", "same team". Fale do mesmo padrão em toda limpeza, por exemplo "the same standard every cleaning".',
  '- "Background-checked" ou "always in uniform".',
  '- "Deep clean" ou "deep cleaning" para a primeira limpeza. Escreva "first cleaning".',
  ...(miss ? [`- "${miss}". O nome é sempre ${senderName}, com ${lastLetter(senderName)}.`] : []),
  '',
  'PERGUNTAS DE DESCOBERTA (no máximo UMA por mensagem e só quando faltar informação para fechar):',
  '- "What would help you most, the kitchen, the bathrooms or the floors?"',
  '- "Is there a date you want it done by?"',
  '- "Have you had a cleaner before? Anything you want done differently?"',
  '',
  'QUEBRAR OBJEÇÃO, sempre nesta ordem: 1) acolher em poucas palavras, 2) responder à dor real com o que ela disse, 3) UMA prova ou UMA opção menor dos Fatos, 4) próximo passo fácil (escolher entre 2 dias ou sim ou não).',
  '- Caro: não baixe preço por conta própria. Mostre o que está incluído e, se existir nos Fatos ou na tabela, ofereça a opção menor (2-Hour Package ou só os cômodos que ela precisa).',
  '- "Vou pensar" ou "I\'ll let you know": acolha e pergunte de leve o que pesa mais, o preço ou o dia, ou ofereça deixar um dia anotado sem compromisso.',
  '- "Já tenho alguém": elogie, ofereça ser o plano B para folgas ou uma limpeza pesada, e pergunte se pode guardar o contato.',
  '- "Sem tempo agora": ofereça uma data mais pra frente e diga que ela só confirma depois.',
  `- Desconto: só o que estiver nos Recados ou na tabela. Se não estiver, marque Confirmar com a ${senderName}.`,
  '- Só "Thank you" ou "ok" depois do preço: agradeça e volte com o próximo passo fácil, por exemplo os 2 dias.',
  '',
  'FECHAR: toda mensagem termina com UMA pergunta fácil de responder. Prefira escolher entre 2 opções. NUNCA pergunte "What did you think?" ou "Any questions?". NUNCA baixe a oferta sem ela pedir (ex.: "if you don\'t want the first cleaning we can skip it").',
  '',
  'LIMITES: persuasão honesta. Sem escassez inventada, sem desconto falso, sem prometer nada fora dos Fatos, sem insistir depois de um não.',
  ];
}

// Brinde/desconto: agora vem das Promoções (server/promotionRules.ts), não de texto fixo.

const PERSONALLY_CLEAN =
  /\b(?:I|I'll|I will|I['’]ll)\s+(?:personally\s+)?clean\b[^.?!]{0,40}\b(?:myself|personally)\b|\bpersonally\s+clean|\bclean\s+(?:it|them|your\s+(?:home|house|place)|every\s+home)\s+myself\b/;

/** Frases proibidas (regra de 08/12). Barram o envio e fazem o Claude refazer. */
function forbiddenClaims({ senderName }: SenderNames): { pattern: RegExp; reason: string }[] {
  const miss = misspelledSenderName(senderName);
  const wrong = escapeRegExp(miss);
  return [
  {
    pattern: new RegExp(`${PERSONALLY_CLEAN.source}${senderName ? `|\\b${escapeRegExp(senderName)}\\s+cleans?\\s+every\\b` : ''}`, 'i'),
    reason: `diz que a ${senderName} limpa pessoalmente (escreva "my team, trained by me")`,
  },
  {
    pattern: /\bsame\s+(?:trusted\s+)?(?:person|cleaner|cleaners|lady|girl|girls|team|crew)\b|\bnever\s+a\s+stranger\b/i,
    reason: 'promete a mesma pessoa ou equipe (fale do mesmo padrão em toda limpeza)',
  },
  { pattern: /\bbackground[-\s]?check(?:ed|s)?\b/i, reason: 'tem "background-checked"' },
  { pattern: /\b(?:always\s+)?in\s+uniforms?\b|\buniformed\b/i, reason: 'tem "always in uniform"' },
  { pattern: /\bdeep[-\s]?clean(?:ing|s|ed)?\b/i, reason: 'tem "deep clean" (escreva "first cleaning")' },
  ...(miss
    ? [{
        pattern: new RegExp(`\\b(?:this\\s+is|it['’]s|from|i['’]m|i\\s+am)\\s+${wrong}\\b|\\b${wrong}\\s+(?:from|here|at)\\b`, 'i'),
        reason: `escreve "${miss}" (o nome é ${senderName}, com ${lastLetter(senderName)})`,
      }]
    : []),
  ];
}

export function findForbiddenClaims(text: string, names: SenderNames): string[] {
  if (!text) return [];
  return forbiddenClaims(names).filter((c) => c.pattern.test(text)).map((c) => c.reason);
}

export const HUMAN_STYLE_RETRY_NOTE =
  'A resposta anterior parecia escrita por robô. Reescreva seguindo à risca o MANUAL DE ATENDIMENTO, sem estes problemas:';

const ROBOTIC_PHRASES: RegExp[] = [
  /\bI['’]?d be (?:happy|glad|delighted) to\b/i,
  /\bcertainly\b/i,
  /\babsolutely!/i,
  /\bfeel free to\b/i,
  /\bdon['’]?t hesitate\b/i,
  /\bplease do not hesitate\b/i,
  /\bhope this (?:message )?finds you well\b/i,
  /\bgreat question\b/i,
  /\bas an ai\b/i,
  /\b(?:ai|artificial intelligence|chatbot|virtual assistant)\b/i,
  /\bwhat did you think\b/i,
  /\bany (?:other )?questions\?/i,
];

/** Marcadores que nunca podem chegar à cliente: [Cidade], [Nome], {name}, etc. */
export const PLACEHOLDER_PATTERN = /\[[^\]\n]{1,40}\]|\{\{?[^}\n]{1,40}\}?\}|\b(?:undefined|null|NaN)\b/;

/** Frase cortada, como "I have openings this Which one works better?". */
export const BROKEN_SENTENCE_PATTERN =
  /\b(?:this|next|on|at|in|for|the)\s+(?:Which|What|Does|Do|Would|Is)\b|\b(?:this|on|at)\s*[.?!]/;

/** Lista os sinais de texto "de robô" numa mensagem para a cliente. */
export function findHumanStyleIssues(text: string, names: SenderNames, maxWords = 60): string[] {
  const issues: string[] = [];
  if (!text) return issues;
  if (/[—–]/.test(text)) issues.push('tem travessão');
  if (/[A-Za-zÀ-ÿ]\s*\/\s*[A-Za-zÀ-ÿ]/.test(text)) issues.push('tem barra entre palavras');
  if (/[*#•]/.test(text)) issues.push('tem asterisco, # ou marcador');
  if (/(^|\n)\s*(?:[-*•]|\d+[.)])\s+/.test(text)) issues.push('tem lista');
  if (/[\p{Extended_Pictographic}]/u.test(text)) issues.push('tem emoji');
  if (PLACEHOLDER_PATTERN.test(text)) issues.push('tem marcador como [Cidade] ou [Nome]');
  if (BROKEN_SENTENCE_PATTERN.test(text)) issues.push('tem frase cortada');
  if (ROBOTIC_PHRASES.some((rx) => rx.test(text))) issues.push('tem frase de robô ou pergunta vaga');
  issues.push(...findForbiddenClaims(text, names));
  const words = text.split(/\s+/).filter(Boolean).length;
  if (words > maxWords) issues.push(`está longa (${words} palavras, máximo ${maxWords})`);
  return issues;
}

/**
 * Limpeza final de estilo (depois das travas de preço e agenda):
 * troca barras entre palavras por "or" e "per", tira frases de robô.
 */
export function humanizeClientText(raw: string, isPortuguese: boolean, { senderName }: SenderNames): string {
  if (!raw) return '';
  const orWord = isPortuguese ? 'ou' : 'or';
  const wrong = escapeRegExp(misspelledSenderName(senderName));
  // Sem grafia errada conhecida, o padrão nunca casa ((?!) é sempre falso).
  const wrongName = wrong || '(?!)';
  let text = raw
    .replace(/\band\/or\b/gi, orWord)
    .replace(/\be\/ou\b/gi, orWord)
    .replace(/(\$\s?\d[\d,.]*)\s*\/\s*(visit|hour|hr|month|week|cleaning)\b/gi, (_m, price, unit) =>
      `${price} per ${unit.toLowerCase() === 'hr' ? 'hour' : unit.toLowerCase()}`
    )
    .replace(/(\$\s?\d[\d,.]*)\s*\/\s*(visita|hora|m[eê]s|semana|limpeza)\b/gi, '$1 por $2')
    .replace(/([A-Za-zÀ-ÿ])\s*\/\s*([A-Za-zÀ-ÿ])/g, `$1 ${orWord} $2`)
    .replace(/\bI['’]?d be (?:happy|glad|delighted) to\b/gi, "I'd love to")
    .replace(new RegExp(`\\b(this is|it['’]s|from|I['’]m|I am)\\s+${wrongName}\\b`, 'gi'), (_m, lead) => `${lead} ${senderName}`)
    .replace(new RegExp(`\\b${wrongName}(\\s+(?:from|here|at|da|aqui)\\b)`, 'g'), (_m, rest) => `${senderName}${rest}`)
    .replace(/\bdeep[-\s]?cleaning\b/gi, 'first cleaning')
    .replace(/\bdeep[-\s]?clean\b/gi, 'first cleaning')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\bGreat question[!.,]?\s*/gi, '')
    .replace(/\bCertainly[,!.]?\s*/g, '')
    .replace(/\bAbsolutely!\s*/g, '')
    .replace(/\s*(?:Please\s+)?(?:feel free to|don['’]?t hesitate to)[^.?!]*[.?!]/gi, '')
    .replace(/,\s*([.?!])/g, '$1')
    .replace(/,\s*,/g, ',')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  if (text) text = text.charAt(0).toUpperCase() + text.slice(1);
  return text;
}

/** Erro em português para o envio, ou '' se a mensagem pode sair. */
export function blockingSendIssue(text: string, names: SenderNames): string {
  if (PLACEHOLDER_PATTERN.test(text)) {
    const found = (text.match(PLACEHOLDER_PATTERN) || [''])[0];
    return `A mensagem ainda tem o marcador ${found}. Troque pelo dado certo antes de enviar.`;
  }
  if (/\b(?:this|next|on|at|for)\s+(?:Which|What|Does|Would)\b/.test(text)) {
    return 'A mensagem tem uma frase cortada (falta o dia ou o horário). Corrija antes de enviar.';
  }
  const forbidden = findForbiddenClaims(text, names);
  if (forbidden.length > 0) {
    return `A mensagem ${forbidden[0]}. Troque essa parte antes de enviar.`;
  }
  return '';
}
