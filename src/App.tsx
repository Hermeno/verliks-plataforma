import {
  type ComponentType,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertTriangle,
  BarChart3,
  Wallet,
  Bell,
  Moon,
  Sun,
  ChevronRight,
  Calculator,
  Calendar,
  Download,
  LogOut,
  MessageSquare,
  MessageSquareText,
  Plus,
  RefreshCw,
  Settings,
  Sparkles,
  Bot,
  Inbox,
  Send,
  Menu,
  X,
  UserRound,
  Lock,
} from 'lucide-react';
import {
  INITIAL_LEAD_STATE,
  SERVICE_TYPE_LABELS,
} from './data/defaultPricing';
import { AuthGate } from './components/AuthGate';
import { OnboardingView } from './components/OnboardingView';
import { PlanLock } from './components/PlanLock';
import { PlanBanner, PlanSection } from './components/PlanSection';
import { CalendarView } from './components/CalendarView';
import { DashboardAndHistoryView } from './components/DashboardAndHistoryView';
import { buildFacebookRecordId, isMetaLeadId, syncMetaCrmForRecord } from './utils/metaCrm';
import { FollowUpsTodayCard } from './components/FollowUpsTodayCard';
import { AutopilotCard } from './components/AutopilotCard';
import { useAutopilotContextSync } from './utils/autopilotContext';
import { useAutopilotNewLeadsSync, useQuoteConfigSync } from './utils/autopilotNewLeads';
import { ErrorBoundary } from './components/ErrorBoundary';
import CalcCard from './components/CalcCard';
import { LeadInputLayer } from './components/LeadInputLayer';
import { LeadMessageParserBox } from './components/LeadMessageParserBox';
import { MessageAndHistoryLayer } from './components/MessageAndHistoryLayer';
import { NegotiationSubTab, NegotiationView } from './components/NegotiationView';
import { SmartScheduleSuggestions } from './components/SmartScheduleSuggestions';
import { PhotoAnalysisLayer } from './components/PhotoAnalysisLayer';
import { PricingEngineLayer } from './components/PricingEngineLayer';
import { SettingsView } from './components/SettingsView';
import { SmsInboxView } from './components/SmsInboxView';
import { MessengerInboxView } from './components/MessengerInboxView';
import { useSmsInbox } from './hooks/useSmsInbox';
import { useMessengerInbox } from './hooks/useMessengerInbox';
import {
  findMessengerThreadForLead,
  findSmsThreadForLead,
  getLeadConversationStatus,
  LeadConversationStatus,
} from './utils/conversationStatus';
import { useFacebookLeads } from './hooks/useFacebookLeads';
import { FacebookLeadsCard } from './components/FacebookLeadsCard';
import { LeadRespondedButton } from './components/LeadRespondedButton';
import { useLeadResponses } from './hooks/useLeadResponses';
import { isTestLead } from './utils/testLead';
import {
  buildLeadTextForParser,
  buildStreetAddress,
  extractAdCode,
  FacebookLead,
} from './utils/facebookLeads';
import { buildFirstSmsDraft, lastOutbound, loadLeadLinks, normalizeUsPhone, SmsChatDraft } from './utils/smsInbox';
import {
  AiPhotoAnalysis,
  FrequencyType,
  HouseCondition,
  LeadInputState,
  LeadInteractionEntry,
  LeadQuoteRecord,
  MapsRouteInsight,
  NegotiationStage,
  ParsedLeadPayload,
  PotentialHelperRecord,
  PricingConfig,
  QuoteStatus,
  ServiceType,
  UploadedPhoto,
} from './types/pricing';
import { OptionalMapsProvider } from './components/LeadMapsPanel';
import { calculateQuote } from './utils/pricingEngine';
import { applyParsedPayloadToInput } from './utils/leadInputFromParsed';
import { buildQuoteMessages } from './utils/messageBuilder';
import {
  addDaysToDateString,
  getLocalDateString,
  isLeadDueToday,
} from './utils/negotiationEngine';
import {
  apiFetch,
  setOnPlanRequiredHandler,
  setOnUnauthorizedHandler,
} from './utils/apiClient';
import { syncBilling } from './utils/billing';
import { useTema } from './hooks/useTema';
import { useCashEntries, useFinanceJobs, useHelperPayments } from './hooks/useFinanceJobs';
import { FinanceView } from './components/FinanceView';
import {
  buildBackupPayload,
  isBackupOverdue,
  loadLastBackupAt,
  loadPotentialHelpers,
  loadPricingConfig,
  loadQuoteHistory,
  parseAndValidateBackupPayload,
  saveLastBackupAt,
  savePotentialHelpers,
  savePricingConfig,
  saveQuoteHistory,
  sanitizeReviewLink,
} from './utils/storage';
import {
  formatOfficialCityName,
  inferConnecticutCityFromZip,
} from './utils/cityFormatter';
import { parseLeadLocally } from './utils/localLeadParser';
import {
  clearGoogleCalendarAccessToken,
  googleCalendarLogout,
  googleCalendarSignIn,
  getPermanentCalendarEmail,
  initGoogleCalendarAuth,
  restoreServerCalendarToken,
} from './utils/googleCalendarAuth';
import { resolveDateOptionsForCity } from './utils/dateOptions';
import { buildSmartScheduleSuggestions } from './utils/smartSchedule';
import { buildFallbackDates, pickProposalDates } from './utils/scheduleProposal';
import {
  PeriodKey,
  PeriodMode,
  buildOwnerOrdersText,
  buildSlotFilter,
  getDayControls,
  getOwnerDaySets,
  periodMarkerTitle,
  loadClaudeRecado,
  saveClaudeRecado,
  setCurrentOwnerOrders,
} from './utils/claudeOrders';
import { ClaudeOrdersPanel } from './components/ClaudeOrdersPanel';
import {
  CalendarWorkspaceBridge,
  CreateCalendarEventInput,
  GoogleCalendarAuthExpiredError,
  GoogleCalendarEvent,
  GoogleCalendarListItem,
  GoogleCalendarPermissionError,
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
  evaluateCalendarSlotAvailability,
  listGoogleCalendars,
  listUpcomingCalendarEvents,
} from './utils/googleCalendarApi';
import {
  signOutPrimarySession,
  subscribePrimaryAuth,
} from './utils/firebaseClient';
import {
  deleteHelperFromFirestore,
  deleteLeadFromFirestore,
  importBackupBundleToFirestore,
  normalizeDocId,
  reconcileRemoteHelpersWithLocal,
  reconcileRemoteLeadsWithLocal,
  savePricingToFirestore,
  subscribeSenderNames,
  subscribeWorkspaceData,
  updateSyncMetaLastBackup,
  upsertHelperToFirestore,
  upsertLeadToFirestore,
} from './utils/firestoreSync';
import {
  clearWorkspaceStorage,
  normalizeMe,
  OWNER_ONLY_NOTE,
  setActiveSenderNames,
  setActiveWorkspace,
  type WorkspaceMe,
} from './utils/workspace';
import { COMING_SOON, PLAN_LABELS, type Feature } from '../shared/plans';

type ActiveTab =
  | 'calculadora'
  | 'leadsNovos'
  | 'mandarHoje'
  | 'negociacao'
  | 'agenda'
  | 'painel'
  | 'financeiro'
  | 'conversas'
  | 'atendimento'
  | 'configuracoes';

interface WorkspaceAppProps {
  me: WorkspaceMe;
  userEmail: string | null;
  /** Sai da conta e apaga os dados desta empresa no aparelho. */
  onSignOut: () => void;
  /** Busca o /api/me de novo e atualiza este app sem desmontar; null se não deu. */
  onRefreshMe: () => Promise<WorkspaceMe | null>;
}

