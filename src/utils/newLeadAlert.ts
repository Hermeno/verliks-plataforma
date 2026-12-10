/**
 * Aviso de lead novo enquanto o app está aberto: um "plim" e, se o navegador
 * deixar, uma notificação. O aviso com o app fechado é o SMS do servidor
 * (server/leadAlerts.ts); este aqui é só um reforço na tela.
 */

/** Só avisa leads que chegaram há pouco (não toca por lead antigo ao abrir). */
const RECENT_MS = 3 * 60 * 60_000;

export function findNewlyArrived<T extends { id: string; createdAt: string }>(
  leads: T[],
  knownIds: Set<string> | null,
  nowMs: number
): T[] {
  // Primeira leitura depois de abrir o app: só memoriza, não avisa.
  if (!knownIds) return [];
  return leads.filter((lead) => {
    if (knownIds.has(lead.id)) return false;
    const created = Date.parse(lead.createdAt);
    return Number.isFinite(created) && nowMs - created <= RECENT_MS;
  });
}

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function askNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

function playChime() {
  try {
    const Ctx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const notes = [880, 1175];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.32);
    });
    window.setTimeout(() => void ctx.close().catch(() => {}), 1000);
  } catch {
    // Sem som (navegador bloqueou): a notificação/SMS ainda avisa.
  }
}

export function announceNewLeads(leads: { name: string }[]) {
  if (leads.length === 0) return;
  playChime();
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const title = leads.length === 1 ? 'Lead novo' : `${leads.length} leads novos`;
  const body =
    leads.length === 1
      ? `${leads[0].name || 'Sem nome'}: abra a calculadora para responder.`
      : 'Abra a calculadora para responder.';
  try {
    const n = new Notification(title, { body, tag: 'dcp-lead-novo', icon: '/icon-192.png' });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    // Alguns celulares só mostram notificação pelo service worker: ignora.
  }
}

/** 2º aviso na tela: lead sem "Respondido" 3 minutos depois do 1º aviso. */
export function announceNoReply(count: number) {
  if (count <= 0) return;
  playChime();
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const title = count === 1 ? 'Lead sem resposta há 3 minutos' : `${count} leads sem resposta há 3 minutos`;
  try {
    const n = new Notification(title, {
      body: 'Responda e toque em "Respondido".',
      tag: 'dcp-lead-sem-resposta',
      icon: '/icon-192.png',
    });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    // Alguns celulares só mostram notificação pelo service worker: ignora.
  }
}
