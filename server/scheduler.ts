// Agendador único (P1-10): o POST /api/cron/tick e o relógio interno (INTERNAL_CLOCK=1) chamam a mesma rodada.
// Ela passa pelas empresas com automações ligadas, cada uma sob um lease (private/lease_tick) para dois
// relógios nunca rodarem a mesma empresa juntos, e devolve só contagens.

import crypto from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { featuresFor } from '../shared/plans.ts';
import { privateDoc, runInWorkspace, type WorkspaceContext } from './workspaceContext.ts';

/** Se o servidor cair no meio da rodada de uma empresa, outro relógio a assume depois disso. */
export const LEASE_MS = 4 * 60_000;
/** Depois disso a rodada não espera nem começa mais nenhuma empresa (o relógio é de 1 minuto). */
const BUDGET_MS = 50_000;

export interface TickCounts {
  /** Empresas com automações ligadas. */
  workspaces: number;
  ran: number;
  /** Outra rodada ainda tem o lease. */
  busy: number;
  /** Plano sem automações (cancelado, Inicial): não roda nem com a chave ligada. */
  notAllowed: number;
  failed: number;
  /** Passou do orçamento: segue sozinha e solta o lease quando terminar. */
  timedOut: number;
  /** O orçamento acabou antes: fica para a próxima rodada. */
  deferred: number;
}

export function createScheduler(deps: {
  getDb: () => Firestore | null;
  /** A rodada de uma empresa, já no contexto dela. */
  runRound: () => Promise<void>;
  budgetMs?: number;
}) {
  const budgetMs = deps.budgetMs ?? BUDGET_MS;

  /** Cria o lease ou assume um vencido. */
  function acquire(db: Firestore, wid: string, holder: string): Promise<boolean> {
    const ref = privateDoc(db, wid, 'lease_tick');
    return db.runTransaction(async (tx) => {
      const now = Date.now();
      const lease = await tx.get(ref);
      if (lease.exists && Number(lease.get('expiresAt')) > now) return false;
      tx.set(ref, { holder, expiresAt: now + LEASE_MS });
      return true;
    });
  }

  /** Só solta o próprio lease (um vencido pode já ser de outra rodada). */
  function release(db: Firestore, wid: string, holder: string): Promise<void> {
    const ref = privateDoc(db, wid, 'lease_tick');
    return db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).get('holder') === holder) tx.delete(ref);
    });
  }

  return async function tick(): Promise<TickCounts> {
    const counts: TickCounts = { workspaces: 0, ran: 0, busy: 0, notAllowed: 0, failed: 0, timedOut: 0, deferred: 0 };
    const db = deps.getDb();
    if (!db) return counts;
    const deadline = Date.now() + budgetMs;
    const snap = await db.collection('workspaces').where('automationsEnabled', '==', true).get();
    counts.workspaces = snap.size;
    // shortcut: uma empresa por vez; com dezenas de empresas com automações, rodar várias em paralelo.
    for (const doc of snap.docs) {
      const left = deadline - Date.now();
      if (left <= 0) {
        counts.deferred++;
        continue;
      }
      const plan = String(doc.get('plan') ?? '');
      const planStatus = String(doc.get('planStatus') ?? '');
      const features = featuresFor(plan, planStatus);
      if (!features.includes('automations')) {
        counts.notAllowed++;
        continue;
      }
      const holder = crypto.randomUUID();
      if (!(await acquire(db, doc.id, holder))) {
        counts.busy++;
        continue;
      }
      const workspace: WorkspaceContext = { id: doc.id, role: 'owner', plan, planStatus, features };
      const round = runInWorkspace(workspace, deps.runRound).finally(() =>
        release(db, doc.id, holder).catch((err) =>
          console.error(`Agendador: não soltei o lease da empresa ${doc.id}:`, err instanceof Error ? err.message : err)
        )
      );
      const outcome = await Promise.race([
        round.then(
          () => 'ran' as const,
          (err) => {
            console.error(`Agendador: a rodada da empresa ${doc.id} falhou:`, err instanceof Error ? err.message : err);
            return 'failed' as const;
          }
        ),
        new Promise<'timedOut'>((resolve) => setTimeout(resolve, left, 'timedOut').unref()),
      ]);
      counts[outcome]++;
    }
    return counts;
  };
}
