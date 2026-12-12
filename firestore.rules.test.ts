// Regras do Firestore: matriz empresa A (dany_clean_pro) × empresa B (id aleatório).
// npx -y firebase-tools emulators:exec --only firestore --project demo-plataforma "npx tsx firestore.rules.test.ts"
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import type { RulesTestContext, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';

type Db = ReturnType<RulesTestContext['firestore']>;
type Data = Record<string, unknown>;
type Role = 'owner' | 'staff';
type Op = 'get' | 'list' | 'create' | 'update' | 'delete';
type Actor = { uid: string; email: string; db: Db };
type Build = (ws: string, id: string, email: string, v: number, o?: Data) => Data;
type Spec = { name: string; col: string; fixedId?: string; data: Build; allow: Record<Op, Role[]> };

const A = 'dany_clean_pro';
const B = randomUUID().replace(/-/g, '').slice(0, 20); // formato de id automático
const T = '2026-12-10T15:00:00.000Z';
const OPS: Op[] = ['get', 'list', 'create', 'update', 'delete'];

const lead: Build = (ws, id, email, v, o = {}) => ({
  workspaceId: ws, schemaVersion: 4, recordVersion: v, updatedAt: T, serverUpdatedAt: serverTimestamp(),
  updatedByEmail: email, id, createdAt: T, clientName: 'Sarah Miller', phone: '2035550199',
  email: 'sarah@example.com', streetAddress: '123 Main St', zipCode: '06901', city: 'Stamford',
  desiredDate: 'Next Tuesday', bestContact: 'WhatsApp', origin: 'Facebook', adCode: 'FB-01', notes: `v${v}`,
  squareFeet: 1200, houseLabel: '2 quartos, 2 banheiros', effectiveHouseLabel: '2 quartos, 2 banheiros',
  serviceType: 'recorrente', frequency: 'quinzenal', visitaAvulsaOption: null, houseCondition: 'padrao',
  petsOption: 'um', tablePricePrimary: 190, promoPercent: null, promoName: '', finalPricePrimary: 190,
  tablePriceRecurring: 130, finalPriceRecurring: 130, aiConfidence: null, aiEstado: null, status: 'Enviado',
  lossReason: '', stage: 'Orçamento enviado', objection: null, concession: null, followUpStep: 2,
  nextFollowUpDate: '2026-11-28', firstOutboundAt: T, firstInboundAt: null, lastOutboundAt: T,
  lastInboundAt: null, consecutiveOutboundCount: 1, blockedUntilDate: null, hibernateUntilDate: null,
  priceAlreadySent: true, lastGeneratedMessage: null, interactionHistory: [], mapsInsight: null,
  dayOption1: 'Tuesday', dayOption2: 'Thursday', ...o,
});

const helper: Build = (ws, id, email, v, o = {}) => ({
  workspaceId: ws, schemaVersion: 1, recordVersion: v, updatedAt: T, serverUpdatedAt: serverTimestamp(),
  updatedByEmail: email, id, name: 'TESTE Helper', phone: '2035550100', email: 'helper@example.com',
  city: 'Stamford', notes: `v${v}`, savedAt: T, sourceLeadId: null, ...o,
});

const job: Build = (ws, id, email, v, o = {}) => ({
  workspaceId: ws, schemaVersion: 1, updatedByEmail: email, serverUpdatedAt: serverTimestamp(), id,
  dateKey: '2026-12-10', clientName: 'TESTE Cliente', city: 'Stamford', amount: 190, status: 'limpa',
  source: 'agenda', calendarEventId: 'evt123', leadId: null, timeLabel: '09:00', doneAt: T, doneByEmail: email,
  notes: `v${v}`, isTest: true, createdAt: T, updatedAt: T, ...o,
});

const cash: Build = (ws, id, email, v, o = {}) => ({
  workspaceId: ws, schemaVersion: 1, updatedByEmail: email, serverUpdatedAt: serverTimestamp(), id,
  kind: 'saida', dateKey: '2026-12-10', description: 'TESTE produtos', category: 'produtos', amount: 45.5,
  paymentMethod: 'cartao', notes: `v${v}`, status: 'ativo', isTest: true, createdByEmail: email,
  createdAt: T, updatedAt: T, ...o,
});

const helperPayment: Build = (ws, id, email, v, o = {}) => ({
  workspaceId: ws, schemaVersion: 1, updatedByEmail: email, serverUpdatedAt: serverTimestamp(), id,
  helperId: null, helperName: 'TESTE Helper', workDateKey: '2026-12-10', houses: ['TESTE Ana'],
  jobIds: ['fj_1'], amount: 120, tipAmount: 10, paymentMethod: 'zelle', paidDateKey: '2026-12-10',
  notes: `v${v}`, receiptNumber: 'R-20261210-01', status: 'pago', isTest: true, createdByEmail: email,
  createdAt: T, updatedAt: T, ...o,
});

const meta: Build = (ws, _id, email, v, o = {}) => ({
  workspaceId: ws, schemaVersion: 1, recordVersion: v, lastBackupAt: null, migrationCompletedAt: null,
  migratedByEmail: null, migratedLeadCount: 0, migratedHelperCount: 0, updatedAt: T,
  serverUpdatedAt: serverTimestamp(), updatedByEmail: email, ...o,
});

// As regras só conferem que são 8 faixas em forma de mapa.
const TIERS = Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, semanal: 100 + i * 10 }));
const pricing: Build = (ws, _id, email, v, o = {}) => ({
  workspaceId: ws, schemaVersion: 4, recordVersion: v, updatedAt: T, serverUpdatedAt: serverTimestamp(),
  updatedByEmail: email, tiers: TIERS, moveInOutPercent: 10, conditionModeratePercent: 10,
  conditionHeavyPercent: 25, petOnePrice: 10, petTwoPlusPrice: 20, deepCleanRangeMarginPercent: 20,
  defaultDayOption1: 'Tuesday', defaultDayOption2: 'Thursday',
  cityFixedDays: [{ city: 'Stamford', weekday: 'Thursday' }], serviceBaseLocation: 'Stamford, CT 06901',
  serviceMaxRadiusMiles: 35, servedCities: ['Stamford', 'Norwalk'], companyFacts: 'TESTE',
  extras: { forno: 35, geladeira: 35, janelaPorUnidade: 15, armarios: 40, roupaDeCama: 10 },
  visitaAvulsa: { fogaoEForno: 90, geladeira: 90, fornoEGeladeira: 125, soJanelasMinimo: 90 },
  negotiation: {
    competitiveDiscountPercent: 10, minimumFloorPercent: 20, twoHourPackagePrice: 140,
    defaultHibernateDate: '2027-03-20',
    seasonalPromo: { active: false, name: 'Spring Refresh', percent: 15, expiresAt: '' },
  },
  ...o,
});

