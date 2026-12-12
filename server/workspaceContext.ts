// Contexto da empresa de cada pedido (AsyncLocalStorage do Node).
// O requireWorkspace abre o contexto; ler a empresa fora dele lança erro (falha fechado).

import { AsyncLocalStorage } from 'node:async_hooks';
import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import type { Feature } from '../shared/plans.ts';

export interface WorkspaceContext {
  id: string;
  role: 'owner' | 'staff';
  plan: string;
  planStatus: string;
  features: Feature[];
}

const storage = new AsyncLocalStorage<WorkspaceContext>();

export function runInWorkspace<T>(workspace: WorkspaceContext, fn: () => T): T {
  return storage.run(workspace, fn);
}

export function currentWorkspace(): WorkspaceContext {
  const workspace = storage.getStore();
  if (!workspace) throw new Error('Pedido fora do contexto de uma empresa.');
  return workspace;
}

/** Dado só do servidor da empresa (o que era serverOnly/{nome}); as regras não abrem private para o navegador. */
export function privateDoc(db: Firestore, wid: string, name: string): DocumentReference {
  return db.collection('workspaces').doc(wid).collection('private').doc(name);
}

/**
 * Um valor por empresa (lojas, caches e travas em memória), criado na primeira vez que ela usa.
 * shortcut: nada sai da memória; com milhares de empresas, trocar por um LRU.
 */
export function perWorkspace<T>(init: (wid: string) => T): (wid: string) => T {
  const byId = new Map<string, T>();
  return (wid) => {
    if (!wid) throw new Error('Empresa não informada.');
    let value = byId.get(wid);
    if (value === undefined) {
      value = init(wid);
      byId.set(wid, value);
    }
    return value;
  };
}
