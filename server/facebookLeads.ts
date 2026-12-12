// Leads do formulário instantâneo do Facebook (Lead Ads).
//
// O app BUSCA os leads na API da Meta (Graph API) quando está aberto, do mesmo
// jeito que a aba Conversas SMS lê o Twilio. Assim não precisa de webhook nem
// de endereço fixo: o endereço do AI Studio pode mudar à vontade.
//
// Token, Página e segredo do app vêm das integrações da empresa (server/integrations.ts;
// a nº 1 usa META_PAGE_ACCESS_TOKEN, META_PAGE_ID e META_APP_SECRET do ambiente):
//   token     com leads_retrieval (de preferência de um "usuário do sistema" do
//             Gerenciador de Negócios, que não expira)
//   Página    obrigatória quando o token é de usuário do sistema; opcional se for token da Página
//   segredo   opcional: assina as chamadas (appsecret_proof)
// META_GRAPH_VERSION (opcional, padrão v26.0) vale para a plataforma toda.
//
// Sem "parameter properties", enum ou namespace: o servidor publicado roda com
// `node server.ts` (só remove tipos) e essa sintaxe derruba o app.

import crypto from 'crypto';
import { currentIntegrations } from './integrations.ts';
import { currentWorkspace, perWorkspace } from './workspaceContext.ts';

const GRAPH_BASE = (process.env.META_GRAPH_API_BASE_URL || 'https://graph.facebook.com').replace(/\/+$/, '');
const DEFAULT_LOOKBACK_DAYS = 14;
const MAX_LOOKBACK_DAYS = 90;
const MAX_FORMS = 40;
const CACHE_MS = 60_000;

export interface FacebookLeadAnswer {
  key: string;
  question: string;
  answer: string;
}

export interface FacebookLeadDto {
  id: string;
  createdAt: string;
  formId: string;
  formName: string;
  adName: string;
  /** ID do anúncio na Meta (para achar o nome quando ad_name não vem). */
  adId?: string;
  campaignName: string;
  isOrganic: boolean;
  name: string;
  phone: string;
  email: string;
  city: string;
  zip: string;
  street: string;
  state: string;
  answers: FacebookLeadAnswer[];
  /** De onde veio: Facebook (padrão) ou o site da empresa. */
  origin?: 'facebook' | 'site';
  /** Nome curto da origem para o cartão (ex.: "Ligação", "SMS"). */
  originLabel?: string;
}

interface GraphFieldData {
  name?: string;
  values?: unknown[];
}

interface GraphLead {
  id: string;
  created_time?: string;
  form_id?: string;
  ad_id?: string;
  ad_name?: string;
  campaign_name?: string;
  is_organic?: boolean;
  field_data?: GraphFieldData[];
}

interface GraphForm {
  id: string;
  name?: string;
  status?: string;
}

export class MetaApiError extends Error {
  readonly statusCode: number;
  readonly metaCode: number | null;
  constructor(message: string, statusCode: number, metaCode: number | null) {
    super(message);
    this.name = 'MetaApiError';
    this.statusCode = statusCode;
    this.metaCode = metaCode;
  }
}

export function getMetaConfig() {
  const { pageAccessToken: token, pageId, appSecret } = currentIntegrations().meta;
  const rawVersion = (process.env.META_GRAPH_VERSION || '').trim();
  const version = /^v\d+\.\d+$/.test(rawVersion) ? rawVersion : 'v26.0';
  const missing: string[] = [];
  if (!token) missing.push('META_PAGE_ACCESS_TOKEN');
  if (pageId && !/^\d{5,25}$/.test(pageId)) missing.push('META_PAGE_ID (só números)');
  return { token, pageId, appSecret, version, missing, configured: missing.length === 0 };
}

export type MetaConfig = ReturnType<typeof getMetaConfig>;

