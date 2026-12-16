import fs from 'fs';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import type { BetaContentBlockParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import {
  AI_NOT_CONFIGURED_MESSAGE,
  askClaude,
  askClaudeJson,
  claudeErrorToHttp,
  getResponseText,
  isClaudeBadRequest,
  CLAUDE_MODEL,
  isClaudeConfigured,
} from './server/claude.ts';
import {
  clearFacebookLeadsCache,
  describeMetaError,
  getMetaConfig,
  loadFacebookLeads,
} from './server/facebookLeads.ts';
import type { FacebookLeadDto } from './server/facebookLeads.ts';
import {
  clearMessengerCache,
  describeMessengerError,
  loadMessengerThreads,
  MESSENGER_MAX_CHARS,
  sendMessengerReply,
} from './server/facebookMessenger.ts';
import { clearSiteLeadsCache, loadSiteLeads } from './server/siteLeads.ts';
import {
  salesPlaybookPrompt,
  HUMAN_STYLE_RETRY_NOTE,
  findHumanStyleIssues,
  humanizeClientText,
  blockingSendIssue,
} from './server/salesPlaybook.ts';
import { cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import crypto from 'crypto';
import {
  CalendarReconnectNeededError,
  connectCalendarWithCode,
  disconnectCalendar,
  getCalendarAccessToken,
  getCalendarConnectionStatus,
  getCalendarOAuthClientId,
  initCalendarOAuth,
  tenantSecretsKey,
} from './server/googleCalendarOAuth.ts';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import {
  buildPromotionRule,
  pickPromotionForLead,
  promotionAlreadyMentioned,
  sanitizePromotions,
  promotionProblems,
  ctDateString,
  MAX_PROMOTIONS,
  type PromotionConfig,
} from './server/promotionRules.ts';
import { createPromotionsStore } from './server/promotionsStore.ts';
import { runAutopilotTick, type AutopilotDeps, type DraftResult } from './server/autopilot.ts';
import { applyFirstOffers, sanitizeFirstOffers, withOptOutNotice } from './server/autopilotFirst.ts';
import { prepareServerFirstMessages } from './server/firstQuoteServer.ts';
import { buildServerFirstOffers, upgradeServerConfig } from './server/generated/firstQuote.js';
import { buildEmailFromSms, emailFooterProblem, firstEmailSubject } from './server/emailRules.ts';
import { getVapiStatus, placeVapiCall, removeVapiKey, saveVapiKey } from './server/vapiCaller.ts';
import {
  connectGmailWithCode,
  disconnectGmail,
  getGmailStatus,
  isValidEmail,
  GmailReconnectNeededError,
  sendGmail,
} from './server/gmailSender.ts';
import {
  buildConversationTurns,
  isWithinSendingWindow,
  windowFromSettings,
  windowForKind,
  describeWindow,
  nextWindowOpening,
  isStopMessage,
  clientWroteRecently,
  type AutoDecision,
  type AutoThread,
} from './server/autopilotRules.ts';
import {
  createAutopilotStore,
  sanitizeSettings as sanitizeAutopilotSettings,
  MAX_CONTEXT_LEADS,
  knownEmailFor,
  rememberLeadEmail,
  type AutopilotContext,
  type LeadContextEntry,
  type AutopilotItem,
} from './server/autopilotStore.ts';
import {
  buildCrmEvent,
  createMetaCrmStore,
  describeMetaCrmError,
  getMetaCrmConfig,
  isMetaLeadId,
  parseEventInputs,
  postCrmEvents,
  publicStatus,
  sendCrmEvents,
  updateCrmSettings,
} from './server/metaCrm.ts';
import { createFirestoreStore, getLeadAlertConfig, runLeadAlertCheck } from './server/leadAlerts.ts';
import {
  buildDaySummary,
  businessDayKey,
  buildTestArrivalText,
  cleanLeadId,
  createFirestoreResponseStore,
  NO_REPLY_MAX_AGE_MS,
  registerArrivals,
  runNoReplyCheck,
} from './server/leadResponses.ts';
import type { LeadResponseMap } from './server/leadResponses.ts';
import {
  buildCampaignDay,
  buildLeadEvents,
  createOutcomeStore,
  isDayKey,
  previousBusinessDay,
  sealForAgency,
  updateOutcomeMemory,
  type OutcomeRecord,
} from './server/campaignDaily.ts';
import { respondedFromSignals, type ContactSignal, type LeadContact } from './server/firstResponse.ts';
import { matchesUnapprovedPromise, sanitizeCompanyFactsForPrompt } from './server/companyFacts.ts';
import { currentIntegrations, integrationsFor, legacyIntegrations } from './server/integrations.ts';
import { createScheduler } from './server/scheduler.ts';
import {
  createTenancy,
  inLegacyWorkspace,
  isValidSecret,
  LEGACY_CONTEXT,
  requireFeature,
  requireOwner,
  type TenantRequest as AuthenticatedRequest,
} from './server/tenancy.ts';
import { currentWorkspace, perWorkspace, privateDoc, runInWorkspace } from './server/workspaceContext.ts';
import { createBilling } from './server/billing.ts';
import { escapeRegExp, misspelledSenderName, type SenderNames } from './shared/brand.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');
// Cabeçalhos básicos de segurança em todas as respostas (API e telas).
app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Strict-Transport-Security': 'max-age=31536000',
  });
  next();
});
// Cobrança (server/billing.ts). O webhook da Stripe confere a assinatura sobre o corpo cru: vem antes do express.json.
const billing = createBilling(getDb);
app.post('/api/billing/webhook', express.raw({ type: () => true, limit: '1mb' }), billing.webhook);
app.use(express.json({ limit: '50mb' }));
// Twilio envia webhooks como application/x-www-form-urlencoded
app.use('/api/sms', express.urlencoded({ extended: false, limit: '200kb' }));

// ==========================================================
// Firebase Admin: login (verifyIdToken) e o único Firestore do servidor
// ==========================================================
const firebaseAppletConfigPath = path.resolve(
  __dirname,
  'firebase-applet-config.json'
);
const firebaseAppletConfig = JSON.parse(
  fs.readFileSync(firebaseAppletConfigPath, 'utf8')
) as { projectId: string; firestoreDatabaseId?: string; oAuthClientId?: string };
const useFirestoreEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
// Emulador local (npm run local): só a base (default) é guardada entre arranques.
if (useFirestoreEmulator) firebaseAppletConfig.firestoreDatabaseId = '(default)';

// Credencial: FIREBASE_SERVICE_ACCOUNT_JSON (o DO não injeta arquivos) ou ADC.
// shortcut: o ADC só é reconhecido pelo GOOGLE_APPLICATION_CREDENTIALS; num host com metadados (Cloud Run), defina uma das duas.
const serviceAccountJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
const hasFirestoreAccess = Boolean(
  serviceAccountJson || process.env.GOOGLE_APPLICATION_CREDENTIALS || useFirestoreEmulator
);
// Em produção, sem banco o servidor não sobe: antes ele seguia só com a memória e perdia tudo sem avisar.
if (!hasFirestoreAccess && process.env.NODE_ENV === 'production') {
  throw new Error(
    'Firestore sem credencial em produção: defina FIREBASE_SERVICE_ACCOUNT_JSON ou GOOGLE_APPLICATION_CREDENTIALS.'
  );
}
// Idem para a chave dos segredos das empresas: sem ela, Agenda, Gmail e Vapi só falhariam na hora do uso.
if (process.env.NODE_ENV === 'production') tenantSecretsKey();

function serviceAccountCredential() {
  try {
    return cert(JSON.parse(serviceAccountJson));
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON inválido: cole o JSON inteiro da conta de serviço.');
  }
}

const firebaseAdminApp =
  getApps().length > 0
    ? getApp()
    : initializeApp({
        // No emulador vale o projeto dele (o emulators:exec põe GCLOUD_PROJECT); tem de ser o mesmo do cliente.
        projectId: (useFirestoreEmulator && process.env.GCLOUD_PROJECT) || firebaseAppletConfig.projectId,
        ...(serviceAccountJson ? { credential: serviceAccountCredential() } : {}),
      });
const adminAuth = getAuth(firebaseAdminApp);
const firestoreDatabaseId = (firebaseAppletConfig.firestoreDatabaseId || '').trim();

/** O único Firestore do servidor. null só em dev sem credencial nem emulador (as lojas usam a memória). */
export function getDb(): Firestore | null {
  if (!hasFirestoreAccess) return null;
  return firestoreDatabaseId && firestoreDatabaseId !== '(default)'
    ? getFirestore(firebaseAdminApp, firestoreDatabaseId)
    : getFirestore(firebaseAdminApp);
}

initCalendarOAuth({ clientId: firebaseAppletConfig.oAuthClientId || '', getDb });

// Cada pedido /api confere token, e-mail verificado, associação e plano (server/tenancy.ts).
const { requireUser, requireWorkspace: requireMember, getMe, createWorkspace } = createTenancy(adminAuth, getDb);
// E já chega com as integrações da empresa carregadas: getTwilioConfig e companhia as leem sem esperar.
const requireWorkspace: typeof requireMember = (req, res, next) =>
  requireMember(req, res, () =>
    integrationsFor(currentWorkspace().id).then(
      () => next(),
      (err) => {
        console.error('Integrações: erro ao carregar:', getErrorMessage(err));
        res.status(503).json({ error: 'Não consegui carregar as integrações da sua empresa agora.', code: 'unavailable' });
      }
    )
  );
const ai = requireFeature('ai');
const automations = requireFeature('automations');
const calendar = requireFeature('calendar');
const leadIntake = requireFeature('leadIntake');

app.get('/api/me', requireUser, getMe);
app.post('/api/workspaces', requireUser, createWorkspace);
app.post('/api/billing/checkout', requireWorkspace, requireOwner, billing.checkout);
app.post('/api/billing/portal', requireWorkspace, requireOwner, billing.portal);
app.post('/api/billing/sync', requireWorkspace, requireOwner, billing.sync);

// Estado de cada empresa neste servidor: lojas em workspaces/{id}/private e caches e travas em memória.
const workspaceCtx = perWorkspace((wid) => ({
  promotions: createPromotionsStore(getDb, wid),
  autopilot: createAutopilotStore(getDb, wid),
  leadAlerts: createFirestoreStore(getDb, wid),
  leadResponses: createFirestoreResponseStore(getDb, wid),
  metaCrm: createMetaCrmStore(getDb, wid),
  campaignOutcomes: createOutcomeStore(getDb, wid),
  smsThreads: null as { at: number; threads: SmsThreadDto[] } | null,
  lastWebhookAt: null as string | null,
  smsSendResults: new Map<string, { at: number; payload: Record<string, unknown> }>(),
  messengerSendResults: new Map<string, { at: number; payload: Record<string, unknown> }>(),
  autopilotContext: null as { at: number; ctx: AutopilotContext } | null,
  quoteConfig: null as { at: number; config: unknown | null; updatedAt: string | null } | null,
  quoteCalendar: null as { at: number; events: unknown[] | null } | null,
  lastQuoteConfigWarnAt: 0,
  /** Nome do lead só na memória, para o texto do 2º aviso (nunca vai para o resumo). */
  leadNames: new Map<string, string>(),
  leadRound: null as Promise<void> | null,
  lastTestLeadAlertAt: 0,
  profile: null as { at: number; value: CompanyProfile } | null,
}));
/** Estado da empresa do pedido (lança erro fora do contexto de uma empresa). */
const ws = () => workspaceCtx(currentWorkspace().id);

/** settings/profile da empresa: quem assina, nome da empresa, estado, ZIP e fuso. */
interface CompanyProfile extends SenderNames {
  state: string;
  zip: string;
  timezone: string;
}

/** Perfil da empresa do contexto (1 minuto na memória). Sem documento ou com erro de leitura: campos vazios. */
async function loadCompanyProfile(): Promise<CompanyProfile> {
  const state = ws();
  if (state.profile && Date.now() - state.profile.at < 60_000) return state.profile.value;
  let value: CompanyProfile = state.profile?.value ?? { senderName: '', businessName: '', state: '', zip: '', timezone: '' };
  const db = getDb();
  if (db) {
    try {
      const data = (await db.collection('workspaces').doc(currentWorkspace().id).collection('settings').doc('profile').get()).data() || {};
      const text = (key: string) => (typeof data[key] === 'string' ? data[key].trim() : '');
      value = { senderName: text('senderName'), businessName: text('businessName'), state: text('state'), zip: text('zip'), timezone: text('timezone') };
    } catch (err) {
      console.warn('Perfil da empresa: não li settings/profile:', getErrorMessage(err));
    }
  }
  state.profile = { at: Date.now(), value };
  return value;
}

/** Perfil com os nomes de quem assina: sem eles nenhum texto sai para a cliente (falha fechado). */
async function companyProfile(): Promise<CompanyProfile> {
  const profile = await loadCompanyProfile();
  if (!profile.senderName || !profile.businessName) {
    throw new Error('Cadastre o nome da empresa e quem assina as mensagens antes de usar este recurso.');
  }
  return profile;
}

interface PhotoPayload {
  mimeType: string;
  data: string;
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err ?? '');
  } catch {
    return '';
  }
}

const SUPPORTED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function normalizeImagePart(photo: PhotoPayload) {
  const rawData = typeof photo?.data === 'string' ? photo.data.trim() : '';
  if (!rawData) return null;

  let detectedMime = '';
  let base64Data = rawData;

  const dataUrlMatch = /^data:([^;,]+);base64,([\s\S]+)$/i.exec(rawData);
  if (dataUrlMatch) {
    detectedMime = dataUrlMatch[1].trim().toLowerCase();
    base64Data = dataUrlMatch[2];
  } else if (rawData.includes(',')) {
    base64Data = rawData.split(',')[1] ?? '';
  }

  const cleanBase64 = base64Data.replace(/\s+/g, '');
  if (!cleanBase64) return null;

  let mimeType = (detectedMime || photo.mimeType || 'image/jpeg')
    .trim()
    .toLowerCase();
  if (mimeType === 'image/jpg') {
    mimeType = 'image/jpeg';
  }
  if (!SUPPORTED_IMAGE_MIMES.has(mimeType)) {
    return null;
  }

  const block: BetaContentBlockParam = {
    type: 'image',
    source: {
      type: 'base64',
      media_type: mimeType as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif',
      data: cleanBase64,
    },
  };
  return block;
}

app.post('/api/analyze-photos', requireWorkspace, ai, async (req, res) => {
  try {
    const { photos, serviceType, houseLabel } = req.body as {
      photos?: PhotoPayload[];
      serviceType?: string;
      houseLabel?: string;
    };

    if (!Array.isArray(photos) || photos.length === 0) {
      return res.status(400).json({
        error: 'Envie pelo menos uma foto para análise.',
      });
    }

    const limitedPhotos = photos.slice(0, 8);
    const imageParts = limitedPhotos
      .map(normalizeImagePart)
      .filter((part): part is NonNullable<typeof part> => part !== null);

    if (imageParts.length === 0) {
      return res.status(400).json({
        error:
          'Nenhuma imagem em formato válido (JPG, PNG, WEBP ou HEIC) foi encontrada. Envie fotos em JPG ou PNG.',
      });
    }

    const promptText = [
      'Você é uma especialista técnica em limpeza residencial avaliando fotos enviadas por uma cliente.',
      `Contexto informado: tipo de serviço "${serviceType || 'não informado'}", imóvel "${houseLabel || 'não informado'}".`,
      'Analise as fotos recebidas e classifique EXCLUSIVAMENTE o estado visual do imóvel.',
      'Regras obrigatórias:',
      '1. NUNCA mencione preços, valores em dólares, orçamentos, descontos ou cobranças.',
      '2. Classifique "estado" estritamente como "padrao", "moderado" ou "pesado":',
      '   - "padrao": manutenção normal, poeira leve, cozinha e banheiros em ordem habitual.',
      '   - "moderado": acúmulo visível de poeira, gordura moderada, marcas de calcário/sabão, desorganização ou pelos de pet perceptíveis.',
      '   - "pesado": sujeira pesada, gordura incrustada, mofo, pós-obra, muito acúmulo ou desorganização severa.',
      '3. Em "justificativa", explique em 2 a 3 frases objetivas em português o que aparece nas fotos.',
      '4. Em "alertas", liste de 1 a 4 pontos práticos de atenção para a equipe (ex: vidro box com calcário, forno com gordura, pelos no sofá, poucos cômodos mostrados).',
      '5. Em "confianca", dê um número inteiro de 0 a 100 representando sua confiança na avaliação considerando nitidez, iluminação e cobertura dos cômodos (se houver apenas 1 foto, fotos parciais, escuras ou faltarem cozinha/banheiro, atribua confiança menor que 60).',
    ].join('\n');

    const parsed = await askClaudeJson<{
      estado: 'padrao' | 'moderado' | 'pesado';
      justificativa: string;
      alertas: string[];
      confianca: number;
    }>({
      system:
        'Responda apenas em JSON válido no idioma português do Brasil. Nunca sugira ou mencione preços.',
      content: [...imageParts, { type: 'text', text: promptText }],
      effort: 'low',
      maxTokens: 4000,
      jsonSchema: {
        type: 'object',
        properties: {
          estado: {
            type: 'string',
            enum: ['padrao', 'moderado', 'pesado'],
            description: 'Classificação técnica do estado de limpeza.',
          },
          justificativa: {
            type: 'string',
            description: 'Explicação objetiva do estado visual identificado.',
          },
          alertas: {
            type: 'array',
            items: { type: 'string' },
            description: 'Lista de alertas operacionais para a equipe.',
          },
          confianca: {
            type: 'integer',
            description:
              'Nível de confiança de 0 a 100 baseado na qualidade e cobertura das fotos.',
          },
        },
        required: ['estado', 'justificativa', 'alertas', 'confianca'],
        additionalProperties: false,
      },
    });

    const validEstado =
      parsed.estado === 'padrao' ||
      parsed.estado === 'moderado' ||
      parsed.estado === 'pesado'
        ? parsed.estado
        : 'padrao';

    const clampedConfidence = Math.max(
      0,
      Math.min(100, Math.round(Number(parsed.confianca) || 0))
    );

    return res.json({
      estado: validEstado,
      justificativa:
        typeof parsed.justificativa === 'string' ? parsed.justificativa : '',
      alertas: Array.isArray(parsed.alertas)
        ? parsed.alertas.filter((a): a is string => typeof a === 'string')
        : [],
      confianca: clampedConfidence,
    });
  } catch (err) {
    console.error('Erro na análise de fotos:', err);
    const claudeErr = claudeErrorToHttp(err);
    if (claudeErr) {
      return res.status(claudeErr.status).json(claudeErr);
    }
    if (isClaudeBadRequest(err) && /image/i.test(getErrorMessage(err))) {
      return res.status(400).json({
        error:
          'Não foi possível processar uma das imagens enviadas. Tente enviar em formato JPG ou PNG.',
      });
    }
    return res.status(500).json({
      error: 'Erro ao analisar as fotos com a IA. Tente novamente em instantes.',
    });
  }
});

app.post('/api/parse-lead', requireWorkspace, ai, async (req, res) => {
  try {
    const { text } = req.body as { text?: string };
    if (!text || !text.trim()) {
      return res.status(400).json({
        error: 'Cole a mensagem do lead antes de preencher automaticamente.',
      });
    }

    const promptText = [
      'Extraia os dados do lead para limpeza residencial (CT, EUA). Não invente dados nem preços.',
      'Regras: 4+ = 4; deep cleaning -> deep_clean; move in/out -> move_in_out; se faltar frequencia/tipo use nao_informado; deduza cidade de CT se houver ZIP; cidade NUNCA é link/URL (facebook.com, www, http): se só houver link, deixe cidade vazia; promocao true se citar desconto/oferta/%.',
      '',
      text.trim(),
    ].join('\n');

    const parsed = await askClaudeJson<Record<string, unknown>>({
      system: 'Retorne apenas JSON válido no schema. Nunca sugira preços.',
      content: promptText,
      effort: 'low',
      maxTokens: 4000,
      jsonSchema: {
        type: 'object',
        properties: {
          nome: { type: 'string' },
          telefone: { type: 'string' },
          email: { type: 'string' },
          zip_code: { type: 'string' },
          cidade: { type: 'string' },
          data_desejada: { type: 'string' },
          melhor_contato: { type: 'string' },
          quartos: { type: ['integer', 'null'] },
          banheiros: { type: ['integer', 'null'] },
          frequencia: {
            type: 'string',
            enum: ['semanal', 'quinzenal', 'mensal', 'unica', 'nao_informado'],
          },
          tipo: {
            type: 'string',
            enum: [
              'recorrente',
              'deep_clean',
              'move_in_out',
              'visita_avulsa',
              'nao_informado',
            ],
          },
          promocao: { type: 'boolean' },
          promocao_percentual: { type: ['number', 'null'] },
          promocao_nome: { type: 'string' },
          observacoes: { type: 'string' },
        },
        required: [
          'nome',
          'telefone',
          'email',
          'zip_code',
          'cidade',
          'data_desejada',
          'melhor_contato',
          'quartos',
          'banheiros',
          'frequencia',
          'tipo',
          'promocao',
          'promocao_percentual',
          'promocao_nome',
          'observacoes',
        ],
        additionalProperties: false,
      },
    });

    const cleanOptionalText = (val: unknown): string => {
      if (typeof val !== 'string') return '';
      const trimmed = val.trim();
      if (/^(nao_informado|não informado|nao informado|n\/a|none|null)$/i.test(trimmed)) {
        return '';
      }
      return trimmed;
    };

    return res.json({
      ...parsed,
      nome: cleanOptionalText(parsed.nome),
      telefone: cleanOptionalText(parsed.telefone),
      email: cleanOptionalText(parsed.email),
      zip_code: cleanOptionalText(parsed.zip_code),
      // Link (ex.: página do Facebook do anúncio) nunca é cidade.
      cidade: cleanOptionalText(parsed.cidade)
        .replace(/(?:https?:\/\/|www\.)\S*|\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|io|co|us|me|info|biz|app|link|ly)\b(?:\/\S*)?/gi, ' ')
        .replace(/\s+/g, ' ')
        .replace(/^[\s,;:|-]+|[\s,;:|-]+$/g, '')
        .trim(),
      data_desejada: cleanOptionalText(parsed.data_desejada),
      melhor_contato: cleanOptionalText(parsed.melhor_contato),
      promocao_nome: cleanOptionalText(parsed.promocao_nome),
      observacoes: cleanOptionalText(parsed.observacoes),
    });
  } catch (err) {
    console.error('Erro ao interpretar mensagem do lead:', err);
    const claudeErr = claudeErrorToHttp(err);
    if (claudeErr) {
      return res.status(claudeErr.status).json(claudeErr);
    }
    return res.status(500).json({
      error: 'Erro interno ao interpretar a mensagem do lead com a IA.',
    });
  }
});

interface NegotiationMessageRequestBody {
  clientName?: string;
  city?: string;
  cityAlreadyServed?: boolean;
  cityWeekdayForProof?: string;
  houseLabel?: string;
  serviceType?: string;
  isRecurring?: boolean;
  frequency?: string | null;
  desiredDate?: string;
  notes?: string;
  stage?: string;
  followUpStep?: number | string;
  objection?: string | null;
  priceAlreadySent?: boolean;
  finalPricePrimary?: number;
  finalPriceRecurring?: number | null;
  recurringPriceStatus?: 'not_applicable' | 'available' | 'needs_confirmation';
  idealPrice?: number;
  competitivePrice?: number;
  minimumPrice?: number;
  twoHourPackagePrice?: number;
  dayOption1?: string;
  dayOption2?: string;
  calendarVerified?: boolean;
  verifiedSlotsEn?: string[];
  verifiedSlotsPt?: string[];
  companyFacts?: string;
  /** Recados para o Claude: dias bloqueados/liberados e recado dos donos. */
  ownerOrders?: string;
  previousOutboundMessages?: string[];
  /** Data em que o lead chegou (ISO). Decide se a promoção ativa vale para o lead. */
  leadCreatedAt?: string;
  concession?: {
    type: string;
    description: string;
    discountAmountDollar: number;
    proposedFinalPrice: number | null;
    exchangeCondition: string;
    deadlineDate: string;
  } | null;
}