const profile: Build = (ws, _id, _email, v, o = {}) => ({
  workspaceId: ws, businessName: `Limpeza Teste ${v}`, senderName: 'Ana', state: 'CT',
  timezone: 'America/New_York', zip: '06901', updatedAt: serverTimestamp(), ...o,
});

const MEMBERS: Role[] = ['owner', 'staff'];
const OWNER: Role[] = ['owner'];
const NOBODY: Role[] = [];
const MEMBERS_WRITE = { get: MEMBERS, list: MEMBERS, create: MEMBERS, update: MEMBERS, delete: NOBODY };
const SPECS: Spec[] = [
  { name: 'leads', col: 'leads', data: lead, allow: { ...MEMBERS_WRITE, delete: OWNER } },
  { name: 'helpers', col: 'helpers', data: helper, allow: { ...MEMBERS_WRITE, delete: OWNER } },
  { name: 'financeJobs', col: 'financeJobs', data: job, allow: MEMBERS_WRITE },
  { name: 'cashEntries', col: 'cashEntries', data: cash, allow: MEMBERS_WRITE },
  { name: 'helperPayments', col: 'helperPayments', data: helperPayment, allow: MEMBERS_WRITE },
  { name: 'meta/sync', col: 'meta', fixedId: 'sync', data: meta, allow: MEMBERS_WRITE },
  {
    name: 'settings/pricing', col: 'settings', fixedId: 'pricing', data: pricing,
    allow: { get: MEMBERS, list: NOBODY, create: OWNER, update: OWNER, delete: NOBODY },
  },
  {
    name: 'settings/profile', col: 'settings', fixedId: 'profile', data: profile,
    allow: { get: MEMBERS, list: NOBODY, create: NOBODY, update: OWNER, delete: NOBODY },
  },
];
const spec = (name: string) => SPECS.find((s) => s.name === name)!;

const MEMBERSHIPS = [
  { key: 'ownerA', uid: 'owner-a', ws: A, role: 'owner' as Role },
  { key: 'staffA', uid: 'staff-a', ws: A, role: 'staff' as Role },
  { key: 'ownerB', uid: 'owner-b', ws: B, role: 'owner' as Role },
  { key: 'staffB', uid: 'staff-b', ws: B, role: 'staff' as Role },
];

