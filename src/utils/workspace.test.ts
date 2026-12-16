import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  activeWorkspaceId,
  clearWorkspaceStorage,
  normalizeMe,
  peekActiveWorkspaceId,
  setActiveWorkspace,
  wsKey,
  type WorkspaceMe,
} from './workspace.ts';

function memoryStorage(entries: Record<string, string>) {
  const map = new Map(Object.entries(entries));
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (key: string) => void map.delete(key),
    keys: () => [...map.keys()].sort(),
  };
}

test('sem empresa ativa, ler o id ou montar chave lança erro', () => {
  setActiveWorkspace(null);
  assert.throws(() => activeWorkspaceId(), /Nenhuma empresa ativa/);
  assert.throws(() => wsKey('pricing_v4'), /Nenhuma empresa ativa/);
  assert.equal(peekActiveWorkspaceId(), null);
});

test('wsKey usa o prefixo da empresa ativa', () => {
  setActiveWorkspace('abc123');
  assert.equal(activeWorkspaceId(), 'abc123');
  assert.equal(wsKey('pricing_v4'), 'ws:abc123:pricing_v4');
  setActiveWorkspace('outra_empresa');
  assert.equal(wsKey('pricing_v4'), 'ws:outra_empresa:pricing_v4');
  setActiveWorkspace(null);
});

test('id com caractere que quebra prefixo ou caminho é recusado', () => {
  for (const bad of ['', 'a:b', 'a/b', 'x'.repeat(129)]) {
    assert.throws(() => setActiveWorkspace(bad), /inválido/);
  }
});

test('clearWorkspaceStorage apaga só as chaves daquela empresa', () => {
  const storage = memoryStorage({
    'ws:a:pricing_v4': '1',
    'ws:a:history_v4': '2',
    'ws:ab:pricing_v4': '3',
    'ws:b:pricing_v4': '4',
    dcp_tema_v1: 'claro',
  });
  clearWorkspaceStorage('a', storage);
  assert.deepEqual(storage.keys(), ['dcp_tema_v1', 'ws:ab:pricing_v4', 'ws:b:pricing_v4']);
});

// Varre o src/: todo acesso ao localStorage passa por wsKey() (menos o tema,
// que vale para o aparelho) e o id da empresa nº 1 não aparece no cliente.
test('src/ não acessa o localStorage sem wsKey nem traz o id da empresa nº 1', () => {
  const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const themeFile = path.join('hooks', 'useTema.ts');
  const legacyId = ['dany', 'clean', 'pro'].join('_');
  const problems: string[] = [];
  for (const rel of fs.readdirSync(srcDir, { recursive: true }) as string[]) {
    if (!/\.(tsx?|css)$/.test(rel) || rel.endsWith('.test.ts')) continue;
    const text = fs.readFileSync(path.join(srcDir, rel), 'utf8');
    if (text.includes(legacyId)) problems.push(`${rel}: ${legacyId}`);
    if (rel === themeFile) continue;
    for (const match of text.matchAll(/localStorage\s*[.[]/g)) {
      const rest = text.slice(match.index + match[0].length - 1);
      if (!/^\.(getItem|setItem|removeItem)\(\s*wsKey\(/.test(rest)) {
        const line = text.slice(0, match.index).split('\n').length;
        problems.push(`${rel}:${line}: localStorage sem wsKey()`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test('normalizeMe completa billing e features que o servidor não mandou', () => {
  const workspace = { id: 'a', businessName: 'A', senderName: 'Ana', plan: 'inicial', planStatus: 'trialing', trialEndsAt: null };
  const me = normalizeMe({ needsOnboarding: false, role: 'owner', workspace } as unknown as Partial<WorkspaceMe>);
  assert.deepEqual(me.features, []);
  assert.deepEqual(me.workspace.billing, { subscribed: false, cancelAt: null, currentPeriodEnd: null });
  assert.equal(me.workspace.id, 'a');

  const billing = { subscribed: true, cancelAt: null, currentPeriodEnd: '2027-01-15T00:00:00.000Z' };
  const full = normalizeMe({ role: 'owner', features: ['ai'], workspace: { ...workspace, billing } } as unknown as Partial<WorkspaceMe>);
  assert.deepEqual(full.workspace.billing, billing);
  assert.deepEqual(full.features, ['ai']);
});

test('normalizeMe sem workspace lança erro (a casca mostra a tela de erro)', () => {
  assert.throws(() => normalizeMe({ role: 'owner', features: [] }), TypeError);
});
