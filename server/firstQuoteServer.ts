// Lead novo com o app FECHADO: o servidor monta a 1ª mensagem sozinho.
//
// O texto sai do mesmo código da calculadora (server/generated/firstQuote.js,
// gerado de src/utils/newLeadOffers.ts): preço da tabela, vaga na agenda, brinde
// das Promoções e origem do pedido. Faltou quartos/banheiros = mensagem SEM preço
// perguntando o tamanho da casa, e a Dany recebe um aviso.
//
// Aqui só se cria o item "1ª mensagem" (o mesmo que o app cria). Quem envia é a
// rodada do atendimento automático, com todas as travas de sempre (horário do SMS,
// STOP, 1 vez por lead, rodapé do e-mail).
//
// Puro (dependências injetadas) para dar para testar.

import type { FacebookLeadDto } from './facebookLeads.ts';

/** Só lead que chegou há pouco: lead mais velho já foi visto pela Dany na tela. */
export const SERVER_FIRST_MAX_AGE_MS = 3 * 60 * 60_000;

export interface ServerOffer {
  leadId: string;
  phone: string;
  email: string;
  leadName: string;
  createdAt: string;
  textEn: string;
  textPt: string;
  warning: string;
  source: string;
  noPrice?: boolean;
}

export interface ServerFirstDeps {
  /** Monta as ofertas com o código da calculadora (pacote gerado). */
  buildOffers: (leads: FacebookLeadDto[]) => Promise<{ offers: ServerOffer[]; problem: string }>;
  /** Leads que já tiveram 1ª resposta (botão Respondido ou envio pelo app). */
  respondedLeadIds: () => Promise<Set<string>>;
  /** Cria os itens (mesmo caminho do app). Devolve os leadIds criados. */
  applyOffers: (offers: ServerOffer[]) => Promise<{ createdLeadIds: string[]; skipped: string }>;
  alertOwners: (text: string) => Promise<void>;
  isTestLead: (lead: FacebookLeadDto) => boolean;
  now: () => number;
  log?: (msg: string) => void;
}

export interface ServerFirstResult {
  considered: number;
  created: number;
  noPrice: number;
  skipped: string;
}

/** Nome curto para o aviso (só o primeiro nome). */
function firstName(name: string): string {
  const n = (name || '').trim().split(/\s+/)[0] || '';
  return n.slice(0, 30) || 'sem nome';
}

export function pickFreshLeads(leads: FacebookLeadDto[], responded: Set<string>, nowMs: number, isTest: (l: FacebookLeadDto) => boolean) {
  return leads.filter((l) => {
    if (!l || !l.id || isTest(l) || responded.has(l.id)) return false;
    if (!l.phone && !l.email) return false;
    const created = Date.parse(l.createdAt);
    if (!Number.isFinite(created)) return false;
    const age = nowMs - created;
    return age >= -5 * 60_000 && age <= SERVER_FIRST_MAX_AGE_MS;
  });
}

export async function prepareServerFirstMessages(leads: FacebookLeadDto[], deps: ServerFirstDeps): Promise<ServerFirstResult> {
  const result: ServerFirstResult = { considered: 0, created: 0, noPrice: 0, skipped: '' };
  const responded = await deps.respondedLeadIds();
  const fresh = pickFreshLeads(leads, responded, deps.now(), deps.isTestLead);
  result.considered = fresh.length;
  if (fresh.length === 0) return result;
  const built = await deps.buildOffers(fresh);
  if (built.problem) {
    result.skipped = built.problem;
    return result;
  }
  if (built.offers.length === 0) return result;
  const applied = await deps.applyOffers(built.offers);
  result.created = applied.createdLeadIds.length;
  result.skipped = applied.skipped;
  const created = new Set(applied.createdLeadIds);
  for (const offer of built.offers) {
    if (!created.has(offer.leadId) || !offer.noPrice) continue;
    result.noPrice += 1;
    try {
      await deps.alertOwners(
        `Dany Clean Pro: lead ${firstName(offer.leadName)} veio SEM quartos/banheiros. A 1a mensagem vai SEM preco, perguntando. Mande o preco quando ela responder.`
      );
    } catch (err) {
      deps.log?.(`1ª mensagem (servidor): aviso de sem preço não saiu: ${err instanceof Error ? err.message : err}`);
    }
  }
  if (result.created > 0) deps.log?.(`1ª mensagem (servidor): ${result.created} lead(s) novo(s) com mensagem pronta${result.noPrice ? `, ${result.noPrice} sem preço` : ''}.`);
  return result;
}
