// Atendimento automático (SMS): a "rodada" do motor.
//
// Cada rodada (a cada ~1 a 5 min, chamada pelo agendador ou pelo app aberto):
// 1. lê as conversas do Twilio;
// 2. decide o que fazer em cada uma (autopilotRules.ts);
// 3. prepara o rascunho com o Copiloto (mesmas regras, manual e promoções);
// 4. no modo "aprovar", PARA aqui: a dona envia com 1 clique;
//    no modo automático com espera, envia depois da espera configurada (padrão 2 min) se todas as travas deixarem.
//
// Tudo que fala com o mundo (Twilio, Claude, Firestore) entra por `deps`, para dar
// para testar sem mandar nada.

import {
  decideForThread,
  isWithinSendingWindow,
  nextWindowOpening,
  windowFromSettings,
  windowForKind,
  clientWroteRecently,
  smsFailedWithoutReply,
  sendBlockReason,
  type AutoDecision,
  type AutoThread,
} from './autopilotRules.ts';
import {
  phoneKey,
  type AutopilotItem,
  type AutopilotState,
  type AutopilotStore,
} from './autopilotStore.ts';
import { supersedeContactedFirsts } from './autopilotFirst.ts';
import { emailFooterProblem } from './emailRules.ts';

export const DEFAULT_AUTO_SEND_DELAY_MS = 2 * 60_000;

export function autoSendDelayMs(minutes: number | undefined): number {
  const n = Number(minutes);
  return Number.isFinite(n) && n >= 1 && n <= 10 ? Math.round(n) * 60_000 : DEFAULT_AUTO_SEND_DELAY_MS;
}
/** No máximo quantas conversas novas o Claude prepara por rodada (custo e tempo). */
export const MAX_DRAFTS_PER_TICK = 6;
/** Messenger: a Meta só deixa responder até 24 h depois da última mensagem dela (folga de 1 h). */
export const MESSENGER_REPLY_WINDOW_MS = 23 * 60 * 60_000;
/** "Enviando" travado há mais que isso vira "precisa da dona". */
const STUCK_SENDING_MS = 10 * 60_000;
const MAX_FAIL_EMAILS_PER_TICK = 5;
/** Se o e-mail falhou (Gmail desconectado...), tenta de novo só depois de 6 h. */
const FAIL_EMAIL_RETRY_MS = 6 * 60 * 60_000;

export interface DraftResult {
  replyEn: string;
  replyPt: string;
  clientTextPt: string;
  needsDany: boolean;
  danyReason: string;
}

export interface AutopilotDeps {
  /** Empresa da rodada: a trava de uma rodada por vez é de cada empresa. */
  workspaceId: string;
  /** Quem assina (settings/profile), para os motivos que a dona lê. */
  senderName: string;
  store: AutopilotStore;
  loadThreads: (settings: AutopilotState['settings']) => Promise<AutoThread[]>;
  /** Nome do lead pelo telefone (quando a calculadora conhece). */
  leadNameFor: (phone: string) => Promise<string>;
  draftReply: (thread: AutoThread, decision: AutoDecision) => Promise<DraftResult>;
  /** null = não dá para fazer seguimento automático deste número (sem orçamento). */
  draftFollowUp: (thread: AutoThread, decision: AutoDecision) => Promise<DraftResult | null>;
  sendSms: (to: string, text: string) => Promise<{ sid: string }>;
  alertOwners: (text: string) => Promise<void>;
  /** Ligação da IA quando a cliente pede (opcional). */
  placeCall?: (item: AutopilotItem) => Promise<{ callId: string }>;
  /** E-mail do lead pelo telefone ('' se não tem). */
  emailFor?: (phone: string, state: AutopilotState) => Promise<string>;
  /** Envia e-mail pelo Gmail da empresa (rodapé já incluso). */
  sendEmail?: (to: string, smsText: string, footer: string) => Promise<{ id: string }>;
  now?: () => Date;
  dayOf: (date: Date) => string;
}

export interface TickResult {
  skipped?: string;
  threads: number;
  decisions: number;
  drafts: number;
  handoffs: number;
  autoSent: number;
  autoBlocked: number;
  errors: number;
  emailsSent?: number;
}

function newId(phone: string, sid: string): string {
  return `${phone.replace(/\D/g, '')}-${sid}`.slice(0, 80);
}

