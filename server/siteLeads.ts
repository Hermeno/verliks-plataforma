// Leads do site da empresa (formulário, chat, ligação pela IA, SMS,
// Thumbtack, manuais) para a mesma lista dos leads do Facebook.
//
// O banco do site continua guardando os leads; aqui só LEMOS, pela rota
// /api/leads-feed do site, que exige uma chave. Se o site estiver fora do ar ou
// a chave errada, os leads do Facebook continuam aparecendo normalmente.
//
// Endereço e chave vêm das integrações da empresa (server/integrations.ts). A nº 1 usa
// SITE_LEADS_FEED_KEY (a mesma do Netlify, LEADS_FEED_KEY) e SITE_LEADS_FEED_URL do ambiente.
//
// Sem "parameter properties", enum ou namespace: o servidor publicado roda com
// `node server.ts` (só remove tipos) e essa sintaxe derruba o app.

import type { FacebookLeadDto, FacebookLeadAnswer } from './facebookLeads.ts';
import { currentIntegrations } from './integrations.ts';
import { currentWorkspace, perWorkspace } from './workspaceContext.ts';

const CACHE_MS = 60_000;
const TIMEOUT_MS = 8_000;

interface SiteLeadRow {
  id?: string;
  name?: string;
  phone?: string;
  email?: string;
  city?: string;
  zip?: string;
  address?: string;
  service?: string;
  bedrooms?: string;
  bathrooms?: string;
  message?: string;
  source?: string;
  channel?: string;
  status?: string;
  createdAt?: string;
}

export function getSiteLeadsConfig() {
  const { key, url } = currentIntegrations().siteFeed;
  return { configured: Boolean(key && url), key, url };
}

/** Nome curto da origem, em português, para mostrar no cartão. */
export function siteSourceLabel(source: string, channel = ''): string {
  const s = `${source} ${channel}`.toLowerCase();
  if (s.includes('thumbtack')) return 'Thumbtack';
  if (s.includes('sms')) return 'SMS';
  if (s.includes('phone') || s.includes('voice') || s.includes('call')) return 'Ligação';
  if (s.includes('chat')) return 'Chat do site';
  if (s.includes('owner') || s.includes('manual')) return 'Manual';
  return 'Formulário do site';
}

function clean(v: unknown, max = 1000): string {
  return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function normalizeSiteLead(row: SiteLeadRow): FacebookLeadDto | null {
  const id = clean(row.id, 200);
  if (!id) return null;
  const created = row.createdAt ? new Date(row.createdAt) : null;
  const label = siteSourceLabel(clean(row.source), clean(row.channel));
  const answers: FacebookLeadAnswer[] = [];
  const add = (key: string, question: string, value: unknown) => {
    const answer = clean(value);
    if (answer) answers.push({ key, question, answer });
  };
  add('service', 'Service', row.service);
  add('bedrooms', 'Bedrooms', row.bedrooms);
  add('bathrooms', 'Bathrooms', row.bathrooms);
  add('message', 'Message', row.message);
  return {
    id: `site:${id}`,
    createdAt: created && !Number.isNaN(created.getTime()) ? created.toISOString() : new Date(0).toISOString(),
    formId: '',
    formName: `Site · ${label}`,
    adName: '',
    campaignName: '',
    isOrganic: true,
    name: clean(row.name, 120),
    phone: clean(row.phone, 40),
    email: clean(row.email, 160),
    city: clean(row.city, 80),
    zip: clean(row.zip, 12),
    street: clean(row.address, 200),
    state: '',
    answers,
    origin: 'site',
    originLabel: label,
  };
}

// Leads do site da empresa do pedido, por 1 min (só para não chamar o site a cada pedido).
const feedCaches = perWorkspace(() => ({ value: null as { key: string; at: number; leads: FacebookLeadDto[] } | null }));
const feedCache = () => feedCaches(currentWorkspace().id);

export function clearSiteLeadsCache() {
  feedCache().value = null;
}

/**
 * Lê os leads recentes do site. Nunca lança erro: devolve `error` para o
 * cartão mostrar, sem esconder os leads do Facebook.
 */
export async function loadSiteLeads(
  options: { days?: number; force?: boolean } = {}
): Promise<{ configured: boolean; leads: FacebookLeadDto[]; error: string | null }> {
  const cfg = getSiteLeadsConfig();
  if (!cfg.configured) return { configured: false, leads: [], error: null };
  const days = Math.min(60, Math.max(1, Math.round(options.days || 14)));
  const cacheKey = `${cfg.url}|${days}`;
  const cache = feedCache();
  if (!options.force && cache.value && cache.value.key === cacheKey && Date.now() - cache.value.at < CACHE_MS) {
    return { configured: true, leads: cache.value.leads, error: null };
  }
  try {
    const resp = await fetch(`${cfg.url}?days=${days}`, {
      headers: { 'x-leads-feed-key': cfg.key, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (resp.status === 401) {
      return { configured: true, leads: [], error: 'Leads do site: a chave não confere com a do Netlify.' };
    }
    if (resp.status === 503 || resp.status === 404) {
      return { configured: true, leads: [], error: 'Leads do site: a rota ainda não está ligada no site.' };
    }
    if (!resp.ok) {
      return { configured: true, leads: [], error: 'Leads do site: o site não respondeu agora.' };
    }
    const payload = (await resp.json()) as { leads?: SiteLeadRow[] };
    const leads = (Array.isArray(payload.leads) ? payload.leads : [])
      .map(normalizeSiteLead)
      .filter((l): l is FacebookLeadDto => Boolean(l));
    cache.value = { key: cacheKey, at: Date.now(), leads };
    return { configured: true, leads, error: null };
  } catch (err) {
    console.warn('Leads do site: falha ao ler:', err instanceof Error ? err.message : err);
    return { configured: true, leads: [], error: 'Leads do site: o site não respondeu agora.' };
  }
}
