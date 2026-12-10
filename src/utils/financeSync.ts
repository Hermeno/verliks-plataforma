// Nuvem (Firestore) do financeiro das casas. Só as contas autorizadas
// (mesmas das regras do Firestore) leem e gravam. Nada é apagado: casa
// tirada da lista fica com status "removida".
import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { auth, db, isAuthorizedFirebaseUser } from './firebaseClient';
import { WORKSPACE_ID, ensureWorkspaceRoot } from './firestoreSync';
import { FinanceJob, sanitizeFinanceJob } from './financeJobs';
import { HelperPayment, sanitizeHelperPayment } from './helperPayments';
import { CashEntry, sanitizeCashEntry } from './cashEntries';

const COLLECTION = 'financeJobs';
export const FINANCE_SCHEMA_VERSION = 2;

function currentEmail(): string {
  const user = auth.currentUser;
  if (!user || !isAuthorizedFirebaseUser(user) || !user.email) {
    throw new Error('Entre com a conta Google autorizada para salvar na nuvem.');
  }
  return user.email.toLowerCase();
}

export async function upsertFinanceJobToFirestore(job: FinanceJob): Promise<void> {
  const email = currentEmail();
  await ensureWorkspaceRoot(email);
  await setDoc(doc(db, 'workspaces', WORKSPACE_ID, COLLECTION, job.id), {
    workspaceId: WORKSPACE_ID,
    schemaVersion: FINANCE_SCHEMA_VERSION,
    updatedByEmail: email,
    serverUpdatedAt: serverTimestamp(),
    id: job.id,
    dateKey: job.dateKey,
    clientName: job.clientName,
    city: job.city,
    amount: job.amount,
    status: job.status,
    source: job.source,
    calendarEventId: job.calendarEventId,
    leadId: job.leadId,
    timeLabel: job.timeLabel,
    doneAt: job.doneAt,
    doneByEmail: job.doneByEmail,
    notes: job.notes,
    paymentStatus: job.paymentStatus,
    paidAmount: job.paidAmount,
    tipAmount: job.tipAmount,
    paymentMethod: job.paymentMethod,
    paidDateKey: job.paidDateKey,
    paidAt: job.paidAt,
    isTest: job.isTest,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  });
}

export function subscribeFinanceJobs(
  onJobs: (jobs: FinanceJob[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(
    collection(db, 'workspaces', WORKSPACE_ID, COLLECTION),
    where('workspaceId', '==', WORKSPACE_ID)
  );
  return onSnapshot(
    q,
    (snap) => {
      const jobs = snap.docs
        .map((d) => sanitizeFinanceJob(d.data()))
        .filter((j): j is FinanceJob => j !== null);
      onJobs(jobs);
    },
    (error) => onError(error instanceof Error ? error : new Error(String(error)))
  );
}

// ---------------------------------------------------------------------------
// Pagamentos de Helpers (etapa 3)

const HELPER_PAYMENTS = 'helperPayments';

export async function upsertHelperPaymentToFirestore(p: HelperPayment): Promise<void> {
  const email = currentEmail();
  await ensureWorkspaceRoot(email);
  await setDoc(doc(db, 'workspaces', WORKSPACE_ID, HELPER_PAYMENTS, p.id), {
    workspaceId: WORKSPACE_ID,
    schemaVersion: 1,
    updatedByEmail: email,
    serverUpdatedAt: serverTimestamp(),
    id: p.id,
    helperId: p.helperId,
    helperName: p.helperName,
    workDateKey: p.workDateKey,
    houses: p.houses,
    jobIds: p.jobIds,
    amount: p.amount,
    tipAmount: p.tipAmount,
    paymentMethod: p.paymentMethod,
    paidDateKey: p.paidDateKey,
    notes: p.notes,
    receiptNumber: p.receiptNumber,
    status: p.status,
    isTest: p.isTest,
    createdByEmail: p.createdByEmail,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  });
}

export function subscribeHelperPayments(
  onItems: (items: HelperPayment[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(
    collection(db, 'workspaces', WORKSPACE_ID, HELPER_PAYMENTS),
    where('workspaceId', '==', WORKSPACE_ID)
  );
  return onSnapshot(
    q,
    (snap) =>
      onItems(
        snap.docs.map((d) => sanitizeHelperPayment(d.data())).filter((p): p is HelperPayment => p !== null)
      ),
    (error) => onError(error instanceof Error ? error : new Error(String(error)))
  );
}

// ---------------------------------------------------------------------------
// Lançamentos avulsos: despesas e entradas extras (etapa 4)

const CASH_ENTRIES = 'cashEntries';

export async function upsertCashEntryToFirestore(e: CashEntry): Promise<void> {
  const email = currentEmail();
  await ensureWorkspaceRoot(email);
  await setDoc(doc(db, 'workspaces', WORKSPACE_ID, CASH_ENTRIES, e.id), {
    workspaceId: WORKSPACE_ID,
    schemaVersion: 1,
    updatedByEmail: email,
    serverUpdatedAt: serverTimestamp(),
    id: e.id,
    kind: e.kind,
    dateKey: e.dateKey,
    description: e.description,
    category: e.category,
    amount: e.amount,
    paymentMethod: e.paymentMethod,
    notes: e.notes,
    status: e.status,
    isTest: e.isTest,
    createdByEmail: e.createdByEmail,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  });
}

export function subscribeCashEntries(
  onItems: (items: CashEntry[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(
    collection(db, 'workspaces', WORKSPACE_ID, CASH_ENTRIES),
    where('workspaceId', '==', WORKSPACE_ID)
  );
  return onSnapshot(
    q,
    (snap) =>
      onItems(snap.docs.map((d) => sanitizeCashEntry(d.data())).filter((e): e is CashEntry => e !== null)),
    (error) => onError(error instanceof Error ? error : new Error(String(error)))
  );
}