let env: RulesTestEnvironment;
const actors: Record<string, Actor> = {};

// Grava como o servidor (Admin SDK): ignora as regras.
async function admin<R>(fn: (db: Db) => Promise<R>): Promise<R> {
  let out!: R;
  await env.withSecurityRulesDisabled(async (ctx) => {
    out = await fn(ctx.firestore());
  });
  return out;
}

// Garante que o documento existe (gravado pelo servidor) e devolve a próxima recordVersion.
function prepare(s: Spec, ws: string, id: string): Promise<number> {
  return admin(async (db) => {
    const ref = doc(db, 'workspaces', ws, s.col, id);
    const snap = await getDoc(ref);
    if (!snap.exists()) await setDoc(ref, s.data(ws, id, 'servidor@example.com', 1));
    return Number(snap.data()?.recordVersion ?? 1) + 1;
  });
}

let seq = 0;
// Uma operação do ator sobre a coleção, sempre contra um documento real (exceto create).
async function run(op: Op, s: Spec, actor: Actor, ws: string): Promise<unknown> {
  const ref = (id: string) => doc(actor.db, 'workspaces', ws, s.col, id);
  if (op === 'list') {
    return getDocs(query(collection(actor.db, 'workspaces', ws, s.col), where('workspaceId', '==', ws)));
  }
  if (op === 'create') {
    const id = s.fixedId ?? `novo_${++seq}`;
    if (s.fixedId) await admin((db) => deleteDoc(doc(db, 'workspaces', ws, s.col, id)));
    return setDoc(ref(id), s.data(ws, id, actor.email, 1));
  }
  const id = s.fixedId ?? (op === 'delete' ? `apagar_${++seq}` : 'base');
  const v = await prepare(s, ws, id);
  if (op === 'get') return getDoc(ref(id));
  if (op === 'update') return setDoc(ref(id), s.data(ws, id, actor.email, v));
  return deleteDoc(ref(id));
}

const rootData = (ws: string, ownerUid: string) => ({
  workspaceId: ws, ownerUid, plan: 'inicial', planStatus: 'trialing',
  trialEndsAt: Timestamp.fromMillis(Date.now() + 14 * 86_400_000), automationsEnabled: false,
  createdAt: serverTimestamp(),
});

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-plataforma',
    firestore: { rules: readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8') },
  });
  await env.clearFirestore();
  const actor = (uid: string, verified = true): Actor => {
    const email = `${uid}@example.com`;
    return { uid, email, db: env.authenticatedContext(uid, { email, email_verified: verified }).firestore() };
  };
  for (const m of MEMBERSHIPS) actors[m.key] = actor(m.uid);
  actors.outsider = actor('outsider');
  actors.unverifiedOwnerA = actor('owner-a', false); // a própria owner de A, com e-mail não confirmado
  actors.anon = { uid: '', email: 'anon@example.com', db: env.unauthenticatedContext().firestore() };

  await admin(async (db) => {
    await setDoc(doc(db, 'workspaces', A), rootData(A, 'owner-a'));
    await setDoc(doc(db, 'workspaces', B), rootData(B, 'owner-b'));
    for (const m of MEMBERSHIPS) {
      const email = `${m.uid}@example.com`;
      await setDoc(doc(db, 'workspaces', m.ws, 'members', m.uid), {
        uid: m.uid, email, role: m.role, createdAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'users', m.uid), { uid: m.uid, email, workspaceId: m.ws, createdAt: serverTimestamp() });
    }
    await setDoc(doc(db, 'workspaces', A, 'private', 'integrations'), { segredo: 'x' });
    await setDoc(doc(db, 'invites', 'convidada@example.com'), { workspaceId: A, role: 'staff' });
  });
});

after(() => env.cleanup());

for (const m of MEMBERSHIPS) {
  describe(`${m.key} (${m.role}) na própria empresa`, () => {
    for (const s of SPECS) {
      for (const op of OPS) {
        const ok = s.allow[op].includes(m.role);
        test(`${s.name}: ${op} ${ok ? 'permitido' : 'negado'}`, () => {
          const pr = run(op, s, actors[m.key], m.ws);
          return ok ? assertSucceeds(pr) : assertFails(pr);
        });
      }
    }
  });
}

