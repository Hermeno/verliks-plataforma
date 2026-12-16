// Stripe simulada para os testes (STRIPE_API_BASE_URL): guarda cada pedido e responde o mínimo de cada rota.
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface StripeCall {
  method: string;
  path: string;
  params: Record<string, string>;
  version: string;
}

type Obj = { id: string; [key: string]: unknown };

export async function startFakeStripe() {
  const calls: StripeCall[] = [];
  const state = {
    products: [] as Obj[],
    prices: [] as Obj[],
    portals: [] as Obj[],
    webhooks: [] as Obj[],
    customers: [] as Obj[],
    sessions: [] as Obj[],
    /** Assinaturas de cada cliente, da mais nova para a mais antiga (como a Stripe lista). */
    subscriptions: new Map<string, Obj[]>(),
    /** "POST /v1/checkout/sessions" → status: o próximo pedido a essa rota falha uma vez. */
    fail: new Map<string, number>(),
  };
  let seq = 0;
  const id = (prefix: string) => `${prefix}_fake${++seq}`;

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://fake');
    let body = '';
    for await (const chunk of req) body += chunk;
    const params = Object.fromEntries(new URLSearchParams(req.method === 'GET' ? url.search : body));
    calls.push({ method: req.method || '', path: url.pathname, params, version: String(req.headers['stripe-version'] || '') });
    const send = (status: number, json: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(json));
    };
    const list = (data: Obj[]) => send(200, { object: 'list', data, has_more: false });
    const metadata = () =>
      Object.fromEntries(
        Object.entries(params)
          .filter(([k]) => k.startsWith('metadata['))
          .map(([k, v]) => [k.slice('metadata['.length, -1), v])
      );
    const create = (bucket: Obj[], prefix: string, extra: Record<string, unknown> = {}) => {
      const obj: Obj = { id: id(prefix), metadata: metadata(), active: true, ...extra };
      bucket.push(obj);
      send(200, obj);
    };
    const lookupKeys = Object.entries(params)
      .filter(([k]) => k.startsWith('lookup_keys['))
      .map(([, v]) => v);

    const route = `${req.method} ${url.pathname}`;
    const failStatus = state.fail.get(route);
    if (failStatus) {
      state.fail.delete(route);
      return send(failStatus, { error: { message: 'falha simulada', code: 'simulada' } });
    }
    switch (route) {
      case 'GET /v1/products':
        return list(state.products);
      case 'POST /v1/products':
        return create(state.products, 'prod', { name: params.name });
      case 'GET /v1/prices':
        return list(state.prices.filter((p) => lookupKeys.includes(String(p.lookup_key))));
      case 'POST /v1/prices':
        return create(state.prices, 'price', { product: params.product, lookup_key: params.lookup_key });
      case 'GET /v1/billing_portal/configurations':
        return list(state.portals);
      case 'POST /v1/billing_portal/configurations':
        return create(state.portals, 'bpc', { is_default: false });
      case 'POST /v1/billing_portal/sessions':
        return send(200, { id: id('bps'), url: `https://billing.stripe.test/${seq}` });
      case 'GET /v1/webhook_endpoints':
        return list(state.webhooks);
      case 'POST /v1/webhook_endpoints':
        return create(state.webhooks, 'we', { url: params.url, secret: 'whsec_do_teste' });
      case 'POST /v1/customers':
        return create(state.customers, 'cus');
      case 'POST /v1/checkout/sessions': {
        const session = {
          id: id('cs'),
          url: `https://checkout.stripe.test/${seq}`,
          customer: params.customer,
          status: 'open',
          metadata: metadata(),
        };
        state.sessions.push(session);
        return send(200, session);
      }
      case 'GET /v1/checkout/sessions':
        return list(state.sessions.filter((s) => s.customer === params.customer && (!params.status || s.status === params.status)));
      case 'GET /v1/subscriptions':
        return list(state.subscriptions.get(params.customer) ?? []);
    }
    const expire = url.pathname.match(/^\/v1\/checkout\/sessions\/([^/]+)\/expire$/);
    const session = expire && req.method === 'POST' && state.sessions.find((s) => s.id === decodeURIComponent(expire[1]));
    if (session) {
      if (session.status !== 'open') return send(400, { error: { message: 'Only open sessions can be expired.' } });
      session.status = 'expired';
      return send(200, session);
    }
    const product = url.pathname.match(/^\/v1\/products\/([^/]+)$/);
    const found = product && req.method === 'GET' && state.products.find((p) => p.id === decodeURIComponent(product[1]));
    if (found) return send(200, found);
    send(404, { error: { message: `rota simulada inexistente: ${req.method} ${url.pathname}`, code: 'resource_missing' } });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    state,
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}
