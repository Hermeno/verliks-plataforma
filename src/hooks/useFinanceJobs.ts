import { FINANCE_JOBS_STORAGE_KEY, FinanceJob, sanitizeFinanceJob } from '../utils/financeJobs';
import { subscribeFinanceJobs, upsertFinanceJobToFirestore } from '../utils/financeSync';
import { useCloudRecords } from './useCloudRecords';
import { HELPER_PAYMENTS_STORAGE_KEY, HelperPayment, sanitizeHelperPayment } from '../utils/helperPayments';
import { subscribeHelperPayments, upsertHelperPaymentToFirestore } from '../utils/financeSync';

import { CASH_ENTRIES_STORAGE_KEY, CashEntry, sanitizeCashEntry } from '../utils/cashEntries';
import { subscribeCashEntries, upsertCashEntryToFirestore } from '../utils/financeSync';

export type { FinanceCloudState } from './useCloudRecords';

/** Casas do financeiro (etapas 1 e 2). */
export function useFinanceJobs(enabled: boolean) {
  const { items, upsert, cloud, flushNow } = useCloudRecords<FinanceJob>(enabled, {
    storageKey: FINANCE_JOBS_STORAGE_KEY,
    pendingKey: 'dcp_financeiro_pendentes_v1',
    sanitize: sanitizeFinanceJob,
    subscribe: subscribeFinanceJobs,
    upsert: upsertFinanceJobToFirestore,
    label: 'Financeiro',
  });
  return { jobs: items, upsertJob: upsert, cloud, flushNow };
}

/** Pagamentos de Helpers (etapa 3). */
export function useHelperPayments(enabled: boolean) {
  const { items, upsert, cloud, flushNow } = useCloudRecords<HelperPayment>(enabled, {
    storageKey: HELPER_PAYMENTS_STORAGE_KEY,
    pendingKey: 'dcp_pagamentos_helper_pendentes_v1',
    sanitize: sanitizeHelperPayment,
    subscribe: subscribeHelperPayments,
    upsert: upsertHelperPaymentToFirestore,
    label: 'Pagamento de Helper',
  });
  return { payments: items, upsertPayment: upsert, cloud, flushNow };
}

/** Lançamentos avulsos: despesas e entradas extras (etapa 4). */
export function useCashEntries(enabled: boolean) {
  const { items, upsert, cloud, flushNow } = useCloudRecords<CashEntry>(enabled, {
    storageKey: CASH_ENTRIES_STORAGE_KEY,
    pendingKey: 'dcp_lancamentos_pendentes_v1',
    sanitize: sanitizeCashEntry,
    subscribe: subscribeCashEntries,
    upsert: upsertCashEntryToFirestore,
    label: 'Lançamento',
  });
  return { entries: items, upsertEntry: upsert, cloud, flushNow };
}
