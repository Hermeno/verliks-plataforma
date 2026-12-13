import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { DEFAULT_PRICING_CONFIG } from '../data/defaultPricing';
import {
  LeadInteractionEntry,
  LeadQuoteRecord,
  MapsRouteInsight,
  PotentialHelperRecord,
  PricingConfig,
} from '../types/pricing';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  isVerifiedUser,
} from './firebaseClient';
import {
  normalizeQuoteRecord,
  sanitizeHelpersList,
  upgradePricingConfig,
} from './storage';
import { activeWorkspaceId } from './workspace';
import type { SenderNames } from '../../shared/brand';


export interface SyncMetaRecord {
  lastBackupAt: string | null;
  migrationCompletedAt: string | null;
  migratedByEmail: string | null;
  migratedLeadCount: number;
  migratedHelperCount: number;
  recordVersion: number;
}

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val : fallback;
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function clampNonEmpty(val: unknown, maxLen: number, fallback: string): string {
  const s = clampString(val, maxLen).trim();
  return s || clampString(fallback, maxLen);
}

function clampOptionalString(
  val: unknown,
  maxLen: number
): string | null {
  if (typeof val !== 'string' || !val) return null;
  return val.length > maxLen ? val.slice(0, maxLen) : val;
}

function nonNegNum(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0
    ? val
    : fallback;
}

function optNonNegNum(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0
    ? val
    : null;
}

