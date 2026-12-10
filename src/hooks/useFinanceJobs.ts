import { useCallback, useEffect, useRef, useState } from 'react';
import { subscribePrimaryAuth } from '../utils/firebaseClient';
import {
  FinanceJob,
  loadFinanceJobs,
  mergeFinanceJobs,
  saveFinanceJobs,
} from '../utils/financeJobs';
import { subscribeFinanceJobs, upsertFinanceJobToFirestore } from '../utils/financeSync';

const PENDING_KEY = 'dcp_financeiro_pendentes_v1';

function loadPending(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(PENDING_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.filter((v) => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

function savePending(ids: Set<string>): void {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify([...ids]));
  } catch {
    /* ignora */
  }
}

export type FinanceCloudState = 'conectando' | 'nuvem' | 'so-aparelho';

/**
 * Casas do financeiro: salvas neste aparelho na hora e enviadas para a
 * nuvem (para Wagner e Dani verem o mesmo). Se a nuvem falhar, fica
 * guardado aqui e tenta de novo depois.
 */
export function useFinanceJobs(enabled: boolean) {
  const [jobs, setJobs] = useState<FinanceJob[]>(() => loadFinanceJobs());
  const [cloud, setCloud] = useState<FinanceCloudState>('conectando');
  const jobsRef = useRef(jobs);
  const pendingRef = useRef<Set<string>>(loadPending());
  const authorizedRef = useRef(false);
  const inFlightRef = useRef<Set<string>>(new Set());

  const pushJob = useCallback(async function push(job: FinanceJob): Promise<void> {
    pendingRef.current.add(job.id);
    savePending(pendingRef.current);
    if (!authorizedRef.current || inFlightRef.current.has(job.id)) return;
    inFlightRef.current.add(job.id);
    try {
      await upsertFinanceJobToFirestore(job);
      // Só tira da fila se ninguém mudou a casa enquanto enviava.
      const latest = jobsRef.current.find((j) => j.id === job.id);
      if (!latest || latest.updatedAt === job.updatedAt) {
        pendingRef.current.delete(job.id);
        savePending(pendingRef.current);
      }
    } catch (err) {
      console.warn('Financeiro: não salvou na nuvem, ficou no aparelho.', err);
      setCloud('so-aparelho');
    } finally {
      inFlightRef.current.delete(job.id);
      const latest = jobsRef.current.find((j) => j.id === job.id);
      if (latest && latest.updatedAt !== job.updatedAt && authorizedRef.current) {
        void push(latest);
      }
    }
  }, []);

  const flushPending = useCallback(() => {
    for (const id of [...pendingRef.current]) {
      const job = jobsRef.current.find((j) => j.id === id);
      if (job) void pushJob(job);
      else pendingRef.current.delete(id);
    }
    savePending(pendingRef.current);
  }, [pushJob]);

  useEffect(() => {
    if (!enabled) return;
    let unsubData: (() => void) | null = null;
    const unsubAuth = subscribePrimaryAuth((_user, authorized) => {
      authorizedRef.current = authorized;
      unsubData?.();
      unsubData = null;
      if (!authorized) {
        setCloud('so-aparelho');
        return;
      }
      unsubData = subscribeFinanceJobs(
        (remote) => {
          setCloud('nuvem');
          // O que ainda não subiu continua valendo a versão deste aparelho.
          const pendingLocal = jobsRef.current.filter((j) => pendingRef.current.has(j.id));
          const merged = mergeFinanceJobs(mergeFinanceJobs(jobsRef.current, remote), pendingLocal);
          jobsRef.current = merged;
          setJobs(merged);
          saveFinanceJobs(merged);
          flushPending();
        },
        (err) => {
          console.warn('Financeiro: nuvem indisponível, usando só este aparelho.', err);
          setCloud('so-aparelho');
        }
      );
    });
    return () => {
      unsubAuth();
      unsubData?.();
    };
  }, [enabled, flushPending]);

  const upsertJob = useCallback(
    (job: FinanceJob) => {
      const stamped = { ...job, updatedAt: new Date().toISOString() };
      const next = [...jobsRef.current.filter((j) => j.id !== stamped.id), stamped];
      jobsRef.current = next;
      setJobs(next);
      saveFinanceJobs(next);
      void pushJob(stamped);
    },
    [pushJob]
  );

  return { jobs, upsertJob, cloud };
}
