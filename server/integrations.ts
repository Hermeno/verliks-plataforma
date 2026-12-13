// Integrações de cada empresa (P1-09): Twilio, Meta (página, token, dataset), feed do site, telefones dos
// avisos, Vapi, Gmail e a chave do relatório da agência. A empresa nº 1 usa as do ambiente, como sempre;
// as outras leem private/integrations, cifrado com a TENANT_SECRETS_KEY. Na Fase 1 ninguém grava esse
// documento: para elas tudo fica "não configurado" e nada sai para a Twilio ou a Meta.

import { decrypt, getServerFirestore } from './googleCalendarOAuth.ts';
import { LEGACY_WORKSPACE_ID } from './tenancy.ts';
import { currentWorkspace, perWorkspace, privateDoc } from './workspaceContext.ts';

export interface Integrations {
  twilio: {
    accountSid: string;
    authToken: string;
    apiKeySid: string;
    apiKeySecret: string;
    phoneNumber: string;
    messagingServiceSid: string;
  };
  /** crmSourceName: nome do CRM nos eventos para a Meta (vazio = nome da plataforma). */
  meta: { pageAccessToken: string; pageId: string; appSecret: string; capiToken: string; crmDatasetId: string; crmSourceName: string };
  siteFeed: { key: string; url: string };
  /** Números que recebem os avisos de lead, separados por vírgula. */
  alertPhones: string;
  vapi: { assistantId: string; phoneNumberId: string };
  /** E-mail do atendimento pelo Gmail da empresa (empresas novas não têm: PLANO §6). */
  gmail: boolean;
  /** Chave do GET /api/campaign/daily (relatório da agência). */
  campaignReportKey: string;
}

const NONE: Integrations = {
  twilio: { accountSid: '', authToken: '', apiKeySid: '', apiKeySecret: '', phoneNumber: '', messagingServiceSid: '' },
  meta: { pageAccessToken: '', pageId: '', appSecret: '', capiToken: '', crmDatasetId: '', crmSourceName: '' },
  siteFeed: { key: '', url: '' },
  alertPhones: '',
  vapi: { assistantId: '', phoneNumberId: '' },
  gmail: false,
  campaignReportKey: '',
};

const env = (name: string) => (process.env[name] || '').trim();

/** As da empresa nº 1, lidas do ambiente a cada uso (como antes). */
export function legacyIntegrations(): Integrations {
  return {
    twilio: {
      accountSid: env('TWILIO_ACCOUNT_SID'),
      authToken: env('TWILIO_AUTH_TOKEN'),
      apiKeySid: env('TWILIO_API_KEY_SID'),
      apiKeySecret: env('TWILIO_API_KEY_SECRET'),
      // Os padrões daqui para baixo são ids públicos da Dany: o AI Studio guarda só 10 segredos e o app dela conta com eles.
      phoneNumber: env('TWILIO_PHONE_NUMBER') || '+12183575938',
      messagingServiceSid: env('TWILIO_MESSAGING_SERVICE_SID'),
    },
    meta: {
      pageAccessToken: env('META_PAGE_ACCESS_TOKEN'),
      pageId: env('META_PAGE_ID') || '466854713179419',
      appSecret: env('META_APP_SECRET'),
      capiToken: env('META_CAPI_TOKEN'),
      crmDatasetId: env('META_CRM_DATASET_ID') || '1096937758561129',
      crmSourceName: 'Dany Clean Pro Calculadora',
    },
    siteFeed: { key: env('SITE_LEADS_FEED_KEY'), url: env('SITE_LEADS_FEED_URL') || 'https://danycleanpro.com/api/leads-feed' },
    alertPhones: env('LEAD_ALERT_PHONES'),
    vapi: {
      assistantId: env('VAPI_ASSISTANT_ID') || 'c7d33dd4-3da6-4ef9-8297-45034e513fd7',
      phoneNumberId: env('VAPI_PHONE_NUMBER_ID') || 'ae7807db-40ab-4bfa-ab82-aeb7929da19e',
    },
    gmail: true,
    campaignReportKey: env('CAMPAIGN_REPORT_KEY'),
  };
}

/** Só os campos conhecidos e do tipo certo; o resto fica vazio. */
function pick<T extends object>(template: T, raw: unknown): T {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  for (const [key, empty] of Object.entries(template)) {
    const value = src[key];
    out[key] = empty && typeof empty === 'object' ? pick(empty, value) : typeof value === typeof empty ? value : empty;
  }
  return out as T;
}

const TTL_MS = 60_000;
const loaded = perWorkspace(() => ({ value: null as Integrations | null, at: 0 }));

/** Integrações da empresa. As das outras empresas ficam 1 minuto na memória. */
export async function integrationsFor(wid: string): Promise<Integrations> {
  if (wid === LEGACY_WORKSPACE_ID) return legacyIntegrations();
  const slot = loaded(wid);
  if (slot.value && Date.now() - slot.at < TTL_MS) return slot.value;
  const db = getServerFirestore();
  const data = db ? (await privateDoc(db, wid, 'integrations').get()).data() : undefined;
  let stored: unknown = null;
  if (typeof data?.encrypted === 'string') {
    const plain = decrypt(data.encrypted, data.keyId);
    // Chave trocada ou documento estragado: fica como não configurado, nunca com segredo errado.
    if (plain === null) console.warn(`Integrações: não consegui abrir as da empresa ${wid}.`);
    else stored = JSON.parse(plain);
  }
  slot.value = pick(NONE, stored);
  slot.at = Date.now();
  return slot.value;
}

/** As da empresa do pedido, já carregadas por integrationsFor (as da nº 1 vêm do ambiente na hora). */
export function currentIntegrations(): Integrations {
  const wid = currentWorkspace().id;
  if (wid === LEGACY_WORKSPACE_ID) return legacyIntegrations();
  const value = loaded(wid).value;
  if (!value) throw new Error('Integrações da empresa não carregadas.');
  return value;
}