export function normalizeDocId(rawId: string): string {
  const cleaned = rawId.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function getAuthenticatedUserEmail(): string {
  const user = auth.currentUser;
  if (!user || !isVerifiedUser(user) || !user.email) {
    throw new Error('Sessão autorizada do Firebase não encontrada.');
  }
  return user.email.trim().toLowerCase();
}

function extractIsoUpdatedAt(
  data: Record<string, unknown>,
  fallbackIso: string
): string {
  const ts = data.serverUpdatedAt;
  if (ts instanceof Timestamp) {
    return ts.toDate().toISOString();
  }
  if (
    ts &&
    typeof ts === 'object' &&
    'toDate' in ts &&
    typeof (ts as { toDate: () => Date }).toDate === 'function'
  ) {
    return (ts as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof data.updatedAt === 'string' && data.updatedAt) {
    return data.updatedAt;
  }
  return fallbackIso;
}

export function toFirestorePricingPayload(
  config: PricingConfig,
  userEmail: string,
  recordVersion: number,
  nowIso: string
) {
  const safe = upgradePricingConfig(config) ?? DEFAULT_PRICING_CONFIG;
  return {
    workspaceId: activeWorkspaceId(),
    schemaVersion: 4,
    recordVersion: Math.max(1, Math.floor(recordVersion)),
    updatedAt: clampNonEmpty(nowIso, 64, new Date().toISOString()),
    serverUpdatedAt: serverTimestamp(),
    updatedByEmail: clampString(userEmail.toLowerCase(), 160),
    tiers: stripUndefinedDeep(safe.tiers).slice(0, DEFAULT_PRICING_CONFIG.tiers.length),
    moveInOutPercent: nonNegNum(safe.moveInOutPercent, 0),
    conditionModeratePercent: nonNegNum(safe.conditionModeratePercent, 0),
    conditionHeavyPercent: nonNegNum(safe.conditionHeavyPercent, 0),
    petOnePrice: nonNegNum(safe.petOnePrice, 0),
    petTwoPlusPrice: nonNegNum(safe.petTwoPlusPrice, 0),
    deepCleanRangeMarginPercent: nonNegNum(safe.deepCleanRangeMarginPercent, 0),
    defaultDayOption1: clampNonEmpty(safe.defaultDayOption1, 40, 'Tuesday'),
    defaultDayOption2: clampNonEmpty(safe.defaultDayOption2, 40, 'Thursday'),
    cityFixedDays: stripUndefinedDeep(safe.cityFixedDays).slice(0, 100),
    serviceBaseLocation: clampNonEmpty(
      safe.serviceBaseLocation,
      200,
      DEFAULT_PRICING_CONFIG.serviceBaseLocation
    ),
    serviceMaxRadiusMiles: Math.max(1, nonNegNum(safe.serviceMaxRadiusMiles, 35)),
    servedCities: safe.servedCities
      .slice(0, 200)
      .map((c) => clampString(c, 100))
      .filter(Boolean),
    companyFacts: clampString(safe.companyFacts, 12000),
    extras: {
      forno: nonNegNum(safe.extras.forno, 0),
      geladeira: nonNegNum(safe.extras.geladeira, 0),
      janelaPorUnidade: nonNegNum(safe.extras.janelaPorUnidade, 0),
      armarios: nonNegNum(safe.extras.armarios, 0),
      roupaDeCama: nonNegNum(safe.extras.roupaDeCama, 0),
    },
    visitaAvulsa: {
      fogaoEForno: nonNegNum(safe.visitaAvulsa.fogaoEForno, 0),
      geladeira: nonNegNum(safe.visitaAvulsa.geladeira, 0),
      fornoEGeladeira: nonNegNum(safe.visitaAvulsa.fornoEGeladeira, 0),
      soJanelasMinimo: nonNegNum(safe.visitaAvulsa.soJanelasMinimo, 0),
    },
    negotiation: {
      competitiveDiscountPercent: nonNegNum(
        safe.negotiation.competitiveDiscountPercent,
        0
      ),
      minimumFloorPercent: nonNegNum(safe.negotiation.minimumFloorPercent, 0),
      twoHourPackagePrice: nonNegNum(safe.negotiation.twoHourPackagePrice, 0),
      defaultHibernateDate: clampString(
        safe.negotiation.defaultHibernateDate,
        40
      ),
      seasonalPromo: {
        active: Boolean(safe.negotiation.seasonalPromo.active),
        name: clampString(safe.negotiation.seasonalPromo.name, 120),
        percent: nonNegNum(safe.negotiation.seasonalPromo.percent, 0),
        expiresAt: clampString(safe.negotiation.seasonalPromo.expiresAt, 40),
      },
    },
  };
}

function sanitizeMapsInsightForFirestore(
  insight: MapsRouteInsight | null | undefined
): Record<string, unknown> | null {
  if (!insight) return null;
  return stripUndefinedDeep({
    baseAddressFormatted: clampString(insight.baseAddressFormatted, 300),
    baseLat: typeof insight.baseLat === 'number' ? insight.baseLat : null,
    baseLng: typeof insight.baseLng === 'number' ? insight.baseLng : null,
    leadAddressFormatted: clampString(insight.leadAddressFormatted, 300),
    leadLat: typeof insight.leadLat === 'number' ? insight.leadLat : null,
    leadLng: typeof insight.leadLng === 'number' ? insight.leadLng : null,
    distanceMiles:
      typeof insight.distanceMiles === 'number' ? insight.distanceMiles : null,
    durationMinutes:
      typeof insight.durationMinutes === 'number'
        ? insight.durationMinutes
        : null,
    encodedPolyline:
      typeof insight.encodedPolyline === 'string'
        ? insight.encodedPolyline.slice(0, 60000)
        : null,
    inServiceArea:
      typeof insight.inServiceArea === 'boolean' ? insight.inServiceArea : null,
    maxRadiusMiles: nonNegNum(insight.maxRadiusMiles, 35),
    mapsAvailable: Boolean(insight.mapsAvailable),
    mapsError: insight.mapsError ? clampString(insight.mapsError, 500) : null,
    groundingSummaryPt: clampString(insight.groundingSummaryPt, 4000),
    groundingSources: Array.isArray(insight.groundingSources)
      ? insight.groundingSources.slice(0, 20).map((s) => ({
          title: clampString(s.title, 200),
          uri: clampString(s.uri, 1000),
          reviewSnippets: Array.isArray(s.reviewSnippets)
            ? s.reviewSnippets.slice(0, 5).map((r) => clampString(r, 500))
            : [],
        }))
      : [],
    checkedAt: clampNonEmpty(insight.checkedAt, 64, new Date().toISOString()),
  });
}

function toFirestoreLeadPayload(
  lead: LeadQuoteRecord,
  userEmail: string,
  recordVersion: number,
  nowIso: string,
  preserveCreatedAt?: string
) {
  const normalized = normalizeQuoteRecord(lead) ?? lead;
  const docId = normalizeDocId(normalized.id);
  const interactions = Array.isArray(normalized.interactionHistory)
    ? normalized.interactionHistory
        .slice(-500)
        .map((entry) => stripUndefinedDeep(entry))
    : [];

  return {
    workspaceId: activeWorkspaceId(),
    schemaVersion: 4,
    recordVersion: Math.max(1, Math.floor(recordVersion)),
    updatedAt: clampNonEmpty(nowIso, 64, new Date().toISOString()),
    serverUpdatedAt: serverTimestamp(),
    updatedByEmail: clampString(userEmail.toLowerCase(), 160),
    id: docId,
    createdAt: clampNonEmpty(preserveCreatedAt || normalized.createdAt, 64, nowIso),
    clientName: clampNonEmpty(normalized.clientName, 200, 'Lead sem nome'),
    phone: clampString(normalized.phone, 80),
    email: clampString(normalized.email, 180),
    streetAddress: clampString(normalized.streetAddress, 250),
    zipCode: clampString(normalized.zipCode, 32),
    city: clampString(normalized.city, 120),
    desiredDate: clampString(normalized.desiredDate, 120),
    bestContact: clampString(normalized.bestContact, 120),
    origin: clampString(normalized.origin, 64),
    adCode: clampString(normalized.adCode, 120),
    notes: clampString(normalized.notes, 6000),
    squareFeet: optNonNegNum(normalized.squareFeet),
    houseLabel: clampNonEmpty(normalized.houseLabel, 120, '2 quartos, 2 banheiros'),
    effectiveHouseLabel: clampNonEmpty(
      normalized.effectiveHouseLabel,
      120,
      normalized.houseLabel || '2 quartos, 2 banheiros'
    ),
    serviceType: normalized.serviceType,
    frequency: normalized.frequency ?? null,
    visitaAvulsaOption: normalized.visitaAvulsaOption ?? null,
    houseCondition: normalized.houseCondition ?? null,
    petsOption: normalized.petsOption ?? null,
    tablePricePrimary: nonNegNum(normalized.tablePricePrimary, 0),
    promoPercent: optNonNegNum(normalized.promoPercent),
    promoName: clampString(normalized.promoName, 120),
    finalPricePrimary: nonNegNum(normalized.finalPricePrimary, 0),
    tablePriceRecurring: optNonNegNum(normalized.tablePriceRecurring),
    finalPriceRecurring: optNonNegNum(normalized.finalPriceRecurring),
    aiConfidence: optNonNegNum(normalized.aiConfidence),
    aiEstado: normalized.aiEstado ?? null,
    status: normalized.status,
    lossReason: clampString(normalized.lossReason, 500),
    stage: normalized.stage,
    objection: normalized.objection ?? null,
    concession: normalized.concession
      ? stripUndefinedDeep(normalized.concession)
      : null,
    followUpStep: normalized.followUpStep,
    nextFollowUpDate: clampOptionalString(normalized.nextFollowUpDate, 64),
    firstOutboundAt: clampOptionalString(normalized.firstOutboundAt, 64),
    firstInboundAt: clampOptionalString(normalized.firstInboundAt, 64),
    lastOutboundAt: clampOptionalString(normalized.lastOutboundAt, 64),
    lastInboundAt: clampOptionalString(normalized.lastInboundAt, 64),
    consecutiveOutboundCount: nonNegNum(normalized.consecutiveOutboundCount, 0),
    blockedUntilDate: clampOptionalString(normalized.blockedUntilDate, 64),
    hibernateUntilDate: clampOptionalString(normalized.hibernateUntilDate, 64),
    priceAlreadySent: Boolean(normalized.priceAlreadySent),
    lastGeneratedMessage: normalized.lastGeneratedMessage
      ? stripUndefinedDeep(normalized.lastGeneratedMessage)
      : null,
    interactionHistory: interactions,
    mapsInsight: sanitizeMapsInsightForFirestore(normalized.mapsInsight),
    dayOption1: clampString(normalized.dayOption1 || 'Tuesday', 40),
    dayOption2: clampString(normalized.dayOption2 || 'Thursday', 40),
  };
}

function toFirestoreHelperPayload(
  helper: PotentialHelperRecord,
  userEmail: string,
  recordVersion: number,
  nowIso: string,
  preserveSavedAt?: string
) {
  const docId = normalizeDocId(helper.id);
  return {
    workspaceId: activeWorkspaceId(),
    schemaVersion: 1,
    recordVersion: Math.max(1, Math.floor(recordVersion)),
    updatedAt: clampNonEmpty(nowIso, 64, new Date().toISOString()),
    serverUpdatedAt: serverTimestamp(),
    updatedByEmail: clampString(userEmail.toLowerCase(), 160),
    id: docId,
    name: clampNonEmpty(helper.name, 200, 'Contato sem nome'),
    phone: clampString(helper.phone, 80),
    email: clampString(helper.email, 180),
    city: clampString(helper.city, 120),
    notes: clampString(helper.notes, 4000),
    savedAt: clampNonEmpty(preserveSavedAt || helper.savedAt, 64, nowIso),
    sourceLeadId: helper.sourceLeadId
      ? normalizeDocId(helper.sourceLeadId)
      : null,
  };
}

export function mergeInteractionHistories(
  first: LeadInteractionEntry[] = [],
  second: LeadInteractionEntry[] = []
): LeadInteractionEntry[] {
  const byId = new Map<string, LeadInteractionEntry>();
  for (const item of first) {
    if (item?.id) byId.set(item.id, item);
  }
  for (const item of second) {
    if (item?.id && !byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(-500);
}

export function mergeLeadRecords(
  remote: LeadQuoteRecord,
  local: LeadQuoteRecord
): LeadQuoteRecord {
  const remoteVer = remote.recordVersion ?? 1;
  const localVer = local.recordVersion ?? 1;
  const remoteTs = Date.parse(remote.updatedAt || remote.createdAt || '') || 0;
  const localTs = Date.parse(local.updatedAt || local.createdAt || '') || 0;

  const preferRemote =
    remoteVer > localVer || (remoteVer === localVer && remoteTs >= localTs);
  const primary = preferRemote ? remote : local;
  const secondary = preferRemote ? local : remote;

  return {
    ...primary,
    id: remote.id,
    createdAt: remote.createdAt || local.createdAt,
    mapsInsight: primary.mapsInsight ?? secondary.mapsInsight ?? null,
    interactionHistory: mergeInteractionHistories(
      remote.interactionHistory || [],
      local.interactionHistory || []
    ),
    recordVersion: Math.max(remoteVer, localVer),
  };
}

export function mergePricingTiersWithDefaults(
  remoteRaw: unknown,
  fallbackConfig: PricingConfig = DEFAULT_PRICING_CONFIG
): PricingConfig | null {
  const direct = upgradePricingConfig(remoteRaw);
  if (direct) return direct;

  if (!remoteRaw || typeof remoteRaw !== 'object' || Array.isArray(remoteRaw)) {
    return null;
  }
  const obj = remoteRaw as Record<string, unknown>;
  if (!Array.isArray(obj.tiers) || obj.tiers.length === 0) {
    return null;
  }

  const remoteTierById = new Map<string, Record<string, unknown>>();
  for (const item of obj.tiers) {
    if (
      item &&
      typeof item === 'object' &&
      !Array.isArray(item) &&
      typeof (item as Record<string, unknown>).id === 'string'
    ) {
      remoteTierById.set(
        (item as Record<string, unknown>).id as string,
        item as Record<string, unknown>
      );
    }
  }

  const fallbackTiers =
    fallbackConfig.tiers.length === DEFAULT_PRICING_CONFIG.tiers.length
      ? fallbackConfig.tiers
      : DEFAULT_PRICING_CONFIG.tiers;

  const mergedTiers = fallbackTiers.map(
    (fallbackTier) => remoteTierById.get(fallbackTier.id) ?? fallbackTier
  );

  return upgradePricingConfig({
    ...obj,
    tiers: mergedTiers,
  });
}

export interface ReconcileOptions {
  fromCache?: boolean;
  explicitlyDeletedIds?: ReadonlySet<string>;
  pendingLocalIds?: ReadonlySet<string>;
}

export function reconcileRemoteLeadsWithLocal(
  remoteLeads: LeadQuoteRecord[],
  localLeads: LeadQuoteRecord[],
  options: ReconcileOptions = {}
): { leads: LeadQuoteRecord[]; preservedLocalOnly: boolean } {
  const deleted = options.explicitlyDeletedIds;
  const pending = options.pendingLocalIds;

  // Nunca sobrescrever dados locais com snapshot vazio (cache offline ou Firestore vazio)
  if (remoteLeads.length === 0 && localLeads.length > 0) {
    const remainingLocal = deleted
      ? localLeads.filter((l) => !deleted.has(normalizeDocId(l.id)))
      : [...localLeads];
    if (remainingLocal.length > 0 || options.fromCache) {
      return {
        leads: remainingLocal.sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt)
        ),
        preservedLocalOnly: !options.fromCache,
      };
    }
  }

  const localByDocId = new Map<string, LeadQuoteRecord>();
  for (const local of localLeads) {
    localByDocId.set(normalizeDocId(local.id), local);
  }

  const mergedByDocId = new Map<string, LeadQuoteRecord>();
  for (const remote of remoteLeads) {
    const docId = normalizeDocId(remote.id);
    if (deleted?.has(docId)) continue;
    const localMatch = localByDocId.get(docId);
    mergedByDocId.set(
      docId,
      localMatch ? mergeLeadRecords(remote, localMatch) : remote
    );
  }

  if (pending) {
    for (const local of localLeads) {
      const docId = normalizeDocId(local.id);
      if (pending.has(docId) && !mergedByDocId.has(docId) && !deleted?.has(docId)) {
        mergedByDocId.set(docId, local);
      }
    }
  }

  const leads = Array.from(mergedByDocId.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  return { leads, preservedLocalOnly: false };
}

export function reconcileRemoteHelpersWithLocal(
  remoteHelpers: PotentialHelperRecord[],
  localHelpers: PotentialHelperRecord[],
  options: ReconcileOptions = {}
): { helpers: PotentialHelperRecord[]; preservedLocalOnly: boolean } {
  const deleted = options.explicitlyDeletedIds;
  const pending = options.pendingLocalIds;

  if (remoteHelpers.length === 0 && localHelpers.length > 0) {
    const remainingLocal = deleted
      ? localHelpers.filter((h) => !deleted.has(normalizeDocId(h.id)))
      : [...localHelpers];
    if (remainingLocal.length > 0 || options.fromCache) {
      return {
        helpers: remainingLocal.sort((a, b) =>
          b.savedAt.localeCompare(a.savedAt)
        ),
        preservedLocalOnly: !options.fromCache,
      };
    }
  }

  const localByDocId = new Map<string, PotentialHelperRecord>();
  for (const local of localHelpers) {
    localByDocId.set(normalizeDocId(local.id), local);
  }

  const mergedByDocId = new Map<string, PotentialHelperRecord>();
  for (const remote of remoteHelpers) {
    const docId = normalizeDocId(remote.id);
    if (deleted?.has(docId)) continue;
    const localMatch = localByDocId.get(docId);
    if (!localMatch) {
      mergedByDocId.set(docId, remote);
      continue;
    }
    const remoteVer = remote.recordVersion ?? 1;
    const localVer = localMatch.recordVersion ?? 1;
    const remoteTs = Date.parse(remote.updatedAt || remote.savedAt || '') || 0;
    const localTs = Date.parse(localMatch.updatedAt || localMatch.savedAt || '') || 0;
    const preferRemote =
      remoteVer > localVer || (remoteVer === localVer && remoteTs >= localTs);
    mergedByDocId.set(docId, {
      ...(preferRemote ? remote : localMatch),
      id: remote.id,
      savedAt: remote.savedAt || localMatch.savedAt,
      recordVersion: Math.max(remoteVer, localVer),
    });
  }

  if (pending) {
    for (const local of localHelpers) {
      const docId = normalizeDocId(local.id);
      if (pending.has(docId) && !mergedByDocId.has(docId) && !deleted?.has(docId)) {
        mergedByDocId.set(docId, local);
      }
    }
  }

  const helpers = Array.from(mergedByDocId.values()).sort((a, b) =>
    b.savedAt.localeCompare(a.savedAt)
  );
  return { helpers, preservedLocalOnly: false };
}

export async function savePricingToFirestore(
  config: PricingConfig
): Promise<void> {
  const userEmail = getAuthenticatedUserEmail();
  const path = `workspaces/${activeWorkspaceId()}/settings/pricing`;
  const ref = doc(db, 'workspaces', activeWorkspaceId(), 'settings', 'pricing');

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const existingVersion = snap.exists()
        ? Number(snap.data()?.recordVersion || 1)
        : 0;
      const nextVersion = existingVersion + 1;
      const nowIso = new Date().toISOString();
      const payload = toFirestorePricingPayload(
        config,
        userEmail,
        nextVersion,
        nowIso
      );
      tx.set(ref, payload);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertLeadToFirestore(
  lead: LeadQuoteRecord,
  options?: { mergeConversationsWithExisting?: boolean }
): Promise<void> {
  const userEmail = getAuthenticatedUserEmail();
  const docId = normalizeDocId(lead.id);
  const path = `workspaces/${activeWorkspaceId()}/leads/${docId}`;
  const ref = doc(db, 'workspaces', activeWorkspaceId(), 'leads', docId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const nowIso = new Date().toISOString();

      if (!snap.exists()) {
        const payload = toFirestoreLeadPayload(
          { ...lead, id: docId },
          userEmail,
          1,
          nowIso
        );
        tx.set(ref, payload);
        return;
      }

      const rawExisting = snap.data() as Record<string, unknown>;
      const rawExistingCreatedAt =
        typeof rawExisting.createdAt === 'string' && rawExisting.createdAt
          ? rawExisting.createdAt
          : undefined;
      const existingLead = normalizeQuoteRecord({
        ...rawExisting,
        updatedAt: extractIsoUpdatedAt(rawExisting, nowIso),
      });
      const existingVersion = Number(rawExisting.recordVersion || 1);

      const mergedLead: LeadQuoteRecord =
        existingLead && options?.mergeConversationsWithExisting !== false
          ? {
              ...lead,
              id: docId,
              createdAt: rawExistingCreatedAt || existingLead.createdAt || lead.createdAt,
              interactionHistory: mergeInteractionHistories(
                existingLead.interactionHistory || [],
                lead.interactionHistory || []
              ),
              mapsInsight: lead.mapsInsight ?? existingLead.mapsInsight ?? null,
            }
          : {
              ...lead,
              id: docId,
              createdAt: rawExistingCreatedAt || existingLead?.createdAt || lead.createdAt,
            };

      const payload = toFirestoreLeadPayload(
        mergedLead,
        userEmail,
        existingVersion + 1,
        nowIso,
        rawExistingCreatedAt
      );
      tx.set(ref, payload);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteLeadFromFirestore(leadId: string): Promise<void> {
  const docId = normalizeDocId(leadId);
  const path = `workspaces/${activeWorkspaceId()}/leads/${docId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', activeWorkspaceId(), 'leads', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertHelperToFirestore(
  helper: PotentialHelperRecord
): Promise<void> {
  const userEmail = getAuthenticatedUserEmail();
  const docId = normalizeDocId(helper.id);
  const path = `workspaces/${activeWorkspaceId()}/helpers/${docId}`;
  const ref = doc(db, 'workspaces', activeWorkspaceId(), 'helpers', docId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const nowIso = new Date().toISOString();
      if (!snap.exists()) {
        tx.set(
          ref,
          toFirestoreHelperPayload({ ...helper, id: docId }, userEmail, 1, nowIso)
        );
        return;
      }
      const rawExisting = snap.data() as Record<string, unknown>;
      const existingVersion = Number(rawExisting.recordVersion || 1);
      const rawExistingSavedAt =
        typeof rawExisting.savedAt === 'string' && rawExisting.savedAt
          ? rawExisting.savedAt
          : undefined;
      const savedAt = rawExistingSavedAt || helper.savedAt;
      tx.set(
        ref,
        toFirestoreHelperPayload(
          { ...helper, id: docId, savedAt },
          userEmail,
          existingVersion + 1,
          nowIso,
          rawExistingSavedAt
        )
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteHelperFromFirestore(
  helperId: string
): Promise<void> {
  const docId = normalizeDocId(helperId);
  const path = `workspaces/${activeWorkspaceId()}/helpers/${docId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', activeWorkspaceId(), 'helpers', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateSyncMetaLastBackup(isoDate: string): Promise<void> {
  const userEmail = getAuthenticatedUserEmail();
  const path = `workspaces/${activeWorkspaceId()}/meta/sync`;
  const ref = doc(db, 'workspaces', activeWorkspaceId(), 'meta', 'sync');

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const nowIso = new Date().toISOString();
      const existing = snap.exists() ? snap.data() : {};
      const nextVersion = snap.exists()
        ? Number(existing.recordVersion || 1) + 1
        : 1;
      tx.set(ref, {
        workspaceId: activeWorkspaceId(),
        schemaVersion: 1,
        recordVersion: nextVersion,
        lastBackupAt: clampOptionalString(isoDate, 64),
        migrationCompletedAt: clampOptionalString(
          existing.migrationCompletedAt,
          64
        ),
        migratedByEmail: clampOptionalString(existing.migratedByEmail, 160),
        migratedLeadCount: Number(existing.migratedLeadCount || 0),
        migratedHelperCount: Number(existing.migratedHelperCount || 0),
        updatedAt: nowIso,
        serverUpdatedAt: serverTimestamp(),
        updatedByEmail: userEmail.toLowerCase(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function importBackupBundleToFirestore(
  pricingConfig: PricingConfig,
  leads: LeadQuoteRecord[],
  helpers: PotentialHelperRecord[],
  backupTimestampIso: string
): Promise<void> {
  await savePricingToFirestore(pricingConfig);

  for (const lead of leads) {
    await upsertLeadToFirestore(lead, { mergeConversationsWithExisting: true });
  }

  for (const helper of helpers) {
    await upsertHelperToFirestore(helper);
  }

  await updateSyncMetaLastBackup(backupTimestampIso);
}

export interface SnapshotMetaInfo {
  fromCache: boolean;
}

export interface WorkspaceSubscriptionHandlers {
  onPricing: (config: PricingConfig) => void;
  onLeads: (leads: LeadQuoteRecord[], meta: SnapshotMetaInfo) => void;
  onHelpers: (helpers: PotentialHelperRecord[], meta: SnapshotMetaInfo) => void;
  onSyncMeta: (meta: SyncMetaRecord) => void;
  onError: (err: Error) => void;
}

export function subscribeWorkspaceData(
  handlers: WorkspaceSubscriptionHandlers
): () => void {
  const settingsPath = `workspaces/${activeWorkspaceId()}/settings/pricing`;
  const leadsPath = `workspaces/${activeWorkspaceId()}/leads`;
  const helpersPath = `workspaces/${activeWorkspaceId()}/helpers`;
  const metaPath = `workspaces/${activeWorkspaceId()}/meta/sync`;

  const unsubPricing = onSnapshot(
    doc(db, 'workspaces', activeWorkspaceId(), 'settings', 'pricing'),
    (snap) => {
      if (!snap.exists()) return;
      const raw = snap.data() as Record<string, unknown>;
      const upgraded = upgradePricingConfig({
        ...raw,
        updatedAt: extractIsoUpdatedAt(raw, new Date().toISOString()),
      });
      if (upgraded) {
        handlers.onPricing(upgraded);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, settingsPath);
      } catch (wrapped) {
        handlers.onError(wrapped as Error);
      }
    }
  );

  const leadsQuery = query(
    collection(db, 'workspaces', activeWorkspaceId(), 'leads'),
    where('workspaceId', '==', activeWorkspaceId())
  );
  const helpersQuery = query(
    collection(db, 'workspaces', activeWorkspaceId(), 'helpers'),
    where('workspaceId', '==', activeWorkspaceId())
  );

  const unsubLeads = onSnapshot(
    leadsQuery,
    (snap) => {
      const records: LeadQuoteRecord[] = [];
      for (const docSnap of snap.docs) {
        const raw = docSnap.data() as Record<string, unknown>;
        const normalized = normalizeQuoteRecord({
          ...raw,
          updatedAt: extractIsoUpdatedAt(raw, new Date().toISOString()),
        });
        if (normalized) records.push(normalized);
      }
      records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      handlers.onLeads(records, { fromCache: snap.metadata.fromCache });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, leadsPath);
      } catch (wrapped) {
        handlers.onError(wrapped as Error);
      }
    }
  );

  const unsubHelpers = onSnapshot(
    helpersQuery,
    (snap) => {
      const rawList = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        return {
          ...raw,
          updatedAt: extractIsoUpdatedAt(raw, new Date().toISOString()),
        };
      });
      const sanitized = sanitizeHelpersList(rawList);
      sanitized.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
      handlers.onHelpers(sanitized, { fromCache: snap.metadata.fromCache });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, helpersPath);
      } catch (wrapped) {
        handlers.onError(wrapped as Error);
      }
    }
  );

  const unsubMeta = onSnapshot(
    doc(db, 'workspaces', activeWorkspaceId(), 'meta', 'sync'),
    (snap) => {
      if (!snap.exists()) return;
      const raw = snap.data() as Record<string, unknown>;
      handlers.onSyncMeta({
        lastBackupAt:
          typeof raw.lastBackupAt === 'string' ? raw.lastBackupAt : null,
        migrationCompletedAt:
          typeof raw.migrationCompletedAt === 'string'
            ? raw.migrationCompletedAt
            : null,
        migratedByEmail:
          typeof raw.migratedByEmail === 'string' ? raw.migratedByEmail : null,
        migratedLeadCount: Number(raw.migratedLeadCount || 0),
        migratedHelperCount: Number(raw.migratedHelperCount || 0),
        recordVersion: Number(raw.recordVersion || 1),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, metaPath);
      } catch (wrapped) {
        handlers.onError(wrapped as Error);
      }
    }
  );

  return () => {
    unsubPricing();
    unsubLeads();
    unsubHelpers();
    unsubMeta();
  };
}

/** Nome da empresa e quem assina, ao vivo (settings/profile): barra lateral, cabeçalho e textos das clientes. */
export function subscribeSenderNames(onNames: (names: SenderNames) => void): () => void {
  return onSnapshot(
    doc(db, 'workspaces', activeWorkspaceId(), 'settings', 'profile'),
    (snap) => {
      const businessName = snap.get('businessName');
      const senderName = snap.get('senderName');
      if (typeof businessName === 'string' && businessName.trim() && typeof senderName === 'string' && senderName.trim()) {
        onNames({ senderName: senderName.trim(), businessName: businessName.trim() });
      }
    },
    (error) => console.warn('Não foi possível ler o nome da empresa:', error)
  );
}
