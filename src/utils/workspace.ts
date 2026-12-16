// Empresa ativa neste navegador: os caminhos do Firestore e as chaves do
// localStorage saem daqui, para os dados de uma empresa nunca caírem em outra.
import type { Feature, PlanId, PlanStatus } from '../../shared/plans';
import type { SenderNames } from '../../shared/brand';

/** Resposta de GET /api/me (e de POST /api/workspaces) quando a conta já tem empresa. */
export interface WorkspaceMe {
  needsOnboarding: false;
  workspace: {
    id: string;
    businessName: string;
    senderName: string;
    plan: PlanId;
    /** Status efetivo: teste grátis vencido sem assinatura já chega como canceled. */
    planStatus: PlanStatus;
    trialEndsAt: string | null;
    billing: {
      /** Há assinatura na Stripe que não foi cancelada (ativa, em teste, pagamento pendente, não paga). */
      subscribed: boolean;
      /** A assinatura está marcada para terminar nessa data (ISO). */
      cancelAt: string | null;
      /** Fim do período atual, a próxima cobrança (ISO). */
      currentPeriodEnd: string | null;
    };
  };
  role: 'owner' | 'staff';
  features: Feature[];
}

/** Completa o corpo de GET /api/me ou POST /api/workspaces: um servidor mais antigo pode não mandar features ou billing. */
export function normalizeMe(body: Partial<WorkspaceMe>): WorkspaceMe {
  const me = body as WorkspaceMe;
  return {
    ...me,
    features: Array.isArray(me.features) ? me.features : [],
    // Sem workspace, lança erro aqui mesmo: a casca mostra a tela de erro em vez de abrir uma empresa vazia.
    workspace: { ...me.workspace, billing: me.workspace.billing ?? { subscribed: false, cancelAt: null, currentPeriodEnd: null } },
  };
}

/** Aviso para staff onde a tela mostra controles que só a dona pode usar. */
export const OWNER_ONLY_NOTE = 'Só a dona da empresa muda as configurações.';

let activeId: string | null = null;
let activeNames: SenderNames | null = null;

/** Troca a empresa ativa (null ao sair). O id vem do servidor; ':' ou '/' quebrariam prefixos e caminhos. */
export function setActiveWorkspace(id: string | null): void {
  if (id !== null && !/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    throw new Error('Id de empresa inválido.');
  }
  if (id !== activeId) activeNames = null;
  activeId = id;
}

/** Quem assina e o nome da empresa ativa (settings/profile, ao vivo no WorkspaceApp). */
export function setActiveSenderNames(names: SenderNames): void {
  if (activeId) activeNames = { senderName: names.senderName.trim(), businessName: names.businessName.trim() };
}

/** Nomes para os textos das clientes; lança erro sem eles, para nenhum texto sair com o nome de outra empresa ou vazio. */
export function activeSenderNames(): SenderNames {
  if (!activeNames?.senderName || !activeNames.businessName) {
    throw new Error('Cadastre o nome da empresa e quem assina as mensagens.');
  }
  return activeNames;
}

/** Id da empresa ativa; lança erro sem empresa, para nada ser lido ou gravado no lugar errado. */
export function activeWorkspaceId(): string {
  if (!activeId) throw new Error('Nenhuma empresa ativa neste aparelho.');
  return activeId;
}

/** Igual a activeWorkspaceId, sem lançar: o apiFetch também roda antes de haver empresa (/api/me). */
export function peekActiveWorkspaceId(): string | null {
  return activeId;
}

/** Chave do localStorage da empresa ativa. */
export function wsKey(base: string): string {
  return `ws:${activeWorkspaceId()}:${base}`;
}

type KeyStorage = Pick<Storage, 'length' | 'key' | 'removeItem'>;

/** Apaga só as chaves desta empresa (o tema e as outras empresas ficam). */
export function clearWorkspaceStorage(id: string, storage: KeyStorage = localStorage): void {
  const prefix = `ws:${id}:`;
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  for (const key of keys) storage.removeItem(key);
}