const DENIED: Array<[string, string]> = [
  ['ownerA', B],
  ['staffA', B],
  ['ownerB', A],
  ['staffB', A],
  ['outsider', A], // conta verificada sem associação
  ['unverifiedOwnerA', A],
  ['anon', A],
];
for (const [key, ws] of DENIED) {
  describe(`${key} em ${ws === A ? 'A' : 'B'}: tudo negado`, () => {
    for (const s of SPECS) {
      for (const op of OPS) test(`${s.name}: ${op}`, () => assertFails(run(op, s, actors[key], ws)));
    }
  });
}

describe('workspaceId do documento diferente do caminho: negado', () => {
  for (const s of SPECS) {
    test(s.name, async () => {
      const id = s.fixedId ?? `troca_${++seq}`;
      const v = s.fixedId ? await prepare(s, A, id) : 1;
      const a = actors.ownerA;
      await assertFails(setDoc(doc(a.db, 'workspaces', A, s.col, id), s.data(B, id, a.email, v)));
    });
  }
});

describe('raiz workspaces/{id}', () => {
  test('owner e staff leem a raiz da própria empresa', async () => {
    await assertSucceeds(getDoc(doc(actors.ownerA.db, 'workspaces', A)));
    await assertSucceeds(getDoc(doc(actors.staffA.db, 'workspaces', A)));
    await assertSucceeds(getDoc(doc(actors.staffB.db, 'workspaces', B)));
  });
  test('membro de uma empresa não lê a raiz da outra', async () => {
    await assertFails(getDoc(doc(actors.ownerA.db, 'workspaces', B)));
    await assertFails(getDoc(doc(actors.ownerB.db, 'workspaces', A)));
  });
  test('sem associação, sem e-mail confirmado ou sem login: não lê', async () => {
    for (const key of ['outsider', 'unverifiedOwnerA', 'anon']) {
      await assertFails(getDoc(doc(actors[key].db, 'workspaces', A)));
    }
  });
  for (const key of ['ownerA', 'staffA', 'outsider']) {
    test(`${key}: não lista, não cria, não altera e não apaga`, async () => {
      const db = actors[key].db;
      await assertFails(getDocs(collection(db, 'workspaces')));
      await assertFails(setDoc(doc(db, 'workspaces', `nova_${++seq}`), rootData('x', actors[key].uid)));
      await assertFails(setDoc(doc(db, 'workspaces', A), { ...rootData(A, 'owner-a'), plan: 'pro', planStatus: 'active' }));
      await assertFails(deleteDoc(doc(db, 'workspaces', A)));
    });
  }
});

describe('members, users, invites e private: só o servidor', () => {
  for (const key of ['ownerA', 'staffA', 'outsider']) {
    const paths = (a: Actor) => [
      `workspaces/${A}/members/${a.uid}`, // promover-se a owner
      `workspaces/${A}/members/intrusa`, // pôr outra pessoa na empresa
      `workspaces/${B}/members/${a.uid}`, // entrar na empresa B
      `users/${a.uid}`, // trocar de empresa
      `invites/${a.email}`,
      'invites/convidada@example.com',
      `workspaces/${A}/private/integrations`,
      'test/connection', // sonda antiga, removida
    ];
    test(`${key}: get, set e delete negados`, async () => {
      const a = actors[key];
      for (const p of paths(a)) {
        await assertFails(getDoc(doc(a.db, p)));
        await assertFails(setDoc(doc(a.db, p), { uid: a.uid, email: a.email, role: 'owner', workspaceId: B }));
        await assertFails(deleteDoc(doc(a.db, p)));
      }
    });
    test(`${key}: list negado`, async () => {
      const db = actors[key].db;
      await assertFails(getDocs(collection(db, 'workspaces', A, 'members')));
      await assertFails(getDocs(collection(db, 'workspaces', A, 'private')));
      await assertFails(getDocs(collection(db, 'users')));
      await assertFails(getDocs(collection(db, 'invites')));
    });
  }
});

