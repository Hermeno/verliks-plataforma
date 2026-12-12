import { useCallback, useEffect, useRef, useState } from 'react';
import { subscribePrimaryAuth } from '../utils/firebaseClient';
import { wsKey } from '../utils/workspace';

export type FinanceCloudState = 'conectando' | 'nuvem' | 'so-aparelho';

interface CloudRecord {
  id: string;
  updatedAt: string;
}

interface CloudRecordsOptions<T extends CloudRecord> {
  storageKey: string;
  pendingKey: string;
  sanitize: (raw: unknown) => T | null;
  subscribe: (onItems: (items: T[]) => void, onError: (err: Error) => void) => () => void;
  upsert: (item: T) => Promise<void>;
  label: string;
}

function readList<T extends CloudRecord>(key: string, sanitize: (raw: unknown) => T | null): T[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(wsKey(key)) || '[]');
    return Array.isArray(parsed) ? parsed.map(sanitize).filter((x): x is T => x !== null) : [];
  } catch {
    return [];
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(wsKey(key), JSON.stringify(value));
  } catch {
    /* sem espaço: continua na tela e na nuvem */
  }
}

function mergeById<T extends CloudRecord>(local: T[], remote: T[]): T[] {
  const byId = new Map<string, T>();
  for (const j of local) byId.set(j.id, j);
  for (const j of remote) {
    const cur = byId.get(j.id);
    if (!cur || j.updatedAt >= cur.updatedAt) byId.set(j.id, j);
  }
  return [...byId.values()];
}

/**
 * Lista salva neste aparelho na hora e enviada para a nuvem (Wagner e
 * Dani veem o mesmo). Se a nuvem falhar, fica numa fila e reenvia depois.
 * Nada é apagado: cada tipo de registro marca "removido" num campo próprio.
 */
export function useCloudRecords<T extends CloudRecord>(enabled: boolean, opts: CloudRecordsOptions<T>) {
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const [items, setItems] = useState<T[]>(() => readList(opts.storageKey, opts.sanitize));
  const [cloud, setCloud] = useState<FinanceCloudState>('conectando');
  const itemsRef = useRef(items);
  const pendingRef = useRef<Set<string>>(
    new Set(
      (() => {
        try {
          const raw = JSON.parse(localStorage.getItem(wsKey(opts.pendingKey)) || '[]');
          return Array.isArray(raw) ? raw.filter((v) => typeof v === 'string') : [];
        } catch {
          return [];
        }
      })()
    )
  );
  const authorizedRef = useRef(false);
  const inFlightRef = useRef<Set<string>>(new Set());

  const savePending = () => writeJson(optsRef.current.pendingKey, [...pendingRef.current]);

  const push = useCallback(async function pushOne(item: T): Promise<void> {
    pendingRef.current.add(item.id);
    savePending();
    if (!authorizedRef.current || inFlightRef.current.has(item.id)) return;
    inFlightRef.current.add(item.id);
    try {
      await optsRef.current.upsert(item);
      const latest = itemsRef.current.find((j) => j.id === item.id);
      if (!latest || latest.updatedAt === item.updatedAt) {
        pendingRef.current.delete(item.id);
        savePending();
      }
    } catch (err) {
      console.warn(`${optsRef.current.label}: não salvou na nuvem, ficou no aparelho.`, err);
      setCloud('so-aparelho');
    } finally {
      inFlightRef.current.delete(item.id);
      const latest = itemsRef.current.find((j) => j.id === item.id);
      if (latest && latest.updatedAt !== item.updatedAt && authorizedRef.current) {
        void pushOne(latest);
      }
    }
  }, []);

  const flushPending = useCallback(() => {
    for (const id of [...pendingRef.current]) {
      const item = itemsRef.current.find((j) => j.id === id);
      if (item) void push(item);
      else pendingRef.current.delete(id);
    }
    savePending();
  }, [push]);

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
      unsubData = optsRef.current.subscribe(
        (remote) => {
          setCloud('nuvem');
          const pendingLocal = itemsRef.current.filter((j) => pendingRef.current.has(j.id));
          const merged = mergeById(mergeById(itemsRef.current, remote), pendingLocal);
          itemsRef.current = merged;
          setItems(merged);
          writeJson(optsRef.current.storageKey, merged);
          flushPending();
        },
        (err) => {
          console.warn(`${optsRef.current.label}: nuvem indisponível, usando só este aparelho.`, err);
          setCloud('so-aparelho');
        }
      );
    });
    return () => {
      unsubAuth();
      unsubData?.();
    };
  }, [enabled, flushPending]);

  const upsert = useCallback(
    (item: T) => {
      const stamped = { ...item, updatedAt: new Date().toISOString() };
      const next = [...itemsRef.current.filter((j) => j.id !== stamped.id), stamped];
      itemsRef.current = next;
      setItems(next);
      writeJson(optsRef.current.storageKey, next);
      void push(stamped);
    },
    [push]
  );

  // Sair da conta apaga este aparelho: tenta mandar a fila antes e diz quantos ficaram.
  const flushNow = useCallback(async (): Promise<number> => {
    await Promise.all(
      [...pendingRef.current].map((id) => {
        const item = itemsRef.current.find((j) => j.id === id);
        return item ? push(item) : undefined;
      })
    );
    return pendingRef.current.size;
  }, [push]);

  return { items, upsert, cloud, flushNow };
}