function objectionPrompt(key: string, { businessName }: SenderNames): string {
  const prompts: Record<string, string> = {
  caro: 'Objeção "Está caro": NÃO baixe o preço de cara; valorize o serviço de limpeza recorrente e, se estiver nos FATOS DA EMPRESA, quando a cliente paga. Só mencione extra de valor ou preço novo se houver CONCESSÃO autorizada abaixo.',
  marido_esposa:
    'Objeção "Vou falar com meu marido/esposa": dê uma frase direta facilitando ela mostrar ao cônjuge e conduza para o agendamento.',
  comparando_precos:
    'Objeção "Estou comparando preços": destaque em 1 frase o cuidado nos detalhes e, se estiver nos FATOS DA EMPRESA, quando a cliente paga.',
  eu_te_aviso:
    'Objeção "Eu te aviso": responda com gentileza deixando a porta aberta para o plano recorrente.',
  tem_avaliacoes:
    'Objeção "Tem avaliações?": confirme que vai enviar prints reais de clientes locais logo em seguida e, se estiver nos FATOS DA EMPRESA, lembre quando a cliente paga.',
  quanto_por_hora:
    'Objeção "Quanto por hora?": não passe valor por hora avulsa; ofereça o Pacote de 2 Horas com preço fixo informado abaixo, onde a cliente escolhe as prioridades.',
  ja_tenho_alguem:
    'Objeção "Já tenho alguém": agradeça com simpatia e deixe-se à disposição como opção reserva quando precisar.',
  procurando_emprego:
    `Contato "Estou procurando emprego": resposta educada agradecendo o contato e avisando que salvou o nome e telefone para futuras oportunidades na equipe, assinada como ${businessName} (sem oferecer datas de limpeza).`,
  fora_da_area:
    `Contato "Fora da minha área": encerre com educação explicando que atualmente atende apenas cidades próximas, agradecendo pelo interesse, assinada como ${businessName} (sem oferecer datas de limpeza).`,
  };
  return prompts[key] || '';
}

function buildFollowUpStepPrompt(
  stepKey: string,
  calendarVerified: boolean,
  verifiedSlotsLabelEn: string
): string {
  const closingInstruction = calendarVerified
    ? `fechando com os horários livres verificados na agenda (${verifiedSlotsLabelEn}) e "Which works better for you?".`
    : 'perguntando qual dia e horário ela prefere e dizendo que vai confirmar a disponibilidade (NÃO afirme que tem vaga ou horário disponível).';

  const map: Record<string, string> = {
    '0': `Etapa Dia 0: cumprimente pelo nome, responda em 1 frase focada exclusivamente no serviço específico deste lead para a casa dela, traga 1 argumento de valor não repetido e feche ${closingInstruction}`,
    '2': `Seguimento Dia 1 (ela não respondeu ao orçamento de ontem): lembrete leve de 1 ou 2 frases, sem repetir o preço inteiro, sem cobrar resposta, focado no serviço deste lead, e ${closingInstruction}`,
    '5': `Seguimento Dia 3 (ainda sem resposta): ângulo NOVO, ligado à dor provável dela (tempo, visita, mudança, confiança) ou a 1 argumento de valor ainda não usado, curto, e ${closingInstruction}`,
    '10': `Seguimento Dia 7 (última tentativa): curta e educada, sem pressão, dizendo que é a última mensagem e que pode manter o pedido aberto para ela (ex.: "Happy to keep your request open."), e ${closingInstruction}`,
    hibernar: `Etapa Hibernar (retorno sazonal): contato breve pelo nome convidando para retomar o serviço específico na casa dela, com 1 argumento de valor e ${closingInstruction}`,
  };
  return map[stepKey] || map['0'];
}

function buildProhibitedCopyRules(
  calendarVerified: boolean,
  verifiedSlotsLabelEn: string,
  { senderName }: SenderNames
): string[] {
  const misspelled = misspelledSenderName(senderName);
  const availabilityRule = calendarVerified
    ? `AGENDA CONECTADA E VERIFICADA COM DATA+HORA: ofereça apenas os horários livres verificados (${verifiedSlotsLabelEn}) em primeira pessoa ("I have an opening on ...") e feche com "Which works better for you?". NUNCA escreva "We have openings".`
    : 'AGENDA NÃO VERIFICADA / DESCONECTADA / SEM HORÁRIO CONFIRMADO: PROIBIDO afirmar vaga ou horário disponível ("I have an opening", "I\'m available on", "Tenho horário disponível", "vaga disponível", "We have openings"). Pergunte a preferência de dia e horário da cliente e diga que você vai confirmar a disponibilidade (ex.: "What day and time do you prefer so I can confirm availability?").';

  return [
    'Tom 100% humano de mensagem de celular (SMS/WhatsApp): inglês americano natural, frases curtas, contrações (I\'m, you\'re, it\'s, you\'d, we\'ll), educado e direto.',
    'Texto corrido em 1 ou 2 parágrafos curtos. PROIBIDO usar listas ou marcadores.',
    'PROIBIDO listar serviços ou extras não solicitados pela cliente (nunca mencione Airbnb, escritório, loja, pós-obra, organização, move-in/out, deep clean, forno, geladeira, armários, janelas ou roupa de cama se a cliente não perguntou por isso). Única exceção: a PROMOÇÃO ATIVA das Configurações, só quando a regra da promoção abaixo autorizar.',
    'PROIBIDO nas mensagens em inglês e na tradução em português: asterisco (*), travessão (— e –), marcadores (•), reticências (... ou …), hashtags (#), emojis e negrito (** ou __).',
    'Use APENAS pontuação normal de celular: ponto (.), vírgula (,), ponto de interrogação (?) e no máximo UM ponto de exclamação (!) na mensagem inteira.',
    'Máximo 60 palavras e UMA ÚNICA pergunta no final da mensagem.',
    availabilityRule,
    'PROIBIDO usar frases robóticas como: "I hope this finds you well", "certainly", "I\'d be delighted", "please don\'t hesitate".',
    'PROIBIDO escrever: licensed, insured, bonded, background-checked, "always in uniform", número de avaliações (ex: "50 reviews"), anos de experiência, "up to", "até X%".',
    'PROIBIDO escrever "deep clean" ou "deep cleaning": para a primeira limpeza escreva "first cleaning". PROIBIDO dar preço fechado de limpeza pesada sem fotos ou visita.',
    misspelled
      ? `O nome é sempre "${senderName}", com ${senderName.slice(-1).toUpperCase()}. PROIBIDO escrever "${misspelled}".`
      : `O nome é sempre "${senderName}", escrito exatamente assim.`,
    'PROIBIDO prometer retornar gratuitamente / sem cobrar em até 24 horas (ex.: "within 24 hours, I\'ll come back to fix it at no extra charge", "voltamos para corrigir sem custo") e PROIBIDO inventar garantias, re-limpezas gratuitas, concessões ou compromissos fora de FATOS DA EMPRESA.',
    'PROIBIDO escrever "biweekly" — sempre escreva "every other week".',
    'Sempre use primeira pessoa ("I", "my"), NUNCA escreva "We have openings".',
    `PROIBIDO prometer que a ${senderName} limpa pessoalmente ("I clean your home myself", "I clean every home myself", "personally clean"). Se falar de quem limpa, escreva "my team, trained by me".`,
    'PROIBIDO prometer a mesma pessoa ou mesma equipe em toda visita ("same person every visit", "same cleaner", "same team"). Fale do mesmo padrão em toda limpeza ("the same standard every cleaning").',
    'PROIBIDO oferecer chamada de vídeo (video call / FaceTime / Zoom).',
    'NÃO repita frases de efeito nem o mesmo argumento de valor já usado em mensagens anteriores do mesmo lead.',
    'Na tradução em português, use singular quando for 1 ("1 quarto", "1 banheiro") e plural só a partir de 2, mantendo a mesma pontuação simples sem travessão, asterisco, reticências, hashtag ou emoji.',
  ];
}

function buildValueArgumentsInstruction(
  city: string,
  cityAlreadyServed: boolean,
  cityWeekdayForProof: string
): string {
  const cityOption =
    cityAlreadyServed && city.trim()
      ? `2) Prova local na cidade: "We clean in ${city.trim()} every ${cityWeekdayForProof || 'Thursday'}."`
      : '2) Prova local na cidade: INDISPONÍVEL para este lead (esta cidade NÃO está na lista "Cidades onde já atendemos" — PROIBIDO afirmar que já limpamos lá).';

  return [
    'ARGUMENTOS DE VALOR PERMITIDOS (escolha EXATAMENTE UM por mensagem, que seja diferente dos já usados no histórico acima):',
    '1) O que a limpeza regular inclui (ex.: dusting, floors, bathrooms, and kitchen surfaces, em texto corrido).',
    cityOption,
    '3) Uma prova numérica que esteja nos FATOS DA EMPRESA (ex.: quantas limpezas a empresa já fez). Se não houver nenhuma lá, esta opção está INDISPONÍVEL.',
  ].join('\n');
}

function sanitizeSmsMessageText(raw: string, isPortuguese = false): string {
  if (!raw) return '';
  let text = raw
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*/g, '')
    .replace(/\$(\d+)\s*[—–]\s*\$(\d+)/g, (_m, a, b) =>
      isPortuguese ? `$${a} a $${b}` : `$${a} to $${b}`
    )
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/[•◦▪]/g, '')
    .replace(/(^|\n)\s*[-*•◦▪]\s+/g, '$1')
    .replace(/\.{3,}|…/g, '.')
    .replace(/#([\wÀ-ÿ-]+)/g, '$1')
    .replace(/#/g, '')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}]/gu, '');

  let seenExclamation = false;
  text = text.replace(/!/g, () => {
    if (!seenExclamation) {
      seenExclamation = true;
      return '!';
    }
    return '.';
  });

  if (isPortuguese) {
    text = text
      .replace(/\b1\s+quartos\b/gi, '1 quarto')
      .replace(/\b1\s+banheiros\b/gi, '1 banheiro');
  }

  return text
    .replace(/,\s*,+/g, ',')
    .replace(/\.\s*\.+/g, '.')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const UNVERIFIED_AVAILABILITY_PATTERNS: RegExp[] = [
  /\b(?:i\s+have\s+(?:an\s+)?openings?|we\s+have\s+(?:an\s+)?openings?|i['’]?m\s+(?:free|available)\s+on|we\s+(?:are|['’]re)\s+(?:free|available)\s+on|spot\s+available|opening\s+(?:is\s+)?available|slot\s+available)\b/i,
  /\b(?:tenho\s+(?:um\s+)?hor[aá]rio\s+dispon[ií]vel|temos\s+(?:um\s+)?hor[aá]rio\s+dispon[ií]vel|tenho\s+vaga|temos\s+vaga|vaga\s+dispon[ií]vel|hor[aá]rio\s+livre|estou\s+dispon[ií]vel\s+em)\b/i,
];

function matchesUnverifiedAvailability(text: string): boolean {
  return UNVERIFIED_AVAILABILITY_PATTERNS.some((rx) => rx.test(text));
}

/** Recados dos donos (dias "Não pode"/"Pode" e recado escrito). */
function sanitizeOwnerOrders(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/[ \t]{2,}/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, 1500);
}

function buildOwnerOrdersPromptBlock(orders: string): string[] {
  if (!orders) return [];
  return [
    '',
    'ORDENS DOS DONOS DA EMPRESA (OBEDEÇA SEMPRE; VALEM MAIS QUE QUALQUER SUGESTÃO DE DIA ACIMA OU ABAIXO):',
    orders,
    '- Se a cliente pedir um dia bloqueado, diga com educação que esse dia não está disponível e ofereça outro. Nunca confirme agendamento sozinho.',
  ];
}

function stripClauseFromSentence(sentence: string): string {
  // Se a promessa estiver apenas em uma cláusula final após vírgula / "and" / "e", preserva a parte válida inicial
  const splitParts = sentence.split(/,\s*(?:and\s+|e\s+)?|\s+(?:and|e)\s+/i);
  if (splitParts.length > 1 && !matchesUnapprovedPromise(splitParts[0])) {
    const kept: string[] = [];
    for (const part of splitParts) {
      if (!matchesUnapprovedPromise(part)) {
        kept.push(part);
      }
    }
    const candidate = kept.join(', ').trim();
    if (candidate.split(/\s+/).filter(Boolean).length >= 3) {
      const endPunct = /([.!?])$/.exec(sentence.trim())?.[1] ?? '.';
      return candidate.replace(/[.!?]+$/, '') + endPunct;
    }
  }
  return '';
}

function stripUnapprovedReturnPromises(
  raw: string,
  isPortuguese: boolean
): { text: string; stripped: boolean } {
  const cleaned = sanitizeSmsMessageText(raw, isPortuguese);
  if (!cleaned) return { text: '', stripped: false };

  let stripped = false;
  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map((paragraph) => {
      const sentences = paragraph
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const safeSentences: string[] = [];
      for (const sentence of sentences) {
        if (!matchesUnapprovedPromise(sentence)) {
          safeSentences.push(sentence);
          continue;
        }
        stripped = true;
        const partial = stripClauseFromSentence(sentence);
        if (partial && !matchesUnapprovedPromise(partial)) {
          safeSentences.push(partial);
        }
      }
      return safeSentences.join(' ').trim();
    })
    .filter(Boolean);

  return {
    text: sanitizeSmsMessageText(paragraphs.join('\n\n'), isPortuguese),
    stripped,
  };
}

function stripUnverifiedAvailabilitySentences(
  raw: string,
  isPortuguese: boolean
): string {
  const cleaned = sanitizeSmsMessageText(raw, isPortuguese);
  if (!cleaned) return '';

  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map((paragraph) => {
      const sentences = paragraph
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const safeSentences: string[] = [];
      for (const sentence of sentences) {
        if (matchesUnverifiedAvailability(sentence)) {
          continue;
        }
        if (
          !isPortuguese &&
          /^(?:which\s+works\s+better\s+for\s+you\??|(?:which|what)\s+day\s+works\s+best(?:\s+for\s+you)?\??)$/i.test(
            sentence
          )
        ) {
          continue;
        }
        if (
          isPortuguese &&
          /^(?:qual\s+(?:funciona|fica)\s+melhor\s+para\s+voc[eê]\??)$/i.test(
            sentence
          )
        ) {
          continue;
        }
        safeSentences.push(sentence);
      }
      return safeSentences.join(' ').trim();
    })
    .filter(Boolean);

  return sanitizeSmsMessageText(paragraphs.join('\n\n'), isPortuguese);
}

function buildPreferenceConfirmationClosing(isPortuguese: boolean): string {
  return isPortuguese
    ? 'Qual dia e horário você prefere para eu confirmar a disponibilidade?'
    : 'What day and time do you prefer so I can confirm availability?';
}

function hasPreferenceAndConfirmationIntent(
  text: string,
  isPortuguese: boolean
): boolean {
  if (!text.trim()) return false;
  if (isPortuguese) {
    return (
      /\b(?:prefere|prefer[eê]ncia)\b/i.test(text) &&
      /\b(?:confirmar|confirmo|verific\w+)\b/i.test(text) &&
      /\b(?:disponibilidade|hor[aá]rio|agenda)\b/i.test(text)
    );
  }
  return (
    /\bprefer\b/i.test(text) &&
    /\bconfirm\b/i.test(text) &&
    /\b(?:availability|schedule|time)\b/i.test(text)
  );
}

function enforceSingleQuestionAndWordLimit(
  text: string,
  isPortuguese: boolean,
  maxWords = 60
): string {
  let result = sanitizeSmsMessageText(text, isPortuguese);
  if (!result) return '';

  const closing = buildPreferenceConfirmationClosing(isPortuguese);
  const endsWithClosing = result.toLowerCase().endsWith(closing.toLowerCase());

  if (!isPortuguese) {
    const words = result.split(/\s+/).filter(Boolean);
    if (words.length > maxWords) {
      if (endsWithClosing) {
        const closingWords = closing.split(/\s+/).filter(Boolean);
        const bodyBudget = Math.max(0, maxWords - closingWords.length);
        const bodyPart = result
          .slice(0, result.length - closing.length)
          .replace(/\?/g, '.')
          .trim();
        const bodyWords = bodyPart.split(/\s+/).filter(Boolean).slice(0, bodyBudget);
        const joinedBody = bodyWords.join(' ').replace(/[,;:\s]+$/, '');
        result = joinedBody
          ? `${joinedBody.replace(/[.!?]+$/, '')}. ${closing}`
          : closing;
      } else {
        result = words.slice(0, maxWords).join(' ').replace(/[,;:\s]+$/, '');
        if (!/[.!?]$/.test(result)) result += '.';
      }
    }
  }

  // Garante no máximo uma pergunta no final quando terminar com "?"
  const qMarks = (result.match(/\?/g) || []).length;
  if (qMarks > 1) {
    const lastIdx = result.lastIndexOf('?');
    result =
      result.slice(0, lastIdx).replace(/\?/g, '.') + result.slice(lastIdx);
  }

  return sanitizeSmsMessageText(result, isPortuguese);
}

function enforceCalendarVerificationGuard(
  rawText: string,
  isPortuguese: boolean,
  calendarVerified: boolean,
  verifiedSlots: string[],
  isNonClientClosure: boolean
): string {
  let text = sanitizeSmsMessageText(rawText, isPortuguese).replace(
    /\bwe\s+have\s+openings?\b/gi,
    'I have an opening'
  );
  if (!text) return '';
  if (isNonClientClosure) return text;

  if (!calendarVerified) {
    const stripped = stripUnverifiedAvailabilitySentences(text, isPortuguese);
    const closing = buildPreferenceConfirmationClosing(isPortuguese);
    if (!stripped) {
      return closing;
    }
    if (hasPreferenceAndConfirmationIntent(stripped, isPortuguese)) {
      return enforceSingleQuestionAndWordLimit(stripped, isPortuguese);
    }
    const baseWithoutTrailingQuestion = stripped.replace(/\?/g, '.').replace(/[.!\s]+$/, '');
    const combined = baseWithoutTrailingQuestion
      ? `${baseWithoutTrailingQuestion}. ${closing}`
      : closing;
    return enforceSingleQuestionAndWordLimit(combined, isPortuguese);
  }

  // Agenda verificada com slots data+hora confirmados
  if (!isPortuguese) {
    text = text
      .replace(
        /\b(?:which|what)\s+day\s+works\s+best(?:\s+for\s+you)?\??/gi,
        'Which works better for you?'
      )
      .trim();
    if (!/which\s+works\s+better\s+for\s+you\??$/i.test(text)) {
      const cleanedBase = text.replace(/[.?!\s]+$/, '');
      const slotsJoined = verifiedSlots.slice(0, 2).join(' or ');
      const hasVerifiedSlot = verifiedSlots.some((slot) =>
        text.toLowerCase().includes(slot.toLowerCase())
      );
      text =
        hasVerifiedSlot || !slotsJoined
          ? `${cleanedBase}. Which works better for you?`
          : `${cleanedBase}. I have an opening on ${slotsJoined}. Which works better for you?`;
    }
    return enforceSingleQuestionAndWordLimit(text, false);
  }

  return sanitizeSmsMessageText(text, true);
}

function hasSubstantiveCopilotContent(
  englishText: string,
  dateOption1: string,
  dateOption2: string
): boolean {
  const withoutClosing = englishText
    .replace(/which\s+works\s+better\s+for\s+you\??/gi, '')
    .replace(/what\s+day\s+and\s+time\s+do\s+you\s+prefer\s+so\s+i\s+can\s+confirm\s+availability\??/gi, '')
    .replace(/i\s+have\s+an\s+opening(?:\s+on)?[^.?!]*[.?!]?/gi, '')
    .replace(dateOption1, '')
    .replace(dateOption2, '')
    .replace(/^(?:hi|hello|hey)\s+[^,!?.]+[,!.]?\s*/i, '')
    .replace(/[^\w\s]/g, ' ')
    .trim();
  const words = withoutClosing.split(/\s+/).filter(Boolean);
  return words.length >= 4;
}

function buildVerifiedSlotsInput(
  rawSlots: unknown,
  fallbackEn?: boolean
): string[] {
  if (!Array.isArray(rawSlots)) return [];
  return rawSlots
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => sanitizeSmsMessageText(item, !fallbackEn).slice(0, 64))
    .slice(0, 4);
}

function resolvePricingContextForPrompt(body: NegotiationMessageRequestBody) {
  const isRecurring = Boolean(body.isRecurring);
  const finalPrimary =
    typeof body.finalPricePrimary === 'number' &&
    Number.isFinite(body.finalPricePrimary)
      ? Math.round(body.finalPricePrimary)
      : 0;
  const finalRecurring =
    typeof body.finalPriceRecurring === 'number' &&
    Number.isFinite(body.finalPriceRecurring)
      ? Math.round(body.finalPriceRecurring)
      : null;
  const recurringStatus: 'not_applicable' | 'available' | 'needs_confirmation' =
    body.recurringPriceStatus === 'not_applicable' ||
    body.recurringPriceStatus === 'available' ||
    body.recurringPriceStatus === 'needs_confirmation'
      ? body.recurringPriceStatus
      : isRecurring
      ? finalRecurring !== null
        ? 'available'
        : 'needs_confirmation'
      : 'not_applicable';

  const priceLines: string[] = [
    `- Preço da 1ª limpeza (inicial): $${finalPrimary} (Pacote 2h configurado: $${
      typeof body.twoHourPackagePrice === 'number' &&
      Number.isFinite(body.twoHourPackagePrice)
        ? Math.round(body.twoHourPackagePrice)
        : 140
    })`,
  ];

  if (isRecurring) {
    if (recurringStatus === 'available' && finalRecurring !== null) {
      priceLines.push(
        `- Preço por visita recorrente (${body.frequency || 'recorrente'}): $${finalRecurring} por visita (SEPARADO do valor inicial $${finalPrimary}; NUNCA confunda o valor inicial com o valor por visita recorrente).`
      );
    } else {
      priceLines.push(
        `- Preço por visita recorrente (${body.frequency || 'recorrente'}): A CONFIRMAR (registro antigo sem valor recorrente confiável — PROIBIDO usar o preço inicial $${finalPrimary} como preço recorrente e PROIBIDO inventar um valor).`
      );
    }
  }

  return {
    isRecurring,
    finalPrimary,
    finalRecurring,
    recurringStatus,
    priceSummaryText: priceLines.join('\n'),
  };
}