function last4(phone: string): string {
  return phone.replace(/\D/g, '').slice(-4);
}

function openItemsFor(state: AutopilotState, phone: string): AutopilotItem[] {
  return Object.values(state.items).filter(
    (i) => i.phone === phone && (i.status === 'draft' || i.status === 'needs_dany')
  );
}

function isTakenOver(state: AutopilotState, phone: string, now: Date): boolean {
  const until = state.takeover[phone];
  return Boolean(until) && Date.parse(until) > now.getTime();
}

function ownerAlertText(item: AutopilotItem): string {
  const where = item.phone.startsWith('fb:') ? 'Messenger' : `final ${last4(item.phone)}`;
  const who = item.leadName ? `${item.leadName} (${where})` : where;
  const what =
    item.kind === 'call_request'
      ? 'PEDIU LIGAÇÃO'
      : item.kind === 'failed'
      ? 'SMS NÃO CHEGOU'
      : 'PRECISA DE VOCÊ';
  return `${what}. ${who}: ${item.reasons[0] || ''}. Abra a calculadora > Atendimento.`.slice(0, 300);
}

const running = new Map<string, Promise<TickResult>>();

/** Uma rodada por vez em cada empresa neste servidor (o agendador e o app podem chamar juntos). */
export function runAutopilotTick(deps: AutopilotDeps): Promise<TickResult> {
  const current = running.get(deps.workspaceId);
  if (current) return current.then(() => ({ skipped: 'rodada já em andamento', threads: 0, decisions: 0, drafts: 0, handoffs: 0, autoSent: 0, autoBlocked: 0, errors: 0 }));
  const run = tick(deps).finally(() => {
    running.delete(deps.workspaceId);
  });
  running.set(deps.workspaceId, run);
  return run;
}