/** O app de uma empresa. O login e a escolha da empresa ficam no App (casca), lá embaixo. */
function WorkspaceApp({ me, userEmail, onSignOut, onRefreshMe }: WorkspaceAppProps) {
  // A casca só monta este componente com a conta logada e a empresa ativa.
  const authStatus = { authenticated: true, userEmail };
  const has = (feature: Feature) => me.features.includes(feature);
  // Equipe (staff) usa o dia a dia; ajustes, conexões e apagar ficam com a dona (o servidor recusa).
  const isOwner = me.role === 'owner';
  // Quem assina e o nome da empresa (settings/profile), ao vivo: vão nos textos para as clientes.
  const [senderNames, setSenderNames] = useState({ senderName: me.workspace.senderName, businessName: me.workspace.businessName });
  const { businessName } = senderNames;
  useEffect(
    () =>
      subscribeSenderNames((names) => {
        setActiveSenderNames(names);
        setSenderNames(names);
      }),
    []
  );
  // Cadeado depois de um 402 do servidor; um aviso por recurso, para consultas em segundo plano não repetirem.
  const [planLockFeature, setPlanLockFeature] = useState<Feature | null>(null);
  const shownPlanLocksRef = useRef(new Set<Feature>());
  const featuresRef = useRef(me.features);
  featuresRef.current = me.features;
  useEffect(() => {
    setOnPlanRequiredHandler((feature) => {
      // 402 de um recurso que esta tela ainda acha liberado: o plano mudou (ex.: teste vencido com o app aberto).
      if (featuresRef.current.includes(feature)) void onRefreshMe();
      if (shownPlanLocksRef.current.has(feature)) return;
      shownPlanLocksRef.current.add(feature);
      setPlanLockFeature(feature);
    });
    return () => setOnPlanRequiredHandler(null);
  }, [onRefreshMe]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('calculadora');
  // Volta da Stripe (?billing=...): abre o plano e relê a assinatura; o parâmetro sai da URL na hora.
  const [billingNotice, setBillingNotice] = useState<string | null>(null);
  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get('billing');
    if (!result) return;
    url.searchParams.delete('billing');
    window.history.replaceState(window.history.state, '', url);
    setActiveTab('configuracoes');
    if (result === 'cancel') setBillingNotice('Assinatura não concluída.');
    if (result !== 'success' && result !== 'portal') return;
    setBillingNotice('Atualizando a sua assinatura…');
    void (async () => {
      // Se o sync falhar, o webhook da Stripe grava do mesmo jeito: só demora mais.
      await syncBilling().catch(() => undefined);
      const fresh = await onRefreshMe();
      if (result === 'portal') return setBillingNotice(null);
      // Sem "pagamento recebido": no teste grátis a Stripe só cobra no fim; e nada relê o /api/me sozinho depois.
      setBillingNotice(
        fresh?.workspace.billing.subscribed
          ? 'Assinatura confirmada.'
          : 'Recebemos a sua assinatura. Se ela não aparecer aqui em instantes, recarregue a página.'
      );
    })();
  }, [onRefreshMe]);
  // Celular: menu completo (as abas que não cabem na barra de baixo).
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { tema, alternarTema } = useTema();
  const finance = useFinanceJobs(authStatus.authenticated);
  const helperPay = useHelperPayments(authStatus.authenticated);
  const cashBook = useCashEntries(authStatus.authenticated);
  // Aba que a Negociação abre: 'ajudantes' quando vem do botão da Agenda.
  const [negotiationStartTab, setNegotiationStartTab] =
    useState<NegotiationSubTab>('hoje');
  useEffect(() => {
    if (activeTab === 'negociacao' && negotiationStartTab !== 'hoje') {
      setNegotiationStartTab('hoje');
    }
  }, [activeTab, negotiationStartTab]);
  const [config, setConfig] = useState<PricingConfig>(() => loadPricingConfig());
  const [history, setHistory] = useState<LeadQuoteRecord[]>(() =>
    loadQuoteHistory()
  );
  const [helpers, setHelpers] = useState<PotentialHelperRecord[]>(() =>
    loadPotentialHelpers()
  );
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() =>
    loadLastBackupAt()
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncRetrying, setSyncRetrying] = useState(false);
  const [syncRetryNonce, setSyncRetryNonce] = useState(0);

  const historyRef = useRef(history);
  const helpersRef = useRef(helpers);
  const deletedLeadIdsRef = useRef<Set<string>>(new Set());
  const deletedHelperIdsRef = useRef<Set<string>>(new Set());
  const pendingLeadIdsRef = useRef<Set<string>>(new Set());
  const pendingHelperIdsRef = useRef<Set<string>>(new Set());

  const [selectedNegotiationLeadId, setSelectedNegotiationLeadId] = useState<
    string | null
  >(null);

  const [input, setInput] = useState<LeadInputState>(() => {
    const initialCfg = loadPricingConfig();
    return {
      ...INITIAL_LEAD_STATE,
      dayOption1: initialCfg.defaultDayOption1 || 'Tuesday',
      dayOption2: initialCfg.defaultDayOption2 || 'Thursday',
    };
  });
  const [photos, setPhotos] = useState<UploadedPhoto[]>([]);
  const [analysis, setAnalysis] = useState<AiPhotoAnalysis | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [customPrimaryPrice, setCustomPrimaryPrice] = useState<number | null>(
    null
  );
  const [customRecurringPrice, setCustomRecurringPrice] = useState<
    number | null
  >(null);
  const [justSaved, setJustSaved] = useState(false);
  const [lastSavedLeadId, setLastSavedLeadId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [leadPasteText, setLeadPasteText] = useState('');
  const [isParsingLead, setIsParsingLead] = useState(false);
  const [parseLeadError, setParseLeadError] = useState<string | null>(null);
  const [parseLeadSummary, setParseLeadSummary] = useState<string | null>(null);
  const [parseSourceBadge, setParseSourceBadge] = useState<string | null>(null);
  const [missingFields, setMissingFields] = useState<Set<string>>(new Set());
  const [mapsApiKey, setMapsApiKey] = useState<string>(() =>
    String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim()
  );
  const [mapsInsight, setMapsInsight] = useState<MapsRouteInsight | null>(null);

  // Guarda de alterações não salvas nos Ajustes
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [pendingSettingsDraft, setPendingSettingsDraft] =
    useState<PricingConfig | null>(null);
  const [pendingNavAction, setPendingNavAction] = useState<(() => void) | null>(
    null
  );

  // Estado em memória da integração com Google Calendar (token nunca vai para localStorage)
  const [calendarToken, setCalendarToken] = useState<string | null>(null);
  const [calendarUserEmail, setCalendarUserEmail] = useState<string | null>(
    null
  );
  const [calendarLoggingIn, setCalendarLoggingIn] = useState(false);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [calendars, setCalendars] = useState<GoogleCalendarListItem[]>([]);
  const [selectedCalendarId, setSelectedCalendarId] =
    useState<string>('primary');
  const [calendarEvents, setCalendarEvents] = useState<GoogleCalendarEvent[]>(
    []
  );
  const [calendarSyncSucceeded, setCalendarSyncSucceeded] = useState(false);

  const calc = useMemo(() => calculateQuote(input, config), [input, config]);

  const finalPrimaryPrice =
    customPrimaryPrice ?? calc.effectiveDefaultPrimaryPrice;
  const finalRecurringPrice = calc.isRecurring
    ? customRecurringPrice ?? calc.recurringTablePrice
    : null;

  const dueTodayCount = useMemo(
    () => history.filter((rec) => isLeadDueToday(rec)).length,
    [history]
  );

  const backupOverdue = useMemo(
    () => history.length > 0 && isBackupOverdue(lastBackupAt, 7),
    [history.length, lastBackupAt]
  );

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  useEffect(() => {
    helpersRef.current = helpers;
  }, [helpers]);

  useEffect(() => {
    let active = true;
    setSyncError(null);
    setSyncRetrying(false);

    const unsubscribeWorkspace = subscribeWorkspaceData({
        onPricing: (remoteConfig) => {
          if (!active) return;
          // WhatsApp da equipe, link de avaliação e endereço de saída ainda
          // não vão para a nuvem: ficam salvos neste aparelho.
          setConfig((prev) => {
            const merged: PricingConfig = {
              ...remoteConfig,
              teamWhatsAppNumbers: prev.teamWhatsAppNumbers,
              googleReviewLink: prev.googleReviewLink,
              homeStartAddress: prev.homeStartAddress,
            };
            savePricingConfig(merged);
            return merged;
          });
        },
        onLeads: (remoteLeads, meta) => {
          if (!active) return;
          const reconciled = reconcileRemoteLeadsWithLocal(
            remoteLeads,
            historyRef.current,
            {
              fromCache: meta.fromCache,
              explicitlyDeletedIds: deletedLeadIdsRef.current,
              pendingLocalIds: pendingLeadIdsRef.current,
            }
          );
          if (reconciled.preservedLocalOnly) {
            setSyncError(
              'A nuvem retornou vazia enquanto existem leads locais. Os dados locais foram preservados.'
            );
          }
          setHistory(reconciled.leads);
          saveQuoteHistory(reconciled.leads);
        },
        onHelpers: (remoteHelpers, meta) => {
          if (!active) return;
          const reconciled = reconcileRemoteHelpersWithLocal(
            remoteHelpers,
            helpersRef.current,
            {
              fromCache: meta.fromCache,
              explicitlyDeletedIds: deletedHelperIdsRef.current,
              pendingLocalIds: pendingHelperIdsRef.current,
            }
          );
          // Equipe, cidades e dias de cada ajudante ficam salvos neste aparelho.
          const localById = new Map(
            helpersRef.current.map((h) => [h.id, h] as const)
          );
          const withLocalTeamData = reconciled.helpers.map((h) => {
            const local = localById.get(h.id);
            return local
              ? {
                  ...h,
                  isTeam: local.isTeam,
                  serviceCities: local.serviceCities,
                  availableWeekdays: local.availableWeekdays,
                }
              : h;
          });
          setHelpers(withLocalTeamData);
          savePotentialHelpers(withLocalTeamData);
        },
        onSyncMeta: (meta) => {
          if (!active || !meta.lastBackupAt) return;
          setLastBackupAt(meta.lastBackupAt);
          saveLastBackupAt(meta.lastBackupAt);
        },
        onError: (err) => {
          console.error('Erro na sincronização em tempo real do Firestore:', err);
          if (!active) return;
          setSyncError(
            'Falha temporária na sincronização com a nuvem. Seus dados locais continuam salvos.'
          );
        },
      });

    return () => {
      active = false;
      unsubscribeWorkspace();
    };
  }, [syncRetryNonce]);

  useEffect(() => {
    if (!authStatus.authenticated || mapsApiKey) return;
    let active = true;
    apiFetch('/api/maps/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { mapsApiKey?: string } | null) => {
        if (!active || !data?.mapsApiKey) return;
        setMapsApiKey(data.mapsApiKey.trim());
      })
      .catch(() => {
        // Ignora erro caso chave não esteja configurada
      });
    return () => {
      active = false;
    };
  }, [authStatus.authenticated, mapsApiKey]);

  // Recursos fora do plano não consultam o servidor (ele responderia 402 a cada rodada).
  const hasAutomations = has('automations');
  const hasCalendar = has('calendar');
  // Conversas SMS (Twilio): lê do servidor; atualiza mais rápido com a tela aberta.
  const smsInbox = useSmsInbox(has('sms'), activeTab === 'conversas');
  // Messenger da Página do Facebook: mesma aba, alternando SMS | Messenger.
  const [conversasChannel, setConversasChannel] = useState<'sms' | 'messenger'>('sms');
  const messengerInbox = useMessengerInbox(
    hasAutomations,
    activeTab === 'conversas' && conversasChannel === 'messenger'
  );
  // Estado da conversa de cada lead (entregue, respondeu, falhou) e o que fazer.
  const leadConversationStatuses = useMemo(() => {
    const links = loadLeadLinks();
    const now = Date.now();
    const map: Record<string, LeadConversationStatus> = {};
    for (const lead of history) {
      map[lead.id] = getLeadConversationStatus(
        lead,
        findSmsThreadForLead(lead, smsInbox.threads, links),
        findMessengerThreadForLead(lead, messengerInbox.threads),
        now
      );
    }
    return map;
  }, [history, smsInbox.threads, messengerInbox.threads]);
  const [smsFocus, setSmsFocus] = useState<{ phone: string; nonce: number } | null>(null);
  const [messengerFocus, setMessengerFocus] = useState<{ psid: string; nonce: number } | null>(null);
  const handleOpenConversation = (st: LeadConversationStatus) => {
    runWithSettingsGuard(() => {
      if (st.channel === 'messenger' && st.psid) {
        setMessengerFocus({ psid: st.psid, nonce: Date.now() });
        setConversasChannel('messenger');
      } else if (st.phone) {
        setSmsFocus({ phone: st.phone, nonce: Date.now() });
        setConversasChannel('sms');
      }
      setActiveTab('conversas');
    });
  };
  // Resumo do cartão Atendimento automático (só para o número discreto no menu).
  const [autopilotSummary, setAutopilotSummary] = useState<{ openCount: number; paused: boolean } | null>(null);
  const handleOpenAutopilotConversation = (phone: string) => {
    runWithSettingsGuard(() => {
      if (phone.startsWith('fb:')) {
        setMessengerFocus({ psid: phone.slice(3), nonce: Date.now() });
        setConversasChannel('messenger');
      } else {
        setSmsFocus({ phone, nonce: Date.now() });
        setConversasChannel('sms');
      }
      setActiveTab('conversas');
    });
  };
  // Leads do formulário instantâneo do Facebook (busca na Meta a cada 2 min).
  const facebookLeads = useFacebookLeads(has('leadIntake'));
  const leadResponses = useLeadResponses(hasAutomations);
  const [openFacebookLeadId, setOpenFacebookLeadId] = useState<string | null>(null);
  // Orçamento enviado da calculadora para a aba Conversas SMS (texto pronto, sem enviar).
  const [smsChatDraft, setSmsChatDraft] = useState<SmsChatDraft | null>(null);
  const quotePhoneE164 = normalizeUsPhone(input.phone);
  const quotePhoneThread = quotePhoneE164
    ? smsInbox.threads.find((t) => t.phone === quotePhoneE164) ?? null
    : null;
  const chatBlockedReason: string | null = !has('sms')
    ? `O chat SMS ${COMING_SOON.includes('sms') ? 'chega em breve ao' : 'faz parte do'} plano ${PLAN_LABELS.pro}.`
    : !smsInbox.status
    ? smsInbox.error || 'Carregando o chat SMS…'
    : !smsInbox.status.twilioConfigured
    ? 'O SMS ainda não está conectado.'
    : !quotePhoneE164
    ? 'Para enviar pelo chat, preencha um telefone dos EUA válido no lead.'
    : quotePhoneThread?.optedOut
    ? 'Esta cliente respondeu STOP. O envio por SMS está bloqueado.'
    : null;
  const handleSendQuoteViaChat = (text: string) => {
    if (chatBlockedReason || !quotePhoneE164) return;
    const alreadyMessaged = Boolean(
      quotePhoneThread?.messages.some((m) => m.direction === 'out')
    );
    setSmsChatDraft({
      phone: quotePhoneE164,
      body: buildFirstSmsDraft(text, !alreadyMessaged),
      nonce: Date.now(),
    });
    runWithSettingsGuard(() => { setConversasChannel('sms'); setActiveTab('conversas'); });
  };

  useEffect(() => {
    saveQuoteHistory(history);
  }, [history]);
  // Atendimento automático: o motor responde com os mesmos preços e configurações daqui.

  useEffect(() => {
    savePotentialHelpers(helpers);
  }, [helpers]);

  useEffect(() => {
    if (activeTab !== 'configuracoes' || !settingsDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [activeTab, settingsDirty]);

  const lastLoadedCalendarTokenRef = useRef<string | null>(null);

  const loadCalendarData = useCallback(
    async (
      token: string,
      preferredCalendarId?: string,
      options: { silentIfInsufficientScope?: boolean } = {}
    ) => {
      lastLoadedCalendarTokenRef.current = token;
      setCalendarLoading(true);
      setCalendarError(null);
      setCalendarSyncSucceeded(false);
      try {
        let list: GoogleCalendarListItem[] = [];
        try {
          list = await listGoogleCalendars(token);
        } catch (listErr) {
          if (
            listErr instanceof GoogleCalendarPermissionError &&
            !listErr.apiDisabled
          ) {
            list = [
              {
                id: 'primary',
                summary: 'Agenda principal',
                primary: true,
              },
            ];
          } else {
            throw listErr;
          }
        }

        if (list.length === 0) {
          list = [
            {
              id: 'primary',
              summary: 'Agenda principal',
              primary: true,
            },
          ];
        }
        setCalendars(list);

        const primaryCalendarEmail = list.find(
          (item) => item.primary && item.id.includes('@')
        )?.id;
        if (primaryCalendarEmail) {
          setCalendarUserEmail(primaryCalendarEmail);
        }

        const connectionEmail = getPermanentCalendarEmail()?.toLowerCase();
        const preferredEmailMatch = list.find(
          (item) => item.id.toLowerCase() === connectionEmail
        );

        const targetId =
          preferredCalendarId &&
          list.some((item) => item.id === preferredCalendarId)
            ? preferredCalendarId
            : preferredEmailMatch?.id ||
              list.find((item) => item.primary)?.id ||
              'primary';

        setSelectedCalendarId(targetId);
        const upcoming = await listUpcomingCalendarEvents(token, targetId, 45);
        setCalendarEvents(upcoming);
        setCalendarSyncSucceeded(true);
      } catch (err) {
        setCalendarSyncSucceeded(false);
        if (
          err instanceof GoogleCalendarAuthExpiredError ||
          err instanceof GoogleCalendarPermissionError
        ) {
          lastLoadedCalendarTokenRef.current = null;
          clearGoogleCalendarAccessToken();
          // Conexão permanente: pede um token novo ao servidor (sem janela).
          void restoreServerCalendarToken({ force: true });
          setCalendarToken(null);
          setCalendars([]);
          setCalendarEvents([]);
          if (
            !(
              options.silentIfInsufficientScope &&
              err instanceof GoogleCalendarPermissionError &&
              err.insufficientScope
            )
          ) {
            setCalendarError(err.message);
          }
        } else {
          setCalendarError(
            err instanceof Error
              ? err.message
              : 'Erro ao carregar eventos do Google Calendar.'
          );
        }
      } finally {
        setCalendarLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!hasCalendar) return;
    const unsubscribe = initGoogleCalendarAuth(
      (user, token) => {
        setCalendarUserEmail(
          getPermanentCalendarEmail() || user.email || user.displayName || null
        );
        setCalendarToken(token);
        if (lastLoadedCalendarTokenRef.current !== token) {
          void loadCalendarData(token, undefined, {
            silentIfInsufficientScope: true,
          });
        }
      },
      () => {
        lastLoadedCalendarTokenRef.current = null;
        setCalendarToken(null);
        setCalendarUserEmail(null);
        setCalendars([]);
        setCalendarEvents([]);
        setCalendarSyncSucceeded(false);
      }
    );
    return () => unsubscribe();
  }, [hasCalendar, loadCalendarData]);

  const handleCalendarSignIn = useCallback(async () => {
    setCalendarLoggingIn(true);
    setCalendarError(null);
    setCalendarSyncSucceeded(false);
    try {
      const result = await googleCalendarSignIn();
      if (result) {
        if (result.userEmail) {
          setCalendarUserEmail(result.userEmail);
        }
        setCalendarToken(result.accessToken);
        await loadCalendarData(result.accessToken);
      }
    } catch (err) {
      setCalendarSyncSucceeded(false);
      const message = err instanceof Error ? err.message : '';
      setCalendarError(
        message || 'Não foi possível conectar ao Google Calendar.'
      );
    } finally {
      setCalendarLoggingIn(false);
    }
  }, [loadCalendarData]);

  const handleCalendarLogout = useCallback(async () => {
    lastLoadedCalendarTokenRef.current = null;
    await googleCalendarLogout();
    setCalendarToken(null);
    setCalendarUserEmail(null);
    setCalendars([]);
    setCalendarEvents([]);
    setSelectedCalendarId('primary');
    setCalendarError(null);
    setCalendarSyncSucceeded(false);
  }, []);

  const handleSelectCalendar = useCallback(
    async (nextCalendarId: string) => {
      setSelectedCalendarId(nextCalendarId);
      if (!calendarToken) {
        setCalendarSyncSucceeded(false);
        return;
      }
      setCalendarLoading(true);
      setCalendarError(null);
      setCalendarSyncSucceeded(false);
      try {
        const upcoming = await listUpcomingCalendarEvents(
          calendarToken,
          nextCalendarId,
          45
        );
        setCalendarEvents(upcoming);
        setCalendarSyncSucceeded(true);
      } catch (err) {
        setCalendarSyncSucceeded(false);
        if (
          err instanceof GoogleCalendarAuthExpiredError ||
          err instanceof GoogleCalendarPermissionError
        ) {
          clearGoogleCalendarAccessToken();
          // Conexão permanente: pede um token novo ao servidor (sem janela).
          void restoreServerCalendarToken({ force: true });
          setCalendarToken(null);
          setCalendars([]);
          setCalendarEvents([]);
        }
        setCalendarError(
          err instanceof Error
            ? err.message
            : 'Erro ao carregar a agenda selecionada.'
        );
      } finally {
        setCalendarLoading(false);
      }
    },
    [calendarToken]
  );

  const handleRefreshCalendar = useCallback(() => {
    if (!calendarToken) return;
    void loadCalendarData(calendarToken, selectedCalendarId);
  }, [calendarToken, selectedCalendarId, loadCalendarData]);

  const handleCreateCalendarEvent = useCallback(
    async (eventInput: CreateCalendarEventInput) => {
      if (!calendarToken) {
        throw new Error('Conecte o Google Calendar antes de agendar.');
      }
      try {
        await createGoogleCalendarEvent(
          calendarToken,
          selectedCalendarId,
          eventInput
        );
        const upcoming = await listUpcomingCalendarEvents(
          calendarToken,
          selectedCalendarId,
          45
        );
        setCalendarEvents(upcoming);
        setCalendarSyncSucceeded(true);
      } catch (err) {
        if (
          err instanceof GoogleCalendarAuthExpiredError ||
          err instanceof GoogleCalendarPermissionError
        ) {
          clearGoogleCalendarAccessToken();
          // Conexão permanente: pede um token novo ao servidor (sem janela).
          void restoreServerCalendarToken({ force: true });
          setCalendarToken(null);
          setCalendars([]);
          setCalendarEvents([]);
          setCalendarSyncSucceeded(false);
          setCalendarError(err.message);
        }
        throw err;
      }
    },
    [calendarToken, selectedCalendarId]
  );

  const handleDeleteCalendarEvent = useCallback(
    async (eventId: string) => {
      if (!calendarToken) {
        throw new Error('Conecte o Google Calendar antes de excluir.');
      }
      try {
        await deleteGoogleCalendarEvent(
          calendarToken,
          selectedCalendarId,
          eventId
        );
        const upcoming = await listUpcomingCalendarEvents(
          calendarToken,
          selectedCalendarId,
          45
        );
        setCalendarEvents(upcoming);
        setCalendarSyncSucceeded(true);
      } catch (err) {
        if (
          err instanceof GoogleCalendarAuthExpiredError ||
          err instanceof GoogleCalendarPermissionError
        ) {
          clearGoogleCalendarAccessToken();
          // Conexão permanente: pede um token novo ao servidor (sem janela).
          void restoreServerCalendarToken({ force: true });
          setCalendarToken(null);
          setCalendars([]);
          setCalendarEvents([]);
          setCalendarSyncSucceeded(false);
          setCalendarError(err.message);
        }
        throw err;
      }
    },
    [calendarToken, selectedCalendarId]
  );

  const calendarIntegration = useMemo<CalendarWorkspaceBridge>(
    () => ({
      connected: Boolean(calendarToken),
      userEmail: calendarUserEmail,
      isLoggingIn: calendarLoggingIn,
      isLoading: calendarLoading,
      error: calendarError,
      syncSucceeded: calendarSyncSucceeded,
      calendars,
      selectedCalendarId,
      events: calendarEvents,
      onSignIn: !hasCalendar
        ? () => setPlanLockFeature('calendar')
        : isOwner
        ? handleCalendarSignIn
        : () => setCalendarError(OWNER_ONLY_NOTE),
      onRefresh: handleRefreshCalendar,
      onCreateEvent: handleCreateCalendarEvent,
      onOpenCalendarTab: () => setActiveTab('agenda'),
    }),
    [
      calendarToken,
      calendarUserEmail,
      calendarLoggingIn,
      calendarLoading,
      calendarError,
      calendarSyncSucceeded,
      calendars,
      selectedCalendarId,
      calendarEvents,
      hasCalendar,
      isOwner,
      handleCalendarSignIn,
      handleRefreshCalendar,
      handleCreateCalendarEvent,
    ]
  );

  // Agenda para o atendimento automático propor horários reais (só quando sincronizou).
  const autopilotCalendar = useMemo(
    () =>
      calendarIntegration.connected && calendarIntegration.syncSucceeded
        ? {
            connected: true,
            syncSucceeded: true,
            isLoading: false,
            error: null,
            events: calendarIntegration.events,
          }
        : null,
    [calendarIntegration.connected, calendarIntegration.syncSucceeded, calendarIntegration.events]
  );
  useAutopilotContextSync(hasAutomations, history, config, autopilotCalendar);
  useAutopilotNewLeadsSync(hasAutomations, senderNames, facebookLeads.leads, facebookLeads.marks, config, autopilotCalendar);
  useQuoteConfigSync(hasAutomations && isOwner, config);

  // "Recados para o Claude": Manhã e Tarde de cada dia (Não pode / Pode /
  // Pode até N casas), guardados na agenda Google.
  const claudeEvents = useMemo(
    () => (calendarIntegration.connected ? calendarIntegration.events : []),
    [calendarIntegration.connected, calendarIntegration.events]
  );
  const claudeDayControls = useMemo(() => getDayControls(claudeEvents), [claudeEvents]);
  const claudeOwnerDays = useMemo(
    () => getOwnerDaySets(claudeDayControls, claudeEvents),
    [claudeDayControls, claudeEvents]
  );
  const claudeSlotFilter = useMemo(
    () => buildSlotFilter(claudeDayControls, claudeEvents),
    [claudeDayControls, claudeEvents]
  );

  // Etapa 2: os 2 dias da mensagem vêm primeiro dos dias com serviço da Dani
  // perto da casa do lead (agenda inteligente). Sem vizinho, dias padrão.
  const calculatorSmartSchedule = useMemo(
    () =>
      buildSmartScheduleSuggestions({
        leadCity: input.city,
        leadZip: input.zipCode,
        leadStreetAddress: input.streetAddress,
        events: calendarIntegration.connected ? calendarIntegration.events : [],
        cityFixedDays: config.cityFixedDays,
        defaultDay1: input.dayOption1 || config.defaultDayOption1,
        defaultDay2: input.dayOption2 || config.defaultDayOption2,
        ownerBlockedKeys: claudeOwnerDays.blocked,
        ownerAllowedKeys: claudeOwnerDays.allowed,
      }),
    [
      claudeOwnerDays,
      input.city,
      input.zipCode,
      input.streetAddress,
      calendarIntegration.connected,
      calendarIntegration.events,
      config.cityFixedDays,
      input.dayOption1,
      input.dayOption2,
      config.defaultDayOption1,
      config.defaultDayOption2,
    ]
  );

  const [claudeRecado, setClaudeRecado] = useState<string>(() => loadClaudeRecado());
  const [claudeDayBusy, setClaudeDayBusy] = useState<string | null>(null);
  const [claudeDayError, setClaudeDayError] = useState<string | null>(null);

  useEffect(() => {
    setCurrentOwnerOrders(buildOwnerOrdersText(claudeDayControls, claudeRecado, claudeEvents));
  }, [claudeDayControls, claudeRecado, claudeEvents]);

  const handleSaveClaudeRecado = (text: string) => {
    saveClaudeRecado(text);
    setClaudeRecado(loadClaudeRecado());
  };

  // Muda Manhã ou Tarde de um dia. Cada escolha é um evento de dia inteiro
  // na agenda ("Claude tarde: até 2 casas"), vale para o Wagner e a Dani.
  const handleSetClaudePeriod = async (
    dateKey: string,
    period: PeriodKey,
    choice: { mode: 'normal' | PeriodMode; max?: number }
  ) => {
    const current = claudeDayControls.get(dateKey);
    if (current?.manual) return;
    setClaudeDayBusy(dateKey);
    setClaudeDayError(null);
    const createMarker = (p: PeriodKey, mode: PeriodMode, max?: number | null) =>
      handleCreateCalendarEvent({
        summary: periodMarkerTitle(p, mode, max),
        description: 'Criado em Recados para o Claude.',
        date: dateKey,
        startTime: '00:00',
        durationHours: 24,
        allDay: true,
      });
    try {
      const rule = current?.[period] ?? null;
      const other: PeriodKey = period === 'manha' ? 'tarde' : 'manha';
      const otherRule = current?.[other] ?? null;
      if (rule?.source === 'dia' && rule.eventId) {
        // Evento antigo de dia inteiro: vira um evento só para o outro período.
        await handleDeleteCalendarEvent(rule.eventId);
        if (otherRule?.source === 'dia' && otherRule.eventId === rule.eventId) {
          await createMarker(other, otherRule.mode, otherRule.max);
        }
      } else if (rule?.source === 'periodo' && rule.eventId) {
        await handleDeleteCalendarEvent(rule.eventId);
      }
      if (choice.mode !== 'normal') {
        await createMarker(period, choice.mode, choice.max ?? null);
      }
    } catch (err) {
      setClaudeDayError(
        err instanceof Error
          ? `Não consegui mudar o dia na agenda: ${err.message}`
          : 'Não consegui mudar o dia na agenda. Tente de novo.'
      );
    } finally {
      setClaudeDayBusy(null);
    }
  };

  const calculatorProposalDates = useMemo(() => {
    const fallback = buildFallbackDates(
      input.city,
      config.cityFixedDays,
      input.dayOption1,
      input.dayOption2
    );
    return pickProposalDates(calculatorSmartSchedule, fallback, claudeOwnerDays.blocked);
  }, [
    calculatorSmartSchedule,
    claudeOwnerDays,
    input.city,
    input.dayOption1,
    input.dayOption2,
    config.cityFixedDays,
  ]);

  const calculatorCalendarAvailability = useMemo(() => {
    const durationHours =
      input.serviceType === 'deep_clean' || input.serviceType === 'move_in_out'
        ? 4
        : 3;
    return evaluateCalendarSlotAvailability(
      calendarIntegration,
      calculatorProposalDates,
      durationHours,
      new Date(),
      45,
      claudeSlotFilter
    );
  }, [calendarIntegration, calculatorProposalDates, input.serviceType, claudeSlotFilter]);

  const handleSaveConfig = (nextConfig: PricingConfig) => {
    const stampedConfig: PricingConfig = {
      ...nextConfig,
      updatedAt: new Date().toISOString(),
    };
    setConfig(stampedConfig);
    savePricingConfig(stampedConfig);
    void savePricingToFirestore(stampedConfig)
      .then(() => {
        setSyncError(null);
      })
      .catch((err) => {
        console.error('Erro ao salvar configurações no Firestore:', err);
        setSyncError(
          'Não foi possível sincronizar os ajustes na nuvem agora. Suas configurações locais foram preservadas.'
        );
      });
    setInput((prev) => ({
      ...prev,
      dayOption1:
        prev.dayOption1 === config.defaultDayOption1
          ? stampedConfig.defaultDayOption1
          : prev.dayOption1,
      dayOption2:
        prev.dayOption2 === config.defaultDayOption2
          ? stampedConfig.defaultDayOption2
          : prev.dayOption2,
    }));
    setSettingsDirty(false);
    setPendingSettingsDraft(null);
  };

  const handleDirtyChange = useCallback(
    (dirty: boolean, currentDraft: PricingConfig) => {
      setSettingsDirty(dirty);
      setPendingSettingsDraft(dirty ? currentDraft : null);
    },
    []
  );

  const runWithSettingsGuard = (action: () => void) => {
    if (activeTab === 'configuracoes' && settingsDirty) {
      setPendingNavAction(() => action);
      return;
    }
    action();
  };

  // A seção do plano fica no topo das Configurações; já na aba, só sobe a tela.
  const openPlans = () => {
    if (activeTab !== 'configuracoes') runWithSettingsGuard(() => setActiveTab('configuracoes'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExportBackup = () => {
    const payload = buildBackupPayload(config, history, helpers);
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dateStamp = getLocalDateString();
    const link = document.createElement('a');
    link.href = url;
    link.download = `backup-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    const nowIso = new Date().toISOString();
    saveLastBackupAt(nowIso);
    setLastBackupAt(nowIso);
    void updateSyncMetaLastBackup(nowIso).catch((err) => {
      console.error('Erro ao registrar data do backup no Firestore:', err);
    });
  };

  const handleImportBackup = (rawJson: string) => {
    const restored = parseAndValidateBackupPayload(rawJson);
    setConfig(restored.pricingConfig);
    savePricingConfig(restored.pricingConfig);
    setHistory(restored.history);
    saveQuoteHistory(restored.history);
    setHelpers(restored.helpers);
    savePotentialHelpers(restored.helpers);
    setSettingsDirty(false);
    setPendingSettingsDraft(null);

    const nowIso = new Date().toISOString();
    saveLastBackupAt(nowIso);
    setLastBackupAt(nowIso);

    void importBackupBundleToFirestore(
      restored.pricingConfig,
      restored.history,
      restored.helpers,
      nowIso
    ).catch((err) => {
      console.error('Erro ao sincronizar backup importado com Firestore:', err);
    });
  };

  const clearMissingField = (field: string) => {
    if (field === 'origin') {
      setSaveError(null);
    }
    setMissingFields((prev) => {
      if (!prev.has(field)) return prev;
      const next = new Set(prev);
      next.delete(field);
      return next;
    });
  };

  const resetQuoteAndOpenCalculator = () => {
    setInput({
      ...INITIAL_LEAD_STATE,
      dayOption1: config.defaultDayOption1 || 'Tuesday',
      dayOption2: config.defaultDayOption2 || 'Thursday',
    });
    setPhotos([]);
    setAnalysis(null);
    setAnalysisError(null);
    setCustomPrimaryPrice(null);
    setCustomRecurringPrice(null);
    setJustSaved(false);
    setLastSavedLeadId(null);
    setSaveError(null);
    setLeadPasteText('');
    setParseLeadError(null);
    setParseLeadSummary(null);
    setParseSourceBadge(null);
    setMissingFields(new Set());
    setMapsInsight(null);
    setOpenFacebookLeadId(null);
    setActiveTab('calculadora');
  };

  const handleNewQuote = () => {
    runWithSettingsGuard(resetQuoteAndOpenCalculator);
  };

  const applyParsedLeadPayload = (
    payload: Partial<ParsedLeadPayload>,
    sourceBadge: 'Lido em 0,1 s' | 'Lido com IA'
  ) => {
    const { input: nextInput, missing: nextMissing } = applyParsedPayloadToInput(input, payload, config);
    setInput((prev) => ({
      ...prev,
      clientName: nextInput.clientName,
      phone: nextInput.phone,
      email: nextInput.email,
      zipCode: nextInput.zipCode,
      city: nextInput.city,
      desiredDate: nextInput.desiredDate,
      bestContact: nextInput.bestContact,
      notes: nextInput.notes,
      selectedTierId: nextInput.selectedTierId,
      serviceType: nextInput.serviceType,
      frequency: nextInput.frequency,
      promoPercent: nextInput.promoPercent,
      promoName: nextInput.promoName,
    }));

    setCustomPrimaryPrice(null);
    setCustomRecurringPrice(null);
    setJustSaved(false);
    setMissingFields(nextMissing);
    setParseSourceBadge(sourceBadge);
    setParseLeadSummary(
      nextMissing.size > 0
        ? 'Campos preenchidos. Itens em amarelo ficaram vazios na mensagem — complete antes de enviar.'
        : 'Todos os campos principais foram preenchidos automaticamente.'
    );
  };

  const handleParseLead = async () => {
    if (!leadPasteText.trim()) return;
    setParseLeadError(null);
    setParseLeadSummary(null);
    setParseSourceBadge(null);

    // 1. Leitura local instantânea no navegador (sem chamar a IA)
    const localResult = parseLeadLocally(leadPasteText);
    if (localResult.matchedFieldsCount >= 3) {
      applyParsedLeadPayload(localResult.payload, 'Lido em 0,1 s');
      return;
    }

    // 2. Fallback para o Claude apenas para texto livre (< 3 campos locais)
    setIsParsingLead(true);
    try {
      const response = await apiFetch('/api/parse-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: leadPasteText }),
      });

      let payload: Partial<ParsedLeadPayload> & { error?: string } = {};
      try {
        payload = (await response.json()) as Partial<ParsedLeadPayload> & {
          error?: string;
        };
      } catch {
        payload = {};
      }

      if (!response.ok) {
        const isAuthFailure = response.status === 401 || response.status === 403;
        if (!isAuthFailure && response.status !== 400 && localResult.matchedFieldsCount > 0) {
          applyParsedLeadPayload(localResult.payload, 'Lido em 0,1 s');
          setParseLeadSummary(
            'IA indisponível no momento — campos detectados foram preenchidos pelo leitor local. Revise e complete os itens em amarelo.'
          );
          return;
        }
        if (response.status === 503 || response.status === 429) {
          throw new Error(
            payload.error ||
              'A IA está ocupada agora. Tente de novo em 1 minuto ou preencha os campos manualmente.'
          );
        }
        throw new Error(
          payload.error || 'Não foi possível interpretar a mensagem do lead.'
        );
      }

      applyParsedLeadPayload(payload, 'Lido com IA');
    } catch (err) {
      if (
        !(err instanceof Error && /autenticação|acesso negado|sessão expirada/i.test(err.message)) &&
        localResult.matchedFieldsCount > 0
      ) {
        applyParsedLeadPayload(localResult.payload, 'Lido em 0,1 s');
        setParseLeadSummary(
          'IA indisponível no momento — campos detectados foram preenchidos pelo leitor local. Revise e complete os itens em amarelo.'
        );
      } else {
        setParseLeadError(
          err instanceof Error
            ? err.message
            : 'Erro ao interpretar a mensagem do lead.'
        );
      }
    } finally {
      setIsParsingLead(false);
    }
  };

  // Lead do Facebook -> mesma leitura do "colar mensagem do lead", sem IA
  // (campos do formulário já vêm separados). O orçamento aparece no cartão
  // "Orçamento em 30 segundos"; a Dani envia com "Enviar pelo chat".
  const handleOpenFacebookLead = (lead: FacebookLead) => {
    const text = buildLeadTextForParser(lead);
    const { payload } = parseLeadLocally(text);
    setParseLeadError(null);
    applyParsedLeadPayload(payload, 'Lido em 0,1 s');
    setInput((prev) => ({
      ...prev,
      // Lead de teste não entra como origem de verdade (não conta nos números).
      origin: isTestLead(lead)
        ? ''
        : lead.origin === 'site'
          ? lead.originLabel === 'Thumbtack'
            ? 'Thumbtack'
            : lead.originLabel === 'Ligação'
              ? 'Ligação'
              : 'Site'
          : 'Facebook',
      adCode: lead.origin === 'site' ? '' : extractAdCode(lead.adName),
      streetAddress: buildStreetAddress(lead),
      leadCreatedAt: lead.createdAt,
    }));
    setLeadPasteText(text);
    setOpenFacebookLeadId(lead.id);
    facebookLeads.mark(lead.id, 'aberto');
    // A lista fica na aba Leads novos; o orçamento abre na Calculadora.
    setActiveTab('calculadora');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Formulário do anúncio que chegou pelo Messenger -> mesma leitura do lead do Facebook.
  const handleOpenMessengerFormLead = (formText: string, name: string, receivedAt: string) => {
    runWithSettingsGuard(() => {
      const { payload } = parseLeadLocally(formText);
      if (!payload.nome && name) payload.nome = name;
      setParseLeadError(null);
      applyParsedLeadPayload(payload, 'Lido em 0,1 s');
      setInput((prev) => ({ ...prev, origin: 'Facebook', adCode: '', leadCreatedAt: receivedAt }));
      setLeadPasteText(formText);
      setOpenFacebookLeadId(null);
      setActiveTab('calculadora');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  const handleAnalyzePhotos = async () => {
    if (photos.length === 0) return;
    setIsAnalyzing(true);
    setAnalysisError(null);
    try {
      const response = await apiFetch('/api/analyze-photos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          photos: photos.map((p) => ({
            mimeType: p.mimeType,
            data: p.dataUrl,
          })),
          serviceType: SERVICE_TYPE_LABELS[input.serviceType],
          houseLabel: calc.effectiveTier.label,
        }),
      });

      let payload: {
        error?: string;
        estado?: HouseCondition;
        justificativa?: string;
        alertas?: string[];
        confianca?: number;
      } = {};
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        payload = {};
      }

      if (!response.ok || !payload.estado) {
        if (response.status === 413) {
          throw new Error(
            'As fotos ficaram muito grandes juntas. Tente remover algumas ou enviar até 4 fotos por vez.'
          );
        }
        if (response.status === 503 || response.status === 429) {
          throw new Error(
            payload.error ||
              'A IA está ocupada agora. Tente de novo em 1 minuto ou preencha os campos manualmente.'
          );
        }
        throw new Error(
          payload.error || 'Não foi possível concluir a análise das fotos.'
        );
      }

      setAnalysis({
        estado: payload.estado,
        justificativa: payload.justificativa || '',
        alertas: payload.alertas || [],
        confianca: payload.confianca ?? 0,
        analyzedAt: new Date().toISOString(),
      });
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : '';
      const friendlyMessage =
        /failed to fetch|networkerror|load failed/i.test(rawMessage)
          ? 'Falha de conexão ao enviar as fotos para análise. Verifique a internet e tente novamente.'
          : rawMessage || 'Erro ao analisar as fotos.';
      setAnalysisError(friendlyMessage);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const saveLeadFromCalculator = (openConversationAfter: boolean) => {
    if (!input.origin) {
      setMissingFields((prev) => {
        const next = new Set(prev);
        next.add('origin');
        return next;
      });
      setSaveError(
        'Selecione a Origem do lead na Camada 1 antes de salvar no histórico.'
      );
      return;
    }

    setSaveError(null);
    const nowIso = new Date().toISOString();
    const today = getLocalDateString();
    const initialStage: NegotiationStage =
      input.serviceType === 'deep_clean' && photos.length === 0
        ? 'Aguardando fotos'
        : 'Orçamento enviado';

    const initialQuoteMsgs = buildQuoteMessages(
      senderNames,
      input,
      calc,
      finalPrimaryPrice,
      finalRecurringPrice,
      config.deepCleanRangeMarginPercent,
      config.servedCities,
      new Date(),
      config.cityFixedDays,
      calculatorCalendarAvailability
    );

    const initialInteraction: LeadInteractionEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: nowIso,
      clientMessageEn: leadPasteText.trim(),
      clientMessagePt: '',
      realIntentPt: 'Solicitação inicial de orçamento',
      objection: 'duvida_sem_objeccao',
      sentReplyEn: initialQuoteMsgs.english,
      sentReplyPt: initialQuoteMsgs.portuguese,
      step: 0,
      kind: 'initial_quote',
    };

    // Lead do formulário do Facebook: o ID da Meta vai dentro do id do registro
    // para depois avisar a Meta se fechou ou não (sem campo novo na nuvem).
    const metaLeadId =
      input.origin === 'Facebook' && isMetaLeadId(openFacebookLeadId) ? openFacebookLeadId : null;
    const newRecord: LeadQuoteRecord = {
      id: metaLeadId
        ? buildFacebookRecordId(metaLeadId)
        : `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: nowIso,
      clientName: input.clientName.trim() || 'Lead sem nome',
      phone: input.phone.trim(),
      email: input.email.trim(),
      streetAddress: (input.streetAddress || '').trim(),
      zipCode: input.zipCode.trim(),
      city: formatOfficialCityName(input.city),
      desiredDate: input.desiredDate.trim(),
      bestContact: input.bestContact.trim(),
      origin: input.origin,
      adCode: input.origin === 'Facebook' ? input.adCode.trim() : '',
      notes: input.notes.trim(),
      squareFeet: calc.parsedSqFt,
      houseLabel: calc.selectedTier.label,
      effectiveHouseLabel: calc.effectiveTier.label,
      serviceType: input.serviceType,
      frequency: input.serviceType === 'recorrente' ? input.frequency : null,
      visitaAvulsaOption:
        input.serviceType === 'visita_avulsa' ? input.visitaAvulsaOption : null,
      houseCondition:
        input.serviceType === 'visita_avulsa' ? null : input.houseCondition,
      petsOption:
        input.serviceType === 'visita_avulsa' ? null : input.petsOption,
      tablePricePrimary: calc.primaryTablePrice,
      promoPercent: calc.promoPercent > 0 ? calc.promoPercent : null,
      promoName: input.promoName.trim(),
      finalPricePrimary: finalPrimaryPrice,
      tablePriceRecurring: calc.recurringTablePrice,
      finalPriceRecurring: finalRecurringPrice,
      aiConfidence: analysis ? analysis.confianca : null,
      aiEstado: analysis ? analysis.estado : null,
      status: 'Enviado',
      lossReason: '',
      stage: initialStage,
      objection: null,
      concession: null,
      followUpStep: 2,
      nextFollowUpDate: addDaysToDateString(today, 1),
      firstOutboundAt: nowIso,
      firstInboundAt: null,
      lastOutboundAt: nowIso,
      lastInboundAt: null,
      consecutiveOutboundCount: 1,
      blockedUntilDate: null,
      hibernateUntilDate: null,
      priceAlreadySent: initialStage !== 'Aguardando fotos',
      lastGeneratedMessage: {
        english: initialQuoteMsgs.english,
        portuguese: initialQuoteMsgs.portuguese,
        generatedAt: nowIso,
        step: 0,
        objection: null,
      },
      interactionHistory: [initialInteraction],
      mapsInsight,
      dayOption1: input.dayOption1,
      dayOption2: input.dayOption2,
      updatedAt: nowIso,
    };

    const docId = normalizeDocId(newRecord.id);
    pendingLeadIdsRef.current.add(docId);
    setHistory((prev) => [newRecord, ...prev]);
    void syncMetaCrmForRecord(newRecord);
    void upsertLeadToFirestore(newRecord)
      .then(() => {
        pendingLeadIdsRef.current.delete(docId);
        setSyncError(null);
      })
      .catch((err) => {
        console.error('Erro ao salvar lead no Firestore:', err);
        setSyncError(
          'Não foi possível enviar o lead para a nuvem agora. Ele foi mantido localmente.'
        );
      });
    setLastSavedLeadId(newRecord.id);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 6000);

    if (openConversationAfter) {
      setSelectedNegotiationLeadId(newRecord.id);
      setActiveTab('negociacao');
    }
  };

  const handleSaveToHistory = () => saveLeadFromCalculator(false);
  const handleSaveAndOpenConversation = () => saveLeadFromCalculator(true);

  const handleUpdateStatus = (
    id: string,
    status: QuoteStatus,
    lossReason: string
  ) => {
    const target = history.find((rec) => rec.id === id);
    if (!target) return;

    let stage: NegotiationStage = target.stage;
    if (status === 'Fechou') stage = 'Agendado';
    else if (status === 'Perdeu') stage = 'Perdido';
    else if (
      target.stage === 'Agendado' ||
      target.stage === 'Cliente fixo' ||
      target.stage === 'Perdido'
    ) {
      stage = 'Orçamento enviado';
    }
    const updatedRecord: LeadQuoteRecord = {
      ...target,
      status,
      lossReason,
      stage,
      updatedAt: new Date().toISOString(),
    };

    const docId = normalizeDocId(updatedRecord.id);
    pendingLeadIdsRef.current.add(docId);
    setHistory((prev) =>
      prev.map((rec) => (rec.id === id ? updatedRecord : rec))
    );
    void syncMetaCrmForRecord(updatedRecord);
    void upsertLeadToFirestore(updatedRecord)
      .then(() => {
        pendingLeadIdsRef.current.delete(docId);
        setSyncError(null);
      })
      .catch((err) => {
        console.error('Erro ao atualizar status do lead no Firestore:', err);
        setSyncError(
          'Não foi possível sincronizar a atualização do lead na nuvem agora. Seus dados locais foram preservados.'
        );
      });
  };

  const handleUpdateNegotiationLead = (updated: LeadQuoteRecord) => {
    const stamped: LeadQuoteRecord = {
      ...updated,
      updatedAt: new Date().toISOString(),
    };
    const docId = normalizeDocId(stamped.id);
    pendingLeadIdsRef.current.add(docId);
    setHistory((prev) =>
      prev.map((rec) => (rec.id === stamped.id ? stamped : rec))
    );
    void syncMetaCrmForRecord(stamped);
    void upsertLeadToFirestore(stamped)
      .then(() => {
        pendingLeadIdsRef.current.delete(docId);
        setSyncError(null);
      })
      .catch((err) => {
        console.error('Erro ao atualizar negociação no Firestore:', err);
        setSyncError(
          'Não foi possível sincronizar a conversa na nuvem agora. Seus dados locais foram preservados.'
        );
      });
  };

  const handleCreateQuickLead = (newLead: LeadQuoteRecord) => {
    const stamped: LeadQuoteRecord = {
      ...newLead,
      updatedAt: newLead.updatedAt || new Date().toISOString(),
    };
    const docId = normalizeDocId(stamped.id);
    pendingLeadIdsRef.current.add(docId);
    setHistory((prev) => [stamped, ...prev]);
    void upsertLeadToFirestore(stamped)
      .then(() => {
        pendingLeadIdsRef.current.delete(docId);
        setSyncError(null);
      })
      .catch((err) => {
        console.error('Erro ao criar lead rápido no Firestore:', err);
        setSyncError(
          'Não foi possível enviar o lead para a nuvem agora. Ele foi mantido localmente.'
        );
      });
  };

  const handleDeleteRecord = (id: string) => {
    const docId = normalizeDocId(id);
    deletedLeadIdsRef.current.add(docId);
    pendingLeadIdsRef.current.delete(docId);
    setHistory((prev) => prev.filter((rec) => rec.id !== id));
    if (selectedNegotiationLeadId === id) {
      setSelectedNegotiationLeadId(null);
    }
    void deleteLeadFromFirestore(id)
      .then(() => {
        setSyncError(null);
      })
      .catch((err) => {
        console.error('Erro ao excluir lead no Firestore:', err);
        setSyncError(
          'Não foi possível confirmar a exclusão do lead na nuvem agora.'
        );
      });
  };

  const handleSavePotentialHelper = (lead: LeadQuoteRecord) => {
    const alreadyExists = helpers.some(
      (h) =>
        h.sourceLeadId === lead.id ||
        (lead.phone && h.phone && h.phone === lead.phone)
    );
    if (alreadyExists) return;

    const nowIso = new Date().toISOString();
    const newHelper: PotentialHelperRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: lead.clientName || 'Contato sem nome',
      phone: lead.phone || '',
      email: lead.email || '',
      city: lead.city || '',
      notes: lead.notes || '',
      savedAt: nowIso,
      updatedAt: nowIso,
      sourceLeadId: lead.id,
    };
    const docId = normalizeDocId(newHelper.id);
    pendingHelperIdsRef.current.add(docId);
    setHelpers((prev) => [newHelper, ...prev]);
    void upsertHelperToFirestore(newHelper)
      .then(() => {
        pendingHelperIdsRef.current.delete(docId);
        setSyncError(null);
      })
      .catch((err) => {
        console.error('Erro ao salvar ajudante no Firestore:', err);
        setSyncError(
          'Não foi possível sincronizar o contato na nuvem agora. Ele foi mantido localmente.'
        );
      });
  };

  const syncHelperToCloud = (helper: PotentialHelperRecord, failMessage: string) => {
    const docId = normalizeDocId(helper.id);
    pendingHelperIdsRef.current.add(docId);
    void upsertHelperToFirestore(helper)
      .then(() => {
        pendingHelperIdsRef.current.delete(docId);
        setSyncError(null);
      })
      .catch((err) => {
        console.error('Erro ao sincronizar ajudante no Firestore:', err);
        setSyncError(failMessage);
      });
  };

  const handleAddHelper = (helper: PotentialHelperRecord) => {
    const nowIso = new Date().toISOString();
    const newHelper: PotentialHelperRecord = {
      ...helper,
      savedAt: helper.savedAt || nowIso,
      updatedAt: nowIso,
    };
    setHelpers((prev) => [newHelper, ...prev]);
    syncHelperToCloud(
      newHelper,
      'Não foi possível sincronizar o contato na nuvem agora. Ele foi mantido localmente.'
    );
  };

  const handleUpdateHelper = (
    id: string,
    patch: Partial<PotentialHelperRecord>
  ) => {
    const target = helpers.find((h) => h.id === id);
    if (!target) return;
    const updatedHelper: PotentialHelperRecord = {
      ...target,
      ...patch,
      id: target.id,
      updatedAt: new Date().toISOString(),
    };
    setHelpers((prev) =>
      prev.map((h) => (h.id === id ? updatedHelper : h))
    );
    syncHelperToCloud(
      updatedHelper,
      'Não foi possível sincronizar o ajudante na nuvem agora. Seus dados locais foram preservados.'
    );
  };

  const handleOpenHelpers = () => {
    setNegotiationStartTab('ajudantes');
    setActiveTab('negociacao');
  };

  const handleDeleteHelper = (id: string) => {
    const docId = normalizeDocId(id);
    deletedHelperIdsRef.current.add(docId);
    pendingHelperIdsRef.current.delete(docId);
    setHelpers((prev) => prev.filter((h) => h.id !== id));
    void deleteHelperFromFirestore(id)
      .then(() => {
        setSyncError(null);
      })
      .catch((err) => {
        console.error('Erro ao excluir ajudante no Firestore:', err);
        setSyncError(
          'Não foi possível confirmar a exclusão do contato na nuvem agora.'
        );
      });
  };

  const [autoGenerateLeadId, setAutoGenerateLeadId] = useState<string | null>(null);
  const handleOpenFollowUp = (id: string) => {
    setAutoGenerateLeadId(id);
    setSelectedNegotiationLeadId(id);
    setActiveTab('negociacao');
  };

  const handleOpenNegotiation = (id: string) => {
    setSelectedNegotiationLeadId(id);
    setActiveTab('negociacao');
  };

  const [signingOut, setSigningOut] = useState(false);
  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      // Sair apaga os dados desta empresa no aparelho: a fila do financeiro tenta subir antes.
      const left = (
        await Promise.all([finance.flushNow(), helperPay.flushNow(), cashBook.flushNow()])
      ).reduce((sum, n) => sum + n, 0);
      if (
        left > 0 &&
        !window.confirm(
          `${left} ${left === 1 ? 'registro do Financeiro ainda não foi' : 'registros do Financeiro ainda não foram'} para a nuvem e ${left === 1 ? 'será apagado' : 'serão apagados'} deste aparelho. Sair mesmo assim?`
        )
      ) {
        return;
      }
      onSignOut();
    } finally {
      setSigningOut(false);
    }
  };

  const pageHeaderMeta: Record<ActiveTab, { title: string; subtitle: string }> = {
    calculadora: {
      title: 'Calculadora de Orçamento',
      subtitle: 'Monte a proposta com tabela oficial e copie pronta em inglês.',
    },
    leadsNovos: {
      title: 'Leads novos',
      subtitle: 'Leads do Facebook e do site esperando resposta. "Fazer orçamento" abre a Calculadora já preenchida.',
    },
    mandarHoje: {
      title: 'Mandar hoje',
      subtitle: 'Quem recebeu orçamento e não respondeu: a mensagem do dia já vem pronta.',
    },
    negociacao: {
      title: 'Negociação e Leads',
      subtitle: 'Follow-ups do dia, conversas e Copiloto comercial.',
    },
    agenda: {
      title: 'Google Agenda',
      subtitle: 'Horários sincronizados e agendamento direto de limpezas.',
    },
    conversas: {
      title: 'Conversas',
      subtitle: 'SMS e Messenger das clientes, resposta sugerida pelo Claude e envio só com o seu clique.',
    },
    financeiro: {
      title: 'Financeiro',
      subtitle: 'Casas do dia, baixa de casa limpa e quanto entrou no dia, na semana e no mês.',
    },
    painel: {
      title: 'Painel e Histórico',
      subtitle: 'Desempenho comercial, conversões e lista completa de leads.',
    },
    atendimento: {
      title: 'Atendimento automático',
      subtitle: 'Modo automático, recados para o Claude, horário, e-mail, Messenger, ligação da IA e respostas esperando você.',
    },
    configuracoes: {
      title: 'Configurações',
      subtitle: 'Tabela de preços, extras, cidades atendidas e backup.',
    },
  };

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    mobileLabel: string;
    icon: ComponentType<{ className?: string }>;
    badgeCount?: number;
    statusLabel?: string;
    /** Recurso do plano: sem ele, a aba mostra o cadeado no lugar do conteúdo. */
    requires?: Feature;
    onSelect: () => void;
  }> = [
    {
      id: 'calculadora',
      label: 'Calculadora',
      mobileLabel: 'Calcular',
      icon: Calculator,
      onSelect: () => runWithSettingsGuard(() => setActiveTab('calculadora')),
    },
    {
      id: 'leadsNovos',
      label: 'Leads novos',
      mobileLabel: 'Novos',
      icon: Inbox,
      requires: 'leadIntake',
      badgeCount: facebookLeads.pending.length,
      onSelect: () => runWithSettingsGuard(() => setActiveTab('leadsNovos')),
    },
    {
      id: 'mandarHoje',
      label: 'Mandar hoje',
      mobileLabel: 'Hoje',
      icon: Send,
      badgeCount: dueTodayCount,
      onSelect: () => runWithSettingsGuard(() => setActiveTab('mandarHoje')),
    },
    {
      id: 'negociacao',
      label: 'Negociação',
      mobileLabel: 'Leads',
      icon: MessageSquare,
      onSelect: () =>
        runWithSettingsGuard(() => {
          setSelectedNegotiationLeadId(null);
          setActiveTab('negociacao');
        }),
    },
    {
      id: 'agenda',
      label: 'Agenda',
      mobileLabel: 'Agenda',
      icon: Calendar,
      requires: 'calendar',
      statusLabel: calendarToken ? 'Ativa' : undefined,
      onSelect: () => runWithSettingsGuard(() => setActiveTab('agenda')),
    },
    {
      id: 'conversas',
      label: 'Conversas',
      mobileLabel: 'Conversas',
      icon: MessageSquareText,
      requires: 'sms',
      badgeCount: smsInbox.totalUnread + messengerInbox.totalUnread,
      onSelect: () => runWithSettingsGuard(() => setActiveTab('conversas')),
    },
    {
      id: 'financeiro',
      label: 'Financeiro',
      mobileLabel: 'Caixa',
      icon: Wallet,
      onSelect: () => runWithSettingsGuard(() => setActiveTab('financeiro')),
    },
    {
      id: 'painel',
      label: 'Painel e Histórico',
      mobileLabel: 'Painel',
      icon: BarChart3,
      onSelect: () => runWithSettingsGuard(() => setActiveTab('painel')),
    },
    {
      id: 'atendimento',
      label: 'Automático',
      mobileLabel: 'Auto',
      icon: Bot,
      requires: 'automations',
      badgeCount: autopilotSummary?.openCount,
      statusLabel: autopilotSummary?.paused ? 'Pausado' : undefined,
      onSelect: () => runWithSettingsGuard(() => setActiveTab('atendimento')),
    },
    {
      id: 'configuracoes',
      label: 'Configurações',
      mobileLabel: 'Ajustes',
      icon: Settings,
      onSelect: () => runWithSettingsGuard(() => setActiveTab('configuracoes')),
    },
  ];

  const userInitial = (authStatus.userEmail || businessName || '?').charAt(0).toUpperCase();
  const isLocked = (item: { requires?: Feature }) => Boolean(item.requires && !has(item.requires));
  const activeNavItem = navItems.find((n) => n.id === activeTab);
  const lockedFeature = activeNavItem && isLocked(activeNavItem) ? activeNavItem.requires : undefined;

  // Grupos do menu lateral (só organização visual).
  const navGroups: Array<{ label: string; ids: ActiveTab[] }> = [
    { label: 'Vendas', ids: ['calculadora', 'leadsNovos', 'mandarHoje', 'negociacao', 'conversas'] },
    { label: 'Operação', ids: ['agenda', 'financeiro', 'painel'] },
    { label: 'Sistema', ids: ['atendimento', 'configuracoes'] },
  ];
  const unreadTotal = smsInbox.totalUnread + messengerInbox.totalUnread;
  const todayRaw = new Date().toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const todayLabel = todayRaw.charAt(0).toUpperCase() + todayRaw.slice(1);
  // Barra de baixo do celular: as abas do dia a dia; o resto fica no Menu.
  const mobileBarIds: ActiveTab[] = ['calculadora', 'leadsNovos', 'mandarHoje', 'conversas'];
  const menuItems = navItems.filter((n) => !mobileBarIds.includes(n.id));
  const menuBadge = menuItems.reduce((sum, n) => sum + (n.badgeCount ?? 0), 0);

  // Conteúdo do menu lateral: o mesmo no computador e no Menu do celular.
  const renderSidebar = (onNavigate?: () => void) => (
    <>
      <div className="h-[72px] px-5 flex items-center border-b border-white/10">
        <button
          type="button"
          onClick={() => {
            runWithSettingsGuard(() => setActiveTab('calculadora'));
            onNavigate?.();
          }}
          className="flex items-center gap-2.5 text-left min-w-0"
        >
          <Sparkles className="w-5 h-5 text-slate-300 shrink-0" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block font-display font-bold text-[15px] tracking-tight text-white truncate whitespace-nowrap">
              {businessName}
            </span>
            <span className="block text-[11px] text-slate-400 font-medium tracking-wide">
              Painel de gestão
            </span>
          </span>
        </button>
      </div>

      <nav
        aria-label="Navegação principal"
        className="flex-1 px-3 py-5 overflow-y-auto space-y-6"
      >
        {navGroups.map((group) => (
          <div key={group.label}>
            <div className="px-3 mb-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.ids.map((id) => {
                const item = navItems.find((n) => n.id === id);
                if (!item) return null;
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                const locked = isLocked(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      item.onSelect();
                      onNavigate?.();
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    aria-label={locked ? `${item.label} (plano ${PLAN_LABELS.pro})` : undefined}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 h-10 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-white/[0.09] text-white'
                        : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`w-[18px] h-[18px] shrink-0 ${
                          isActive ? 'text-white' : 'text-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badgeCount !== undefined && item.badgeCount > 0 && (
                      <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#14889C] text-white text-[11px] font-mono tabular-nums font-semibold flex items-center justify-center shrink-0">
                        {item.badgeCount > 99 ? '99+' : item.badgeCount}
                      </span>
                    )}
                    {locked && (
                      <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                    )}
                    {item.statusLabel && (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 shrink-0">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            item.statusLabel === 'Pausado' ? 'bg-amber-400' : 'bg-emerald-400'
                          }`}
                        />
                        {item.statusLabel}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Rodapé do menu com conta conectada e ação real de sair */}
      <div className="px-3 py-3 border-t border-white/10">
        <div className="flex items-center justify-between gap-2.5 px-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-white/10 text-white font-display font-semibold text-sm flex items-center justify-center shrink-0">
              {userInitial}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-white truncate">
                {authStatus.userEmail || 'Equipe autorizada'}
              </div>
              <div className="flex items-center gap-1 text-[11px] text-slate-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Conta ativa
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            disabled={signingOut}
            title="Sair da conta"
            aria-label="Sair da conta"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </>
  );

  return (
    <OptionalMapsProvider mapsApiKey={mapsApiKey}>
      <div className="min-h-screen flex bg-[#F3F6F7] text-slate-900 overflow-x-clip">
        {/* Menu lateral da plataforma (computador) */}
        <aside className="hidden lg:flex lg:flex-col lg:w-[264px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-[#0C232B] text-slate-100 border-r border-black/20">
          {renderSidebar()}
        </aside>

        {/* Área principal da plataforma */}
        {/* Com o Menu do celular aberto, a página por trás não recebe foco nem toque. */}
        <div className="flex-1 min-w-0 flex flex-col" inert={mobileMenuOpen}>
          {/* Barra superior */}
          <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
            <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 h-[60px] sm:h-[72px] flex items-center justify-between gap-4">
              <div className="min-w-0 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    runWithSettingsGuard(() => setActiveTab('calculadora'))
                  }
                  className="lg:hidden -ml-2 w-9 h-9 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center shrink-0"
                  aria-label="Ir para Calculadora"
                >
                  <Sparkles className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                    <span>{businessName}</span>
                    <ChevronRight className="w-3 h-3" />
                    <span className="text-slate-500">
                      {navItems.find((n) => n.id === activeTab)?.label}
                    </span>
                  </div>
                  <h1 className="text-[15px] sm:text-lg font-bold tracking-tight text-slate-900 truncate leading-tight">
                    <span className="sm:hidden">
                      {navItems.find((n) => n.id === activeTab)?.label}
                    </span>
                    <span className="hidden sm:inline">
                      {pageHeaderMeta[activeTab].title}
                    </span>
                  </h1>
                </div>
              </div>

              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                <span className="hidden xl:inline-flex items-center gap-1.5 mr-2 text-xs font-medium text-slate-500">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  {todayLabel}
                </span>
                <button
                  type="button"
                  onClick={alternarTema}
                  title={tema === 'escuro' ? 'Mudar para tela clara' : 'Mudar para tela escura'}
                  aria-label={tema === 'escuro' ? 'Mudar para tela clara' : 'Mudar para tela escura'}
                  className="inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0"
                >
                  {tema === 'escuro' ? (
                    <Sun className="w-[18px] h-[18px]" />
                  ) : (
                    <Moon className="w-[18px] h-[18px]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    runWithSettingsGuard(() => setActiveTab('conversas'))
                  }
                  title="Conversas não lidas"
                  aria-label="Conversas não lidas"
                  className="relative inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0"
                >
                  <Bell className="w-[18px] h-[18px]" />
                  {unreadTotal > 0 && (
                    <span className="absolute top-0.5 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#0B6273] ring-2 ring-white text-white text-[10px] font-mono font-bold tabular-nums flex items-center justify-center leading-none">
                      {unreadTotal > 99 ? '99+' : unreadTotal}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleNewQuote}
                  className="ml-1 inline-flex items-center gap-1.5 h-9 sm:h-10 px-3 sm:px-4 rounded-lg bg-[#0B6273] text-white text-xs sm:text-sm font-semibold hover:bg-[#084E5C] transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span className="hidden min-[400px]:inline">Novo orçamento</span>
                  <span className="min-[400px]:hidden">Novo</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  disabled={signingOut}
                  title="Sair da conta"
                  aria-label="Sair da conta"
                  className="lg:hidden ml-1 inline-flex items-center justify-center w-9 h-9 rounded-full bg-slate-100 text-slate-700 font-display font-semibold text-sm shrink-0"
                >
                  {userInitial}
                </button>
              </div>
            </div>
          </header>

          {/* Faixa de título da página */}
          <div className="max-w-[1380px] w-full mx-auto px-3.5 sm:px-6 lg:px-8 pt-5 lg:pt-7">
            <p className="text-[13px] sm:text-sm text-slate-500">
              {pageHeaderMeta[activeTab].subtitle}
            </p>
          </div>

          <main className="flex-1 max-w-[1380px] w-full mx-auto px-3.5 sm:px-6 lg:px-8 pt-4 pb-28 lg:pt-5 lg:pb-10">
        {activeTab !== 'configuracoes' && <PlanBanner me={me} onSeePlans={openPlans} onRefreshMe={onRefreshMe} />}
        {syncError && (
          <div className="mb-5 p-3.5 rounded-2xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>{syncError}</span>
            </div>
            <button
              type="button"
              disabled={syncRetrying}
              onClick={() => {
                setSyncRetrying(true);
                setSyncRetryNonce((n) => n + 1);
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#0B6273] text-white text-xs font-semibold hover:bg-[#084E5C] disabled:opacity-60 shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncRetrying ? 'animate-spin' : ''}`}
              />
              <span>
                {syncRetrying
                  ? 'Sincronizando...'
                  : 'Tentar sincronizar novamente'}
              </span>
            </button>
          </div>
        )}
        {backupOverdue && activeTab !== 'configuracoes' && (
          <div className="mb-5 p-3.5 rounded-2xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong>Lembrete de backup:</strong>{' '}
                {lastBackupAt
                  ? 'seu último backup tem mais de 7 dias.'
                  : 'você ainda não exportou um backup dos seus dados.'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#0B6273] text-white text-xs font-semibold hover:bg-[#084E5C] shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar backup</span>
            </button>
          </div>
        )}
        {lockedFeature ? (
          <div className="calc-easy max-w-xl">
            <PlanLock feature={lockedFeature} onSeePlans={isOwner ? openPlans : undefined} />
          </div>
        ) : (<>
        {activeTab === 'calculadora' && (
          <ErrorBoundary
            scopeLabel="a Calculadora"
            onResetScope={() => setActiveTab('calculadora')}
          >
            <div
              id="maisDetalhes"
              className="calc-easy grid grid-cols-1 xl:grid-cols-12 gap-6 items-start"
            >
              {/* Coluna esquerda: o lead (mensagem, dados da casa, fotos) */}
              <div className="xl:col-span-7 min-w-0">
                <CalcCard>
                <section id="leadAvulsoCard" className="p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                        <UserRound className="w-[18px] h-[18px] text-slate-400 shrink-0" aria-hidden="true" />
                        {openFacebookLeadId
                          ? 'Lead aberto da lista'
                          : 'Lead avulso'}
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        {openFacebookLeadId
                          ? 'Lead do Facebook ou do site. Confira os dados abaixo.'
                          : 'Lead que chegou por outro caminho: anúncio do Facebook, grupo do Facebook, WhatsApp, SMS. Cole a mensagem, clique em Preencher, marque de onde veio e confira tudo aqui.'}
                      </p>
                    </div>
                    {openFacebookLeadId && (
                      <div className="flex flex-wrap items-center gap-2">
                      {(() => {
                        const openLead = facebookLeads.leads.find((l) => l.id === openFacebookLeadId);
                        if (!openLead) return null;
                        return (
                          <LeadRespondedButton
                            respondedAt={leadResponses.responded[openLead.id]}
                            saving={leadResponses.saving[openLead.id]}
                            late={leadResponses.noReply.includes(openLead.id)}
                            onRespond={() => void leadResponses.markResponded(openLead, isTestLead(openLead))}
                          />
                        );
                      })()}
                      <button
                        type="button"
                        onClick={handleNewQuote}
                        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <span>Novo lead avulso</span>
                      </button>
                      </div>
                    )}
                  </div>
                <LeadMessageParserBox
                  embedded
                  origin={input.origin}
                  onPickOrigin={(nextOrigin) => {
                    setInput((prev) => ({ ...prev, origin: nextOrigin, adCode: '' }));
                    clearMissingField('origin');
                    setJustSaved(false);
                  }}
                  text={leadPasteText}
                  isParsing={isParsingLead}
                  error={parseLeadError}
                  parsedSummary={parseLeadSummary}
                  parseSourceBadge={parseSourceBadge}
                  onChangeText={(value) => {
                    setLeadPasteText(value);
                    setParseLeadError(null);
                  }}
                  onParse={handleParseLead}
                  onClear={() => {
                    setLeadPasteText('');
                    setParseLeadError(null);
                    setParseLeadSummary(null);
                    setParseSourceBadge(null);
                  }}
                />

                <LeadInputLayer
                  embedded
                  input={input}
                  config={config}
                  calc={calc}
                  photos={photos}
                  missingFields={missingFields}
                  mapsApiKey={mapsApiKey}
                  mapsInsight={mapsInsight}
                  onMapsInsightChange={setMapsInsight}
                  onClearMissingField={clearMissingField}
                  onChange={(updater) => {
                    setInput(updater);
                    setJustSaved(false);
                  }}
                  onAddPhotos={(newPhotos) => {
                    setPhotos((prev) => [...prev, ...newPhotos].slice(0, 8));
                    setAnalysisError(null);
                  }}
                  onRemovePhoto={(id) => {
                    setPhotos((prev) => prev.filter((p) => p.id !== id));
                    setAnalysisError(null);
                  }}
                />

                <PhotoAnalysisLayer
                  embedded
                  photos={photos}
                  analysis={analysis}
                  isAnalyzing={isAnalyzing}
                  error={analysisError}
                  isVisitaAvulsa={input.serviceType === 'visita_avulsa'}
                  onAnalyze={handleAnalyzePhotos}
                  onApplyEstado={(estado) =>
                    setInput((prev) => ({ ...prev, houseCondition: estado }))
                  }
                />

                  {/* Atalho: começar a conversa por SMS com o número da empresa */}
                  <div className="border-t border-slate-100 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
                    <span className="flex items-start gap-2">
                      <MessageSquareText className="w-4 h-4 mt-px shrink-0 text-slate-400" aria-hidden="true" />
                      <span>
                        {quotePhoneE164
                          ? `SMS pelo número da empresa: telefone ${input.phone} pronto. Confira a mensagem e use "Enviar pelo chat (número da empresa)".`
                          : 'Para começar a conversa por SMS, preencha um telefone dos EUA válido (10 dígitos).'}
                      </span>
                    </span>
                    {quotePhoneE164 && (
                      <button
                        type="button"
                        onClick={() =>
                          document
                            .getElementById('orcamento-rapido')
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                        }
                        className="inline-flex items-center justify-center h-9 px-3.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        Ir para a mensagem
                      </button>
                    )}
                  </div>
                </section>
                </CalcCard>
              </div>

              {/* Coluna direita fixa no computador: preço + proposta. Se passar
                  da altura da tela, rola por dentro (os botões nunca somem). */}
              <div className="xl:col-span-5 xl:sticky xl:top-[84px] xl:max-h-[calc(100vh-96px)] xl:overflow-y-auto xl:overscroll-contain space-y-6 min-w-0">
                <CalcCard>
                <PricingEngineLayer
                  calc={calc}
                  serviceType={input.serviceType}
                  deepCleanRangeMarginPercent={config.deepCleanRangeMarginPercent}
                  promoPercent={input.promoPercent}
                  promoName={input.promoName}
                  onChangePromoPercent={(value) => {
                    setInput((prev) => ({ ...prev, promoPercent: value }));
                    setCustomPrimaryPrice(null);
                    setJustSaved(false);
                  }}
                  onChangePromoName={(value) => {
                    setInput((prev) => ({ ...prev, promoName: value }));
                    setJustSaved(false);
                  }}
                  finalPrimaryPrice={finalPrimaryPrice}
                  isPrimaryCustom={customPrimaryPrice !== null}
                  onChangeFinalPrimary={(val) => {
                    setCustomPrimaryPrice(val);
                    setJustSaved(false);
                  }}
                  onResetPrimaryToTable={() => setCustomPrimaryPrice(null)}
                  finalRecurringPrice={finalRecurringPrice}
                  isRecurringCustom={customRecurringPrice !== null}
                  onChangeFinalRecurring={(val) => {
                    setCustomRecurringPrice(val);
                    setJustSaved(false);
                  }}
                  onResetRecurringToTable={() => setCustomRecurringPrice(null)}
                />
                </CalcCard>

                <CalcCard>
                <MessageAndHistoryLayer
                  input={input}
                  calc={calc}
                  finalPrimaryPrice={finalPrimaryPrice}
                  finalRecurringPrice={finalRecurringPrice}
                  deepCleanRangeMarginPercent={config.deepCleanRangeMarginPercent}
                  servedCities={config.servedCities}
                  cityFixedDays={config.cityFixedDays}
                  calendarAvailability={calculatorCalendarAvailability}
                  onChangeDays={(day1, day2) =>
                    setInput((prev) => ({
                      ...prev,
                      dayOption1: day1,
                      dayOption2: day2,
                    }))
                  }
                  onSaveToHistory={handleSaveToHistory}
                  onSaveAndOpenConversation={handleSaveAndOpenConversation}
                  onOpenLastSavedConversation={
                    lastSavedLeadId
                      ? () => handleOpenNegotiation(lastSavedLeadId)
                      : undefined
                  }
                  justSaved={justSaved}
                  saveError={saveError}
                  teamWhatsAppNumbers={config.teamWhatsAppNumbers}
                  onSendViaChat={handleSendQuoteViaChat}
                  chatBlockedReason={chatBlockedReason}
                  chatLastSent={lastOutbound(quotePhoneThread)}
                  daysHelper={
                    // Deep clean não oferece datas: os dias perto da cliente não servem.
                    input.serviceType === 'deep_clean' ? null : (
                      <SmartScheduleSuggestions
                        embedded
                        leadCity={input.city}
                        leadZip={input.zipCode}
                        leadStreetAddress={input.streetAddress}
                        cityFixedDays={config.cityFixedDays}
                        defaultDay1={input.dayOption1 || config.defaultDayOption1}
                        defaultDay2={input.dayOption2 || config.defaultDayOption2}
                        calendarIntegration={calendarIntegration}
                        homeStartAddress={config.homeStartAddress}
                        proposalDateKeys={calculatorProposalDates.map((d) => d.dateKey)}
                        ownerBlockedKeys={claudeOwnerDays.blocked}
                        ownerAllowedKeys={claudeOwnerDays.allowed}
                        footerHint='Os dias marcados "Na mensagem" já vão na proposta para a cliente. Nada é marcado na agenda sozinho: quando a cliente confirmar, salve o lead e clique em "Agendar limpeza" na aba Leads.'
                      />
                    )
                  }
                />
                </CalcCard>
              </div>
            </div>
          </ErrorBoundary>
        )}

        {activeTab === 'leadsNovos' && (
          <ErrorBoundary
            scopeLabel="os Leads novos"
            onResetScope={() => setActiveTab('calculadora')}
          >
            <div className="calc-easy max-w-4xl">
              {/* Mesma condição em que o cartão aparece; fora dela ele não desenha nada. */}
              {facebookLeads.configured === true || facebookLeads.pending.some(isTestLead) ? (
                <CalcCard>
                  <FacebookLeadsCard
                    state={facebookLeads}
                    onOpenLead={handleOpenFacebookLead}
                    openLeadId={openFacebookLeadId}
                    responses={leadResponses}
                  />
                </CalcCard>
              ) : (
                <p className="flex items-start gap-2 text-sm text-slate-500">
                  <Inbox className="w-4 h-4 mt-0.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <span>
                    {facebookLeads.error ||
                      (facebookLeads.configured === null && has('leadIntake')
                        ? 'Carregando os leads...'
                        : 'Os leads do Facebook e do site ainda não estão conectados.')}
                  </span>
                </p>
              )}
            </div>
          </ErrorBoundary>
        )}

        {activeTab === 'mandarHoje' && (
          <ErrorBoundary
            scopeLabel="o Mandar hoje"
            onResetScope={() => setActiveTab('calculadora')}
          >
            <div className="calc-easy max-w-4xl">
              <CalcCard>
                <FollowUpsTodayCard
                  leads={history}
                  onOpenLead={handleOpenFollowUp}
                  onUpdateLead={handleUpdateNegotiationLead}
                  statuses={leadConversationStatuses}
                  onOpenConversation={handleOpenConversation}
                />
              </CalcCard>
            </div>
          </ErrorBoundary>
        )}

        {/* Atendimento automático: só aparece pelo item do menu. Continua montado
            (escondido) na Calculadora e nas abas que saíram dela (Leads novos e
            Mandar hoje), para manter a mesma rodada de 2 min de antes. */}
        {(activeTab === 'atendimento' ||
          activeTab === 'calculadora' ||
          activeTab === 'leadsNovos' ||
          activeTab === 'mandarHoje') && (
          <div className={activeTab === 'atendimento' ? '' : 'hidden'}>
            <ErrorBoundary
              scopeLabel="o Atendimento automático"
              onResetScope={() => setActiveTab('calculadora')}
            >
              <div className="calc-easy">
                <CalcCard>
                  {/* O cartão não tem margem própria: a moldura vai nesta div. */}
                  <div className="p-5 sm:p-6">
                    <AutopilotCard
                      enabled={hasAutomations}
                      readOnly={!isOwner}
                      onOpenSmsConversation={handleOpenAutopilotConversation}
                      onSummary={setAutopilotSummary}
                    />
                  </div>
                </CalcCard>
              </div>
            </ErrorBoundary>
          </div>
        )}
        {activeTab === 'atendimento' && (
          <ErrorBoundary
            scopeLabel="os Recados para o Claude"
            onResetScope={() => setActiveTab('calculadora')}
          >
            <div className="calc-easy mt-6">
              <CalcCard>
                <ClaudeOrdersPanel
                  calendarConnected={calendarIntegration.connected}
                  controls={claudeDayControls}
                  events={claudeEvents}
                  busyDateKey={claudeDayBusy}
                  error={claudeDayError}
                  onSetPeriod={(key, period, choice) =>
                    void handleSetClaudePeriod(key, period, choice)
                  }
                  recado={claudeRecado}
                  onSaveRecado={handleSaveClaudeRecado}
                />
              </CalcCard>
            </div>
          </ErrorBoundary>
        )}
        {activeTab === 'negociacao' && (
          <ErrorBoundary
            scopeLabel="o módulo de Negociação"
            onResetScope={() => setSelectedNegotiationLeadId(null)}
          >
            <NegotiationView
              leads={history}
              helpers={helpers}
              config={config}
              mapsApiKey={mapsApiKey}
              selectedLeadId={selectedNegotiationLeadId}
              onSelectLeadId={setSelectedNegotiationLeadId}
              onUpdateLead={handleUpdateNegotiationLead}
              onCreateQuickLead={handleCreateQuickLead}
              onDeleteLead={handleDeleteRecord}
              onSavePotentialHelper={handleSavePotentialHelper}
              onAddHelper={handleAddHelper}
              onUpdateHelper={handleUpdateHelper}
              onDeleteHelper={isOwner ? handleDeleteHelper : undefined}
              initialSubTab={negotiationStartTab}
              onGoToCalculator={() => setActiveTab('calculadora')}
              calendarIntegration={calendarIntegration}
              autoGenerateLeadId={autoGenerateLeadId}
              onAutoGenerateDone={() => setAutoGenerateLeadId(null)}
              conversationStatuses={leadConversationStatuses}
              onOpenConversation={handleOpenConversation}
            />
          </ErrorBoundary>
        )}

        {activeTab === 'agenda' && (
          <ErrorBoundary
            scopeLabel="a Agenda Google Calendar"
            onResetScope={() => setActiveTab('calculadora')}
          >
            <CalendarView
              connected={Boolean(calendarToken)}
              userEmail={calendarUserEmail}
              isLoggingIn={calendarLoggingIn}
              isLoading={calendarLoading}
              error={calendarError}
              calendars={calendars}
              selectedCalendarId={selectedCalendarId}
              events={calendarEvents}
              onSignIn={handleCalendarSignIn}
              onLogout={handleCalendarLogout}
              onSelectCalendar={handleSelectCalendar}
              onRefresh={handleRefreshCalendar}
              onCreateEvent={handleCreateCalendarEvent}
              onDeleteEvent={handleDeleteCalendarEvent}
              history={history}
              googleReviewLink={sanitizeReviewLink(config.googleReviewLink)}
              onOpenSettings={() => setActiveTab('configuracoes')}
              helpers={helpers}
              onOpenHelpers={handleOpenHelpers}
              readOnly={!isOwner}
            />
          </ErrorBoundary>
        )}

        {activeTab === 'conversas' && (
          <ErrorBoundary
            scopeLabel="as Conversas"
            onResetScope={() => setActiveTab('calculadora')}
          >
            <div className="mb-4 inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs" role="tablist">
              {([
                { id: 'sms', label: 'SMS', count: smsInbox.totalUnread },
                { id: 'messenger', label: 'Messenger', count: messengerInbox.totalUnread },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={conversasChannel === opt.id}
                  onClick={() => setConversasChannel(opt.id)}
                  className={`h-10 px-5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                    conversasChannel === opt.id ? 'bg-[#0C232B] text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                  {opt.count > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                      {opt.count}
                    </span>
                  )}
                </button>
              ))}
            </div>
            {conversasChannel === 'messenger' ? (
              <MessengerInboxView
                inbox={messengerInbox}
                config={config}
                focusPsid={messengerFocus}
                onOpenFormLead={handleOpenMessengerFormLead}
              />
            ) : (
            <SmsInboxView
              inbox={smsInbox}
              draft={smsChatDraft}
              onDraftConsumed={() => setSmsChatDraft(null)}
              focusPhone={smsFocus}
              leads={history}
              config={config}
              onUpdateLead={handleUpdateNegotiationLead}
              onOpenLead={(leadId) => {
                setSelectedNegotiationLeadId(leadId);
                setActiveTab('negociacao');
              }}
            />
            )}
          </ErrorBoundary>
        )}

        {activeTab === 'financeiro' && (
          <ErrorBoundary
            scopeLabel="o Financeiro"
            onResetScope={() => setActiveTab('calculadora')}
          >
            <FinanceView
              jobs={finance.jobs}
              onUpsertJob={finance.upsertJob}
              cloud={finance.cloud}
              calendarConnected={Boolean(calendarToken)}
              events={calendarEvents}
              history={history}
              userEmail={authStatus.userEmail}
              onOpenAgenda={() => setActiveTab('agenda')}
              helpers={helpers}
              helperPayments={helperPay.payments}
              onUpsertHelperPayment={helperPay.upsertPayment}
              cashEntries={cashBook.entries}
              onUpsertCashEntry={cashBook.upsertEntry}
            />
          </ErrorBoundary>
        )}

        {activeTab === 'painel' && (
          <ErrorBoundary
            scopeLabel="o Painel e Histórico"
            onResetScope={() => setActiveTab('calculadora')}
          >
            <DashboardAndHistoryView
              showMetaCrm={hasAutomations}
              readOnly={!isOwner}
              records={history}
              config={config}
              onUpdateStatus={handleUpdateStatus}
              onDeleteRecord={handleDeleteRecord}
              onOpenNegotiation={handleOpenNegotiation}
              onGoToCalculator={() => setActiveTab('calculadora')}
            />
          </ErrorBoundary>
        )}

        {activeTab === 'configuracoes' && (
          <ErrorBoundary
            scopeLabel="as Configurações"
            onResetScope={() => setActiveTab('calculadora')}
          >
            <div className="space-y-4 sm:space-y-6">
              <PlanSection me={me} notice={billingNotice} guard={runWithSettingsGuard} onRefreshMe={onRefreshMe} />
              <SettingsView
                config={config}
                lastBackupAt={lastBackupAt}
                backupOverdue={backupOverdue}
                onSaveConfig={handleSaveConfig}
                onExportBackup={handleExportBackup}
                onImportBackup={handleImportBackup}
                onDirtyChange={handleDirtyChange}
                readOnly={!isOwner}
              />
            </div>
          </ErrorBoundary>
        )}
        </>)}
      </main>
        </div>

        {/* Barra de navegação inferior (celular e tablet): as abas do dia a dia
            e o Menu com todas as outras (o mesmo menu lateral do computador). */}
        <nav
          aria-label="Navegação móvel"
          inert={mobileMenuOpen}
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200/90 pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
            {mobileBarIds.map((id) => {
              const item = navItems.find((n) => n.id === id);
              if (!item) return null;
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onSelect}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={isLocked(item) ? `${item.label} (plano ${PLAN_LABELS.pro})` : undefined}
                  className={`flex flex-col items-center justify-center gap-1 transition-colors ${
                    isActive
                      ? 'text-[#0B6273] font-semibold'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <span className="relative">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                    {isLocked(item) && (
                      <Lock className="absolute -top-1 -right-2 w-3 h-3" aria-hidden="true" />
                    )}
                    {item.badgeCount !== undefined && item.badgeCount > 0 && (
                      <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#0B6273] ring-2 ring-white text-white text-[10px] font-mono font-bold tabular-nums flex items-center justify-center leading-none">
                        {item.badgeCount > 99 ? '99+' : item.badgeCount}
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] leading-none truncate max-w-full px-0.5">
                    {item.mobileLabel}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={mobileMenuOpen}
              className={`flex flex-col items-center justify-center gap-1 transition-colors ${
                mobileBarIds.includes(activeTab)
                  ? 'text-slate-500 hover:text-slate-800'
                  : 'text-[#0B6273] font-semibold'
              }`}
            >
              <span className="relative">
                <Menu className="w-5 h-5" aria-hidden="true" />
                {menuBadge > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#0B6273] ring-2 ring-white text-white text-[10px] font-mono font-bold tabular-nums flex items-center justify-center leading-none">
                    {menuBadge > 99 ? '99+' : menuBadge}
                  </span>
                )}
              </span>
              <span className="text-[11px] leading-none">Menu</span>
            </button>
          </div>
        </nav>

        {/* Menu do celular: o mesmo menu lateral, por cima da página. */}
        {mobileMenuOpen && (
          <div
            className="lg:hidden fixed inset-0 z-50 flex"
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            onKeyDown={(e) => {
              if (e.key === 'Escape') setMobileMenuOpen(false);
            }}
          >
            <div
              className="absolute inset-0 bg-slate-900/50"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative flex flex-col w-[280px] max-w-[85vw] h-full bg-[#0C232B] text-slate-100 pb-[env(safe-area-inset-bottom)]">
              <button
                type="button"
                autoFocus
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fechar menu"
                className="absolute top-4 right-3 z-10 p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
              {renderSidebar(() => setMobileMenuOpen(false))}
            </aside>
          </div>
        )}

        {/* Cadeado depois de um 402 do servidor ou de tentar ligar a agenda fora do plano */}
        {planLockFeature && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPlanLockFeature(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setPlanLockFeature(null);
            }}
          >
            <div className="calc-easy w-full max-w-md">
              <PlanLock
                feature={planLockFeature}
                onClose={() => setPlanLockFeature(null)}
                onSeePlans={
                  isOwner
                    ? () => {
                        setPlanLockFeature(null);
                        openPlans();
                      }
                    : undefined
                }
              />
            </div>
          </div>
        )}

        {/* Modal de confirmação ao sair de Ajustes com alterações não salvas */}
        {pendingNavAction && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-lg">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Alterações não salvas em Ajustes
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  Você alterou configurações e ainda não salvou. O que deseja
                  fazer antes de sair?
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingNavAction(null)}
                className="h-10 px-3.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50"
              >
                Continuar editando
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = pendingNavAction;
                  setPendingNavAction(null);
                  setSettingsDirty(false);
                  setPendingSettingsDraft(null);
                  action();
                }}
                className="h-10 px-3.5 rounded-lg border border-red-200 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100"
              >
                Sair sem salvar
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = pendingNavAction;
                  if (pendingSettingsDraft) {
                    handleSaveConfig(pendingSettingsDraft);
                  }
                  setPendingNavAction(null);
                  action();
                }}
                className="h-10 px-4 rounded-lg bg-[#0B6273] text-white text-xs font-semibold hover:bg-[#084E5C]"
              >
                Salvar e sair
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </OptionalMapsProvider>
  );
}

type ShellState =
  | { phase: 'checking' }
  | { phase: 'signedOut' }
  | { phase: 'loading' }
  | { phase: 'error'; message: string }
  | { phase: 'onboarding'; email: string }
  | { phase: 'ready'; me: WorkspaceMe };

/** Casca do app: login, GET /api/me e, daí, o cadastro da empresa ou o app da empresa. */
export default function App() {
  const [shell, setShell] = useState<ShellState>({ phase: 'checking' });
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const uidRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    setOnUnauthorizedHandler(() => void signOutPrimarySession().catch(() => undefined));
    return () => setOnUnauthorizedHandler(null);
  }, []);

  useEffect(
    () =>
      subscribePrimaryAuth((user, verified) => {
        const uid = user && verified ? user.uid : null;
        if (uid === uidRef.current) return;
        const previous = uidRef.current;
        uidRef.current = uid;
        // A conta mudou (aqui ou em outra aba): desmonta a empresa anterior na hora.
        setActiveWorkspace(null);
        clearGoogleCalendarAccessToken();
        setUserEmail(user?.email ?? null);
        setShell(uid ? { phase: 'loading' } : { phase: 'signedOut' });
        // Recarrega para não sobrar na memória nada da empresa anterior (caches, pedidos em andamento).
        if (previous) window.location.reload();
      }),
    []
  );

  useEffect(() => {
    if (shell.phase !== 'loading') return;
    let cancelled = false;
    const uid = uidRef.current;
    void (async () => {
      try {
        const response = await apiFetch('/api/me');
        const body = (await response.json().catch(() => ({}))) as Partial<WorkspaceMe> & {
          needsOnboarding?: boolean;
          email?: string;
          error?: string;
        };
        if (cancelled || uid !== uidRef.current) return;
        if (!response.ok) {
          setShell({ phase: 'error', message: body.error || 'Não foi possível abrir a sua conta agora.' });
        } else if (body.needsOnboarding) {
          setShell({ phase: 'onboarding', email: body.email || '' });
        } else {
          const me = normalizeMe(body);
          setActiveWorkspace(me.workspace.id);
          setActiveSenderNames(me.workspace);
          setShell({ phase: 'ready', me });
        }
      } catch {
        if (!cancelled) {
          setShell({ phase: 'error', message: 'Não foi possível abrir a sua conta agora. Tente de novo.' });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [shell.phase]);

  // Relê o /api/me sem desmontar o app da empresa: o plano novo aparece na hora (volta da Stripe).
  const refreshMe = useCallback(async (): Promise<WorkspaceMe | null> => {
    try {
      const response = await apiFetch('/api/me');
      const body = await response.json();
      if (!response.ok || body.needsOnboarding) return null;
      const me = normalizeMe(body);
      setShell((prev) =>
        prev.phase === 'ready' && prev.me.workspace.id === me.workspace.id ? { phase: 'ready', me } : prev
      );
      return me;
    } catch {
      return null;
    }
  }, []);

  const signOut = (workspaceId?: string) => {
    setActiveWorkspace(null);
    if (workspaceId) clearWorkspaceStorage(workspaceId);
    setShell({ phase: 'checking' });
    // Saída concluída: o listener do login recarrega a página.
    void signOutPrimarySession().catch(() => window.location.reload());
  };

  if (shell.phase === 'signedOut') return <AuthGate />;

  if (shell.phase === 'onboarding') {
    return (
      <OnboardingView
        email={shell.email}
        onDone={(me) => {
          if (!me) return setShell({ phase: 'loading' });
          setActiveWorkspace(me.workspace.id);
          setActiveSenderNames(me.workspace);
          setShell({ phase: 'ready', me: normalizeMe(me) });
        }}
        onSignOut={() => signOut()}
      />
    );
  }

  if (shell.phase === 'ready') {
    const workspaceId = shell.me.workspace.id;
    return (
      <WorkspaceApp
        key={workspaceId}
        me={shell.me}
        userEmail={userEmail}
        onSignOut={() => signOut(workspaceId)}
        onRefreshMe={refreshMe}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl px-6 py-4 text-sm text-slate-600 space-y-3 max-w-md">
        {shell.phase === 'error' ? (
          <>
            <p role="alert">{shell.message}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShell({ phase: 'loading' })}
                className="h-10 px-4 rounded-lg bg-[#0B6273] text-white text-sm font-semibold hover:bg-[#084E5C]"
              >
                Tentar de novo
              </button>
              <button
                type="button"
                onClick={() => signOut()}
                className="h-10 px-4 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Sair
              </button>
            </div>
          </>
        ) : (
          'Carregando aplicativo...'
        )}
      </div>
    </div>
  );
}
