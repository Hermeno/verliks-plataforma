// Texto do e-mail do atendimento: o mesmo da 1ª mensagem da calculadora (preço e
// promoções das Configurações), com assinatura e o rodapé que a lei pede
// (endereço físico + como parar de receber). Puro, para testar.

const OPT_OUT_RE = /\s*reply\s+stop\s+to\s+(opt\s*out|unsubscribe|stop)\.?\s*$/i;

export const FIRST_EMAIL_SUBJECT = 'Your cleaning quote from Dany Clean Pro';

export function emailFooterProblem(footerAddress: string): string {
  const a = (footerAddress || '').trim();
  if (!a) return 'preencha o endereço do rodapé do e-mail (exigido por lei)';
  if (a.length < 10 || !/\d/.test(a)) return 'o endereço do rodapé parece incompleto';
  return '';
}

/** SMS pronto -> e-mail (sem o "Reply STOP", com assinatura e rodapé). */
export function buildEmailFromSms(smsText: string, footerAddress: string): string {
  const body = (smsText || '').replace(OPT_OUT_RE, '').trim();
  return [
    body,
    '',
    'You can simply reply to this email.',
    '',
    'Dany',
    'Dany Clean Pro',
    '',
    '--',
    `Dany Clean Pro, ${footerAddress.trim()}`,
    "If you'd rather not get emails from us, reply \"unsubscribe\" and we'll remove you.",
  ].join('\n');
}
