// Contexto da empresa de cada pedido (AsyncLocalStorage do Node).
// O requireWorkspace abre o contexto; ler a empresa fora dele lança erro (falha fechado).

import { AsyncLocalStorage } from 'node:async_hooks';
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