async function negotiationMessageHandler(req: Request, res: Response) {
  try {
    const body = (req.body || {}) as NegotiationMessageRequestBody;
    const profile = await companyProfile();
    const clientName = typeof body.clientName === 'string' ? body.clientName.trim().slice(0, 120) : '';
    const firstName = clientName.split(/\s+/)[0] || '';
    const city = typeof body.city === 'string' ? body.city.trim().slice(0, 80) : '';
    const stepKey = String(body.followUpStep ?? '0');
    const objKey = typeof body.objection === 'string' ? body.objection : '';
    const isNonClientClosure =
      objKey === 'procurando_emprego' || objKey === 'fora_da_area';
    const companyFacts = sanitizeCompanyFactsForPrompt(
      typeof body.companyFacts === 'string' ? body.companyFacts : ''
    );
    const dateOption1 =
      (typeof body.dayOption1 === 'string' ? body.dayOption1.trim().slice(0, 40) : '') ||
      'Tuesday, Dec 1';
    const dateOption2 =
      (typeof body.dayOption2 === 'string' ? body.dayOption2.trim().slice(0, 40) : '') ||
      'Thursday, Dec 3';

    const verifiedSlotsEn = buildVerifiedSlotsInput(body.verifiedSlotsEn, true);
    const verifiedSlotsPtRaw = buildVerifiedSlotsInput(body.verifiedSlotsPt, false);
    const verifiedSlotsPt =
      verifiedSlotsPtRaw.length > 0 ? verifiedSlotsPtRaw : verifiedSlotsEn;
    const calendarVerified =
      Boolean(body.calendarVerified) && verifiedSlotsEn.length > 0;
    const verifiedSlotsLabelEn = verifiedSlotsEn.slice(0, 2).join(' or ');
    const verifiedSlotsLabelPt = verifiedSlotsPt.slice(0, 2).join(' ou ');

    const pricingCtx = resolvePricingContextForPrompt(body);

    const prevMsgs = Array.isArray(body.previousOutboundMessages)
      ? body.previousOutboundMessages
          .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
          .slice(-5)
      : [];

    const concessionBlock = body.concession
      ? [
          `CONCESSÃO ATIVA (${body.concession.type}): ${body.concession.description}`,
          `Valor exato em dólar: $${body.concession.discountAmountDollar}${body.concession.proposedFinalPrice ? ` (novo preço final: $${body.concession.proposedFinalPrice})` : ''}`,
          `Em troca de: ${body.concession.exchangeCondition}`,
          `Data limite exata: ${body.concession.deadlineDate}`,
          'REGRA: Cite o valor EXATO em dólar e a data limite. NUNCA escreva "up to" ou "até X%".',
        ].join('\n')
      : 'Nenhuma concessão ativa (NÃO ofereça desconto nem brinde, fora a PROMOÇÃO ATIVA quando a regra dela autorizar).';

    const negotiationPromo = await promotionForBody(body);
    const giftRule = buildPromotionRule(negotiationPromo, {
      priceAlreadySent: Boolean(body.priceAlreadySent),
      alreadyMentioned: negotiationPromo ? promotionAlreadyMentioned(negotiationPromo, prevMsgs) : false,
      finalPrimary: pricingCtx.finalPrimary,
    });

    const valueArgumentsBlock = buildValueArgumentsInstruction(
      city,
      Boolean(body.cityAlreadyServed),
      typeof body.cityWeekdayForProof === 'string' ? body.cityWeekdayForProof : 'Thursday'
    );

    const scheduleDataLine = calendarVerified
      ? `- Horários livres VERIFICADOS no Google Calendar conectado (use EXATAMENTE estes no fechamento): ${verifiedSlotsLabelEn}`
      : `- Agenda / horários: Google Calendar NÃO verificou vaga com data e hora livres (dias de rota sugeridos apenas como referência: ${dateOption1} ou ${dateOption2}). PROIBIDO afirmar que tem vaga/horário disponível; pergunte a preferência de dia e horário e diga que vai confirmar a disponibilidade.`;

    const closingStructureLine = calendarVerified
      ? `c) Termine obrigatoriamente oferecendo os horários verificados (${verifiedSlotsLabelEn}) com "I have an opening on ..." e exatamente "Which works better for you?".`
      : 'c) Termine obrigatoriamente perguntando a preferência de dia e horário da cliente e dizendo que você vai confirmar a disponibilidade (ex.: "What day and time do you prefer so I can confirm availability?").';

    const prohibitedRules = buildProhibitedCopyRules(
      calendarVerified,
      verifiedSlotsLabelEn,
      profile
    );

    const promptText = [
      `Gere uma mensagem de WhatsApp/SMS para a ${profile.businessName}${profile.state ? ` (${profile.state}, EUA)` : ''} e sua tradução para português.`,
      '',
      'FATOS DA EMPRESA (ÚNICA FONTE VERDADEIRA — PROIBIDO INVENTAR QUALQUER SERVIÇO, NÚMERO OU POLÍTICA FORA DAQUI):',
      companyFacts,
      ...buildOwnerOrdersPromptBlock(sanitizeOwnerOrders(body.ownerOrders)),
      '',
      ...salesPlaybookPrompt(profile),
      '',
      'DADOS DO LEAD (JÁ SABEMOS — NUNCA PERGUNTE DE NOVO):',
      `- Nome: ${firstName || 'não informado'} (nome completo: ${clientName || 'não informado'})`,
      `- Cidade: ${city || 'não informada'}`,
      `- Casa: ${body.houseLabel || 'não informada'}`,
      `- Serviço: ${body.serviceType || 'limpeza'} ${body.frequency ? `(${body.frequency})` : ''}`,
      `- Observações: ${body.notes || 'nenhuma'}`,
      `- Etapa atual: ${body.stage || 'Orçamento enviado'}`,
      `- Preço já enviado anteriormente?: ${body.priceAlreadySent ? 'SIM' : 'NÃO'}`,
      pricingCtx.priceSummaryText,
      scheduleDataLine,
      '',
      `CONTEXTO DE FOLLOW-UP: ${buildFollowUpStepPrompt(stepKey, calendarVerified, verifiedSlotsLabelEn)}`,
      objKey
        ? `ESTRATÉGIA DA OBJEÇÃO:\n${objectionPrompt(objKey, profile)}`
        : 'Sem objeção selecionada: foque no contexto de follow-up da etapa.',
      '',
      valueArgumentsBlock,
      '',
      concessionBlock,
      giftRule,
      prevMsgs.length > 0
        ? `\nMENSAGENS JÁ ENVIADAS ANTERIORMENTE (verifique qual argumento de valor já foi usado e NÃO repita argumento nem frase):\n${prevMsgs.map((m, i) => `${i + 1}) ${m}`).join('\n')}`
        : '',
      '',
      isNonClientClosure
        ? 'ESTRUTURA: Contato não-cliente. Responda com educação sem oferecer datas nem limpeza.'
        : [
            'ESTRUTURA OBRIGATÓRIA DA RESPOSTA (SIGA EXATAMENTE NESTA ORDEM):',
            `a) Uma única frase focada exclusivamente no serviço específico deste lead (${body.serviceType || 'limpeza residencial recorrente'}) para a casa dela. NUNCA liste outros serviços ou extras que a cliente não pediu.`,
            'b) Um único argumento de valor ligado a ela dentre as opções permitidas acima, sem repetir nenhum já usado com este lead.',
            closingStructureLine,
          ].join('\n'),
      '',
      'REGRAS ABSOLUTAS PARA A MENSAGEM EM INGLÊS ("english"):',
      '1. Máximo 60 palavras no total (conte com rigor — seja direta e calorosa).',
      '2. Primeira pessoa ("I", "my"), usando o nome da cliente se informado.',
      ...prohibitedRules.map((rule, idx) => `${idx + 3}. ${rule}`),
      body.priceAlreadySent &&
      objKey !== 'quanto_por_hora' &&
      body.concession?.type !== 'preco' &&
      body.concession?.type !== 'sazonal'
        ? 'REGRA DE PREÇO: Como o preço já foi enviado antes e não há novo valor, NÃO repita nenhum preço em dólar na mensagem.'
        : objKey === 'quanto_por_hora'
        ? `REGRA DE PREÇO: Informe o preço fixo do 2-Hour Package ($${body.twoHourPackagePrice ?? 140}), onde ela escolhe as prioridades.`
        : pricingCtx.isRecurring && pricingCtx.recurringStatus === 'needs_confirmation'
        ? `REGRA DE PREÇO: Se citar preço, cite apenas o valor inicial ($${pricingCtx.finalPrimary}) claramente como primeira limpeza e informe que confirmará o valor recorrente por visita — NUNCA use $${pricingCtx.finalPrimary} como preço recorrente nem invente valor.`
        : 'REGRA DE PREÇO: Só cite preço se for primeiro envio ou se houver concessão ativa com valor exato e data limite (mantendo preço inicial separado do preço recorrente por visita).',
    ].join('\n');

    const askNegotiation = (extra: string) => askClaudeJson<{
      english?: string;
      portuguese?: string;
    }>({
      system:
        `Você escreve mensagens comerciais curtas e naturais em inglês americano para a ${profile.businessName}, com tradução fiel em português brasileiro. Só afirme fatos que constam em FATOS DA EMPRESA. Nunca prometa retorno gratuito em 24h nem garantias. Só afirme vaga ou horário disponível se a agenda estiver verificada; caso contrário pergunte a preferência e diga que vai confirmar disponibilidade. Responda apenas JSON válido até 60 palavras.`,
      content: promptText + extra,
      effort: 'medium',
      maxTokens: 8000,
      jsonSchema: {
        type: 'object',
        properties: {
          english: {
            type: 'string',
            description:
              'Mensagem em inglês americano, até 60 palavras, respeitando preço inicial vs recorrente e verificação real da agenda.',
          },
          portuguese: {
            type: 'string',
            description: 'Tradução fiel da mensagem em português brasileiro.',
          },
        },
        required: ['english', 'portuguese'],
        additionalProperties: false,
      },
    });
    let parsed = await askNegotiation('');
    // Texto humano: se parecer robô, pede ao Claude para refazer uma vez.
    const negotiationStyleIssues = findHumanStyleIssues(parsed.english ?? '', profile);
    if (negotiationStyleIssues.length > 0) {
      try {
        const retry = await askNegotiation(`\n\n${HUMAN_STYLE_RETRY_NOTE} ${negotiationStyleIssues.join('; ')}.`);
        if (retry.english && findHumanStyleIssues(retry.english, profile).length < negotiationStyleIssues.length) {
          parsed = retry;
        }
      } catch (retryErr) {
        console.warn('Refazer mensagem (estilo humano) falhou, mantendo a primeira:', retryErr);
      }
    }

    const safeEn = stripUnapprovedReturnPromises(parsed.english ?? '', false);
    const safePt = stripUnapprovedReturnPromises(parsed.portuguese ?? '', true);

    let finalEnglish = enforceCalendarVerificationGuard(
      safeEn.text,
      false,
      calendarVerified,
      verifiedSlotsEn,
      isNonClientClosure
    );
    let finalPortuguese = enforceCalendarVerificationGuard(
      safePt.text,
      true,
      calendarVerified,
      verifiedSlotsPt,
      isNonClientClosure
    );

    if (
      !finalEnglish ||
      ((safeEn.stripped || safePt.stripped) &&
        !isNonClientClosure &&
        !hasSubstantiveCopilotContent(finalEnglish, dateOption1, dateOption2))
    ) {
      const greetingEn = firstName ? `Hi ${firstName},` : 'Hi there,';
      const greetingPt = firstName ? `Oi ${firstName},` : 'Oi,';
      if (isNonClientClosure) {
        finalEnglish = `${greetingEn} thank you for reaching out to ${profile.businessName}.`;
        finalPortuguese = `${greetingPt} obrigado por entrar em contato com a ${profile.businessName}.`;
      } else if (calendarVerified) {
        finalEnglish = `${greetingEn} just checking in on your cleaning quote${
          city ? ` in ${city}` : ''
        }. I have an opening on ${verifiedSlotsLabelEn}. Which works better for you?`;
        finalPortuguese = `${greetingPt} passando para confirmar seu orçamento de limpeza${
          city ? ` em ${city}` : ''
        }. Tenho horário disponível em ${verifiedSlotsLabelPt}. Qual funciona melhor para você?`;
      } else {
        finalEnglish = `${greetingEn} just checking in on your cleaning quote${
          city ? ` in ${city}` : ''
        }. What day and time do you prefer so I can confirm availability?`;
        finalPortuguese = `${greetingPt} passando para confirmar seu orçamento de limpeza${
          city ? ` em ${city}` : ''
        }. Qual dia e horário você prefere para eu confirmar a disponibilidade?`;
      }
    }

    // Proteção final contra 24h / promessas não aprovadas e validação de disponibilidade em EN e PT
    finalEnglish = enforceCalendarVerificationGuard(
      stripUnapprovedReturnPromises(finalEnglish, false).text,
      false,
      calendarVerified,
      verifiedSlotsEn,
      isNonClientClosure
    );
    finalPortuguese = enforceCalendarVerificationGuard(
      stripUnapprovedReturnPromises(finalPortuguese, true).text,
      true,
      calendarVerified,
      verifiedSlotsPt,
      isNonClientClosure
    );

    return res.json({
      english: humanizeClientText(finalEnglish, false, profile),
      portuguese: humanizeClientText(finalPortuguese, true, profile),
    });
  } catch (err) {
    console.error('Erro ao gerar mensagem de negociação:', err);
    const claudeErr = claudeErrorToHttp(err);
    if (claudeErr) {
      return res.status(claudeErr.status).json(claudeErr);
    }
    const message =
      err instanceof Error
        ? err.message
        : 'Erro interno ao gerar mensagem de negociação.';
    return res.status(500).json({ error: message });
  }
}
app.post('/api/generate-negotiation-message', requireWorkspace, ai, negotiationMessageHandler);

interface CopilotHistoryTurnInput {
  createdAt?: string;
  clientMessageEn?: string;
  sentReplyEn?: string;
  objection?: string | null;
}

interface CopilotRequestBody extends NegotiationMessageRequestBody {
  /** 'sms' quando a resposta sai direto por SMS pelo Twilio. */
  channel?: string;
  /** true quando o SMS veio de um número sem lead na calculadora. */
  unknownContact?: boolean;
  clientMessage?: string;
  origin?: string;
  adCode?: string;
  concessionAlreadyUsedByClient?: boolean;
  conversationHistory?: CopilotHistoryTurnInput[];
}

async function copilotReplyHandler(req: Request, res: Response) {
  try {
    const body = (req.body || {}) as CopilotRequestBody;
    const clientMessage =
      typeof body.clientMessage === 'string' ? body.clientMessage.trim().slice(0, 3000) : '';
    if (!clientMessage) {
      return res.status(400).json({
        error: 'Cole a mensagem da cliente antes de pedir ajuda ao Copiloto.',
      });
    }
    const profile = await companyProfile();
    const owner = profile.senderName;

    const clientName = typeof body.clientName === 'string' ? body.clientName.trim().slice(0, 120) : '';
    const firstName = clientName.split(/\s+/)[0] || '';
    const city = typeof body.city === 'string' ? body.city.trim().slice(0, 80) : '';
    const companyFacts = sanitizeCompanyFactsForPrompt(
      typeof body.companyFacts === 'string' ? body.companyFacts : ''
    );
    const dateOption1 =
      (typeof body.dayOption1 === 'string' ? body.dayOption1.trim().slice(0, 40) : '') ||
      'Tuesday, Dec 1';
    const dateOption2 =
      (typeof body.dayOption2 === 'string' ? body.dayOption2.trim().slice(0, 40) : '') ||
      'Thursday, Dec 3';

    const verifiedSlotsEn = buildVerifiedSlotsInput(body.verifiedSlotsEn, true);
    const verifiedSlotsPtRaw = buildVerifiedSlotsInput(body.verifiedSlotsPt, false);
    const verifiedSlotsPt =
      verifiedSlotsPtRaw.length > 0 ? verifiedSlotsPtRaw : verifiedSlotsEn;
    const calendarVerified =
      Boolean(body.calendarVerified) && verifiedSlotsEn.length > 0;
    const verifiedSlotsLabelEn = verifiedSlotsEn.slice(0, 2).join(' or ');

    const unknownContact = body.unknownContact === true;
    const pricingCtxRaw = resolvePricingContextForPrompt(body);
    const pricingCtx = unknownContact
      ? {
          ...pricingCtxRaw,
          isRecurring: false,
          recurringStatus: 'not_applicable' as const,
          priceSummaryText:
            `- Preço: AINDA NÃO EXISTE ORÇAMENTO para este número (contato novo, sem lead na calculadora). PROIBIDO citar qualquer valor em dólar. Se a cliente pedir preço, peça de forma simples o que falta para orçar (quartos, banheiros e cidade ou ZIP) e diga que a ${owner} manda o valor exato.`,
        }
      : pricingCtxRaw;

    const prevMsgs = Array.isArray(body.previousOutboundMessages)
      ? body.previousOutboundMessages
          .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
          .slice(-6)
      : [];

    const chronologicalHistory = Array.isArray(body.conversationHistory)
      ? body.conversationHistory
          .filter(
            (turn) =>
              turn &&
              ((typeof turn.clientMessageEn === 'string' && turn.clientMessageEn.trim()) ||
                (typeof turn.sentReplyEn === 'string' && turn.sentReplyEn.trim()))
          )
          .slice(-12)
      : [];

    const transcriptLines: string[] = [];
    chronologicalHistory.forEach((turn, idx) => {
      const turnLabel = `Turno ${idx + 1}`;
      if (turn.clientMessageEn && turn.clientMessageEn.trim()) {
        transcriptLines.push(`${turnLabel} - Cliente: ${turn.clientMessageEn.trim()}`);
      }
      if (turn.sentReplyEn && turn.sentReplyEn.trim()) {
        transcriptLines.push(`${turnLabel} - ${owner} (${profile.businessName}): ${turn.sentReplyEn.trim()}`);
      }
    });

    const copilotPromo = unknownContact ? null : await promotionForBody(body);
    const copilotGiftRule = unknownContact
      ? 'PROMOÇÃO: NÃO vale aqui (contato sem orçamento). PROIBIDO oferecer brinde, desconto ou promoção.'
      : buildPromotionRule(copilotPromo, {
          priceAlreadySent: Boolean(body.priceAlreadySent),
          alreadyMentioned: copilotPromo
            ? promotionAlreadyMentioned(copilotPromo, [
                ...prevMsgs,
                ...chronologicalHistory.map((t) => t.sentReplyEn || ''),
              ])
            : false,
          finalPrimary: pricingCtx.finalPrimary,
        });

    const twoHourPkg =
      typeof body.twoHourPackagePrice === 'number' &&
      Number.isFinite(body.twoHourPackagePrice)
        ? Math.round(body.twoHourPackagePrice)
        : 140;

    const concessionRule = unknownContact
      ? 'REGRA DO MOTOR: Contato sem orçamento na calculadora. PROIBIDO citar preço, desconto, abatimento ou brinde.'
      : body.concession
      ? [
          `CONCESSÃO PERMITIDA PELO MOTOR DE REGRAS (${body.concession.type}): ${body.concession.description}.`,
          `Valor exato: $${body.concession.discountAmountDollar}${body.concession.proposedFinalPrice ? ` (preço final: $${body.concession.proposedFinalPrice})` : ''}.`,
          `Condição em troca: ${body.concession.exchangeCondition}. Validade exata: ${body.concession.deadlineDate}.`,
          'Inclua exatamente essa concessão autorizada, o valor em dólar e a data limite sem usar "up to".',
        ].join(' ')
      : body.concessionAlreadyUsedByClient
      ? 'REGRA DO MOTOR: Este cliente JÁ usou sua única concessão permitida. PROIBIDO oferecer qualquer desconto, abatimento ou brinde.'
      : `REGRA DO MOTOR: Nenhuma concessão de preço está ativa agora. A IA NUNCA decide nem inventa desconto. Referências internas do lead (NÃO oferecer desconto sem autorização): Inicial $${pricingCtx.finalPrimary}${
          pricingCtx.isRecurring
            ? pricingCtx.recurringStatus === 'available' &&
              pricingCtx.finalRecurring !== null
              ? `, Recorrente $${pricingCtx.finalRecurring}/visita`
              : ', Recorrente a confirmar'
            : ''
        }, Pacote 2h $${twoHourPkg}.`;

    const originSummary = body.origin
      ? body.origin === 'Facebook' && body.adCode
        ? `Facebook (${body.adCode})`
        : body.origin
      : 'não informada';

    const valueArgumentsBlock = buildValueArgumentsInstruction(
      city,
      Boolean(body.cityAlreadyServed),
      typeof body.cityWeekdayForProof === 'string' ? body.cityWeekdayForProof : 'Thursday'
    );

    const scheduleDataLine = calendarVerified
      ? `- Horários livres VERIFICADOS no Google Calendar conectado (use EXATAMENTE estes no fechamento): ${verifiedSlotsLabelEn}`
      : `- Agenda / horários: Google Calendar NÃO verificou vaga com data e hora livres (dias sugeridos apenas como referência: ${dateOption1} ou ${dateOption2}). PROIBIDO afirmar vaga ou horário disponível; pergunte a preferência de dia e horário e diga que vai confirmar a disponibilidade.`;

    const closingInstruction = calendarVerified
      ? `c) Finalize SEMPRE com os horários verificados (${verifiedSlotsLabelEn}) em "I have an opening on ..." e exatamente a pergunta "Which works better for you?".`
      : 'c) Finalize SEMPRE perguntando a preferência de dia e horário da cliente e dizendo que você vai confirmar a disponibilidade (ex.: "What day and time do you prefer so I can confirm availability?"). PROIBIDO afirmar vaga ou horário disponível.';

    const prohibitedRules = buildProhibitedCopyRules(
      calendarVerified,
      verifiedSlotsLabelEn,
      profile
    );

    const promptText = [
      `Você é o Copiloto comercial da ${profile.businessName}${profile.state ? ` (${profile.state}, EUA)` : ''}. Siga EXATAMENTE os Fatos da Empresa e a estrutura obrigatória a/b/c.`,
      '',
      'FATOS DA EMPRESA (ÚNICA FONTE VERDADEIRA — A IA SÓ PODE AFIRMAR O QUE ESTÁ AQUI; NUNCA INVENTE SERVIÇO, NÚMERO OU POLÍTICA):',
      companyFacts,
      ...buildOwnerOrdersPromptBlock(sanitizeOwnerOrders(body.ownerOrders)),
      '',
      ...salesPlaybookPrompt(profile),
      '',
      transcriptLines.length > 0
        ? `HISTÓRICO CRONOLÓGICO DA CONVERSA ATÉ AGORA:\n${transcriptLines.join('\n')}`
        : 'HISTÓRICO DA CONVERSA: Primeiro retorno da cliente após contato inicial.',
      '',
      'ÚLTIMA MENSAGEM RECEBIDA DA CLIENTE (responder a esta agora):',
      clientMessage,
      '',
      'DADOS DO LEAD (JÁ SABEMOS — NÃO PERGUNTE DE NOVO):',
      `- Nome: ${firstName || 'não informado'} (completo: ${clientName || 'não informado'})`,
      `- Origem: ${originSummary}`,
      `- Cidade: ${city || 'não informada'}`,
      `- Casa: ${body.houseLabel || 'não informada'}`,
      `- Serviço: ${body.serviceType || 'limpeza'} ${body.frequency ? `(${body.frequency})` : ''}`,
      `- Observações: ${body.notes || 'nenhuma'}`,
      `- Etapa atual: ${body.stage || 'Orçamento enviado'} (preço exato já enviado?: ${body.priceAlreadySent ? 'SIM' : 'NÃO'})`,
      pricingCtx.priceSummaryText,
      scheduleDataLine,
      '',
      concessionRule,
      copilotGiftRule,
      '',
      valueArgumentsBlock,
      prevMsgs.length > 0
        ? `\nMENSAGENS JÁ ENVIADAS ANTERIORMENTE (verifique qual argumento de valor já foi usado e NÃO repita argumento nem frase):\n${prevMsgs.map((m, i) => `${i + 1}) ${m}`).join('\n')}`
        : '',
      '',
      `REGRA CRÍTICA DE VERACIDADE ("Confirmar com a ${owner}"):`,
      '- Antes de gerar qualquer resposta, verifique se TUDO o que a cliente perguntou pode ser respondido usando apenas os FATOS DA EMPRESA e os DADOS/PREÇOS DO LEAD acima.',
      '- Se a cliente perguntou sobre QUALQUER coisa que NÃO está em FATOS DA EMPRESA nem nos dados do lead (ex.: serviço não listado como lavagem de carpete/sofá, pressão externa, calhas, limpeza industrial comercial especial, marcas específicas de produtos, certificado de seguro, garantia de horário exato de chegada, garantia de satisfação ou retorno gratuito/sem custo em até 24h, orçamento de organização/pós-obra sem valor definido, etc.), NÃO INVENTE!',
      pricingCtx.isRecurring && pricingCtx.recurringStatus === 'needs_confirmation'
        ? '- ATENÇÃO ESPECIAL DE PREÇO RECORRENTE: Este lead é antigo e NÃO tem preço recorrente confiável calculado. Se a cliente perguntar quanto custa a visita recorrente (weekly / every other week / monthly / regular price), NÃO use o preço inicial ($' +
          pricingCtx.finalPrimary +
          `) como recorrente e NÃO invente valor — defina needsDaniConfirmation = true e explique em confirmWithDaniReasonPt que o valor recorrente por visita precisa ser confirmado com a ${owner}.`
        : '',
      `- Nesse caso, defina needsDaniConfirmation = true, explique em confirmWithDaniReasonPt o que precisa confirmar com a ${owner}, e retorne replyEnglish = "" e replyPortuguese = "" (vazio).`,
      '- Atenção: se ela perguntar "What services do you offer?" ou "Do you bring your own supplies?" ou sobre pets, pagamento, cancelamento ou o que a limpeza inclui e a resposta ESTIVER em FATOS DA EMPRESA, então needsDaniConfirmation = false e responda normalmente! Se perguntar sobre garantia ou retorno sem custo em até 24h, isso NÃO está em FATOS DA EMPRESA — defina needsDaniConfirmation = true e NÃO prometa voltar sem cobrar.',
      '',
      'COMO RESPONDER (quando needsDaniConfirmation = false, TODA MENSAGEM NESTA ORDEM EXATA):',
      `a) Primeiro, responda à pergunta da cliente em UMA ÚNICA frase focada estritamente no serviço específico deste lead ou solicitado por ela (${body.serviceType || 'limpeza residencial recorrente'} para a casa dela). REMOVA e PROÍBA qualquer listagem de serviços ou extras não solicitados (não cite outros tipos de limpeza, Airbnb, escritório, loja, pós-obra, organização ou extras que ela não pediu).`,
      'b) Em seguida, insira EXATAMENTE UM argumento de valor ligado a ela dentre as opções permitidas acima (o que a limpeza regular inclui, prova na cidade se disponível ou uma prova numérica dos FATOS DA EMPRESA), SEM repetir argumento já usado com este mesmo lead e SEM prometer voltar sem cobrar ou inventar garantias.',
      closingInstruction,
      '',
      'REGRAS ADICIONAIS:',
      body.channel === 'sms'
        ? '- CANAL: esta resposta sai por SMS para o celular da cliente. Texto puro, sem emoji, sem markdown, sem links inventados, sem assinatura longa.'
        : body.channel === 'messenger'
        ? '- CANAL: esta resposta sai pelo Messenger da Página do Facebook. Texto puro e curto, sem markdown, sem links inventados, sem assinatura longa. Se ainda não houver telefone, peça o número de celular para mandar o orçamento por SMS.'
        : '',
      '- Nunca listar o catálogo nem oferecer outros espaços, extras ou serviços que a cliente não perguntou.',
      '- Usar o primeiro nome da cliente e um detalhe concreto do que ela escreveu.',
      '- Não repetir preço já enviado (se priceAlreadySent = SIM), a não ser que a cliente pergunte pelo preço agora (ou se estiver em "Aguardando fotos" e ela enviou fotos/pediu valor exato). Quando citar preço recorrente, mantenha o valor inicial separado do valor por visita recorrente.',
      '- Exceção única de fechamento sem datas: se for contato de emprego ou fora da área (procurando_emprego / fora_da_area), encerre com educação sem oferecer datas.',
      '',
      'INSTRUÇÕES DE SAÍDA (JSON):',
      '- needsDaniConfirmation: boolean (true SOMENTE se faltar informação nos FATOS DA EMPRESA/DADOS DO LEAD).',
      `- confirmWithDaniReasonPt: se needsDaniConfirmation = true, explique em 1 frase curta o que confirmar com a ${owner}; senão "".`,
      '- clientMessagePt: tradução fiel da última mensagem da cliente para português brasileiro (sem travessão, asterisco, reticências ou emoji).',
      '- realIntentPt: em UMA linha direta, o que a cliente quer ou está sinalizando.',
      '- identifiedObjection: classifique em uma das 9 objeções conhecidas (caro, marido_esposa, comparando_precos, eu_te_aviso, tem_avaliacoes, quanto_por_hora, ja_tenho_alguem, procurando_emprego, fora_da_area) OU "duvida_sem_objeccao".',
      '- recommendedStrategyPt: em UMA linha prática, o argumento de valor escolhido e a estratégia.',
      `- nextMoveHintPt: em UMA linha curta em português, orientação prática para a ${owner}.`,
      '- replyEnglish: se needsDaniConfirmation = true, retorne "". Caso contrário, resposta pronta em inglês americano, NO MÁXIMO 60 PALAVRAS, seguindo rigorosamente a ordem a -> b -> c e todas as regras abaixo:',
      ...prohibitedRules.map((r) => `  * ${r}`),
      '- replyPortuguese: se needsDaniConfirmation = true, retorne "". Caso contrário, tradução fiel da replyEnglish para português brasileiro.',
    ]
      .filter(Boolean)
      .join('\n');

    const askCopilot = (extra: string) => askClaudeJson<{
      needsDaniConfirmation?: boolean;
      confirmWithDaniReasonPt?: string;
      clientMessagePt?: string;
      realIntentPt?: string;
      identifiedObjection?: string;
      recommendedStrategyPt?: string;
      nextMoveHintPt?: string;
      replyEnglish?: string;
      replyPortuguese?: string;
    }>({
      system:
        'Responda estritamente no JSON especificado. Só use fatos de FATOS DA EMPRESA; se não estiver lá, marque needsDaniConfirmation=true e não gere resposta. Nunca prometa retorno gratuito em 24h ou garantias. Só afirme vaga ou horário disponível se a agenda estiver verificada; caso contrário pergunte a preferência e diga que vai confirmar disponibilidade. Máximo 60 palavras.',
      content: promptText + extra,
      effort: 'medium',
      maxTokens: 8000,
      jsonSchema: {
        type: 'object',
        properties: {
          needsDaniConfirmation: { type: 'boolean' },
          confirmWithDaniReasonPt: { type: 'string' },
          clientMessagePt: { type: 'string' },
          realIntentPt: { type: 'string' },
          identifiedObjection: {
            type: 'string',
            enum: [
              'caro',
              'marido_esposa',
              'comparando_precos',
              'eu_te_aviso',
              'tem_avaliacoes',
              'quanto_por_hora',
              'ja_tenho_alguem',
              'procurando_emprego',
              'fora_da_area',
              'duvida_sem_objeccao',
            ],
          },
          recommendedStrategyPt: { type: 'string' },
          nextMoveHintPt: { type: 'string' },
          replyEnglish: { type: 'string' },
          replyPortuguese: { type: 'string' },
        },
        required: [
          'needsDaniConfirmation',
          'confirmWithDaniReasonPt',
          'clientMessagePt',
          'realIntentPt',
          'identifiedObjection',
          'recommendedStrategyPt',
          'nextMoveHintPt',
          'replyEnglish',
          'replyPortuguese',
        ],
        additionalProperties: false,
      },
    });
    let parsed = await askCopilot('');
    // Texto humano: se a resposta parecer robô, pede ao Claude para refazer uma vez.
    const copilotStyleIssues = parsed.needsDaniConfirmation
      ? []
      : findHumanStyleIssues(parsed.replyEnglish ?? '', profile);
    if (copilotStyleIssues.length > 0) {
      try {
        const retry = await askCopilot(`\n\n${HUMAN_STYLE_RETRY_NOTE} ${copilotStyleIssues.join('; ')}.`);
        if (
          retry.replyEnglish &&
          !retry.needsDaniConfirmation &&
          findHumanStyleIssues(retry.replyEnglish, profile).length < copilotStyleIssues.length
        ) {
          parsed = retry;
        }
      } catch (retryErr) {
        console.warn('Refazer resposta (estilo humano) falhou, mantendo a primeira:', retryErr);
      }
    }

    let needsDaniConfirmation = Boolean(parsed.needsDaniConfirmation);
    let confirmWithDaniReasonPt = (parsed.confirmWithDaniReasonPt ?? '').trim();
    const detectedObj = parsed.identifiedObjection || 'duvida_sem_objeccao';
    const isNonClientClosure =
      detectedObj === 'procurando_emprego' || detectedObj === 'fora_da_area';

    // Se o registro antigo é recorrente sem valor recorrente confiável e a cliente pergunta pelo valor recorrente/por visita,
    // nunca permite responder com o preço inicial como recorrente ou valor inventado
    if (
      !needsDaniConfirmation &&
      !isNonClientClosure &&
      pricingCtx.isRecurring &&
      pricingCtx.recurringStatus === 'needs_confirmation'
    ) {
      const asksRecurringPrice =
        /\b(recurring|every\s+other\s+week|weekly|monthly|per\s+visit|each\s+cleaning|regular\s+(?:price|cleaning|rate)|how\s+much\s+after)\b/i.test(
          clientMessage
        );
      const replyMentionsDollar = /\$\s*\d+/.test(parsed.replyEnglish ?? '');
      if (asksRecurringPrice && replyMentionsDollar) {
        needsDaniConfirmation = true;
        confirmWithDaniReasonPt =
          confirmWithDaniReasonPt ||
          `Este lead não tem preço por visita recorrente calculado com segurança. Confirme o valor recorrente com a ${owner} antes de enviar.`;
      }
    }

    if (
      !needsDaniConfirmation &&
      unknownContact &&
      /\$\s*\d/.test(parsed.replyEnglish ?? '')
    ) {
      needsDaniConfirmation = true;
      confirmWithDaniReasonPt =
        'Este número ainda não tem orçamento na calculadora. Monte o orçamento antes de falar de preço.';
    }

    const safeReplyEn = needsDaniConfirmation
      ? { text: '', stripped: false }
      : stripUnapprovedReturnPromises(parsed.replyEnglish ?? '', false);
    const safeReplyPt = needsDaniConfirmation
      ? { text: '', stripped: false }
      : stripUnapprovedReturnPromises(parsed.replyPortuguese ?? '', true);

    let finalReplyEn = needsDaniConfirmation
      ? ''
      : enforceCalendarVerificationGuard(
          safeReplyEn.text,
          false,
          calendarVerified,
          verifiedSlotsEn,
          isNonClientClosure
        );
    let finalReplyPt = needsDaniConfirmation
      ? ''
      : enforceCalendarVerificationGuard(
          safeReplyPt.text,
          true,
          calendarVerified,
          verifiedSlotsPt,
          isNonClientClosure
        );

    if (
      !needsDaniConfirmation &&
      !isNonClientClosure &&
      (safeReplyEn.stripped || safeReplyPt.stripped) &&
      (!finalReplyEn || !hasSubstantiveCopilotContent(finalReplyEn, dateOption1, dateOption2))
    ) {
      needsDaniConfirmation = true;
      confirmWithDaniReasonPt =
        confirmWithDaniReasonPt ||
        `A resposta envolve garantia ou retorno sem custo, que não faz parte das políticas aprovadas. Confirme diretamente com a ${owner}.`;
      finalReplyEn = '';
      finalReplyPt = '';
    }

    const safeStrategyPt = stripUnapprovedReturnPromises(
      parsed.recommendedStrategyPt ?? '',
      true
    ).text;
    const safeNextMoveHintPt = stripUnapprovedReturnPromises(
      parsed.nextMoveHintPt ?? '',
      true
    ).text;

    return res.json({
      needsDaniConfirmation,
      confirmWithDaniReasonPt,
      clientMessagePt: sanitizeSmsMessageText(parsed.clientMessagePt ?? '', true),
      realIntentPt: (parsed.realIntentPt ?? '').trim(),
      identifiedObjection: detectedObj,
      recommendedStrategyPt: safeStrategyPt,
      nextMoveHintPt: safeNextMoveHintPt,
      replyEnglish: humanizeClientText(finalReplyEn, false, profile),
      replyPortuguese: humanizeClientText(finalReplyPt, true, profile),
    });
  } catch (err) {
    console.error('Erro no Copiloto:', err);
    const claudeErr = claudeErrorToHttp(err);
    if (claudeErr) {
      return res.status(claudeErr.status).json(claudeErr);
    }
    const message =
      err instanceof Error ? err.message : 'Erro interno no Copiloto.';
    return res.status(500).json({ error: message });
  }
}
app.post('/api/copilot-reply', requireWorkspace, ai, copilotReplyHandler);