describe('validadores de dados (mantidos)', () => {
  const o = () => actors.ownerA;
  const at = (col: string, id: string) => doc(o().db, 'workspaces', A, col, id);
  const write = (b: Build, col: string, id: string, x: Data = {}, dataId = id) =>
    setDoc(at(col, id), b(A, dataId, o().email, 1, x));
  const update = async (name: string, x: Data) => {
    const s = spec(name);
    const id = s.fixedId ?? 'base';
    const v = await prepare(s, A, id);
    return setDoc(at(s.col, id), s.data(A, id, o().email, v, x));
  };
  const paid = {
    paymentStatus: 'pago', paidAmount: 190, tipAmount: 20, paymentMethod: 'zelle',
    paidDateKey: '2026-12-10', paidAt: T,
  };

  const denied: Array<[string, () => Promise<unknown>]> = [
    ['lead sem clientName', () => {
      const { clientName: _omit, ...d } = lead(A, 'l_sem_nome', o().email, 1);
      return setDoc(at('leads', 'l_sem_nome'), d);
    }],
    ['lead com etapa inválida', () => write(lead, 'leads', 'l_etapa', { stage: 'Novo; drop' })],
    ['lead com campo extra', () => write(lead, 'leads', 'l_extra', { isAdmin: true })],
    ['lead com id inválido', () => write(lead, 'leads', 'bad id')],
    ['lead com serverUpdatedAt forjado', () => write(lead, 'leads', 'l_ts', { serverUpdatedAt: new Date() })],
    ['lead com status inválido', () => write(lead, 'leads', 'l_status', { status: 'Hacked' })],
    ['lead com notas acima de 6000', () => write(lead, 'leads', 'l_notas', { notes: 'x'.repeat(6001) })],
    ['lead com updatedByEmail de outra pessoa', () =>
      setDoc(at('leads', 'l_email'), lead(A, 'l_email', actors.staffA.email, 1))],
    ['lead com recordVersion repetida', async () => {
      const v = await prepare(spec('leads'), A, 'base');
      return setDoc(at('leads', 'base'), lead(A, 'base', o().email, v - 1));
    }],
    ['lead com createdAt alterado', () => update('leads', { createdAt: '2020-01-01T00:00:00.000Z' })],
    ['pricing com 7 faixas', () => update('settings/pricing', { tiers: TIERS.slice(0, 7) })],
    ['financeJob com valor negativo', () => write(job, 'financeJobs', 'fj_val', { amount: -5 })],
    ['financeJob com status inválido', () => write(job, 'financeJobs', 'fj_val', { status: 'pago' })],
    ['financeJob com campo extra', () => write(job, 'financeJobs', 'fj_val', { extra: 'x' })],
    ['financeJob com id diferente do documento', () => write(job, 'financeJobs', 'fj_outro', {}, 'fj_val')],
    ['financeJob com gorjeta negativa', () => write(job, 'financeJobs', 'fj_val', { ...paid, tipAmount: -1 })],
    ['financeJob com forma de pagamento inválida', () =>
      write(job, 'financeJobs', 'fj_val', { ...paid, paymentMethod: 'bitcoin' })],
    ['financeJob com paymentStatus inválido', () =>
      write(job, 'financeJobs', 'fj_val', { ...paid, paymentStatus: 'talvez' })],
    ['financeJob com paidDateKey inválido', () => write(job, 'financeJobs', 'fj_val', { ...paid, paidDateKey: 'ontem' })],
    ['financeJob com updatedByEmail de outra pessoa', () =>
      setDoc(at('financeJobs', 'fj_val'), job(A, 'fj_val', actors.staffA.email, 1))],
    ['helperPayment com valor negativo', () => write(helperPayment, 'helperPayments', 'hp_val', { amount: -1 })],
    ['helperPayment com forma de pagamento inválida', () =>
      write(helperPayment, 'helperPayments', 'hp_val', { paymentMethod: 'pix' })],
    ['helperPayment sem nome', () => write(helperPayment, 'helperPayments', 'hp_val', { helperName: '' })],
    ['helperPayment com campo extra', () => write(helperPayment, 'helperPayments', 'hp_val', { extra: 1 })],
    ['helperPayment com id diferente do documento', () =>
      write(helperPayment, 'helperPayments', 'hp_outro', {}, 'hp_val')],
    ['helperPayment com updatedByEmail de outra pessoa', () =>
      setDoc(at('helperPayments', 'hp_val'), helperPayment(A, 'hp_val', actors.staffA.email, 1))],
    ['cashEntry com valor negativo', () => write(cash, 'cashEntries', 'cx_val', { amount: -1 })],
    ['cashEntry com tipo inválido', () => write(cash, 'cashEntries', 'cx_val', { kind: 'emprestimo' })],
    ['cashEntry com categoria inválida', () => write(cash, 'cashEntries', 'cx_val', { category: 'cassino' })],
    ['cashEntry com forma de pagamento inválida', () => write(cash, 'cashEntries', 'cx_val', { paymentMethod: 'pix' })],
    ['cashEntry sem descrição', () => write(cash, 'cashEntries', 'cx_val', { description: '' })],
    ['cashEntry com campo extra', () => write(cash, 'cashEntries', 'cx_val', { extra: 1 })],
    ['cashEntry com id diferente do documento', () => write(cash, 'cashEntries', 'cx_outro', {}, 'cx_val')],
    ['cashEntry com updatedByEmail de outra pessoa', () =>
      setDoc(at('cashEntries', 'cx_val'), cash(A, 'cx_val', actors.staffA.email, 1))],
    ['profile com campo extra', () => update('settings/profile', { plan: 'pro' })],
    ['profile sem senderName', async () => {
      const { senderName: _omit, ...d } = profile(A, 'profile', o().email, 1);
      await prepare(spec('settings/profile'), A, 'profile');
      return setDoc(at('settings', 'profile'), d);
    }],
    ['profile com businessName de 1 letra', () => update('settings/profile', { businessName: 'A' })],
    ['profile com businessName acima de 80', () => update('settings/profile', { businessName: 'x'.repeat(81) })],
    ['profile com senderName vazio', () => update('settings/profile', { senderName: '' })],
    ['profile com senderName acima de 40', () => update('settings/profile', { senderName: 'x'.repeat(41) })],
    ['profile com estado minúsculo', () => update('settings/profile', { state: 'ct' })],
    ['profile com estado de 3 letras', () => update('settings/profile', { state: 'CTT' })],
    ['profile com fuso vazio', () => update('settings/profile', { timezone: '' })],
    ['profile com fuso acima de 64', () => update('settings/profile', { timezone: 'x'.repeat(65) })],
    ['profile com CEP de 3 dígitos', () => update('settings/profile', { zip: '123' })],
    ['profile com CEP numérico', () => update('settings/profile', { zip: 6901 })],
    ['profile com updatedAt forjado', () => update('settings/profile', { updatedAt: new Date() })],
  ];
  for (const [name, fn] of denied) test(`negado: ${name}`, () => assertFails(fn()));

  test('staff atualiza lead como o app (40 mensagens no histórico)', async () => {
    const history = Array.from({ length: 40 }, (_, i) => ({
      at: `2026-12-0${(i % 9) + 1}T10:00:00.000Z`,
      direction: i % 2 === 0 ? 'out' : 'in',
      text: `Mensagem ${i} `.repeat(10),
    }));
    const v = await prepare(spec('leads'), A, 'base');
    const s = actors.staffA;
    await assertSucceeds(setDoc(doc(s.db, 'workspaces', A, 'leads', 'base'), lead(A, 'base', s.email, v, {
      stage: 'Agendado', status: 'Fechou', followUpStep: 'hibernar', interactionHistory: history,
      mapsInsight: { durationText: '25 min', distanceText: '12 mi' },
      lastGeneratedMessage: { text: 'Hi!', createdAt: T }, concession: { kind: 'desconto', percent: 10 },
    })));
  });
  test('financeJob: pagamento registrado e desfeito', async () => {
    await assertSucceeds(write(job, 'financeJobs', 'fj_pago', paid));
    await assertSucceeds(write(job, 'financeJobs', 'fj_pago', {
      paymentStatus: 'aguardando', paidAmount: null, tipAmount: 0, paymentMethod: null, paidDateKey: null, paidAt: null,
    }));
  });
  test('cashEntry: entrada sem forma de pagamento e lançamento removido', async () => {
    await assertSucceeds(write(cash, 'cashEntries', 'cx_ok', { kind: 'entrada', category: 'servico_extra', paymentMethod: null }));
    await assertSucceeds(write(cash, 'cashEntries', 'cx_ok', { status: 'removido' }));
  });
  test('helperPayment: pagamento removido', () =>
    assertSucceeds(write(helperPayment, 'helperPayments', 'hp_ok', { status: 'removido' })));
  test('profile: CEP null ou ausente', async () => {
    await assertSucceeds(update('settings/profile', { zip: null }));
    const { zip: _omit, ...d } = profile(A, 'profile', o().email, 1);
    await assertSucceeds(setDoc(at('settings', 'profile'), d));
  });
  test('lote de 10 leads passa (limite de 20 leituras nas regras)', () => {
    const s = actors.staffA;
    const batch = writeBatch(s.db);
    for (let i = 0; i < 10; i++) {
      batch.set(doc(s.db, 'workspaces', A, 'leads', `lote_${i}`), lead(A, `lote_${i}`, s.email, 1));
    }
    return assertSucceeds(batch.commit());
  });
});