async function tick(deps: AutopilotDeps): Promise<TickResult> {
  const now = (deps.now || (() => new Date()))();
  const day = deps.dayOf(now);
  const result: TickResult = { threads: 0, decisions: 0, drafts: 0, handoffs: 0, autoSent: 0, autoBlocked: 0, errors: 0 };
  const state = await deps.store.read(day);
  const settings = state.settings;

  if (settings.smsMode === 'off') {
    result.skipped = 'motor desligado';
  } else if (settings.paused) {
    result.skipped = 'pausado';
  }
  if (result.skipped) {
    await deps.store.update(day, (s) => {
      s.lastTickAt = now.toISOString();
      s.lastTickSummary = result.skipped || '';
    });
    return result;
  }

  const threads = await deps.loadThreads(settings);
  result.threads = threads.length;
  const byPhone = new Map(threads.map((t) => [t.phone, t]));
  // 1ª mensagem de lead novo que perdeu o sentido (já houve SMS com o número).
  const contacted = new Set(threads.filter((t) => t.messages.length > 0).map((t) => t.phone));
  if (Object.values(state.items).some((i) => i.kind === 'first' && (i.status === 'draft' || i.status === 'needs_dany') && contacted.has(i.phone))) {
    await deps.store.update(day, (s) => {
      supersedeContactedFirsts(s, contacted, now);
    });
  }

  // ---------- 1) decidir e preparar ----------
  const newItems: AutopilotItem[] = [];
  const handledUpdates: Record<string, string> = {};
  const stops: string[] = [];
  let draftsBudget = MAX_DRAFTS_PER_TICK;

  for (const thread of threads) {
    const decision = decideForThread(thread, now, state.handled[thread.phone] || null);
    if (decision.kind === 'none') continue;
    // A equipe assumiu: só o STOP continua valendo.
    if (decision.kind !== 'stop' && isTakenOver(state, thread.phone, now)) continue;
    if (decision.kind === 'followup' && state.stopped[thread.phone]) continue;
    // Messenger: sem seguimento (regra das 24 h da Meta) e só responde dentro da janela.
    if (thread.phone.startsWith('fb:')) {
      if (decision.kind === 'followup' || decision.kind === 'failed') continue;
      const lastIn = [...thread.messages].reverse().find((m) => m.direction === 'in');
      if (!lastIn || now.getTime() - Date.parse(lastIn.at) > MESSENGER_REPLY_WINDOW_MS) continue;
    }
    result.decisions += 1;

    const nowIso = now.toISOString();
    const base: AutopilotItem = {
      id: newId(thread.phone, decision.basedOnSid),
      phone: thread.phone,
      kind: decision.kind,
      status: 'needs_dany',
      reasons: decision.reasons,
      clientText: decision.clientText.slice(0, 1500),
      clientTextPt: '',
      basedOnSid: decision.basedOnSid,
      followUpStep: decision.followUpStep ?? null,
      draftEn: '',
      draftPt: '',
      leadName: '',
      sendAfter: null,
      autoBlockedReason: '',
      sentBy: '',
      sentSid: '',
      error: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    try {
      base.leadName = (thread.name || (await deps.leadNameFor(thread.phone))).slice(0, 80);
    } catch {
      base.leadName = '';
    }

    if (decision.kind === 'stop') {
      stops.push(thread.phone);
      handledUpdates[thread.phone] = decision.basedOnSid;
      newItems.push({ ...base, status: 'resolved' });
      continue;
    }
    if (decision.kind === 'failed' || decision.kind === 'handoff' || decision.kind === 'call_request') {
      handledUpdates[thread.phone] = decision.basedOnSid;
      newItems.push(base);
      result.handoffs += 1;
      continue;
    }

    // reply / followup: precisa do Claude.
    if (draftsBudget <= 0) continue; // fica para a próxima rodada (não marca como tratado)
    draftsBudget -= 1;
    try {
      const draft =
        decision.kind === 'reply'
          ? await deps.draftReply(thread, decision)
          : await deps.draftFollowUp(thread, decision);
      handledUpdates[thread.phone] = decision.basedOnSid;
      if (!draft) continue; // sem orçamento: seguimento fica com a dona pelo "Mandar hoje"
      base.clientTextPt = draft.clientTextPt.slice(0, 1500);
      if (draft.needsDany || !draft.replyEn.trim()) {
        newItems.push({
          ...base,
          kind: 'handoff',
          reasons: [draft.danyReason || `o Copiloto pediu para confirmar com a ${deps.senderName}`],
        });
        result.handoffs += 1;
        continue;
      }
      const autoAllowed =
        settings.smsMode === 'auto_delay' &&
        !decision.assist &&
        (decision.kind === 'reply' || settings.autoFollowUps);
      newItems.push({
        ...base,
        status: 'draft',
        draftEn: draft.replyEn.slice(0, 1200),
        draftPt: draft.replyPt.slice(0, 1500),
        sendAfter: autoAllowed ? new Date(now.getTime() + autoSendDelayMs(settings.autoSendDelayMinutes)).toISOString() : null,
      });
      result.drafts += 1;
    } catch (err) {
      result.errors += 1;
      handledUpdates[thread.phone] = decision.basedOnSid;
      newItems.push({
        ...base,
        kind: 'handoff',
        reasons: ['não consegui preparar a resposta, responda pela aba Conversas'],
        error: err instanceof Error ? err.message.slice(0, 200) : 'erro',
      });
      result.handoffs += 1;
    }
  }

  // Grava decisões (de uma vez, sem duplicar se outra rodada já tratou).
  const alerts: AutopilotItem[] = [];
  await deps.store.update(day, (s) => {
    for (const phone of stops) {
      s.stopped[phone] = s.stopped[phone] || now.toISOString();
      for (const open of openItemsFor(s, phone)) {
        open.status = 'superseded';
        open.updatedAt = now.toISOString();
      }
      s.stats.stops += 1;
    }
    for (const item of newItems) {
      if (s.items[item.id]) continue;
      if (s.handled[item.phone] === item.basedOnSid && !stops.includes(item.phone)) continue;
      // Item novo substitui o que estava aberto para o mesmo número.
      for (const open of openItemsFor(s, item.phone)) {
        open.status = 'superseded';
        open.updatedAt = now.toISOString();
      }
      s.items[item.id] = item;
      if (item.status === 'draft') s.stats.drafted += 1;
      if (item.status === 'needs_dany') {
        s.stats.handoffs += 1;
        if (item.kind === 'call_request') s.stats.callRequests += 1;
        alerts.push(item);
      }
    }
    for (const [phone, sid] of Object.entries(handledUpdates)) s.handled[phone] = sid;
  });

  if (settings.ownerAlerts) {
    for (const item of alerts.slice(0, 3)) {
      try {
        await deps.alertOwners(ownerAlertText(item));
      } catch {
        result.errors += 1;
      }
    }
  }

  // ---------- 1b) ligação da IA quando a cliente pede (só com a chave ligada) ----------
  if (
    deps.placeCall &&
    settings.autoCallOnRequest &&
    settings.smsMode === 'auto_delay' &&
    isWithinSendingWindow(now, windowFromSettings(settings))
  ) {
    for (const item of alerts.filter((i) => i.kind === 'call_request' && !i.phone.startsWith('fb:')).slice(0, 2)) {
      const { result: claimed } = await deps.store.update(day, (s) => {
        const it = s.items[item.id];
        if (!it || it.callAt || s.stopped[it.phone]) return false;
        it.callAt = 'calling';
        return true;
      });
      if (!claimed) continue;
      try {
        const call = await deps.placeCall(item);
        await deps.store.update(day, (s) => {
          const it = s.items[item.id];
          if (!it) return;
          it.callId = call.callId;
          it.callAt = new Date().toISOString();
          it.reasons = [...it.reasons, 'a IA ligou para ela'];
          it.updatedAt = new Date().toISOString();
        });
      } catch (err) {
        result.errors += 1;
        await deps.store.update(day, (s) => {
          const it = s.items[item.id];
          if (!it) return;
          delete it.callAt;
          it.error = err instanceof Error ? err.message.slice(0, 200) : 'a ligação falhou';
        });
      }
    }
  }

  // ---------- 1c) lead novo: 1ª mensagem sozinha (e-mail na hora; SMS no horário) ----------
  if (settings.autoFirstEmail || settings.autoFirstSms) {
    // Primeira rodada com a chave ligada: só leads que chegarem daqui para frente.
    if (!state.autoFirstSince) {
      await deps.store.update(day, (s) => {
        if (!s.autoFirstSince) s.autoFirstSince = now.toISOString();
      });
    }
    const fresh = await deps.store.read(day);
    const since = fresh.autoFirstSince || now.toISOString();
    const win = windowForKind('first', settings);
    const inWindow = isWithinSendingWindow(now, win);
    const firsts = Object.values(fresh.items).filter((i) => i.kind === 'first' && i.status === 'draft' && i.createdAt >= since);
    let emailsNow = 0;
    for (const item of firsts) {
      const blockedPhone = Boolean(item.phone && (fresh.stopped[item.phone] || isTakenOver(fresh, item.phone, now)));
      const thread = item.phone ? byPhone.get(item.phone) : undefined;
      if (thread && thread.messages.length > 0) continue; // já houve SMS: não é mais 1ª mensagem
      // SMS sai sozinho no horário: no horário o e-mail só vai se o SMS falhar (seção 2b).
      const smsAuto = settings.autoFirstSms && Boolean(item.phone) && !blockedPhone;
      const wantEmail =
        settings.autoFirstEmail &&
        Boolean(item.email) &&
        !item.emailSentAt &&
        !fresh.emailStopped[item.email || ''] &&
        !(smsAuto && inWindow) &&
        Boolean(deps.sendEmail) &&
        !emailFooterProblem(settings.emailFooterAddress) &&
        emailsNow < MAX_FAIL_EMAILS_PER_TICK;
      if (wantEmail && deps.sendEmail) {
        const { result: claimed } = await deps.store.update(day, (s) => {
          const it = s.items[item.id];
          if (!it || it.status !== 'draft' || it.emailSentAt) return false;
          it.emailSentAt = 'sending';
          it.updatedAt = now.toISOString();
          return true;
        });
        if (claimed) {
          try {
            await deps.sendEmail(item.email || '', item.draftEn, settings.emailFooterAddress);
            emailsNow += 1;
            await deps.store.update(day, (s) => {
              const it = s.items[item.id];
              if (!it) return;
              it.emailSentAt = new Date().toISOString();
              it.reasons = [...it.reasons, 'lead novo: 1ª mensagem foi por e-mail na hora'];
              if (!it.phone) {
                it.status = 'sent';
                it.sentBy = 'automático (e-mail)';
              }
              it.updatedAt = new Date().toISOString();
            });
          } catch (err) {
            result.errors += 1;
            await deps.store.update(day, (s) => {
              const it = s.items[item.id];
              if (it && it.emailSentAt === 'sending') {
                delete it.emailSentAt;
                it.error = err instanceof Error ? err.message.slice(0, 200) : 'erro ao enviar e-mail';
              }
            });
          }
        }
      }
      if (smsAuto && !item.scheduledBy) {
        await deps.store.update(day, (s) => {
          const it = s.items[item.id];
          if (!it || it.status !== 'draft' || it.scheduledBy) return;
          it.scheduledBy = 'automático';
          it.sendAfter = (inWindow ? now : nextWindowOpening(now, win)).toISOString();
          it.updatedAt = now.toISOString();
        });
      }
    }
    result.emailsSent = (result.emailsSent || 0) + emailsNow;
  }

  // ---------- 2) envio automático (modo automático) e AGENDADO pela dona (qualquer modo) ----------
  const hasScheduled = Object.values((await deps.store.read(day)).items).some((i) => i.status === 'draft' && i.scheduledBy);
  if (settings.smsMode === 'auto_delay' || hasScheduled) {
    const fresh = await deps.store.read(day);
    const due = Object.values(fresh.items).filter(
      (i) =>
        i.status === 'draft' &&
        i.sendAfter &&
        Date.parse(i.sendAfter) <= now.getTime() &&
        (i.scheduledBy || fresh.settings.smsMode === 'auto_delay')
    );
    for (const item of due) {
      const thread = byPhone.get(item.phone);
      const latestSid = thread ? [...thread.messages].sort((a, b) => a.at.localeCompare(b.at)).pop()?.sid : '';
      const block = sendBlockReason({
        now,
        window: windowForKind(item.kind, fresh.settings),
        paused: fresh.settings.paused || (!item.scheduledBy && fresh.settings.smsMode !== 'auto_delay'),
        sentTodayToContact: fresh.stats.perContact[item.phone] || 0,
        sentTodayTotal: fresh.stats.autoSent,
        dailyCap: fresh.settings.dailyCap,
        perContactCap: fresh.settings.perContactCap,
        previousOutbound: (thread?.messages || []).filter((m) => m.direction === 'out').map((m) => m.body),
        text: item.draftEn,
        // 1ª mensagem: muda se já apareceu qualquer SMS com o número.
        threadChanged: item.kind === 'first' ? Boolean(thread && thread.messages.length > 0) : !thread || latestSid !== item.basedOnSid,
        optedOut: Boolean(fresh.stopped[item.phone]) || Boolean(thread?.optedOut),
        takenOver: isTakenOver(fresh, item.phone, now),
        // Resposta a quem escreveu primeiro (até 2 h) sai em qualquer horário; 1ª mensagem e seguimento não.
        replyToRecentClient: item.kind === 'reply' && Boolean(thread && clientWroteRecently(thread.messages, now)),
      });
      if (block) {
        result.autoBlocked += 1;
        const outOfHours = !isWithinSendingWindow(now, windowForKind(item.kind, fresh.settings));
        await deps.store.update(day, (s) => {
          const it = s.items[item.id];
          if (!it || it.status !== 'draft') return;
          it.autoBlockedReason = block;
          it.updatedAt = now.toISOString();
          // Fora do horário espera a próxima janela; o resto vira aprovação da dona.
          if (!outOfHours) {
            it.sendAfter = null;
            delete it.scheduledBy;
          }
        });
        continue;
      }
      // Reserva o envio (outra rodada não pega o mesmo).
      const { result: claimed } = await deps.store.update(day, (s) => {
        const it = s.items[item.id];
        if (!it || it.status !== 'draft' || !it.sendAfter) return false;
        it.status = 'sending';
        it.updatedAt = now.toISOString();
        return true;
      });
      if (!claimed) continue;
      try {
        const sent = await deps.sendSms(item.phone, item.draftEn);
        result.autoSent += 1;
        await deps.store.update(day, (s) => {
          const it = s.items[item.id];
          if (it) {
            it.status = 'sent';
            it.sentBy = it.scheduledBy && it.scheduledBy !== 'automático' ? `${it.scheduledBy} (agendado)` : 'automático';
            it.sentSid = sent.sid;
            it.updatedAt = new Date().toISOString();
          }
          s.stats.autoSent += 1;
          s.stats.perContact[item.phone] = (s.stats.perContact[item.phone] || 0) + 1;
        });
      } catch (err) {
        result.errors += 1;
        await deps.store.update(day, (s) => {
          const it = s.items[item.id];
          if (it) {
            it.status = 'needs_dany';
            it.error = err instanceof Error ? err.message.slice(0, 200) : 'erro ao enviar';
            it.updatedAt = new Date().toISOString();
          }
        });
      }
    }
  }

  // ---------- 2b) SMS não chegou: manda o mesmo texto por e-mail (uma vez por lead) ----------
  if (settings.autoEmailOnSmsFail && deps.sendEmail && deps.emailFor && !emailFooterProblem(settings.emailFooterAddress)) {
    // Primeira rodada desta versão: marca "a partir de agora". SMS que falhou antes já foi tratado na mão.
    if (!state.emailOnFailSince) {
      await deps.store.update(day, (s) => {
        if (!s.emailOnFailSince) s.emailOnFailSince = now.toISOString();
      });
    }
    const fresh = await deps.store.read(day);
    const since = Date.parse(fresh.emailOnFailSince || now.toISOString());
    let sentNow = 0;
    for (const thread of threads) {
      if (sentNow >= MAX_FAIL_EMAILS_PER_TICK) break;
      if (thread.phone.startsWith('fb:') || thread.optedOut || fresh.stopped[thread.phone]) continue;
      const failed = smsFailedWithoutReply(thread.messages, now);
      if (!failed || Date.parse(failed.at) < since) continue;
      // Já foi e-mail para esse número por outro caminho (botão "Enviar e-mail" do cartão).
      if (Object.values(fresh.items).some((i) => i.emailSentAt && phoneKey(i.phone) === phoneKey(thread.phone) && i.emailSentAt >= failed.at)) continue;
      const mark = fresh.emailedOnFail[thread.phone] || '';
      if (mark && !mark.startsWith('falhou:')) continue;
      if (mark.startsWith('falhou:') && now.getTime() - Date.parse(mark.slice(7)) < FAIL_EMAIL_RETRY_MS) continue;
      const email = await deps.emailFor(thread.phone, fresh).catch(() => '');
      if (!email || fresh.emailStopped[email]) continue;
      const { result: claimed } = await deps.store.update(day, (s) => {
        const m = s.emailedOnFail[thread.phone] || '';
        if (m && !m.startsWith('falhou:')) return false;
        s.emailedOnFail[thread.phone] = now.toISOString();
        return true;
      });
      if (!claimed) continue;
      try {
        const sent = await deps.sendEmail(email, failed.body, settings.emailFooterAddress);
        sentNow += 1;
        const iso = new Date().toISOString();
        const leadName = thread.name || (await deps.leadNameFor(thread.phone).catch(() => ''));
        await deps.store.update(day, (s) => {
          const id = `email-${newId(thread.phone, failed.sid)}`;
          s.items[id] = {
            id,
            phone: thread.phone,
            kind: 'failed',
            status: 'sent',
            reasons: ['SMS não chegou: o mesmo texto foi por e-mail'],
            clientText: '',
            clientTextPt: '',
            basedOnSid: failed.sid,
            followUpStep: null,
            draftEn: failed.body,
            draftPt: '',
            leadName,
            email,
            emailSentAt: iso,
            sendAfter: null,
            autoBlockedReason: '',
            sentBy: 'automático (e-mail)',
            sentSid: sent.id,
            error: '',
            createdAt: iso,
            updatedAt: iso,
          };
        });
      } catch (err) {
        result.errors += 1;
        await deps.store.update(day, (s) => {
          s.emailedOnFail[thread.phone] = `falhou:${now.toISOString()}`;
        });
        console.error('Atendimento: e-mail após SMS falho não saiu:', err instanceof Error ? err.message : err);
      }
    }
    result.emailsSent = (result.emailsSent || 0) + sentNow;
  }

  // ---------- 3) limpeza e resumo ----------
  await deps.store.update(day, (s) => {
    for (const it of Object.values(s.items)) {
      if (it.status === 'sending' && now.getTime() - Date.parse(it.updatedAt) > STUCK_SENDING_MS) {
        it.status = 'needs_dany';
        it.error = 'envio automático não confirmou: confira a conversa antes de mandar de novo';
        it.updatedAt = now.toISOString();
      }
    }
    s.lastTickAt = now.toISOString();
    s.lastTickSummary = `${result.drafts} rascunho(s), ${result.handoffs} para a ${deps.senderName}, ${result.autoSent} enviado(s) sozinho(s)${result.emailsSent ? `, ${result.emailsSent} e-mail(s) por SMS que não chegou` : ''}`;
  });

  return result;
}