// ==========================================
// Google Maps Platform + resumo da região pelo Claude
// ==========================================
const GMP_ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

function getServerMapsApiKey(): string {
  return (process.env.GOOGLE_MAPS_API_KEY || '').trim();
}

interface GeocodeAddressV4Result {
  placeId?: string;
  formattedAddress?: string;
  location?: {
    latitude?: number;
    longitude?: number;
  };
}

async function geocodeAddressV4(
  addressQuery: string,
  mapsApiKey: string
): Promise<{
  lat: number;
  lng: number;
  formattedAddress: string;
}> {
  const encoded = encodeURIComponent(addressQuery);
  const url = `https://geocode.googleapis.com/v4/geocode/address/${encoded}?regionCode=us&languageCode=en`;
  const resp = await fetch(url, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': mapsApiKey,
      'X-Goog-FieldMask':
        'results.placeId,results.location,results.formattedAddress',
      'X-Goog-Maps-Solution-ID': GMP_ATTRIBUTION_ID,
    },
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(
      `Geocoding API HTTP ${resp.status}: ${errText.slice(0, 180) || resp.statusText}`
    );
  }

  const data = (await resp.json()) as { results?: GeocodeAddressV4Result[] };
  const first = data.results?.[0];
  const lat = first?.location?.latitude;
  const lng = first?.location?.longitude;
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    throw new Error(
      `Não foi possível localizar coordenadas para "${addressQuery}".`
    );
  }
  return {
    lat,
    lng,
    formattedAddress: first?.formattedAddress || addressQuery,
  };
}

async function computeDriveRouteV2(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  mapsApiKey: string
): Promise<{
  distanceMeters: number;
  durationSeconds: number;
  encodedPolyline?: string;
}> {
  const url = 'https://routes.googleapis.com/directions/v2:computeRoutes';
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': mapsApiKey,
      'X-Goog-FieldMask':
        'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline',
      'X-Goog-Maps-Solution-ID': GMP_ATTRIBUTION_ID,
    },
    body: JSON.stringify({
      origin: {
        location: {
          latLng: { latitude: origin.lat, longitude: origin.lng },
        },
      },
      destination: {
        location: {
          latLng: { latitude: destination.lat, longitude: destination.lng },
        },
      },
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_AWARE',
      computeAlternativeRoutes: false,
      languageCode: 'en-US',
      units: 'IMPERIAL',
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(
      `Routes API HTTP ${resp.status}: ${errText.slice(0, 180) || resp.statusText}`
    );
  }

  const data = (await resp.json()) as {
    routes?: Array<{
      distanceMeters?: number;
      duration?: string;
      polyline?: { encodedPolyline?: string };
    }>;
  };
  const route = data.routes?.[0];
  if (!route || typeof route.distanceMeters !== 'number') {
    throw new Error('Routes API não retornou rota válida entre os dois pontos.');
  }

  const rawDuration = typeof route.duration === 'string' ? route.duration : '0s';
  const durationSeconds = Number(rawDuration.replace(/s$/i, '')) || 0;

  return {
    distanceMeters: route.distanceMeters,
    durationSeconds,
    encodedPolyline: route.polyline?.encodedPolyline,
  };
}

// ------------------------------------------
// Tempo e distância de carro (Agenda inteligente)
// ------------------------------------------
// Usa a Routes API (computeRouteMatrix) no modo mais barato
// (TRAFFIC_UNAWARE = SKU "Essentials", 10.000 elementos grátis por mês).
// Endereços vão como texto, sem chamada extra de Geocoding.
// Resultados ficam em cache por par de endereços para não pagar duas vezes.
const DRIVE_MATRIX_MAX_ORIGINS = 8;
const DRIVE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DRIVE_CACHE_MAX_ENTRIES = 2000;

interface DriveLegResult {
  origin: string;
  destination: string;
  ok: boolean;
  miles: number | null;
  minutes: number | null;
}

// Trajetos já calculados, por empresa: o "at" volta na resposta e contaria que outra empresa pediu o mesmo trajeto.
const driveCaches = perWorkspace(
  () => new Map<string, { at: number; miles: number | null; minutes: number | null; ok: boolean }>()
);
const driveCache = () => driveCaches(currentWorkspace().id);

function normalizeDriveAddress(raw: unknown): string {
  return typeof raw === 'string'
    ? raw.replace(/\s+/g, ' ').trim().slice(0, 200)
    : '';
}

function driveCacheKey(origin: string, destination: string): string {
  return `${origin.toLowerCase()}|${destination.toLowerCase()}`;
}

function rememberDrive(
  key: string,
  value: { miles: number | null; minutes: number | null; ok: boolean }
): void {
  const cache = driveCache();
  if (cache.size >= DRIVE_CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), ...value });
}

interface SmsFirstMessageBody {
  clientName?: unknown;
  city?: unknown;
  note?: unknown;
  origin?: unknown;
  companyFacts?: unknown;
  ownerOrders?: unknown;
}

/**
 * Primeira mensagem para um número novo (botão "Nova conversa" da aba Conversas).
 * Sem orçamento: nunca cita preço, vaga ou brinde. O aviso de STOP é posto pelo app.
 * Só sugere: o envio continua só com o clique e a confirmação de quem usa o app.
 */
app.post('/api/sms/first-message', requireWorkspace, automations, async (req, res) => {
  try {
    const body = (req.body || {}) as SmsFirstMessageBody;
    const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const clientName = str(body.clientName, 120);
    const firstName = clientName.split(/\s+/)[0] || '';
    const city = str(body.city, 80);
    const note = str(body.note, 600);
    const origin = str(body.origin, 64);
    const companyFacts = sanitizeCompanyFactsForPrompt(str(body.companyFacts, 8000));
    const profile = await companyProfile();
    const { senderName, businessName } = profile;

    const promptText = [
      `Você escreve a PRIMEIRA mensagem de SMS da ${businessName}${profile.state ? ` (${profile.state}, EUA)` : ''} para um número que ainda não recebeu nada dela.`,
      '',
      'FATOS DA EMPRESA (ÚNICA FONTE VERDADEIRA; nunca invente serviço, número ou política):',
      companyFacts,
      ...buildOwnerOrdersPromptBlock(sanitizeOwnerOrders(body.ownerOrders)),
      '',
      ...salesPlaybookPrompt(profile),
      '',
      'DADOS QUE TEMOS:',
      `- Primeiro nome: ${firstName || 'não informado (não invente nome; comece com "Hi," ou "Hi there,")'}`,
      `- Cidade: ${city || 'não informada'}`,
      `- Origem do contato: ${origin || 'não informada'}`,
      `- Recado de quem usa o app sobre esta pessoa: ${note || 'nenhum'}`,
      '',
      'REGRAS DESTA PRIMEIRA MENSAGEM:',
      `- Comece se apresentando: "Hi <nome>, this is ${senderName} from ${businessName}." (sem nome: "Hi, this is ${senderName} from ${businessName}.").`,
      '- Diga em poucas palavras por que está escrevendo, usando só o recado acima. Se não houver recado, diga que está entrando em contato sobre limpeza de casa.',
      '- PROIBIDO citar preço, valor em dólar, desconto, brinde, data ou horário disponível (ainda não existe orçamento).',
      '- Termine com UMA pergunta simples para ela responder (ex.: quantos quartos e banheiros, ou quando ela gostaria da limpeza).',
      '- Entre 20 e 45 palavras. NÃO escreva "Reply STOP to opt out." (o app coloca no final).',
      '- replyPortuguese: tradução fiel da replyEnglish para português do Brasil.',
    ].join('\n');

    const parsed = await askClaudeJson<{ replyEnglish?: string; replyPortuguese?: string }>({
      system:
        'Responda estritamente no JSON especificado. Só use fatos de FATOS DA EMPRESA. Nunca cite preço, desconto, brinde, vaga ou horário. Máximo 45 palavras.',
      content: promptText,
      effort: 'low',
      maxTokens: 4000,
      jsonSchema: {
        type: 'object',
        properties: {
          replyEnglish: { type: 'string' },
          replyPortuguese: { type: 'string' },
        },
        required: ['replyEnglish', 'replyPortuguese'],
        additionalProperties: false,
      },
    });

    const english = humanizeClientText(stripUnapprovedReturnPromises(parsed.replyEnglish ?? '', false).text, false, profile)
      .replace(/\s*reply\s+stop\s+to\s+(opt\s*out|unsubscribe|stop)\.?\s*$/i, '')
      .trim();
    const portuguese = humanizeClientText(stripUnapprovedReturnPromises(parsed.replyPortuguese ?? '', true).text, true, profile);
    if (!english || /\$\s*\d/.test(english)) {
      return res.status(502).json({
        error: 'O Claude não conseguiu escrever uma primeira mensagem segura agora. Escreva você mesmo ou tente de novo.',
      });
    }
    return res.json({ replyEnglish: english, replyPortuguese: portuguese });
  } catch (err) {
    console.error('Erro na 1ª mensagem por SMS:', err);
    const claudeErr = claudeErrorToHttp(err);
    if (claudeErr) return res.status(claudeErr.status).json(claudeErr);
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao sugerir a mensagem.' });
  }
});

app.post('/api/maps/drive-times', requireWorkspace, async (req, res) => {
  const body = (req.body || {}) as { origins?: unknown; destination?: unknown };
  const destination = normalizeDriveAddress(body.destination);
  const origins = Array.isArray(body.origins)
    ? Array.from(
        new Set(body.origins.map(normalizeDriveAddress).filter(Boolean))
      ).slice(0, DRIVE_MATRIX_MAX_ORIGINS)
    : [];

  if (!destination || origins.length === 0) {
    return res
      .status(400)
      .json({ error: 'Informe o endereço do cliente e pelo menos uma origem.' });
  }

  const mapsApiKey = getServerMapsApiKey();
  if (!mapsApiKey) {
    return res.json({
      mapsAvailable: false,
      reason: 'sem-chave',
      results: [] as DriveLegResult[],
    });
  }

  const results: DriveLegResult[] = [];
  const missing: string[] = [];
  const now = Date.now();
  for (const origin of origins) {
    const cached = driveCache().get(driveCacheKey(origin, destination));
    if (cached && now - cached.at < DRIVE_CACHE_TTL_MS) {
      results.push({ origin, destination, ...cached });
    } else {
      missing.push(origin);
    }
  }

  if (missing.length > 0) {
    try {
      const resp = await fetch(
        'https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': mapsApiKey,
            'X-Goog-FieldMask':
              'originIndex,destinationIndex,distanceMeters,duration,condition,status',
            'X-Goog-Maps-Solution-ID': GMP_ATTRIBUTION_ID,
          },
          body: JSON.stringify({
            origins: missing.map((address) => ({ waypoint: { address } })),
            destinations: [{ waypoint: { address: destination } }],
            travelMode: 'DRIVE',
            routingPreference: 'TRAFFIC_UNAWARE',
            regionCode: 'us',
            units: 'IMPERIAL',
          }),
        }
      );
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        throw new Error(
          `Routes API HTTP ${resp.status}: ${errText.slice(0, 180) || resp.statusText}`
        );
      }
      const elements = (await resp.json()) as Array<{
        originIndex?: number;
        distanceMeters?: number;
        duration?: string;
        condition?: string;
      }>;
      const byIndex = new Map<number, (typeof elements)[number]>();
      for (const el of Array.isArray(elements) ? elements : []) {
        byIndex.set(el.originIndex ?? 0, el);
      }
      missing.forEach((origin, idx) => {
        const el = byIndex.get(idx);
        const ok =
          !!el &&
          el.condition === 'ROUTE_EXISTS' &&
          typeof el.distanceMeters === 'number';
        const value = ok
          ? {
              ok: true,
              miles: Math.round((el!.distanceMeters! / 1609.344) * 10) / 10,
              minutes: Math.max(
                1,
                Math.round(
                  (Number(String(el!.duration || '0s').replace(/s$/i, '')) ||
                    0) / 60
                )
              ),
            }
          : { ok: false, miles: null, minutes: null };
        rememberDrive(driveCacheKey(origin, destination), value);
        results.push({ origin, destination, ...value });
      });
    } catch (err) {
      console.error('Erro ao calcular tempo de carro (Routes API):', err);
      return res.json({
        mapsAvailable: false,
        reason: 'erro-maps',
        results: results,
      });
    }
  }

  return res.json({ mapsAvailable: true, results });
});

