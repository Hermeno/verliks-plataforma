import type { FacebookLead } from './facebookLeads';
import { wsKey } from './workspace';

/**
 * Lead de TESTE para treinar o fluxo (proposta pronta, envio, avisos) sem
 * cliente de verdade. Fica só neste aparelho (localStorage): não vai para a
 * Meta, nem para o site, nem para o Firestore, e não toca o aviso de lead novo.
 *
 * O telefone é da faixa 555-0100 a 555-0199, reservada nos EUA para números
 * fictícios: nunca é de uma pessoa. O servidor e a tela de Conversas SMS
 * bloqueiam envio para essa faixa.
 */

const STORAGE_KEY = 'dcp_test_lead_v1';
export const TEST_LEAD_ID_PREFIX = 'teste-';
export const TEST_LEAD_PHONE = '(203) 555-0199';

/** Número fictício (xxx) 555-01xx: nunca recebe SMS. */
export function isTestPhone(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const digits = raw.replace(/\D/g, '');
  const ten = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  return ten.length === 10 && /^\d{3}55501\d{2}$/.test(ten);
}

export function isTestLead(lead: Pick<FacebookLead, 'id'>): boolean {
  return lead.id.startsWith(TEST_LEAD_ID_PREFIX);
}

export function buildTestLead(now = new Date()): FacebookLead {
  return {
    id: `${TEST_LEAD_ID_PREFIX}${now.getTime()}`,
    createdAt: now.toISOString(),
    formId: '',
    formName: 'TESTE',
    adName: '',
    campaignName: '',
    isOrganic: true,
    name: 'Teste Cliente',
    phone: TEST_LEAD_PHONE,
    email: '',
    city: 'Bristol',
    zip: '06010',
    street: '',
    state: 'CT',
    answers: [
      { key: 'frequency', question: 'How often would you like cleaning?', answer: 'Every 2 weeks' },
      { key: 'bedrooms', question: 'How many bedrooms?', answer: '3' },
      { key: 'bathrooms', question: 'How many bathrooms?', answer: '2' },
      { key: 'when', question: 'When would you like to start?', answer: 'Next week' },
      { key: 'notes', question: 'Anything I should know?', answer: 'TESTE - lead ficticio, nao e cliente real. 1 dog.' },
    ],
    origin: 'site',
    originLabel: 'TESTE',
  };
}

export function loadTestLead(): FacebookLead | null {
  try {
    const raw = localStorage.getItem(wsKey(STORAGE_KEY));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FacebookLead;
    return parsed && typeof parsed.id === 'string' && isTestLead(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveTestLead(lead: FacebookLead | null): void {
  try {
    if (lead) localStorage.setItem(wsKey(STORAGE_KEY), JSON.stringify(lead));
    else localStorage.removeItem(wsKey(STORAGE_KEY));
  } catch {
    // sem espaço: segue sem guardar
  }
}