export async function graphGet<T>(cfg: MetaConfig, token: string, path: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(`${GRAPH_BASE}/${cfg.version}/${path.replace(/^\/+/, '')}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  if (cfg.appSecret) {
    url.searchParams.set('appsecret_proof', crypto.createHmac('sha256', cfg.appSecret).update(token).digest('hex'));
  }
  // O token vai no cabeçalho, nunca na URL (não aparece em log).
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15_000),
  });
  const payload = (await resp.json().catch(() => ({}))) as { error?: { message?: string; code?: number } } & T;
  if (!resp.ok || payload.error) {
    throw new MetaApiError(
      payload.error?.message || `HTTP ${resp.status}`,
      resp.status,
      typeof payload.error?.code === 'number' ? payload.error.code : null
    );
  }
  return payload;
}

// Caches da empresa do pedido (só para não chamar a Meta a cada pedido; cada empresa tem a sua Página).
const metaCaches = perWorkspace(() => ({
  pageToken: null as { source: string; pageId: string; token: string; pageName: string } | null,
  leads: null as { key: string; at: number; leads: FacebookLeadDto[]; pageName: string } | null,
  adNames: new Map<string, string>(),
}));
const metaCache = () => metaCaches(currentWorkspace().id);

// Token de usuário do sistema -> pede o token da própria Página (mais seguro
// para ler leads). Se não der, usa o token como veio.
export async function resolvePageAccess(cfg: MetaConfig): Promise<{ pageId: string; token: string; pageName: string }> {
  const cache = metaCache();
  if (cache.pageToken && cache.pageToken.source === cfg.token && cache.pageToken.pageId === (cfg.pageId || 'me')) {
    return cache.pageToken;
  }
  if (!cfg.pageId) {
    const me = await graphGet<{ id: string; name?: string }>(cfg, cfg.token, 'me', { fields: 'id,name' });
    const result = { pageId: me.id, token: cfg.token, pageName: me.name || '' };
    cache.pageToken = { source: cfg.token, ...result, pageId: 'me' };
    return { ...result };
  }
  let token = cfg.token;
  let pageName = '';
  try {
    const page = await graphGet<{ id: string; name?: string; access_token?: string }>(cfg, cfg.token, cfg.pageId, {
      fields: 'id,name,access_token',
    });
    if (page.access_token) token = page.access_token;
    pageName = page.name || '';
  } catch (err) {
    // Token já é da Página (não pode pedir access_token): segue com ele.
    if (!(err instanceof MetaApiError)) throw err;
  }
  cache.pageToken = { source: cfg.token, pageId: cfg.pageId, token, pageName };
  return { pageId: cfg.pageId, token, pageName };
}

const STANDARD_KEYS: Record<string, keyof Pick<FacebookLeadDto, 'name' | 'phone' | 'email' | 'city' | 'zip' | 'street' | 'state'>> = {
  full_name: 'name',
  name: 'name',
  phone_number: 'phone',
  phone: 'phone',
  email: 'email',
  city: 'city',
  zip_code: 'zip',
  zip: 'zip',
  post_code: 'zip',
  postal_code: 'zip',
  street_address: 'street',
  address: 'street',
  state: 'state',
  province: 'state',
};

/** "how_often_would_you_like_your_home_cleaned?" -> "how often would you like your home cleaned?" */
export function humanizeMetaKey(raw: string): string {
  return raw.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
}

export function normalizeLead(lead: GraphLead, formNames: Map<string, string>): FacebookLeadDto {
  const dto: FacebookLeadDto = {
    id: lead.id,
    createdAt: lead.created_time ? new Date(lead.created_time).toISOString() : new Date(0).toISOString(),
    formId: lead.form_id || '',
    formName: formNames.get(lead.form_id || '') || '',
    adName: lead.ad_name || '',
    adId: lead.ad_id || '',
    campaignName: lead.campaign_name || '',
    isOrganic: Boolean(lead.is_organic),
    name: '',
    phone: '',
    email: '',
    city: '',
    zip: '',
    street: '',
    state: '',
    answers: [],
  };
  let firstName = '';
  let lastName = '';
  for (const field of lead.field_data || []) {
    const key = String(field.name || '').trim();
    const value = (Array.isArray(field.values) ? field.values : [])
      .map((v) => String(v ?? '').trim())
      .filter(Boolean)
      .join(', ')
      .slice(0, 1000);
    if (!key || !value) continue;
    const lowerKey = key.toLowerCase();
    if (lowerKey === 'first_name') {
      firstName = value;
      continue;
    }
    if (lowerKey === 'last_name') {
      lastName = value;
      continue;
    }
    const target = STANDARD_KEYS[lowerKey];
    if (target) {
      dto[target] = value;
      continue;
    }
    dto.answers.push({ key, question: humanizeMetaKey(key), answer: humanizeMetaKey(value) });
  }
  if (!dto.name) dto.name = [firstName, lastName].filter(Boolean).join(' ');
  return dto;
}

export function clearFacebookLeadsCache() {
  metaCache().leads = null;
}

/** Lê os leads recentes de todos os formulários ativos da Página. */
export async function loadFacebookLeads(
  options: { days?: number; force?: boolean } = {}
): Promise<{ leads: FacebookLeadDto[]; pageName: string; formsChecked: number }> {
  const cfg = getMetaConfig();
  if (!cfg.configured) throw new MetaApiError('Leads do Facebook não configurados.', 503, null);
  const days = Math.min(MAX_LOOKBACK_DAYS, Math.max(1, Math.round(options.days || DEFAULT_LOOKBACK_DAYS)));
  const cacheKey = `${cfg.pageId}|${days}`;
  const cache = metaCache();
  if (!options.force && cache.leads && cache.leads.key === cacheKey && Date.now() - cache.leads.at < CACHE_MS) {
    return { leads: cache.leads.leads, pageName: cache.leads.pageName, formsChecked: -1 };
  }
  const access = await resolvePageAccess(cfg);
  const formsResp = await graphGet<{ data?: GraphForm[] }>(cfg, access.token, `${access.pageId}/leadgen_forms`, {
    fields: 'id,name,status',
    limit: '100',
  });
  const forms = (formsResp.data || [])
    .filter((f) => !f.status || f.status === 'ACTIVE')
    .slice(0, MAX_FORMS);
  const formNames = new Map(forms.map((f) => [f.id, f.name || '']));
  const since = Math.floor(Date.now() / 1000) - days * 86_400;
  const filtering = JSON.stringify([{ field: 'time_created', operator: 'GREATER_THAN', value: since }]);

  let failures = 0;
  let firstError: unknown = null;
  const results = await Promise.all(
    forms.map(async (form) => {
      try {
        const resp = await graphGet<{ data?: GraphLead[] }>(cfg, access.token, `${form.id}/leads`, {
          fields: 'id,created_time,form_id,ad_id,ad_name,campaign_name,is_organic,field_data',
          filtering,
          limit: '100',
        });
        return (resp.data || []).map((lead) => normalizeLead({ ...lead, form_id: lead.form_id || form.id }, formNames));
      } catch (err) {
        // Um formulário com problema não pode esconder os leads dos outros.
        failures++;
        if (!firstError) firstError = err;
        console.warn(`Leads do Facebook: falha ao ler o formulário ${form.id}:`, err instanceof Error ? err.message : err);
        return [] as FacebookLeadDto[];
      }
    })
  );
  // Todos falharam (ex.: token sem permissão): mostra o erro em vez de "nenhum lead".
  if (forms.length > 0 && failures === forms.length) throw firstError;
  const unique = new Map<string, FacebookLeadDto>();
  for (const lead of results.flat()) unique.set(lead.id, lead);
  const leads = [...unique.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  await fillMissingAdNames(cfg, access.token, leads);
  cache.leads = { key: cacheKey, at: Date.now(), leads, pageName: access.pageName };
  return { leads, pageName: access.pageName, formsChecked: forms.length };
}

// Nome do anúncio pelo ID quando a Meta não manda ad_name junto do lead
// (acontece quando o token lê leads mas não o anúncio). Guarda na memória.
let adNameWarned = false;

export async function fillMissingAdNames(cfg: MetaConfig, pageToken: string, leads: FacebookLeadDto[]): Promise<void> {
  const adNameCache = metaCache().adNames;
  for (const l of leads) if (!l.adName && l.adId && adNameCache.has(l.adId)) l.adName = adNameCache.get(l.adId) || '';
  const missing = [...new Set(leads.filter((l) => !l.adName && l.adId).map((l) => l.adId as string))]
    .filter((id) => /^\d{5,25}$/.test(id))
    .slice(0, 50);
  if (missing.length === 0) return;
  const tokens = [...new Set([pageToken, cfg.token].filter(Boolean))];
  for (const token of tokens) {
    try {
      const resp = await graphGet<Record<string, { id?: string; name?: string }>>(cfg, token, '', {
        ids: missing.join(','),
        fields: 'name',
      });
      for (const id of missing) {
        const name = resp[id]?.name;
        if (typeof name === 'string' && name.trim()) adNameCache.set(id, name.trim().slice(0, 200));
      }
      break;
    } catch (err) {
      if (!adNameWarned) {
        adNameWarned = true;
        console.warn('Leads do Facebook: não consegui ler o nome do anúncio pelo ID:', err instanceof Error ? err.message : err);
      }
    }
  }
  for (const l of leads) if (!l.adName && l.adId && adNameCache.has(l.adId)) l.adName = adNameCache.get(l.adId) || '';
}

export function describeMetaError(err: unknown): { status: number; message: string } {
  if (err instanceof MetaApiError) {
    if (err.statusCode === 503) return { status: 503, message: err.message };
    if (err.metaCode === 190) {
      return {
        status: 500,
        message: 'A Meta recusou o token (expirado ou inválido). Gere um token novo e troque META_PAGE_ACCESS_TOKEN.',
      };
    }
    if (err.metaCode === 10 || (err.metaCode !== null && err.metaCode >= 200 && err.metaCode < 300)) {
      return {
        status: 500,
        message:
          'O token não tem permissão para ler os leads. Confira leads_retrieval, pages_manage_ads e o acesso a leads da Página.',
      };
    }
    if (err.metaCode === 4 || err.metaCode === 17 || err.metaCode === 32 || err.metaCode === 613) {
      return { status: 429, message: 'A Meta pediu para esperar um pouco (limite de consultas). Tente em alguns minutos.' };
    }
    return { status: 502, message: `Meta: ${err.message}${err.metaCode ? ` (código ${err.metaCode})` : ''}` };
  }
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return { status: 504, message: 'A Meta demorou para responder. Tente de novo.' };
  }
  return { status: 500, message: err instanceof Error ? err.message : 'Erro ao ler os leads do Facebook.' };
}