app.get('/api/maps/config', requireWorkspace, (_req, res) => {
  res.json({
    mapsApiKey: (process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim(),
  });
});

interface MapsLeadContextBody {
  baseLocation?: string;
  leadAddress?: string;
  leadCity?: string;
  leadZip?: string;
  maxRadiusMiles?: number;
  serviceType?: string;
  userLatLng?: { latitude: number; longitude: number } | null;
}

app.post('/api/maps/lead-context', requireWorkspace, ai, async (req, res) => {
  try {
    const body = (req.body || {}) as MapsLeadContextBody;
    const profile = await companyProfile();
    // Base de atendimento das Configurações; sem ela, o estado e o ZIP do cadastro da empresa.
    const baseLocation = (body.baseLocation || [profile.state, profile.zip].filter(Boolean).join(' ')).trim();
    const leadParts = [
      (body.leadAddress || '').trim(),
      (body.leadCity || '').trim(),
      (body.leadZip || '').trim(),
    ].filter(Boolean);

    if (leadParts.length === 0) {
      return res.status(400).json({
        error: 'Informe ao menos a cidade, ZIP code ou endereço do imóvel.',
      });
    }
    if (!baseLocation) {
      return res.status(400).json({ error: 'Preencha a base de atendimento em Configurações.' });
    }

    const leadQueryRaw = leadParts.join(', ');
    const regionRe = new RegExp(`\\b(${profile.state ? `${escapeRegExp(profile.state)}|` : ''}USA|United States)\\b`, 'i');
    const withRegion = (q: string) => (regionRe.test(q) ? q : `${q}${profile.state ? `, ${profile.state}` : ''}, USA`);
    const leadQuery = withRegion(leadQueryRaw);
    const baseQuery = withRegion(baseLocation);

    const maxRadiusMiles =
      typeof body.maxRadiusMiles === 'number' &&
      Number.isFinite(body.maxRadiusMiles) &&
      body.maxRadiusMiles > 0
        ? body.maxRadiusMiles
        : 35;

    const mapsApiKey = getServerMapsApiKey();
    let baseLat: number | null = null;
    let baseLng: number | null = null;
    let baseAddressFormatted = baseLocation;
    let leadLat: number | null = null;
    let leadLng: number | null = null;
    let leadAddressFormatted = leadQueryRaw;
    let distanceMiles: number | null = null;
    let durationMinutes: number | null = null;
    let encodedPolyline: string | undefined;
    let inServiceArea: boolean | null = null;
    let mapsAvailable = false;
    let mapsError: string | null = null;

    if (!mapsApiKey) {
      mapsError =
        'Chave GOOGLE_MAPS_API_KEY não encontrada no servidor. O resumo da região é feito pelo Claude.';
    } else {
      try {
        const [baseGeo, leadGeo] = await Promise.all([
          geocodeAddressV4(baseQuery, mapsApiKey),
          geocodeAddressV4(leadQuery, mapsApiKey),
        ]);
        baseLat = baseGeo.lat;
        baseLng = baseGeo.lng;
        baseAddressFormatted = baseGeo.formattedAddress;
        leadLat = leadGeo.lat;
        leadLng = leadGeo.lng;
        leadAddressFormatted = leadGeo.formattedAddress;

        const route = await computeDriveRouteV2(
          { lat: baseGeo.lat, lng: baseGeo.lng },
          { lat: leadGeo.lat, lng: leadGeo.lng },
          mapsApiKey
        );
        distanceMiles =
          Math.round((route.distanceMeters / 1609.344) * 10) / 10;
        durationMinutes = Math.max(1, Math.round(route.durationSeconds / 60));
        encodedPolyline = route.encodedPolyline;
        inServiceArea = distanceMiles <= maxRadiusMiles;
        mapsAvailable = true;
      } catch (geoRouteErr) {
        mapsError =
          geoRouteErr instanceof Error
            ? geoRouteErr.message
            : 'Não foi possível calcular rota no Google Maps.';
      }
    }

    // Resumo da região pelo Claude, com pesquisa na web (fontes citadas).
    let groundingSummaryPt = '';
    const groundingSources: Array<{
      title: string;
      uri: string;
      reviewSnippets?: string[];
    }> = [];

    if (isClaudeConfigured()) {
      const groundingPrompt = [
        `Forneça um resumo objetivo em português brasileiro (2 a 3 frases curtas) para uma equipe de limpeza residencial que vai atender um imóvel em "${leadAddressFormatted}".`,
        `Inclua: (1) perfil geral da região/bairro, (2) principais vias de acesso a partir de ${baseAddressFormatted} (rodovias e estradas principais, se aplicável) e (3) ponto de referência ou atenção prática sobre deslocamento/estacionamento.`,
        distanceMiles !== null && durationMinutes !== null
          ? `Dado já calculado pelo Google Maps (use como verdade, não recalcule): ${distanceMiles} milhas, cerca de ${durationMinutes} minutos de carro.`
          : '',
        'Não invente valores em dólar nem promessas comerciais. Seja direto e factual. Responda só com o resumo, sem títulos nem listas.',
      ]
        .filter(Boolean)
        .join('\n');

      try {
        const groundingResp = await askClaude({
          system:
            `Você ajuda a equipe da ${profile.businessName} (limpeza residencial${profile.state ? ` em ${profile.state}, EUA` : ''}) a se preparar para visitas. Use a pesquisa na web só quando precisar confirmar fatos locais.`,
          content: groundingPrompt,
          effort: 'low',
          maxTokens: 8000,
          tools: [
            {
              type: 'web_search_20260318',
              name: 'web_search',
              max_uses: 3,
              user_location: {
                type: 'approximate',
                city: (body.leadCity || '').trim() || null,
                region: profile.state || null,
                country: 'US',
                timezone: profile.timezone || null,
              },
            },
          ],
        });

        groundingSummaryPt = getResponseText(groundingResp);

        // Fontes: primeiro as citadas no texto; se não houver, as encontradas na pesquisa.
        const seenUris = new Set<string>();
        const addSource = (url: string, title: string | null, snippet?: string) => {
          if (!url || seenUris.has(url) || groundingSources.length >= 5) return;
          seenUris.add(url);
          groundingSources.push({
            title: (title || url).trim(),
            uri: url,
            ...(snippet ? { reviewSnippets: [snippet.trim()] } : {}),
          });
        };
        for (const block of groundingResp.content) {
          if (block.type !== 'text' || !block.citations) continue;
          for (const citation of block.citations) {
            if (citation.type === 'web_search_result_location') {
              addSource(citation.url, citation.title, citation.cited_text);
            }
          }
        }
        if (groundingSources.length === 0) {
          for (const block of groundingResp.content) {
            if (block.type !== 'web_search_tool_result' || !Array.isArray(block.content)) {
              continue;
            }
            for (const result of block.content) {
              addSource(result.url, result.title);
            }
          }
        }
      } catch (groundingErr) {
        const claudeErr = claudeErrorToHttp(groundingErr);
        console.warn(
          'Resumo regional pelo Claude indisponível no momento:',
          getErrorMessage(groundingErr)
        );
        if (!mapsError) {
          mapsError = mapsAvailable
            ? 'Rota calculada no Google Maps. O resumo adicional da região pela IA está temporariamente indisponível — tente atualizar em instantes.'
            : claudeErr?.error ??
              'Não foi possível carregar o contexto regional agora. Tente novamente em instantes.';
        }
      }
    } else if (!mapsError) {
      mapsError = mapsAvailable
        ? 'Rota calculada no Google Maps. O resumo da região pela IA aparece quando a chave ANTHROPIC_API_KEY for configurada no servidor.'
        : AI_NOT_CONFIGURED_MESSAGE;
    }

    return res.json({
      baseAddressFormatted,
      baseLat,
      baseLng,
      leadAddressFormatted,
      leadLat,
      leadLng,
      distanceMiles,
      durationMinutes,
      encodedPolyline,
      inServiceArea,
      maxRadiusMiles,
      mapsAvailable,
      mapsError,
      groundingSummaryPt,
      groundingSources,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Erro ao consultar contexto do Google Maps:', err);
    const claudeErr = claudeErrorToHttp(err);
    if (claudeErr) {
      return res.status(claudeErr.status).json(claudeErr);
    }
    const message =
      err instanceof Error
        ? err.message
        : 'Erro ao consultar dados do Google Maps.';
    return res.status(500).json({ error: message });
  }
});

// ==========================================================
// Conversas por SMS (Twilio)
// Regra do negócio: NADA sai sem o clique humano em "Enviar".
// Credenciais SOMENTE em variáveis de ambiente (repo é público).
// ==========================================================
const TWILIO_API_BASE = (process.env.TWILIO_API_BASE_URL || 'https://api.twilio.com').replace(/\/+$/, '');
const SMS_MAX_BODY_CHARS = 1200;
const SMS_OPT_OUT_KEYWORDS = new Set([
  'STOP',
  'STOPALL',
  'UNSUBSCRIBE',
  'CANCEL',
  'END',
  'QUIT',
  'OPTOUT',
  'REVOKE',
]);
const SMS_OPT_IN_KEYWORDS = new Set(['START', 'YES', 'UNSTOP']);
const SMS_HELP_KEYWORDS = new Set(['HELP', 'INFO']);

function normalizeUsPhone(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  if (trimmed.startsWith('+') && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return '';
}

// Mesma regra de src/utils/testLead.ts: (xxx) 555-0100 a 555-0199 é faixa
// fictícia dos EUA, usada pelo lead de TESTE. Nunca manda SMS para ela.
function isTestPhone(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  const ten = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  return ten.length === 10 && /^\d{3}55501\d{2}$/.test(ten);
}

function smsKeyword(body: string): string {
  return (body || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
}

/** Twilio da empresa do pedido (server/integrations.ts). */
function getTwilioConfig() {
  const { accountSid, authToken, apiKeySid, apiKeySecret, messagingServiceSid } = currentIntegrations().twilio;
  // Número da empresa na Twilio (público, é quem manda os SMS).
  const phoneNumber = normalizeUsPhone(currentIntegrations().twilio.phoneNumber);
  const useApiKey = Boolean(apiKeySid && apiKeySecret);
  const missing: string[] = [];
  if (!/^AC[0-9a-fA-F]{32}$/.test(accountSid)) missing.push('TWILIO_ACCOUNT_SID');
  if (!authToken && !useApiKey) missing.push('TWILIO_AUTH_TOKEN');
  if (!phoneNumber) missing.push('TWILIO_PHONE_NUMBER');
  return {
    accountSid,
    authToken,
    basicUser: useApiKey ? apiKeySid : accountSid,
    basicPass: useApiKey ? apiKeySecret : authToken,
    phoneNumber,
    messagingServiceSid: /^MG[0-9a-fA-F]{32}$/.test(messagingServiceSid) ? messagingServiceSid : '',
    missing,
    configured: missing.length === 0,
  };
}

interface TwilioMessageResource {
  sid: string;
  from: string;
  to: string;
  body: string | null;
  direction: string;
  status: string;
  date_sent: string | null;
  date_created: string | null;
  error_code: number | null;
  error_message?: string | null;
  num_media?: string | null;
}

interface SmsMessageDto {
  sid: string;
  direction: 'in' | 'out';
  body: string;
  at: string;
  status: string;
  errorCode: number | null;
  numMedia: number;
}

interface SmsThreadDto {
  phone: string;
  messages: SmsMessageDto[];
  lastAt: string;
  lastDirection: 'in' | 'out';
  optedOut: boolean;
}

// Sem "parameter properties": o servidor publicado roda com `node server.ts`
// (remoção de tipos do Node), que não aceita essa sintaxe e derruba o app.
class TwilioApiError extends Error {
  readonly statusCode: number;
  readonly twilioCode: number | null;
  constructor(message: string, statusCode: number, twilioCode: number | null) {
    super(message);
    this.name = 'TwilioApiError';
    this.statusCode = statusCode;
    this.twilioCode = twilioCode;
  }
}

async function twilioRequest<T>(
  pathAndQuery: string,
  init: { method?: 'GET' | 'POST'; form?: Record<string, string> } = {}
): Promise<T> {
  const cfg = getTwilioConfig();
  // Empresa sem Twilio nunca chama a Twilio (nem com a conta de outra).
  if (!cfg.configured) throw new Error(`SMS não configurado no servidor: falta ${cfg.missing.join(', ')}.`);
  const auth = Buffer.from(`${cfg.basicUser}:${cfg.basicPass}`).toString('base64');
  const response = await fetch(`${TWILIO_API_BASE}${pathAndQuery}`, {
    method: init.method || 'GET',
    headers: {
      Authorization: `Basic ${auth}`,
      Accept: 'application/json',
      ...(init.form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: init.form ? new URLSearchParams(init.form).toString() : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const code = typeof payload.code === 'number' ? payload.code : null;
    const message = typeof payload.message === 'string' ? payload.message : `HTTP ${response.status}`;
    throw new TwilioApiError(message, response.status, code);
  }
  return payload as T;
}

async function listTwilioMessages(filter: { To?: string; From?: string }, pageSize: number) {
  const cfg = getTwilioConfig();
  const query = new URLSearchParams({ ...filter, PageSize: String(pageSize) });
  const payload = await twilioRequest<{ messages?: TwilioMessageResource[] }>(
    `/2010-04-01/Accounts/${cfg.accountSid}/Messages.json?${query.toString()}`
  );
  return Array.isArray(payload.messages) ? payload.messages : [];
}

function toSmsMessageDto(m: TwilioMessageResource): SmsMessageDto {
  const rawDate = m.date_sent || m.date_created || '';
  const parsed = new Date(rawDate);
  return {
    sid: m.sid,
    direction: m.direction === 'inbound' ? 'in' : 'out',
    body: typeof m.body === 'string' ? m.body : '',
    at: Number.isNaN(parsed.getTime()) ? new Date(0).toISOString() : parsed.toISOString(),
    status: m.status || '',
    errorCode: typeof m.error_code === 'number' ? m.error_code : null,
    numMedia: Number(m.num_media) || 0,
  };
}

/** Opt-out vale pela última palavra-chave STOP/START que a cliente mandou. */
function isOptedOut(messages: SmsMessageDto[]): boolean {
  let optedOut = false;
  for (const m of messages) {
    if (m.direction !== 'in') continue;
    const kw = smsKeyword(m.body);
    // STOP exato ou frase livre ("please stop texting me"), igual ao atendimento automático.
    if (SMS_OPT_OUT_KEYWORDS.has(kw) || isStopMessage(m.body)) optedOut = true;
    else if (SMS_OPT_IN_KEYWORDS.has(kw)) optedOut = false;
  }
  return optedOut;
}

function buildSmsThreads(resources: TwilioMessageResource[], ownNumber: string): SmsThreadDto[] {
  const seen = new Set<string>();
  const byPhone = new Map<string, SmsMessageDto[]>();
  for (const r of resources) {
    if (!r || !r.sid || seen.has(r.sid)) continue;
    seen.add(r.sid);
    const dto = toSmsMessageDto(r);
    const counterpart = normalizeUsPhone(dto.direction === 'in' ? r.from : r.to);
    if (!counterpart || counterpart === ownNumber) continue;
    const list = byPhone.get(counterpart) || [];
    list.push(dto);
    byPhone.set(counterpart, list);
  }
  const threads: SmsThreadDto[] = [];
  for (const [phone, list] of byPhone) {
    list.sort((a, b) => a.at.localeCompare(b.at));
    const last = list[list.length - 1];
    threads.push({
      phone,
      messages: list,
      lastAt: last.at,
      lastDirection: last.direction,
      optedOut: isOptedOut(list),
    });
  }
  threads.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  return threads;
}

const SMS_CACHE_MS = 8_000;

async function loadSmsThreads(force = false): Promise<SmsThreadDto[]> {
  const state = ws();
  if (!force && state.smsThreads && Date.now() - state.smsThreads.at < SMS_CACHE_MS) {
    return state.smsThreads.threads;
  }
  const cfg = getTwilioConfig();
  const [inbound, outbound] = await Promise.all([
    listTwilioMessages({ To: cfg.phoneNumber }, 200),
    listTwilioMessages({ From: cfg.phoneNumber }, 200),
  ]);
  const threads = buildSmsThreads([...inbound, ...outbound], cfg.phoneNumber);
  state.smsThreads = { at: Date.now(), threads };
  return threads;
}

function describeTwilioError(err: unknown): { status: number; message: string } {
  if (err instanceof TwilioApiError) {
    if (err.twilioCode === 21610) {
      return { status: 409, message: 'Esta cliente pediu para não receber SMS (STOP). O envio foi bloqueado pelo Twilio.' };
    }
    if (err.statusCode === 401 || err.statusCode === 403) {
      return { status: 500, message: 'O Twilio recusou as credenciais do servidor. Confira TWILIO_ACCOUNT_SID e TWILIO_AUTH_TOKEN.' };
    }
    if (err.twilioCode === 21211 || err.twilioCode === 21614) {
      return { status: 400, message: 'Número de celular inválido ou que não recebe SMS.' };
    }
    return { status: 502, message: `Twilio: ${err.message}${err.twilioCode ? ` (código ${err.twilioCode})` : ''}` };
  }
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return { status: 504, message: 'O Twilio demorou para responder. Tente de novo.' };
  }
  return { status: 500, message: err instanceof Error ? err.message : 'Erro ao falar com o Twilio.' };
}

function computeTwilioSignature(authToken: string, url: string, params: Record<string, unknown>): string {
  const data = Object.keys(params)
    .sort()
    .reduce((acc, key) => {
      const value = params[key];
      if (Array.isArray(value)) {
        return acc + [...value].map(String).sort().map((v) => key + v).join('');
      }
      return acc + key + (value === undefined || value === null ? '' : String(value));
    }, url);
  return crypto.createHmac('sha1', authToken).update(Buffer.from(data, 'utf-8')).digest('base64');
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/** Valida X-Twilio-Signature. Testa a URL com e sem a porta padrão, como a biblioteca oficial. */
function isValidTwilioRequest(req: Request, authToken: string): boolean {
  const signature = req.header('X-Twilio-Signature') || '';
  if (!signature || !authToken) return false;
  const configuredUrl = (process.env.TWILIO_WEBHOOK_URL || '').trim();
  const baseUrl = configuredUrl || `${req.protocol}://${req.get('host')}${req.originalUrl}`;
  const candidates = new Set<string>([baseUrl]);
  try {
    const parsed = new URL(baseUrl);
    const defaultPort = parsed.protocol === 'https:' ? '443' : '80';
    if (parsed.port) {
      parsed.port = '';
      candidates.add(parsed.toString());
    } else {
      candidates.add(`${parsed.protocol}//${parsed.hostname}:${defaultPort}${parsed.pathname}${parsed.search}`);
    }
  } catch {
    // URL inválida: fica só com a original
  }
  const params = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  for (const url of candidates) {
    if (safeEqual(computeTwilioSignature(authToken, url, params), signature)) return true;
  }
  return false;
}

// Webhook do Twilio (SMS recebido). Não responde nada à cliente:
// STOP/START/HELP já são respondidos automaticamente pelo Twilio.
// A empresa é a dona do número que recebeu (To); por enquanto só o número do ambiente, o da nº 1.
app.post('/api/sms', (req, res) => {
  const to = normalizeUsPhone((req.body as Record<string, unknown>)?.To);
  if (!to || to !== normalizeUsPhone(legacyIntegrations().twilio.phoneNumber)) {
    return res.status(404).type('text/plain').send('Unknown number');
  }
  return runInWorkspace(LEGACY_CONTEXT, () => {
    const cfg = getTwilioConfig();
    if (!cfg.authToken) {
      return res.status(503).type('text/plain').send('SMS webhook not configured');
    }
    if (!isValidTwilioRequest(req, cfg.authToken)) {
      console.warn('Webhook /api/sms recusado: assinatura X-Twilio-Signature inválida.');
      return res.status(403).type('text/plain').send('Invalid signature');
    }
    const from = normalizeUsPhone((req.body as Record<string, unknown>)?.From);
    const keyword = smsKeyword(String((req.body as Record<string, unknown>)?.Body || ''));
    ws().lastWebhookAt = new Date().toISOString();
    ws().smsThreads = null;
    console.log(
      `SMS recebido de ***${from.slice(-4)}${
        SMS_OPT_OUT_KEYWORDS.has(keyword)
          ? ' (STOP: opt-out)'
          : SMS_OPT_IN_KEYWORDS.has(keyword)
          ? ' (START: opt-in)'
          : SMS_HELP_KEYWORDS.has(keyword)
          ? ' (HELP)'
          : ''
      }`
    );
    return res
      .status(200)
      .type('text/xml')
      .send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
  });
});

app.get('/api/sms/status', requireWorkspace, automations, (req, res) => {
  const cfg = getTwilioConfig();
  return res.json({
    twilioConfigured: cfg.configured,
    missing: cfg.missing,
    phoneLast4: cfg.phoneNumber ? cfg.phoneNumber.slice(-4) : '',
    sendsVia: cfg.messagingServiceSid ? 'messaging_service' : 'phone_number',
    webhookSignatureCheck: Boolean(cfg.authToken),
    suggestedWebhookUrl:
      (process.env.TWILIO_WEBHOOK_URL || '').trim() || `${req.protocol}://${req.get('host')}/api/sms`,
    lastWebhookAt: ws().lastWebhookAt,
    claudeConfigured: isClaudeConfigured(),
    claudeModel: CLAUDE_MODEL,
  });
});

app.get('/api/sms/threads', requireWorkspace, automations, async (req, res) => {
  const cfg = getTwilioConfig();
  if (!cfg.configured) {
    return res.json({ configured: false, missing: cfg.missing, threads: [] });
  }
  try {
    const threads = await loadSmsThreads(req.query.refresh === '1');
    return res.json({ configured: true, missing: [], threads, fetchedAt: new Date().toISOString() });
  } catch (err) {
    console.error('Erro ao ler SMS do Twilio:', err);
    const info = describeTwilioError(err);
    return res.status(info.status).json({ error: info.message });
  }
});

// Idempotência: um mesmo clique (clientRequestId) nunca gera dois SMS.
/** Fora do horário, ainda pode responder quem escreveu há até 2 h (conversa iniciada pela cliente). */
const MANUAL_REPLY_GRACE_MS = 2 * 60 * 60_000;

app.post('/api/sms/send', requireWorkspace, automations, async (req: AuthenticatedRequest, res) => {
  const cfg = getTwilioConfig();
  if (!cfg.configured) {
    return res.status(503).json({
      error: `O envio por SMS ainda não está ligado no servidor. Falta configurar: ${cfg.missing.join(', ')}.`,
    });
  }
  const body = (req.body || {}) as Record<string, unknown>;
  if (body.humanConfirmed !== true) {
    return res.status(400).json({ error: 'O envio precisa ser confirmado por uma pessoa (botão Enviar).' });
  }
  const to = normalizeUsPhone(body.to);
  if (!to || to === cfg.phoneNumber) {
    return res.status(400).json({ error: 'Número da cliente inválido.' });
  }
  // Faixa 555-0100 a 555-0199 é fictícia (lead de TESTE): nunca chama o Twilio.
  if (isTestPhone(to)) {
    return res.status(400).json({ error: 'Lead de TESTE: número fictício, o SMS NÃO foi enviado.', testLead: true });
  }
  const text = typeof body.body === 'string' ? body.body.replace(/\r\n/g, '\n').trim() : '';
  if (!text) {
    return res.status(400).json({ error: 'A mensagem está vazia.' });
  }
  const blockedReason = blockingSendIssue(text, await loadCompanyProfile());
  if (blockedReason) {
    return res.status(400).json({ error: blockedReason, blocked: true });
  }
  if (text.length > SMS_MAX_BODY_CHARS) {
    return res.status(400).json({ error: `Mensagem longa demais (máximo ${SMS_MAX_BODY_CHARS} caracteres).` });
  }
  const requestId =
    typeof body.clientRequestId === 'string' ? body.clientRequestId.slice(0, 80) : '';
  const now = Date.now();
  const { smsSendResults } = ws();
  for (const [key, entry] of smsSendResults) {
    if (now - entry.at > 10 * 60_000) smsSendResults.delete(key);
  }
  if (requestId && smsSendResults.has(requestId)) {
    return res.json({ ...smsSendResults.get(requestId)!.payload, duplicate: true });
  }

  try {
    // Confere opt-out com o histórico mais recente desta cliente antes de enviar.
    const recentFromClient = await listTwilioMessages({ From: to, To: cfg.phoneNumber }, 50);
    const recentDtos = recentFromClient.map(toSmsMessageDto).sort((a, b) => a.at.localeCompare(b.at));
    if (isOptedOut(recentDtos)) {
      return res.status(409).json({
        error: 'Esta cliente respondeu STOP e não quer mais receber SMS. Envio bloqueado.',
        optedOut: true,
      });
    }

    // Horário de envio (lei de CT): fora dele, só resposta a quem escreveu nas últimas 2 h.
    const nowDate = new Date(now);
    const sendWindow = windowFromSettings((await ws().autopilot.read(autopilotDay(nowDate))).settings);
    if (!isWithinSendingWindow(nowDate, sendWindow)) {
      const lastIn = recentDtos.length ? Date.parse(recentDtos[recentDtos.length - 1].at) : NaN;
      const recentReply = Number.isFinite(lastIn) && now - lastIn <= MANUAL_REPLY_GRACE_MS;
      if (!recentReply) {
        const at = nextWindowOpening(nowDate, sendWindow);
        if (body.schedule !== true) {
          return res.status(409).json({
            error: `Fora do horário (${describeWindow(sendWindow)}). Clique em "Agendar" para sair sozinho às ${sendWindow.startHour}h.`,
            outsideWindow: true,
            scheduleAt: at.toISOString(),
          });
        }
        const recentToClient = await listTwilioMessages({ From: cfg.phoneNumber, To: to }, 20);
        const all = [...recentDtos, ...recentToClient.map(toSmsMessageDto)].sort((a, b) => a.at.localeCompare(b.at));
        const who = req.authenticatedUser?.email || 'usuário';
        const iso = nowDate.toISOString();
        const id = `manual-${to.replace(/\D/g, '')}-${now}`;
        await ws().autopilot.update(autopilotDay(nowDate), (s) => {
          for (const it of Object.values(s.items)) {
            if (it.phone === to && it.status === 'draft' && it.scheduledBy) {
              it.status = 'superseded';
              it.updatedAt = iso;
            }
          }
          s.items[id] = {
            id,
            phone: to,
            // Sem conversa ainda = 1ª mensagem (cancela se aparecer qualquer SMS com o número).
            kind: all.length ? 'followup' : 'first',
            status: 'draft',
            reasons: ['agendada na aba Conversas fora do horário'],
            clientText: '',
            clientTextPt: '',
            basedOnSid: all.length ? all[all.length - 1].sid : '',
            followUpStep: null,
            draftEn: text,
            draftPt: '',
            leadName: typeof body.leadName === 'string' ? body.leadName.slice(0, 80) : '',
            scheduledBy: who,
            sendAfter: at.toISOString(),
            autoBlockedReason: '',
            sentBy: '',
            sentSid: '',
            error: '',
            createdAt: iso,
            updatedAt: iso,
          };
        });
        console.log(`SMS agendado para ***${to.slice(-4)} por ${who} às ${at.toISOString()}`);
        const payload = { ok: true, scheduled: true, scheduledFor: at.toISOString() };
        if (requestId) smsSendResults.set(requestId, { at: now, payload });
        return res.json(payload);
      }
    }

    const form: Record<string, string> = { To: to, Body: text };
    if (cfg.messagingServiceSid) form.MessagingServiceSid = cfg.messagingServiceSid;
    else form.From = cfg.phoneNumber;
    const sent = await twilioRequest<TwilioMessageResource>(
      `/2010-04-01/Accounts/${cfg.accountSid}/Messages.json`,
      { method: 'POST', form }
    );
    ws().smsThreads = null;
    const payload = {
      ok: true,
      message: {
        ...toSmsMessageDto({ ...sent, direction: sent.direction || 'outbound-api' }),
        at: new Date().toISOString(),
      },
    };
    if (requestId) smsSendResults.set(requestId, { at: now, payload });
    noteOutboundContactLater({ phone: to, at: new Date().toISOString(), via: 'sms' });
    console.log(
      `SMS enviado para ***${to.slice(-4)} por ${req.authenticatedUser?.email || 'usuário'} (${sent.sid})`
    );
    return res.json(payload);
  } catch (err) {
    console.error('Erro ao enviar SMS:', err);
    const info = describeTwilioError(err);
    return res.status(info.status).json({ error: info.message });
  }
});

// Leads do formulário instantâneo do Facebook: o app busca na Meta quando está
// aberto (sem webhook, então o endereço do app pode mudar sem problema).
app.get('/api/facebook-leads/status', requireWorkspace, leadIntake, (_req, res) => {
  const cfg = getMetaConfig();
  return res.json({ configured: cfg.configured, missing: cfg.missing, hasPageId: Boolean(cfg.pageId) });
});

// Os leads do site da empresa entram na mesma lista: um CRM só.
app.get('/api/facebook-leads', requireWorkspace, leadIntake, async (req, res) => {
  const cfg = getMetaConfig();
  const force = req.query.refresh === '1';
  const days = Number(req.query.days) || undefined;
  if (force) {
    clearFacebookLeadsCache();
    clearSiteLeadsCache();
  }
  const sitePromise = loadSiteLeads({ days, force });
  if (!cfg.configured) {
    const site = await sitePromise;
    if (!site.configured) return res.json({ configured: false, missing: cfg.missing, leads: [] });
    return res.json({
      configured: true,
      missing: cfg.missing,
      leads: site.leads,
      siteError: site.error,
      fetchedAt: new Date().toISOString(),
    });
  }
  try {
    const [result, site] = await Promise.all([loadFacebookLeads({ days, force }), sitePromise]);
    const leads = [...result.leads, ...site.leads].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return res.json({
      configured: true,
      missing: [],
      ...result,
      leads,
      siteError: site.error,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    const info = describeMetaError(err);
    console.error('Erro ao ler leads do Facebook:', info.message);
    const site = await sitePromise;
    // Facebook com problema não esconde os leads do site.
    if (site.leads.length > 0) {
      return res.json({
        configured: true,
        missing: [],
        leads: site.leads,
        error: info.message,
        siteError: site.error,
        fetchedAt: new Date().toISOString(),
      });
    }
    return res.status(info.status).json({ error: info.message });
  }
});

// Messenger da Página do Facebook: o app busca as conversas na Meta quando
// está aberto (sem webhook). Responder só com clique e dentro de 24 h.
app.get('/api/messenger/threads', requireWorkspace, automations, async (req, res) => {
  const cfg = getMetaConfig();
  if (!cfg.configured) {
    return res.json({ configured: false, missing: cfg.missing, threads: [] });
  }
  try {
    const result = await loadMessengerThreads(req.query.refresh === '1');
    return res.json({
      configured: true,
      missing: [],
      ...result,
      claudeConfigured: isClaudeConfigured(),
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    const info = describeMessengerError(err);
    console.error('Erro ao ler o Messenger:', info.message);
    return res.status(info.status).json({ error: info.message });
  }
});

app.post('/api/messenger/send', requireWorkspace, automations, async (req: AuthenticatedRequest, res) => {
  const cfg = getMetaConfig();
  if (!cfg.configured) {
    return res.status(503).json({ error: 'O Messenger ainda não está ligado no servidor.' });
  }
  const body = (req.body || {}) as Record<string, unknown>;
  if (body.humanConfirmed !== true) {
    return res.status(400).json({ error: 'O envio precisa ser confirmado por uma pessoa (botão Enviar).' });
  }
  const psid = typeof body.psid === 'string' ? body.psid.trim() : '';
  if (!/^\d{5,25}$/.test(psid)) {
    return res.status(400).json({ error: 'Conversa inválida.' });
  }
  const text = typeof body.text === 'string' ? body.text.replace(/\r\n/g, '\n').trim() : '';
  if (!text) return res.status(400).json({ error: 'A mensagem está vazia.' });
  const blockedReason = blockingSendIssue(text, await loadCompanyProfile());
  if (blockedReason) {
    return res.status(400).json({ error: blockedReason, blocked: true });
  }
  if (text.length > MESSENGER_MAX_CHARS) {
    return res.status(400).json({ error: `Mensagem longa demais (máximo ${MESSENGER_MAX_CHARS} caracteres).` });
  }
  const requestId = typeof body.clientRequestId === 'string' ? body.clientRequestId.slice(0, 80) : '';
  const now = Date.now();
  const { messengerSendResults } = ws();
  for (const [key, entry] of messengerSendResults) {
    if (now - entry.at > 10 * 60_000) messengerSendResults.delete(key);
  }
  if (requestId && messengerSendResults.has(requestId)) {
    return res.json({ ...messengerSendResults.get(requestId)!.payload, duplicate: true });
  }
  try {
    const sent = await sendMessengerReply(psid, text);
    const payload = {
      ok: true,
      message: {
        id: sent.messageId || `local-${now}`,
        at: new Date().toISOString(),
        direction: 'out',
        text,
        attachments: [],
      },
    };
    if (requestId) messengerSendResults.set(requestId, { at: now, payload });
    console.log(`Messenger enviado para ***${psid.slice(-4)} por ${req.authenticatedUser?.email || 'usuário'}`);
    return res.json(payload);
  } catch (err) {
    clearMessengerCache();
    const info = describeMessengerError(err);
    console.error('Erro ao enviar pelo Messenger:', info.message);
    return res
      .status(info.status)
      .json({ error: info.message, outsideWindow: info.outsideWindow === true, useInbox: info.useInbox === true });
  }
});

/** Promoção que vale para o lead deste pedido (Configurações > Promoções). */
async function promotionForBody(body: {
  leadCreatedAt?: unknown;
  serviceType?: unknown;
  extrasIncluded?: unknown;
}): Promise<PromotionConfig | null> {
  try {
    const { promotions } = await ws().promotions.load();
    const service = typeof body.serviceType === 'string' ? body.serviceType : '';
    const extras = Array.isArray(body.extrasIncluded)
      ? body.extrasIncluded.filter((e): e is string => typeof e === 'string')
      : [];
    // Move-in/out já inclui geladeira, forno e armários por dentro.
    if (/move/i.test(service)) extras.push('geladeira', 'forno', 'armarios');
    return pickPromotionForLead(promotions, {
      leadCreatedAt: typeof body.leadCreatedAt === 'string' ? body.leadCreatedAt : null,
      extrasIncluded: extras,
      isSingleTask: /visita avulsa/i.test(service),
    });
  } catch (err) {
    console.warn('Promoções indisponíveis; mensagem sai sem promoção.', err);
    return null;
  }
}

// Promoções (Configurações > Promoções): o app lê e salva por aqui.
app.get('/api/promotions', requireWorkspace, async (_req, res) => {
  try {
    const snap = await ws().promotions.load(true);
    return res.json({ ...snap, max: MAX_PROMOTIONS });
  } catch (err) {
    console.error('Erro ao ler promoções:', err);
    return res.status(500).json({ error: 'Não consegui ler as promoções agora.' });
  }
});

app.put('/api/promotions', requireWorkspace, requireOwner, async (req: AuthenticatedRequest, res) => {
  const raw = (req.body || {}) as { promotions?: unknown };
  if (!Array.isArray(raw.promotions)) {
    return res.status(400).json({ error: 'Lista de promoções inválida.' });
  }
  if (raw.promotions.length > MAX_PROMOTIONS) {
    return res.status(400).json({ error: `No máximo ${MAX_PROMOTIONS} promoções.` });
  }
  const clean = sanitizePromotions(raw.promotions);
  const broken = clean
    .filter((p) => p.active)
    .map((p) => ({ name: p.name, problems: promotionProblems(p) }))
    .filter((p) => p.problems.length > 0);
  if (broken.length > 0) {
    return res.status(400).json({
      error: `Falta completar a promoção "${broken[0].name}": ${broken[0].problems.join(', ')}.`,
    });
  }
  try {
    const snap = await ws().promotions.save(clean, req.authenticatedUser?.email || '');
    console.log(`Promoções salvas por ${req.authenticatedUser?.email || 'usuário'} (${clean.length}, ativas ${clean.filter((p) => p.active).length})`);
    return res.json({ ...snap, max: MAX_PROMOTIONS });
  } catch (err) {
    console.error('Erro ao salvar promoções:', err);
    return res.status(500).json({ error: 'Não consegui salvar as promoções agora. Tente de novo.' });
  }
});

/** Aviso por SMS para a dona, com o nome da empresa na frente (o número pode servir a mais de uma). */
async function sendOwnerAlertSms(to: string, text: string) {
  const cfg = getTwilioConfig();
  const { businessName } = await loadCompanyProfile();
  const body = businessName ? `${businessName}: ${text}` : text;
  const form: Record<string, string> = { To: to, Body: body.slice(0, SMS_MAX_BODY_CHARS) };
  if (cfg.messagingServiceSid) form.MessagingServiceSid = cfg.messagingServiceSid;
  else form.From = cfg.phoneNumber;
  await twilioRequest<TwilioMessageResource>(`/2010-04-01/Accounts/${cfg.accountSid}/Messages.json`, {
    method: 'POST',
    form,
  });
}

// ==========================================================
// Atendimento automático (SMS). Nasce no modo "aprovar com 1 clique": o motor
// prepara a resposta e a dona envia. Só envia sozinho se alguém ligar o modo
// automático nas configurações do cartão. Ver server/autopilot.ts.
// ==========================================================
async function getAutopilotContext(): Promise<AutopilotContext> {
  const state = ws();
  if (state.autopilotContext && Date.now() - state.autopilotContext.at < 60_000) return state.autopilotContext.ctx;
  const ctx = await state.autopilot.readContext();
  state.autopilotContext = { at: Date.now(), ctx };
  return ctx;
}

function autopilotDay(date: Date): string {
  return ctDateString(date);
}

/** Envio do motor (automático ou aprovado pela dona no cartão). Mesmas travas do envio manual. */
async function sendAutopilotSms(to: string, text: string): Promise<{ sid: string }> {
  const cfg = getTwilioConfig();
  if (!cfg.configured) throw new Error(`SMS não configurado no servidor: falta ${cfg.missing.join(', ')}.`);
  const phone = normalizeUsPhone(to);
  if (!phone || phone === cfg.phoneNumber) throw new Error('Número da cliente inválido.');
  if (isTestPhone(phone)) throw new Error('Lead de TESTE: número fictício, o SMS NÃO foi enviado.');
  const body = (text || '').replace(/\r\n/g, '\n').trim();
  if (!body) throw new Error('A mensagem está vazia.');
  const blocked = blockingSendIssue(body, await loadCompanyProfile());
  if (blocked) throw new Error(blocked);
  if (body.length > SMS_MAX_BODY_CHARS) throw new Error('Mensagem longa demais.');
  const recentFromClient = await listTwilioMessages({ From: phone, To: cfg.phoneNumber }, 50);
  const recentDtos = recentFromClient.map(toSmsMessageDto).sort((a, b) => a.at.localeCompare(b.at));
  if (isOptedOut(recentDtos)) throw new Error('Esta cliente respondeu STOP. Envio bloqueado.');
  const form: Record<string, string> = { To: phone, Body: body };
  if (cfg.messagingServiceSid) form.MessagingServiceSid = cfg.messagingServiceSid;
  else form.From = cfg.phoneNumber;
  const sent = await twilioRequest<TwilioMessageResource>(`/2010-04-01/Accounts/${cfg.accountSid}/Messages.json`, {
    method: 'POST',
    form,
  });
  ws().smsThreads = null;
  noteOutboundContactLater({ phone, at: new Date().toISOString(), via: 'sms' });
  return { sid: sent.sid };
}

/** Chama um endpoint de IA por dentro (mesmas regras, sem passar pela rede). */
function invokeInternalHandler(
  handler: (req: Request, res: Response) => Promise<unknown>,
  body: Record<string, unknown>
): Promise<{ status: number; payload: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    let statusCode = 200;
    const fakeRes = {
      status(code: number) {
        statusCode = code;
        return fakeRes;
      },
      json(payload: Record<string, unknown>) {
        resolve({ status: statusCode, payload: payload || {} });
        return fakeRes;
      },
    };
    const fakeReq = { body, headers: {}, get: () => undefined, header: () => undefined };
    handler(fakeReq as unknown as Request, fakeRes as unknown as Response).catch(reject);
  });
}

function autopilotPreviousOutbound(thread: AutoThread): string[] {
  return thread.messages
    .filter((m) => m.direction === 'out' && m.body)
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((m) => m.body)
    .slice(-6);
}

function firstPendingInboundSid(thread: AutoThread): string {
  const sorted = [...thread.messages].sort((a, b) => a.at.localeCompare(b.at));
  let sid = '';
  for (let i = sorted.length - 1; i >= 0 && sorted[i].direction === 'in'; i -= 1) sid = sorted[i].sid;
  return sid;
}

async function autopilotDraftReply(thread: AutoThread, decision: AutoDecision): Promise<DraftResult> {
  const ctx = await getAutopilotContext();
  const shared = ctx.shared || {};
  // Fatos vazios valem (empresa nova): o prompt diz que não há políticas cadastradas.
  if (typeof shared.companyFacts !== 'string') {
    throw new Error('A calculadora ainda não mandou as configurações para o motor: abra o app uma vez.');
  }
  const entry = ctx.leads[thread.phone];
  const channel = thread.phone.startsWith('fb:') ? 'messenger' : 'sms';
  const slotsFresh = Boolean(entry && Date.now() - Date.parse(entry.updatedAt || '') < 2 * 60 * 60_000);
  const previousOutbound = autopilotPreviousOutbound(thread);
  const conversationHistory = buildConversationTurns(thread.messages, firstPendingInboundSid(thread));
  const priceSentInChat = previousOutbound.some((m) => /\$\s?\d/.test(m));
  const body: Record<string, unknown> = entry
    ? {
        ...entry.body,
        ...shared,
        channel,
        clientMessage: decision.clientText,
        conversationHistory,
        previousOutboundMessages: previousOutbound,
        priceAlreadySent: Boolean(entry.body.priceAlreadySent) || priceSentInChat,
        // Horários da agenda que o app mandou: só valem se forem recentes.
        ...(slotsFresh ? {} : { calendarVerified: false, verifiedSlotsEn: [], verifiedSlotsPt: [] }),
      }
    : {
        channel,
        unknownContact: true,
        clientMessage: decision.clientText,
        clientName: thread.name || '',
        companyFacts: shared.companyFacts,
        ownerOrders: shared.ownerOrders,
        stage: 'Novo',
        priceAlreadySent: false,
        twoHourPackagePrice: shared.twoHourPackagePrice,
        previousOutboundMessages: previousOutbound,
        conversationHistory,
        concessionAlreadyUsedByClient: false,
        concession: null,
      };
  const { status, payload } = await invokeInternalHandler(copilotReplyHandler, body);
  if (status !== 200) throw new Error(typeof payload.error === 'string' ? payload.error : `Copiloto respondeu ${status}`);
  const replyEn = typeof payload.replyEnglish === 'string' ? payload.replyEnglish.trim() : '';
  const replyPt = typeof payload.replyPortuguese === 'string' ? payload.replyPortuguese.trim() : '';
  const needsDany = Boolean(payload.needsDaniConfirmation);
  const profile = await loadCompanyProfile();
  const blocked = replyEn ? blockingSendIssue(replyEn, profile) : '';
  return {
    replyEn: blocked ? '' : replyEn,
    replyPt,
    clientTextPt: typeof payload.clientMessagePt === 'string' ? payload.clientMessagePt : '',
    needsDany: needsDany || Boolean(blocked),
    danyReason: needsDany
      ? String(payload.confirmWithDaniReasonPt || `o Copiloto pediu para confirmar com a ${profile.senderName}`)
      : blocked
      ? `a resposta do Copiloto foi barrada: ${blocked}`
      : '',
  };
}

const FOLLOW_UP_STEP_KEYS: Record<number, string> = { 1: '2', 2: '5', 3: '10' };

async function autopilotDraftFollowUp(thread: AutoThread, decision: AutoDecision): Promise<DraftResult | null> {
  const ctx = await getAutopilotContext();
  const entry = ctx.leads[thread.phone];
  // Sem orçamento na calculadora não tem seguimento automático (fica com a dona).
  if (!entry || typeof ctx.shared?.companyFacts !== 'string') return null;
  const body: Record<string, unknown> = {
    ...entry.body,
    ...ctx.shared,
    followUpStep: FOLLOW_UP_STEP_KEYS[decision.followUpStep || 1] || '2',
    objection: '',
    previousOutboundMessages: autopilotPreviousOutbound(thread),
    priceAlreadySent: true,
    calendarVerified: false,
    verifiedSlotsEn: [],
    verifiedSlotsPt: [],
  };
  const { status, payload } = await invokeInternalHandler(negotiationMessageHandler, body);
  if (status !== 200) throw new Error(typeof payload.error === 'string' ? payload.error : `Seguimento respondeu ${status}`);
  const replyEn = typeof payload.english === 'string' ? payload.english.trim() : '';
  const blocked = replyEn ? blockingSendIssue(replyEn, await loadCompanyProfile()) : 'resposta vazia';
  return {
    replyEn: blocked ? '' : replyEn,
    replyPt: typeof payload.portuguese === 'string' ? payload.portuguese.trim() : '',
    clientTextPt: '',
    needsDany: Boolean(blocked),
    danyReason: blocked ? `o seguimento foi barrado: ${blocked}` : '',
  };
}

async function autopilotLoadThreads(): Promise<AutoThread[]> {
  const ownerPhones = new Set(getLeadAlertConfig(normalizeUsPhone).phones);
  const threads = await loadSmsThreads(true);
  const cutoff = Date.now() - 30 * 24 * 60 * 60_000;
  return threads
    .filter((t) => !ownerPhones.has(t.phone) && !isTestPhone(t.phone) && Date.parse(t.lastAt) >= cutoff)
    .map((t) => ({
      phone: t.phone,
      optedOut: t.optedOut,
      messages: t.messages.map((m) => ({
        sid: m.sid,
        direction: m.direction,
        body: m.body,
        at: m.at,
        status: m.status,
        errorCode: m.errorCode,
      })),
    }));
}

/** Conversas do Messenger no formato do motor ("fb:<psid>"). Só com a chave ligada no cartão. */
async function autopilotLoadMessengerThreads(): Promise<AutoThread[]> {
  if (!getMetaConfig().configured) return [];
  try {
    const { threads } = await loadMessengerThreads(true);
    const cutoff = Date.now() - 7 * 24 * 60 * 60_000;
    return threads
      .filter((t) => /^\d{5,25}$/.test(t.psid) && Date.parse(t.lastAt) >= cutoff)
      .map((t) => ({
        phone: `fb:${t.psid}`,
        name: t.name || '',
        optedOut: false,
        messages: t.messages
          .filter((m) => !m.auto)
          .map((m) => ({
            sid: m.id,
            direction: m.direction,
            // Foto sem texto vira "" (o motor passa para a dona).
            body: m.text || '',
            at: m.at,
            status: m.direction === 'in' ? 'received' : 'delivered',
            errorCode: null,
          })),
      }));
  } catch (err) {
    console.error('Atendimento automático: não consegui ler o Messenger:', err instanceof Error ? err.message : err);
    return [];
  }
}

/** Liga com a IA para quem pediu ligação (com o resumo da conversa para a IA saber o contexto). */
async function autopilotPlaceCall(item: AutopilotItem): Promise<{ callId: string }> {
  if (item.phone.startsWith('fb:')) throw new Error('Ligação só para número de telefone.');
  if (isTestPhone(item.phone)) throw new Error('Lead de TESTE: número fictício, não liga.');
  const ctx = await getAutopilotContext();
  const lead = ctx.leads[item.phone];
  const b = (lead?.body || {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const slots = Array.isArray(b.verifiedSlotsEn) ? (b.verifiedSlotsEn as unknown[]).map(String).slice(0, 3) : [];
  const summary = [
    str(b.serviceType) ? `Service: ${str(b.serviceType)}` : '',
    str(b.houseLabel) ? `Home: ${str(b.houseLabel)}` : '',
    str(b.city) ? `City: ${str(b.city)}` : '',
    typeof b.finalPricePrimary === 'number' ? `Quoted first cleaning: $${b.finalPricePrimary}` : '',
    slots.length ? `Open dates to offer: ${slots.join('; ')}` : '',
    str(b.notes) ? `Notes from the form: ${str(b.notes).slice(0, 300)}` : '',
    item.clientText ? `Her last message: ${item.clientText}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return placeVapiCall(currentWorkspace().id, {
    phone: item.phone,
    name: item.leadName || lead?.leadName || '',
    summary,
    reason: item.kind === 'call_request' ? 'callback' : 'form',
    origin: str(b.origin),
    service: str(b.serviceType),
    names: await companyProfile(),
  });
}

/** Envia pelo canal certo: SMS (+1...) ou Messenger (fb:<psid>). */
async function sendAutopilotMessage(to: string, text: string): Promise<{ sid: string }> {
  if (!to.startsWith('fb:')) return sendAutopilotSms(to, text);
  const psid = to.slice(3);
  if (!/^\d{5,25}$/.test(psid)) throw new Error('Conversa do Messenger inválida.');
  const body = (text || '').replace(/\r\n/g, '\n').trim();
  if (!body) throw new Error('A mensagem está vazia.');
  const blocked = blockingSendIssue(body, await loadCompanyProfile());
  if (blocked) throw new Error(blocked);
  if (body.length > MESSENGER_MAX_CHARS) throw new Error('Mensagem longa demais.');
  try {
    const sent = await sendMessengerReply(psid, body);
    return { sid: sent.messageId || `fb-${Date.now()}` };
  } catch (err) {
    clearMessengerCache();
    throw new Error(describeMessengerError(err).message);
  }
}

async function buildAutopilotDeps(): Promise<AutopilotDeps> {
  const wid = currentWorkspace().id;
  return {
    workspaceId: wid,
    senderName: (await loadCompanyProfile()).senderName,
    store: workspaceCtx(wid).autopilot,
    loadThreads: async (settings) => {
      const sms = await autopilotLoadThreads();
      return settings.messengerEnabled ? [...sms, ...(await autopilotLoadMessengerThreads())] : sms;
    },
    leadNameFor: async (phone) => {
      const ctx = await getAutopilotContext();
      return ctx.leads[phone]?.leadName || '';
    },
    draftReply: autopilotDraftReply,
    draftFollowUp: autopilotDraftFollowUp,
    sendSms: sendAutopilotMessage,
    placeCall: (item) => autopilotPlaceCall(item),
    emailFor: async (phone, state) => {
      const ctx = await getAutopilotContext();
      const fromCtx = ctx.leads[phone]?.body?.leadEmail;
      if (typeof fromCtx === 'string' && isValidEmail(fromCtx)) return fromCtx.toLowerCase();
      const known = knownEmailFor(state, phone);
      if (known && isValidEmail(known)) return known;
      // Contexto do app por qualquer formato do número (últimos 10 dígitos).
      const digits = phone.replace(/\D/g, '').slice(-10);
      for (const [p, entry] of Object.entries(ctx.leads)) {
        const e = entry?.body?.leadEmail;
        if (p.replace(/\D/g, '').slice(-10) === digits && typeof e === 'string' && isValidEmail(e)) return e.toLowerCase();
      }
      return '';
    },
    sendEmail: async (to, smsText, footer) => {
      const status = await getGmailStatus(wid);
      if (!status.connected) throw new Error('Gmail não conectado.');
      const names = await companyProfile();
      const blocked = blockingSendIssue(smsText, names);
      if (blocked) throw new Error(blocked);
      const sent = await sendGmail(wid, {
        to,
        subject: firstEmailSubject(names),
        text: buildEmailFromSms(smsText, footer, names),
        fromName: names.businessName,
      });
      noteOutboundContactLater({ email: to, at: new Date().toISOString(), via: 'email' });
      console.log(`Atendimento: e-mail automático enviado (${sent.id})`);
      return { id: sent.id };
    },
    alertOwners: async (text) => {
      const phones = getLeadAlertConfig(normalizeUsPhone).phones;
      for (const phone of phones) await sendOwnerAlertSms(phone, text);
    },
    dayOf: autopilotDay,
  };
}

function autopilotCanRun(): string {
  const cfg = getTwilioConfig();
  if (!cfg.configured) return `SMS não configurado (${cfg.missing.join(', ')})`;
  if (!isClaudeConfigured()) return 'Claude não configurado';
  return '';
}

// Rodada pedida pelo app aberto (com login); com o app fechado, quem roda é o agendador (/api/cron/tick).
app.post('/api/autopilot/tick-app', requireWorkspace, automations, async (_req, res) => {
  const problem = autopilotCanRun();
  if (problem) return res.json({ skipped: problem });
  try {
    return res.json(await runAutopilotTick(await buildAutopilotDeps()));
  } catch (err) {
    console.error('Atendimento automático: erro na rodada (app):', err);
    const info = describeTwilioError(err);
    return res.status(500).json({ error: info.message });
  }
});

app.get('/api/autopilot/state', requireWorkspace, automations, async (_req, res) => {
  try {
    const now = new Date();
    const state = await ws().autopilot.read(autopilotDay(now));
    const items = Object.values(state.items)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 60);
    const ctx = await getAutopilotContext();
    return res.json({
      settings: state.settings,
      items,
      stats: state.stats,
      lastTickAt: state.lastTickAt,
      lastTickSummary: state.lastTickSummary,
      stoppedCount: Object.keys(state.stopped).length,
      takeover: state.takeover,
      withinWindow: isWithinSendingWindow(now, windowFromSettings(state.settings)),
      withinFirstWindow: isWithinSendingWindow(now, windowForKind('first', state.settings)),
      windowLabel: describeWindow(windowFromSettings(state.settings)),
      problem: autopilotCanRun(),
      contextUpdatedAt: ctx.updatedAt,
      contextLeads: Object.keys(ctx.leads || {}).length,
    });
  } catch (err) {
    console.error('Atendimento automático: erro ao ler estado:', err);
    return res.status(500).json({ error: 'Não consegui ler o atendimento automático.' });
  }
});

app.post('/api/autopilot/settings', requireWorkspace, requireOwner, automations, async (req: AuthenticatedRequest, res) => {
  try {
    const now = new Date();
    const { state } = await ws().autopilot.update(autopilotDay(now), (s) => {
      s.settings = sanitizeAutopilotSettings({ ...s.settings, ...(req.body || {}) }, s.settings);
      s.settings.updatedAt = now.toISOString();
      s.settings.updatedBy = req.authenticatedUser?.email || null;
      // Saiu do automático: rascunhos voltam a esperar o clique.
      if (s.settings.smsMode !== 'auto_delay' || s.settings.paused) {
        for (const it of Object.values(s.items)) if (it.status === 'draft' && !it.scheduledBy) it.sendAfter = null;
      }
    });
    console.log(
      `Atendimento automático: ${req.authenticatedUser?.email || 'usuário'} mudou para modo=${state.settings.smsMode} pausado=${state.settings.paused}`
    );
    return res.json({ settings: state.settings });
  } catch (err) {
    console.error('Atendimento automático: erro ao salvar configurações:', err);
    return res.status(500).json({ error: 'Não consegui salvar.' });
  }
});

app.post('/api/autopilot/items/:id', requireWorkspace, automations, async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id || '').slice(0, 100);
  const body = (req.body || {}) as Record<string, unknown>;
  const action = typeof body.action === 'string' ? body.action : '';
  const now = new Date();
  const day = autopilotDay(now);
  const who = req.authenticatedUser?.email || 'usuário';
  const wid = currentWorkspace().id;
  const autopilotStore = workspaceCtx(wid).autopilot;
  try {
    if (action === 'send') {
      if (body.humanConfirmed !== true) {
        return res.status(400).json({ error: 'O envio precisa ser confirmado por uma pessoa.' });
      }
      // Lei de CT: mensagem de venda só das 9h às 20h (seg a sáb), também com o clique da dona.
      const stateNow = await autopilotStore.read(day);
      // 1ª resposta ao formulário pode abrir mais cedo (hora escolhida no cartão); o resto segue 9h.
      const sendWindow = windowForKind(stateNow.items[id]?.kind || '', stateNow.settings);
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      // Resposta a quem escreveu há até 2 h sai em qualquer horário (conversa iniciada pela cliente).
      let replyNow = false;
      if (!isWithinSendingWindow(now, sendWindow)) {
        const current = (await autopilotStore.read(day)).items[id];
        if (current && current.kind === 'reply') {
          if (current.phone.startsWith('fb:')) replyNow = true;
          else {
            const cfgTw = getTwilioConfig();
            const fromClient = await listTwilioMessages({ From: current.phone, To: cfgTw.phoneNumber }, 20).catch(() => []);
            const toClient = await listTwilioMessages({ From: cfgTw.phoneNumber, To: current.phone }, 20).catch(() => []);
            replyNow = clientWroteRecently([...fromClient, ...toClient].map(toSmsMessageDto), now);
          }
        }
      }
      if (!replyNow && !isWithinSendingWindow(now, sendWindow)) {
        // Fora do horário: a dona já confirmou; agenda para sair sozinho quando abrir o horário.
        if (!text) return res.status(400).json({ error: 'A mensagem está vazia.' });
        const blockedText = blockingSendIssue(text, await loadCompanyProfile());
        if (blockedText) return res.status(400).json({ error: blockedText });
        const at = nextWindowOpening(now, sendWindow);
        const { result: scheduled } = await autopilotStore.update(day, (s) => {
          const it = s.items[id];
          if (!it || (it.status !== 'draft' && it.status !== 'needs_dany')) return null;
          if (s.stopped[it.phone]) return 'stopped';
          it.draftEn = it.kind === 'first' ? withOptOutNotice(text) : text;
          it.status = 'draft';
          it.scheduledBy = who;
          it.sendAfter = at.toISOString();
          it.autoBlockedReason = '';
          it.updatedAt = now.toISOString();
          return 'ok';
        });
        if (scheduled === 'stopped') return res.status(409).json({ error: 'Esta cliente pediu STOP. Envio bloqueado.' });
        if (!scheduled) return res.status(409).json({ error: 'Este item já foi tratado ou mudou. Atualize a lista.' });
        console.log(`Atendimento: ${who} agendou SMS para ***${id.slice(-4)} às ${at.toISOString()}`);
        return res.json({ ok: true, scheduledFor: at.toISOString() });
      }
      const { result: claimed } = await autopilotStore.update(day, (s) => {
        const it = s.items[id];
        if (!it || (it.status !== 'draft' && it.status !== 'needs_dany')) return null;
        if (s.stopped[it.phone]) return 'stopped';
        it.status = 'sending';
        it.updatedAt = now.toISOString();
        return { phone: it.phone, first: it.kind === 'first' };
      });
      if (claimed === 'stopped') return res.status(409).json({ error: 'Esta cliente pediu STOP. Envio bloqueado.' });
      if (!claimed) return res.status(409).json({ error: 'Este item já foi tratado ou mudou. Atualize a lista.' });
      try {
        // 1ª mensagem para o número: o aviso de STOP vai sempre no final.
        const finalText = claimed.first ? withOptOutNotice(text) : text;
        const sent = await sendAutopilotMessage(claimed.phone, finalText);
        await autopilotStore.update(day, (s) => {
          const it = s.items[id];
          if (it) {
            it.status = 'sent';
            it.sentBy = who;
            it.sentSid = sent.sid;
            it.draftEn = finalText;
            it.updatedAt = new Date().toISOString();
          }
        });
        console.log(`Atendimento: ${who} aprovou e enviou SMS para ***${claimed.phone.slice(-4)} (${sent.sid})`);
        return res.json({ ok: true, sid: sent.sid });
      } catch (err) {
        await autopilotStore.update(day, (s) => {
          const it = s.items[id];
          if (it && it.status === 'sending') {
            it.status = 'needs_dany';
            it.error = err instanceof Error ? err.message.slice(0, 200) : 'erro ao enviar';
            it.updatedAt = new Date().toISOString();
          }
        });
        const message = err instanceof TwilioApiError ? describeTwilioError(err).message : err instanceof Error ? err.message : 'Erro ao enviar.';
        return res.status(400).json({ error: message });
      }
    }
    if (action === 'call_ai') {
      if (body.humanConfirmed !== true) return res.status(400).json({ error: 'A ligação precisa ser confirmada por uma pessoa.' });
      const callWindow = windowFromSettings((await autopilotStore.read(day)).settings);
      if (!isWithinSendingWindow(now, callWindow)) {
        return res.status(409).json({ error: `Fora do horário (${describeWindow(callWindow)}). Ligue depois.` });
      }
      const { result: claimed } = await autopilotStore.update(day, (s) => {
        const it = s.items[id];
        if (!it || it.phone.startsWith('fb:')) return 'missing';
        if (s.stopped[it.phone]) return 'stopped';
        if (it.kind !== 'call_request') return 'not_requested';
        if (it.callAt) return 'already';
        it.callAt = 'calling';
        return { ...it };
      });
      if (claimed === 'missing') return res.status(404).json({ error: 'Item não encontrado.' });
      if (claimed === 'stopped') return res.status(409).json({ error: 'Esta cliente pediu STOP. Não ligar.' });
      if (claimed === 'already') return res.status(409).json({ error: 'A IA já ligou para esta cliente.' });
      if (claimed === 'not_requested') return res.status(409).json({ error: 'A IA só liga para quem pediu ligação.' });
      try {
        const call = await autopilotPlaceCall(claimed);
        await autopilotStore.update(day, (s) => {
          const it = s.items[id];
          if (!it) return;
          it.callId = call.callId;
          it.callAt = new Date().toISOString();
          it.sentBy = who;
          it.updatedAt = new Date().toISOString();
        });
        console.log(`Atendimento: ${who} pediu ligação da IA para ***${claimed.phone.slice(-4)} (${call.callId})`);
        return res.json({ ok: true, callId: call.callId });
      } catch (err) {
        await autopilotStore.update(day, (s) => {
          const it = s.items[id];
          if (it && it.callAt === 'calling') delete it.callAt;
          if (it) it.error = err instanceof Error ? err.message.slice(0, 200) : 'a ligação falhou';
        });
        return res.status(400).json({ error: err instanceof Error ? err.message : 'A ligação falhou.' });
      }
    }
    if (action === 'send_email') {
      if (body.humanConfirmed !== true) {
        return res.status(400).json({ error: 'O envio precisa ser confirmado por uma pessoa.' });
      }
      const names = await companyProfile();
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      const subject = typeof body.subject === 'string' && body.subject.trim() ? body.subject.trim().slice(0, 140) : firstEmailSubject(names);
      const { result: claimed } = await autopilotStore.update(day, (s) => {
        const it = s.items[id];
        if (!it || it.kind !== 'first' || !it.email) return 'missing';
        if (it.emailSentAt) return 'already';
        if (s.emailStopped[it.email]) return 'stopped';
        const footerIssue = emailFooterProblem(s.settings.emailFooterAddress);
        if (footerIssue) return `footer:${footerIssue}`;
        it.emailSentAt = 'sending';
        it.updatedAt = now.toISOString();
        return { email: it.email, footer: s.settings.emailFooterAddress };
      });
      if (claimed === 'missing') return res.status(404).json({ error: 'Este item não tem e-mail.' });
      if (claimed === 'already') return res.status(409).json({ error: 'O e-mail deste lead já foi enviado.' });
      if (claimed === 'stopped') return res.status(409).json({ error: 'Esta cliente pediu para não receber e-mail.' });
      if (typeof claimed === 'string') return res.status(400).json({ error: `Antes de enviar: ${claimed.slice(7)}.` });
      const emailText = buildEmailFromSms(text, claimed.footer, names);
      const blocked = blockingSendIssue(text, names);
      try {
        if (!text) throw new Error('A mensagem está vazia.');
        if (blocked) throw new Error(blocked);
        const sent = await sendGmail(wid, { to: claimed.email, subject, text: emailText, fromName: names.businessName });
        noteOutboundContactLater({ email: claimed.email, at: new Date().toISOString(), via: 'email' });
        await autopilotStore.update(day, (s) => {
          const it = s.items[id];
          if (it) {
            it.emailSentAt = new Date().toISOString();
            if (!it.phone) {
              it.status = 'sent';
              it.sentBy = who;
              it.draftEn = text;
            }
            it.updatedAt = new Date().toISOString();
          }
        });
        console.log(`Atendimento: ${who} enviou e-mail da 1ª mensagem (${sent.id})`);
        return res.json({ ok: true, id: sent.id });
      } catch (err) {
        await autopilotStore.update(day, (s) => {
          const it = s.items[id];
          if (it && it.emailSentAt === 'sending') {
            delete it.emailSentAt;
            it.error = err instanceof Error ? err.message.slice(0, 200) : 'erro ao enviar e-mail';
            it.updatedAt = new Date().toISOString();
          }
        });
        const status = err instanceof GmailReconnectNeededError ? 409 : 400;
        return res.status(status).json({ error: err instanceof Error ? err.message : 'Erro ao enviar e-mail.', reconnect: status === 409 });
      }
    }
    const { result } = await autopilotStore.update(day, (s) => {
      const it = s.items[id];
      if (!it) return 'missing';
      if (action === 'email_stop') {
        if (it.email) s.emailStopped[it.email] = now.toISOString();
        it.email = '';
        if (!it.phone && (it.status === 'draft' || it.status === 'needs_dany')) {
          it.status = 'resolved';
          it.updatedAt = now.toISOString();
        }
        return 'ok';
      }
      if (action === 'discard' || action === 'resolve') {
        if (it.status === 'draft' || it.status === 'needs_dany') {
          it.status = action === 'discard' ? 'discarded' : 'resolved';
          it.updatedAt = now.toISOString();
        }
        return 'ok';
      }
      if (action === 'takeover') {
        s.takeover[it.phone] = new Date(now.getTime() + 7 * 24 * 60 * 60_000).toISOString();
        if (it.status === 'draft' || it.status === 'needs_dany') {
          it.status = 'resolved';
          it.updatedAt = now.toISOString();
        }
        return 'ok';
      }
      if (action === 'release') {
        delete s.takeover[it.phone];
        return 'ok';
      }
      return 'bad';
    });
    if (result === 'missing') return res.status(404).json({ error: 'Item não encontrado.' });
    if (result === 'bad') return res.status(400).json({ error: 'Ação inválida.' });
    return res.json({ ok: true });
  } catch (err) {
    console.error('Atendimento automático: erro na ação:', err);
    return res.status(500).json({ error: 'Não consegui concluir. Tente de novo.' });
  }
});

// O app manda o "pedido-base" do Copiloto de cada lead com telefone (preço, cidade,
// fatos, recados), para o motor responder com as mesmas configurações da calculadora.
app.post('/api/autopilot/context', requireWorkspace, automations, async (req, res) => {
  const raw = (req.body || {}) as { shared?: unknown; leads?: unknown };
  if (!raw.shared || typeof raw.shared !== 'object' || !Array.isArray(raw.leads)) {
    return res.status(400).json({ error: 'Contexto inválido.' });
  }
  const sharedIn = raw.shared as Record<string, unknown>;
  const shared: Record<string, unknown> = {
    companyFacts: typeof sharedIn.companyFacts === 'string' ? sharedIn.companyFacts.slice(0, 12000) : '',
    ownerOrders: Array.isArray(sharedIn.ownerOrders) ? sharedIn.ownerOrders.slice(0, 40) : [],
    twoHourPackagePrice: typeof sharedIn.twoHourPackagePrice === 'number' ? sharedIn.twoHourPackagePrice : 140,
  };
  const leads: Record<string, LeadContextEntry> = {};
  const nowIso = new Date().toISOString();
  for (const entry of raw.leads.slice(0, MAX_CONTEXT_LEADS)) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const phone = normalizeUsPhone(e.phone);
    if (!phone || isTestPhone(phone) || !e.body || typeof e.body !== 'object') continue;
    const body = { ...(e.body as Record<string, unknown>) };
    // Só o que é por lead; o compartilhado vai uma vez só.
    delete body.companyFacts;
    delete body.ownerOrders;
    delete body.clientMessage;
    delete body.conversationHistory;
    delete body.previousOutboundMessages;
    const json = JSON.stringify(body);
    if (json.length > 8000) continue;
    leads[phone] = {
      leadId: typeof e.leadId === 'string' ? e.leadId.slice(0, 120) : '',
      leadName: typeof e.leadName === 'string' ? e.leadName.slice(0, 80) : '',
      body,
      updatedAt: nowIso,
    };
  }
  try {
    const ctx: AutopilotContext = { shared, leads, updatedAt: nowIso };
    await ws().autopilot.writeContext(ctx);
    ws().autopilotContext = { at: Date.now(), ctx };
    return res.json({ ok: true, leads: Object.keys(leads).length });
  } catch (err) {
    console.error('Atendimento automático: erro ao salvar contexto:', err);
    return res.status(500).json({ error: 'Não consegui salvar o contexto.' });
  }
});

// Lead novo -> item "1ª mensagem" no cartão. Vem do app (que monta o texto com
// os preços e promoções das Configurações) OU do próprio servidor, com o app
// fechado (server/firstQuoteServer.ts, mesmo código da calculadora). O envio é
// da rodada do atendimento automático, com as travas de sempre.
async function applyFirstOfferList(raw: unknown): Promise<{ created: number; createdLeadIds: string[]; skipped: string | Record<string, string> }> {
  if (!getTwilioConfig().configured) return { created: 0, createdLeadIds: [], skipped: 'SMS não configurado' };
  const ownerPhones = new Set(getLeadAlertConfig(normalizeUsPhone).phones);
  const offers = sanitizeFirstOffers(
    raw,
    (v) => normalizeUsPhone(v),
    (phone) => isTestPhone(phone) || ownerPhones.has(phone)
  );
  if (offers.length === 0) return { created: 0, createdLeadIds: [], skipped: {} };
  const now = new Date();
  const day = autopilotDay(now);
  // Guarda o e-mail de todo lead com telefone (para o e-mail automático quando o SMS não chega).
  const withBoth = offers.filter((o) => o.phone && o.email);
  const autopilotStore = ws().autopilot;
  if (withBoth.length > 0) {
    await autopilotStore.update(day, (s) => {
      for (const o of withBoth) rememberLeadEmail(s, o.phone, o.email);
    });
  }
  const current = await autopilotStore.read(day);
  if (current.settings.smsMode === 'off' || current.settings.paused) {
    return { created: 0, createdLeadIds: [], skipped: 'motor desligado ou pausado' };
  }
  const pending = offers.filter((o) => !current.firstDone[o.leadId]);
  if (pending.length === 0) return { created: 0, createdLeadIds: [], skipped: {} };
  // Qualquer SMS já trocado com o número (de qualquer data) = não é 1ª mensagem.
  const threads = await loadSmsThreads(true);
  const contacted = new Set(threads.filter((t) => t.messages.length > 0).map((t) => t.phone));
  const { result } = await autopilotStore.update(day, (s) => {
    const before = new Set(Object.keys(s.firstDone));
    const r = applyFirstOffers(s, pending, contacted, now);
    return { ...r, createdLeadIds: Object.keys(s.firstDone).filter((id) => !before.has(id)) };
  });
  if (result.created > 0) console.log(`Atendimento automático: ${result.created} 1ª(s) mensagem(ns) de lead novo prontas`);
  return { created: result.created, createdLeadIds: result.createdLeadIds, skipped: result.skipped };
}

app.post('/api/autopilot/new-leads', requireWorkspace, automations, async (req, res) => {
  try {
    const { created, skipped } = await applyFirstOfferList((req.body || {}).leads);
    return res.json(typeof skipped === 'string' ? { ok: true, created, skipped } : { ok: true, created, skipped });
  } catch (err) {
    console.error('Atendimento automático: erro ao preparar 1ª mensagem:', err);
    return res.status(500).json({ error: 'Não consegui preparar a 1ª mensagem.' });
  }
});

// ---------- 1ª mensagem montada pelo SERVIDOR (app fechado) ----------
// Cópia das Configurações da calculadora: o app manda quando abre/muda.
// Firestore private/quoteConfig da empresa (o navegador não lê nem grava direto).
async function loadQuoteConfig(): Promise<{ config: unknown | null; updatedAt: string | null }> {
  const state = ws();
  const cached = state.quoteConfig;
  if (cached && Date.now() - cached.at < 60_000) return cached;
  const db = getDb();
  let config: unknown | null = cached?.config ?? null;
  let updatedAt: string | null = cached?.updatedAt ?? null;
  if (db) {
    try {
      const doc = await privateDoc(db, currentWorkspace().id, 'quoteConfig').get();
      if (doc.exists) {
        const data = (doc.data() || {}) as Record<string, unknown>;
        config = typeof data.json === 'string' ? JSON.parse(data.json) : null;
        updatedAt = typeof data.updatedAt === 'string' ? data.updatedAt : null;
      }
    } catch (err) {
      console.warn('1ª mensagem (servidor): não li as Configurações:', err instanceof Error ? err.message : err);
    }
  }
  state.quoteConfig = { at: Date.now(), config, updatedAt };
  return state.quoteConfig;
}

app.post('/api/autopilot/quote-config', requireWorkspace, requireOwner, automations, async (req: AuthenticatedRequest, res) => {
  const config = upgradeServerConfig((req.body || {}).config);
  if (!config) return res.status(400).json({ error: 'Configurações inválidas.' });
  const json = JSON.stringify(config);
  if (json.length > 400_000) return res.status(413).json({ error: 'Configurações grandes demais.' });
  const updatedAt = new Date().toISOString();
  const db = getDb();
  try {
    if (db) {
      await privateDoc(db, currentWorkspace().id, 'quoteConfig').set({
        json,
        updatedAt,
        updatedBy: req.authenticatedUser?.email || null,
      });
    }
    ws().quoteConfig = { at: Date.now(), config, updatedAt };
    return res.json({ ok: true, updatedAt });
  } catch (err) {
    console.error('1ª mensagem (servidor): erro ao salvar Configurações:', err);
    return res.status(500).json({ error: 'Não consegui guardar as Configurações.' });
  }
});

app.get('/api/autopilot/quote-config', requireWorkspace, automations, async (_req, res) => {
  const { config, updatedAt } = await loadQuoteConfig();
  return res.json({ ok: true, saved: Boolean(config), updatedAt });
});

// Agenda Google (vaga para propor) lida pelo servidor, guardada 5 min.
async function loadQuoteCalendarEvents(): Promise<unknown[] | null> {
  const state = ws();
  if (state.quoteCalendar && Date.now() - state.quoteCalendar.at < 5 * 60_000) return state.quoteCalendar.events;
  let events: unknown[] | null = null;
  try {
    const token = await getCalendarAccessToken(currentWorkspace().id);
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    const params = new URLSearchParams({
      singleEvents: 'true',
      orderBy: 'startTime',
      timeMin: start.toISOString(),
      timeMax: new Date(start.getTime() + 45 * 86_400_000).toISOString(),
      maxResults: '250',
    });
    const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${params}`, {
      headers: { Authorization: `Bearer ${token.accessToken}` },
    });
    if (r.ok) {
      const data = (await r.json()) as { items?: Array<{ status?: string }> };
      events = (data.items || []).filter((e) => e.status !== 'cancelled');
    } else {
      console.warn(`1ª mensagem (servidor): agenda respondeu ${r.status}; vai só com os dias fixos.`);
    }
  } catch (err) {
    console.warn('1ª mensagem (servidor): agenda fora; vai só com os dias fixos.', err instanceof Error ? err.message : err);
  }
  state.quoteCalendar = { at: Date.now(), events };
  return events;
}

async function prepareFirstMessagesOnServer(leads: FacebookLeadDto[]) {
  return prepareServerFirstMessages(leads, {
    buildOffers: async (fresh) => {
      const { config } = await loadQuoteConfig();
      if (!config) {
        const state = ws();
        if (Date.now() - state.lastQuoteConfigWarnAt > 60 * 60_000) {
          state.lastQuoteConfigWarnAt = Date.now();
          console.warn('1ª mensagem (servidor): abra a calculadora uma vez para mandar as Configurações.');
        }
        return { offers: [], problem: 'configurações da calculadora ainda não chegaram ao servidor' };
      }
      const [{ promotions }, events, { senderName, businessName }] = await Promise.all([
        ws().promotions.load(),
        loadQuoteCalendarEvents(),
        loadCompanyProfile(),
      ]);
      const out = buildServerFirstOffers({ leads: fresh, config, promotions, calendarEvents: events, now: Date.now(), names: { senderName, businessName } });
      return { offers: out.offers, problem: out.problem };
    },
    respondedLeadIds: async () => {
      const map = await ws().leadResponses.load();
      return new Set(Object.entries(map).filter(([, e]) => e?.respondedAt).map(([id]) => id));
    },
    applyOffers: async (offers) => {
      const r = await applyFirstOfferList(offers);
      return { createdLeadIds: r.createdLeadIds, skipped: typeof r.skipped === 'string' ? r.skipped : '' };
    },
    alertOwners: async (text) => {
      const twilioCfg = getTwilioConfig();
      const phones = getLeadAlertConfig(normalizeUsPhone).phones.filter((p) => p !== twilioCfg.phoneNumber);
      for (const phone of phones) await sendOwnerAlertSms(phone, text);
    },
    isTestLead: (l) => l.id.startsWith('teste-') || isTestPhone(normalizeUsPhone(l.phone)),
    now: () => Date.now(),
    log: (msg) => console.log(msg),
  });
}

/** Leads para o 1º aviso com o app fechado: lê a Meta na hora, avisa a Meta (Raw Lead) e deixa a 1ª mensagem pronta. */
async function loadLeadsWithAppClosed(): Promise<FacebookLeadDto[]> {
  const leads = (await loadFacebookLeads({ days: 1, force: true })).leads;
  // Aproveita a leitura para avisar a Meta de cada lead recebido (etapa
  // "Raw Lead"), mesmo os que ninguém abriu. Só faz algo no modo "live".
  void sendCrmEvents(
    ws().metaCrm,
    leads.filter((l) => isMetaLeadId(l.id)).map((l) => ({ leadId: l.id, stage: 'raw_lead' as const }))
  ).catch(() => undefined);
  // Leads do site também avisam (mesmo SMS para a dona).
  const site = await loadSiteLeads({ days: 1 }).catch(() => ({ leads: [] as FacebookLeadDto[] }));
  const all = [...leads, ...site.leads];
  await registerLeadArrivals(all);
  // O servidor já deixa a 1ª mensagem pronta (a rodada do atendimento automático envia, com as travas de horário).
  await prepareFirstMessagesOnServer(all).catch((err) =>
    console.error('1ª mensagem (servidor): erro:', err instanceof Error ? err.message : err)
  );
  return all;
}

// ==========================================================
// "Respondido" + 2º aviso "Lead sem resposta há 3 minutos" + "Resumo do dia".
// Ver server/leadResponses.ts. Quem faz a rodada (1º aviso, 2º aviso):
//   - o agendador (/api/cron/tick e o relógio interno; server/scheduler.ts);
//   - o app aberto, a cada 1 minuto (/api/lead-responses/tick).
// ==========================================================
async function registerLeadArrivals(leads: FacebookLeadDto[]) {
  const { leadNames, leadResponses: leadResponseStore } = ws();
  for (const l of leads) if (l.id && l.name) leadNames.set(l.id, l.name);
  while (leadNames.size > 600) {
    const first = leadNames.keys().next().value;
    if (first === undefined) break;
    leadNames.delete(first);
  }
  const map = await leadResponseStore.load();
  const added = registerArrivals(map, leads, Date.now());
  // Nome do anúncio que chegou depois (ex.: lido pelo ID do anúncio).
  for (const l of leads) {
    const cur = map[l.id];
    if (cur && !cur.adName && l.adName && l.origin !== 'site') added[l.id] = { ...cur, adName: l.adName.slice(0, 160) };
  }
  await leadResponseStore.merge(added);
}

/**
 * Envio pelo app (SMS, e-mail) = 1ª resposta do lead daquele telefone/e-mail,
 * sem precisar do botão "Respondido". Não grava telefone nem e-mail.
 */
async function noteOutboundContact(signal: ContactSignal): Promise<void> {
  const leadResponseStore = ws().leadResponses;
  const leads = await loadRecentLeadsForResponses();
  const map = await leadResponseStore.load();
  const patch = respondedFromSignals(leads, [signal], map, Date.now());
  if (Object.keys(patch).length > 0) {
    await leadResponseStore.merge(patch);
    console.log(`Respondido automático (${signal.via}): ${Object.keys(patch).length} lead(s).`);
  }
}

function noteOutboundContactLater(signal: ContactSignal) {
  void noteOutboundContact(signal).catch((err) =>
    console.warn('Respondido automático: erro:', err instanceof Error ? err.message : err)
  );
}

async function markLeadsAlerted(ids: string[], atIso: string) {
  const leadResponseStore = ws().leadResponses;
  const map = await leadResponseStore.load();
  const patch: LeadResponseMap = {};
  for (const id of ids) {
    if (map[id] && !map[id].alertedAt) patch[id] = { ...map[id], alertedAt: atIso };
  }
  await leadResponseStore.merge(patch);
}

function ownerAlertPhones(): string[] {
  const alertCfg = getLeadAlertConfig(normalizeUsPhone);
  const twilioCfg = getTwilioConfig();
  if (alertCfg.phones.length === 0 || twilioCfg.missing.length > 0) return [];
  return alertCfg.phones.filter((p) => p !== twilioCfg.phoneNumber);
}

function noReplyDeps(phones: string[]) {
  const wid = currentWorkspace().id;
  const { leadResponses, leadNames } = workspaceCtx(wid);
  return {
    workspaceId: wid,
    store: leadResponses,
    phones,
    sendSms: sendOwnerAlertSms,
    nameFor: (id: string) => leadNames.get(id) || '',
  };
}

/** Leads das últimas 24 h (Facebook + site). Um lado com problema não para o outro. */
async function loadRecentLeadsForResponses(): Promise<FacebookLeadDto[]> {
  const [fb, site] = await Promise.all([
    getMetaConfig().configured
      ? loadFacebookLeads({ days: 1 }).then((r) => r.leads).catch(() => [] as FacebookLeadDto[])
      : Promise.resolve([] as FacebookLeadDto[]),
    loadSiteLeads({ days: 1 })
      .then((r) => r.leads)
      .catch(() => [] as FacebookLeadDto[]),
  ]);
  return [...fb, ...site];
}

/** 1º aviso (lead novo) + 2º aviso (3 minutos), usado pelo app aberto e pelo agendador (com o app fechado). */
async function runLeadResponseRound(appClosed = false): Promise<void> {
  const state = ws();
  if (state.leadRound) return state.leadRound;
  state.leadRound = (async () => {
    const phones = ownerAlertPhones();
    if (phones.length > 0 && getMetaConfig().configured) {
      await runLeadAlertCheck({
        workspaceId: currentWorkspace().id,
        phones,
        sendSms: sendOwnerAlertSms,
        store: state.leadAlerts,
        onAlerted: markLeadsAlerted,
        loadLeads: appClosed
          ? loadLeadsWithAppClosed
          : async () => {
              const leads = await loadRecentLeadsForResponses();
              await registerLeadArrivals(leads);
              return leads;
            },
      }).catch((err) => console.error('Aviso de lead (rodada):', err instanceof Error ? err.message : err));
    } else {
      await registerLeadArrivals(await loadRecentLeadsForResponses());
    }
    await runNoReplyCheck(noReplyDeps(phones));
  })();
  try {
    await state.leadRound;
  } finally {
    state.leadRound = null;
  }
}

/** O que o app precisa: quem já foi respondido e quem está sem resposta há 3 minutos. */
function responsesForApp(map: LeadResponseMap, nowMs: number) {
  const responded: Record<string, string> = {};
  const noReply: string[] = [];
  for (const [id, e] of Object.entries(map)) {
    if (nowMs - Date.parse(e.arrivedAt) > 2 * 24 * 60 * 60_000) continue;
    if (e.respondedAt) responded[id] = e.respondedAt;
    else if (e.noReplyAt && nowMs - Date.parse(e.arrivedAt) <= NO_REPLY_MAX_AGE_MS) noReply.push(id);
  }
  return { responded, noReply };
}

// App aberto: rodada a cada ~1 minuto.
app.post('/api/lead-responses/tick', requireWorkspace, automations, async (_req, res) => {
  try {
    await runLeadResponseRound();
    const now = Date.now();
    return res.json({ ok: true, ...responsesForApp(await ws().leadResponses.load(), now) });
  } catch (err) {
    console.error('Respondido: erro na rodada:', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'Não consegui conferir os leads agora.' });
  }
});

// Botão "Respondido": grava só a PRIMEIRA vez.
app.post('/api/lead-responses/respond', requireWorkspace, automations, async (req, res) => {
  const id = cleanLeadId(req.body?.leadId);
  if (!id) return res.status(400).json({ error: 'Lead inválido.' });
  const createdAt = typeof req.body?.createdAt === 'string' && Number.isFinite(Date.parse(req.body.createdAt))
    ? new Date(Date.parse(req.body.createdAt)).toISOString()
    : null;
  try {
    const respondedAt = await ws().leadResponses.markResponded(
      id,
      createdAt,
      new Date().toISOString(),
      req.body?.test === true
    );
    return res.json({ ok: true, leadId: id, respondedAt });
  } catch (err) {
    console.error('Respondido: erro ao gravar:', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'Não consegui gravar agora. Tente de novo.' });
  }
});

// Lead de TESTE: 1º aviso de teste para a dona e conta os 3 minutos. Nada vai para cliente.
app.post('/api/lead-responses/test-lead', requireWorkspace, automations, async (req, res) => {
  const id = cleanLeadId(req.body?.leadId);
  if (!id || !id.startsWith('teste-')) return res.status(400).json({ error: 'Lead de teste inválido.' });
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const state = ws();
  const leadResponseStore = state.leadResponses;
  await leadResponseStore.merge({ [id]: { arrivedAt: nowIso, firstSeenAt: nowIso, test: true } });
  state.leadNames.set(id, 'Teste Cliente');
  const phones = ownerAlertPhones();
  let smsSent = 0;
  let skipped = '';
  if (phones.length === 0) skipped = 'aviso por SMS não configurado';
  else if (now - state.lastTestLeadAlertAt < 5 * 60_000) skipped = 'teste já avisado há menos de 5 minutos';
  else {
    state.lastTestLeadAlertAt = now;
    for (const phone of phones) {
      try {
        await sendOwnerAlertSms(phone, buildTestArrivalText());
        smsSent++;
      } catch (err) {
        console.error(`Lead de teste: falha para ***${phone.slice(-4)}:`, err instanceof Error ? err.message : err);
      }
    }
  }
  if (smsSent > 0) await leadResponseStore.merge({ [id]: { arrivedAt: nowIso, firstSeenAt: nowIso, alertedAt: nowIso, test: true } });
  return res.json({ ok: true, smsSent, phones: phones.length, skipped: skipped || undefined });
});

app.post('/api/lead-responses/test-lead/remove', requireWorkspace, automations, async (req, res) => {
  const id = cleanLeadId(req.body?.leadId);
  if (!id || !id.startsWith('teste-')) return res.status(400).json({ error: 'Lead de teste inválido.' });
  await ws().leadResponses.remove(id);
  return res.json({ ok: true });
});

// Resumo do dia: SÓ números (sem nome, telefone ou e-mail).
app.get('/api/lead-responses/summary', requireWorkspace, automations, async (_req, res) => {
  try {
    await registerLeadArrivals(await loadRecentLeadsForResponses()).catch(() => undefined);
    return res.json(buildDaySummary(await ws().leadResponses.load(), Date.now()));
  } catch (err) {
    console.error('Resumo do dia: erro:', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'Não consegui montar o resumo agora.' });
  }
});

// Registro diário da campanha (caixa de recados da agência). SÓ NÚMEROS.
// Chamado pelo GitHub Actions com a chave própria da empresa nº 1 (CAMPAIGN_REPORT_KEY).
// ?days=AAAA-MM-DD,AAAA-MM-DD (até 7). Sem days: ontem e hoje (horário de CT).

async function loadOutcomeRecords(): Promise<OutcomeRecord[]> {
  const db = getDb();
  if (!db) return [];
  // Só os campos de situação: nome, telefone, e-mail e endereço nem são lidos.
  const snap = await db
    .collection('workspaces')
    .doc(currentWorkspace().id)
    .collection('leads')
    .select('status', 'stage', 'lossReason', 'updatedAt', 'createdAt')
    .get();
  return snap.docs.map((d) => {
    const x = d.data() as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    return {
      id: d.id,
      status: str(x.status),
      stage: str(x.stage),
      lossReason: str(x.lossReason),
      updatedAt: str(x.updatedAt),
      createdAt: str(x.createdAt),
    };
  });
}

/** Envios do app para os leads (só horários + telefone/e-mail na memória, nada gravado). */
async function collectContactSignals(contacts: LeadContact[], responses: LeadResponseMap): Promise<ContactSignal[]> {
  const signals: ContactSignal[] = [];
  // Orçamento salvo na calculadora (firstOutboundAt). Lê só estes 3 campos.
  const db = getDb();
  if (db) {
    try {
      const snap = await db
        .collection('workspaces')
        .doc(currentWorkspace().id)
        .collection('leads')
        .select('phone', 'email', 'firstOutboundAt')
        .get();
      for (const d of snap.docs) {
        const x = d.data() as Record<string, unknown>;
        const at = typeof x.firstOutboundAt === 'string' ? x.firstOutboundAt : '';
        if (!at) continue;
        signals.push({
          phone: typeof x.phone === 'string' ? x.phone : '',
          email: typeof x.email === 'string' ? x.email : '',
          at,
          via: 'calculadora',
        });
      }
    } catch (err) {
      console.warn('Registro da campanha: orçamentos não lidos:', err instanceof Error ? err.message : err);
    }
  }
  // SMS enviados pelo número da empresa para cada lead ainda sem resposta (até 40).
  const twilioCfg = getTwilioConfig();
  if (twilioCfg.configured) {
    const pending = contacts
      .filter((c) => normalizeUsPhone(c.phone || '') && !responses[c.id]?.respondedAt)
      .slice(0, 40);
    for (const c of pending) {
      const phone = normalizeUsPhone(c.phone || '');
      try {
        const msgs = await listTwilioMessages({ To: phone }, 20);
        for (const m of msgs) {
          if (!String(m.direction || '').startsWith('outbound')) continue;
          if (['failed', 'undelivered', 'canceled'].includes(String(m.status || ''))) continue;
          const at = m.date_sent || m.date_created || '';
          const t = Date.parse(at);
          if (Number.isFinite(t)) signals.push({ phone, at: new Date(t).toISOString(), via: 'sms' });
        }
      } catch (err) {
        console.warn('Registro da campanha: SMS não lidos:', err instanceof Error ? err.message : err);
        break;
      }
    }
  }
  return signals;
}

app.get('/api/campaign/daily', inLegacyWorkspace, async (req, res) => {
  if (!isValidSecret(currentIntegrations().campaignReportKey, req.get('x-campaign-report-key'))) {
    return res.status(401).json({ error: 'Chave inválida.', code: 'unauthenticated' });
  }
  const now = Date.now();
  const asked = String(req.query.days || '')
    .split(',')
    .map((d) => d.trim())
    .filter(isDayKey)
    .slice(0, 7);
  const days = asked.length > 0 ? asked : [previousBusinessDay(now), businessDayKey(now)];
  try {
    const [fb, site] = await Promise.all([
      getMetaConfig().configured
        ? loadFacebookLeads({ days: 9, force: true }).then((r) => r.leads).catch(() => [] as FacebookLeadDto[])
        : Promise.resolve([] as FacebookLeadDto[]),
      loadSiteLeads({ days: 9 })
        .then((r) => r.leads)
        .catch(() => [] as FacebookLeadDto[]),
    ]);
    const leads = [...fb, ...site].map((l) => ({
      id: l.id,
      createdAt: l.createdAt,
      adName: l.adName,
      origin: l.origin,
    }));
    // 1ª resposta pelos envios do app (SMS, e-mail, orçamento salvo), sem depender do botão.
    const contacts: LeadContact[] = [...fb, ...site].map((l) => ({
      id: l.id,
      createdAt: l.createdAt,
      phone: l.phone,
      email: l.email,
      adName: l.origin === 'site' ? '' : l.adName,
    }));
    const { leadResponses: leadResponseStore, campaignOutcomes: campaignOutcomeStore } = ws();
    let responses = await leadResponseStore.load();
    const backfill = respondedFromSignals(contacts, await collectContactSignals(contacts, responses), responses, now);
    for (const c of contacts) {
      const cur = backfill[c.id] || responses[c.id];
      if (cur && !cur.adName && c.adName) backfill[c.id] = { ...cur, adName: c.adName.slice(0, 160) };
    }
    if (Object.keys(backfill).length > 0) {
      await leadResponseStore.merge(backfill);
      responses = { ...responses, ...backfill };
    }
    const outcomes = updateOutcomeMemory(await campaignOutcomeStore.load(), await loadOutcomeRecords(), now);
    await campaignOutcomeStore.save(outcomes);
    const records = days.map((day) => buildCampaignDay({ day, leads, responses, outcomes, nowMs: now }));
    // Vai trancado: o GitHub (repositório público) só vê o cadeado.
    // Diagnóstico só com contagens (vai trancado junto).
    const diagnostico = {
      leadsFacebook: fb.length,
      leadsSite: site.length,
      semNomeAnuncio: fb.filter((l) => !l.adName).length,
      semNomeComIdAnuncio: fb.filter((l) => !l.adName && l.adId).length,
      respostasPreenchidas: Object.keys(backfill).filter((id) => backfill[id].respondedAt).length,
    };
    const eventos = buildLeadEvents({ leads, responses, nowMs: now, hours: 48 });
    return res.json({ ok: true, days, sealed: sealForAgency({ records, diagnostico, eventos }) });
  } catch (err) {
    console.error('Registro da campanha: erro:', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'Não consegui montar o registro agora.' });
  }
});

/** Rodada do agendador na empresa do contexto: 1º e 2º aviso de lead e o atendimento automático. */
async function runScheduledRound(): Promise<void> {
  await integrationsFor(currentWorkspace().id);
  // Um passo com erro não segura o outro.
  const leadError = await runLeadResponseRound(true).then(
    () => null,
    (err: unknown) => err
  );
  if (!autopilotCanRun()) await runAutopilotTick(await buildAutopilotDeps());
  if (leadError) throw leadError;
}

/** A rodada de todas as empresas com automações ligadas (server/scheduler.ts); o start.ts a usa no relógio interno. */
export const cronTick = createScheduler({ getDb, runRound: runScheduledRound });

// Agendador: chamado por um cron de fora com o CRON_SECRET. A resposta só traz contagens.
app.post('/api/cron/tick', async (req, res) => {
  if (!isValidSecret((process.env.CRON_SECRET || '').trim(), req.get('x-cron-secret'))) {
    return res.status(401).json({ error: 'Chave inválida.', code: 'unauthenticated' });
  }
  try {
    return res.json({ ok: true, ...(await cronTick()) });
  } catch (err) {
    console.error('Agendador: erro na rodada:', getErrorMessage(err));
    return res.status(500).json({ error: 'Erro na rodada.', code: 'internal' });
  }
});

// Resultado dos leads do Facebook para a Meta (Conversions API para CRM).
// Só vai o ID do lead da Meta e a etapa. Modo off / test / live no servidor.
app.get('/api/meta-crm/status', requireWorkspace, automations, async (_req, res) => {
  const state = await ws().metaCrm.load();
  return res.json(publicStatus(state, getMetaCrmConfig()));
});

app.post('/api/meta-crm/settings', requireWorkspace, requireOwner, automations, async (req: AuthenticatedRequest, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const state = await updateCrmSettings(ws().metaCrm, { mode: body.mode, testCode: body.testCode });
  console.log(`Meta CRM: modo ${state.mode} por ${req.authenticatedUser?.email || 'usuário'}`);
  return res.json(publicStatus(state, getMetaCrmConfig()));
});

app.post('/api/meta-crm/events', requireWorkspace, automations, async (req, res) => {
  const events = parseEventInputs((req.body || {}).events);
  if (events.length === 0) return res.status(400).json({ error: 'Nenhuma etapa válida.' });
  const result = await sendCrmEvents(ws().metaCrm, events);
  return res.json(result);
});

// Teste: manda 1 evento "Raw Lead" do lead do Facebook mais recente com o código
// de teste. Aparece em Gerenciador de Eventos > Eventos de teste.
app.post('/api/meta-crm/test', requireWorkspace, requireOwner, automations, async (_req, res) => {
  const cfg = getMetaCrmConfig();
  if (!cfg.configured) return res.status(503).json({ error: `Falta: ${cfg.missing.join(', ')}` });
  const state = await ws().metaCrm.load();
  if (!state.testCode) return res.status(400).json({ error: 'Cole primeiro o código de teste da Meta.' });
  try {
    const leads = (await loadFacebookLeads({ days: 7 })).leads.filter((l) => isMetaLeadId(l.id));
    if (leads.length === 0) return res.status(404).json({ error: 'Nenhum lead do Facebook nos últimos 7 dias para testar.' });
    const result = await postCrmEvents(cfg, [buildCrmEvent({ leadId: leads[0].id, stage: 'raw_lead' }, Date.now(), cfg.sourceName)], state.testCode);
    return res.json({ ok: true, eventsReceived: result.eventsReceived });
  } catch (err) {
    const message = describeMetaCrmError(err);
    console.error('Meta CRM: teste falhou:', err instanceof Error ? err.message : err);
    return res.status(502).json({ error: message });
  }
});

// ==========================================================
// Agenda do Google sempre conectada (refresh token só no servidor)
// ==========================================================
app.get('/api/calendar/status', requireWorkspace, calendar, async (_req, res) => {
  try {
    const status = await getCalendarConnectionStatus(currentWorkspace().id);
    return res.json({ ...status, clientId: status.configured ? getCalendarOAuthClientId() : '' });
  } catch (err) {
    console.error('Erro ao ler status da agenda:', err);
    return res.json({ configured: false, connected: false, calendarEmail: null, connectedAt: null, clientId: '' });
  }
});

app.post('/api/calendar/connect', requireWorkspace, requireOwner, calendar, async (req: AuthenticatedRequest, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!code || code.length > 2048) {
    return res.status(400).json({ error: 'Código do Google ausente.' });
  }
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : null;
  try {
    const token = await connectCalendarWithCode(currentWorkspace().id, code, {
      connectedByEmail: req.authenticatedUser?.email || '',
      origin: originHeader,
    });
    return res.json({
      accessToken: token.accessToken,
      expiresAt: token.expiresAt,
      calendarEmail: token.calendarEmail,
    });
  } catch (err) {
    console.error('Erro ao conectar agenda:', err instanceof Error ? err.message : err);
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Não foi possível conectar a agenda.',
    });
  }
});

// Chave da Vapi (ligação da IA): guardada criptografada no servidor, nunca volta ao navegador.
app.get('/api/vapi/status', requireWorkspace, automations, async (_req, res) => {
  try {
    return res.json(await getVapiStatus(currentWorkspace().id));
  } catch {
    return res.json({ configured: false, hasKey: false, savedAt: null });
  }
});

app.post('/api/vapi/key', requireWorkspace, requireOwner, automations, async (req: AuthenticatedRequest, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  try {
    const wid = currentWorkspace().id;
    if (body.remove === true) {
      await removeVapiKey(wid);
    } else {
      await saveVapiKey(wid, { apiKey: typeof body.apiKey === 'string' ? body.apiKey : '', savedBy: req.authenticatedUser?.email || '' });
    }
    console.log(`Chave da Vapi ${body.remove === true ? 'removida' : 'salva'} por ${req.authenticatedUser?.email || 'usuário'}`);
    return res.json({ ok: true, ...(await getVapiStatus(wid)) });
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Não consegui salvar a chave.' });
  }
});

// Ligação de TESTE da IA para o número que a dona digitar (cliente fictícia "Michael", lead do Facebook).
app.post('/api/vapi/test-call', requireWorkspace, requireOwner, automations, async (req: AuthenticatedRequest, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  if (body.humanConfirmed !== true) return res.status(400).json({ error: 'Confirme a ligação de teste.' });
  const phone = normalizeUsPhone(typeof body.phone === 'string' ? body.phone : '');
  if (!phone) return res.status(400).json({ error: 'Digite um número dos EUA com 10 dígitos.' });
  const day = autopilotDay(new Date());
  const sendWindow = windowFromSettings((await ws().autopilot.read(day)).settings);
  if (!isWithinSendingWindow(new Date(), sendWindow)) {
    return res.status(409).json({ error: `Fora do horário (${describeWindow(sendWindow)}). Teste dentro do horário.` });
  }
  try {
    const { callId } = await placeVapiCall(currentWorkspace().id, {
      phone,
      name: 'Michael',
      reason: 'form',
      origin: 'Facebook',
      service: 'Deep clean',
      summary: 'TEST CALL with a fictional customer.\nService: Deep clean\nHome: 3 bedrooms, 2 bathrooms\nCity: Waterbury\nOpen dates to offer: Thursday morning; Friday afternoon',
      names: await companyProfile(),
    });
    console.log(`Ligação de teste da IA pedida por ${req.authenticatedUser?.email || 'usuário'} para ***${phone.slice(-4)}`);
    return res.json({ ok: true, callId });
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Não consegui ligar.' });
  }
});

// Gmail da empresa para o e-mail do atendimento (só "enviar", não lê a caixa).
app.get('/api/gmail/status', requireWorkspace, automations, async (_req, res) => {
  try {
    return res.json(await getGmailStatus(currentWorkspace().id));
  } catch {
    return res.json({ configured: false, connected: false, senderEmail: null, clientId: '' });
  }
});

app.post('/api/gmail/connect', requireWorkspace, requireOwner, automations, async (req: AuthenticatedRequest, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!code || code.length > 2048) return res.status(400).json({ error: 'Código do Google ausente.' });
  try {
    const result = await connectGmailWithCode(currentWorkspace().id, code, {
      connectedByEmail: req.authenticatedUser?.email || '',
      origin: typeof req.headers.origin === 'string' ? req.headers.origin : null,
    });
    console.log(`Gmail do atendimento conectado por ${req.authenticatedUser?.email || 'usuário'}`);
    return res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Erro ao conectar Gmail:', err instanceof Error ? err.message : err);
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Não foi possível conectar o Gmail.' });
  }
});

app.post('/api/gmail/disconnect', requireWorkspace, requireOwner, automations, async (_req, res) => {
  await disconnectGmail(currentWorkspace().id);
  return res.json({ ok: true });
});

app.post('/api/calendar/token', requireWorkspace, calendar, async (req, res) => {
  try {
    const token = await getCalendarAccessToken(currentWorkspace().id, req.body?.force === true);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      accessToken: token.accessToken,
      expiresAt: token.expiresAt,
      calendarEmail: token.calendarEmail,
    });
  } catch (err) {
    if (err instanceof CalendarReconnectNeededError) {
      return res.status(409).json({ reconnect: true, error: err.message });
    }
    console.error('Erro ao renovar token da agenda:', err instanceof Error ? err.message : err);
    return res.status(503).json({ error: 'Não foi possível renovar o acesso à agenda agora.' });
  }
});

app.post('/api/calendar/disconnect', requireWorkspace, requireOwner, calendar, async (_req, res) => {
  try {
    await disconnectCalendar(currentWorkspace().id);
    return res.json({ ok: true });
  } catch (err) {
    console.error('Erro ao desconectar agenda:', err);
    return res.status(500).json({ error: 'Não foi possível desconectar a agenda.' });
  }
});

// /api desconhecida: 404 em JSON, nunca o index.html da SPA (que o start.ts põe depois disto).
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Rota não encontrada.', code: 'not_found' });
});

// JSON malformado, envio grande demais ou exceção solta: sempre {error, code}, nunca a página HTML do Express.
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) return next(err);
  const type = (err as { type?: unknown } | null)?.type;
  if (type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido.', code: 'invalid_json' });
  if (type === 'entity.too.large') return res.status(413).json({ error: 'Envio grande demais.', code: 'too_large' });
  console.error('Erro não tratado:', getErrorMessage(err));
  res.status(500).json({ error: 'Erro interno.', code: 'internal' });
});
