import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

const PROJECT_ID = 'gen-lang-client-0389558667';
const WORKSPACE_ID = 'dany_clean_pro';

function validLeadPayload(overrides: Record<string, unknown> = {}) {
  return {
    workspaceId: WORKSPACE_ID,
    schemaVersion: 4,
    recordVersion: 1,
    updatedAt: '2026-11-26T09:00:00.000Z',
    serverUpdatedAt: serverTimestamp(),
    updatedByEmail: 'wagnergoisoficial@gmail.com',
    id: 'lead_1732610000000_ab12c',
    createdAt: '2026-11-26T09:00:00.000Z',
    clientName: 'Sarah Miller',
    phone: '2035550199',
    email: 'sarah@example.com',
    streetAddress: '123 Main St',
    zipCode: '06901',
    city: 'Stamford',
    desiredDate: 'Next Tuesday',
    bestContact: 'WhatsApp',
    origin: 'Facebook',
    adCode: 'FB-01',
    notes: '2 dogs',
    squareFeet: 1200,
    houseLabel: '2 quartos, 2 banheiros',
    effectiveHouseLabel: '2 quartos, 2 banheiros',
    serviceType: 'recorrente',
    frequency: 'quinzenal',
    visitaAvulsaOption: null,
    houseCondition: 'padrao',
    petsOption: 'um',
    tablePricePrimary: 190,
    promoPercent: null,
    promoName: '',
    finalPricePrimary: 190,
    tablePriceRecurring: 130,
    finalPriceRecurring: 130,
    aiConfidence: null,
    aiEstado: null,
    status: 'Enviado',
    lossReason: '',
    stage: 'Orçamento enviado',
    objection: null,
    concession: null,
    followUpStep: 2,
    nextFollowUpDate: '2026-11-28',
    firstOutboundAt: '2026-11-26T09:00:00.000Z',
    firstInboundAt: null,
    lastOutboundAt: '2026-11-26T09:00:00.000Z',
    lastInboundAt: null,
    consecutiveOutboundCount: 1,
    blockedUntilDate: null,
    hibernateUntilDate: null,
    priceAlreadySent: true,
    lastGeneratedMessage: null,
    interactionHistory: [],
    mapsInsight: null,
    dayOption1: 'Tuesday',
    dayOption2: 'Thursday',
    ...overrides,
  };
}

async function runTests() {
  const rules = readFileSync('./firestore.rules', 'utf8');
  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: '127.0.0.1',
      port: 8080,
    },
  });

  try {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'workspaces', WORKSPACE_ID), {
        workspaceId: WORKSPACE_ID,
        name: 'Dany Clean Pro',
        ownerEmail: 'wagnergoisoficial@gmail.com',
        schemaVersion: 1,
        recordVersion: 1,
        updatedByEmail: 'wagnergoisoficial@gmail.com',
        serverUpdatedAt: serverTimestamp(),
      });
    });

    const ownerDb = testEnv
      .authenticatedContext('uid-owner', {
        email: 'wagnergoisoficial@gmail.com',
        email_verified: true,
      })
      .firestore();

    const businessDb = testEnv
      .authenticatedContext('uid-dany', {
        email: 'danycleanenpro@gmail.com',
        email_verified: true,
      })
      .firestore();

    const unauthDb = testEnv.unauthenticatedContext().firestore();

    const attackerDb = testEnv
      .authenticatedContext('uid-attacker', {
        email: 'attacker@gmail.com',
        email_verified: true,
      })
      .firestore();

    const unverifiedSpoofDb = testEnv
      .authenticatedContext('uid-spoof', {
        email: 'wagnergoisoficial@gmail.com',
        email_verified: false,
      })
      .firestore();

    // Authorized create & read
    await assertSucceeds(
      setDoc(
        doc(ownerDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_1732610000000_ab12c'),
        validLeadPayload()
      )
    );
    await assertSucceeds(
      getDoc(doc(businessDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_1732610000000_ab12c'))
    );

    // Atualização válida (caminho que o app usa): Dany muda a etapa e o histórico
    const historyEntries = Array.from({ length: 40 }, (_, i) => ({
      at: `2026-12-0${(i % 9) + 1}T10:00:00.000Z`,
      direction: i % 2 === 0 ? 'out' : 'in',
      text: `Mensagem ${i} `.repeat(10),
    }));
    await assertSucceeds(
      setDoc(
        doc(businessDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_1732610000000_ab12c'),
        validLeadPayload({
          recordVersion: 2,
          updatedByEmail: 'danycleanenpro@gmail.com',
          stage: 'Agendado',
          status: 'Fechou',
          followUpStep: 'hibernar',
          interactionHistory: historyEntries,
          mapsInsight: { durationText: '25 min', distanceText: '12 mi' },
          lastGeneratedMessage: { text: 'Hi!', createdAt: '2026-12-01T10:00:00.000Z' },
          concession: { kind: 'desconto', percent: 10 },
        })
      )
    );

    console.log('OK: atualização válida');

    // Conta do Herminio: lê e grava como as outras da lista; sem e-mail confirmado, não.
    const herminioDb = testEnv
      .authenticatedContext('uid-herminio', {
        email: 'hmacamo@estudantes.unisced.edu.mz',
        email_verified: true,
      })
      .firestore();
    await assertSucceeds(
      getDoc(doc(herminioDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_1732610000000_ab12c'))
    );
    await assertSucceeds(
      setDoc(
        doc(herminioDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_herminio_1'),
        validLeadPayload({
          id: 'lead_herminio_1',
          updatedByEmail: 'hmacamo@estudantes.unisced.edu.mz',
        })
      )
    );
    const herminioUnverifiedDb = testEnv
      .authenticatedContext('uid-herminio-2', {
        email: 'hmacamo@estudantes.unisced.edu.mz',
        email_verified: false,
      })
      .firestore();
    await assertFails(
      getDoc(doc(herminioUnverifiedDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_1732610000000_ab12c'))
    );
    console.log('OK: conta do Herminio');
    // Lote de 10 leads (o app grava em lotes de até 10)
    const batch = writeBatch(ownerDb);
    for (let i = 0; i < 10; i++) {
      const id = `lead_batch_${i}`;
      batch.set(
        doc(ownerDb, 'workspaces', WORKSPACE_ID, 'leads', id),
        validLeadPayload({ id, interactionHistory: historyEntries })
      );
    }
    await assertSucceeds(batch.commit());

    console.log('OK: lote');
    // Conta fora da lista não grava lead
    await assertFails(
      setDoc(
        doc(attackerDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_attacker'),
        validLeadPayload({ id: 'lead_attacker', updatedByEmail: 'attacker@gmail.com' })
      )
    );

    // Campo obrigatório faltando
    const { clientName: _omit, ...missingName } = validLeadPayload({ id: 'lead_missing' });
    await assertFails(
      setDoc(doc(ownerDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_missing'), missingName)
    );

    // Etapa inválida
    await assertFails(
      setDoc(
        doc(ownerDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_bad_stage'),
        validLeadPayload({ id: 'lead_bad_stage', stage: 'Novo; drop' })
      )
    );

    // Dirty Dozen 1: Unauthenticated read
    await assertFails(
      getDoc(doc(unauthDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_1732610000000_ab12c'))
    );

    // Dirty Dozen 2: Non-allowlisted authenticated user
    await assertFails(
      getDoc(doc(attackerDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_1732610000000_ab12c'))
    );

    // Dirty Dozen 3: Email spoofing with email_verified: false
    await assertFails(
      setDoc(
        doc(unverifiedSpoofDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_spoof'),
        validLeadPayload({ id: 'lead_spoof' })
      )
    );

    // Dirty Dozen 4: Shadow / ghost field
    await assertFails(
      setDoc(
        doc(ownerDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_ghost'),
        validLeadPayload({ id: 'lead_ghost', isAdmin: true })
      )
    );

    // Dirty Dozen 5: ID poisoning
    await assertFails(
      setDoc(
        doc(ownerDb, 'workspaces', WORKSPACE_ID, 'leads', 'bad id with spaces'),
        validLeadPayload({ id: 'bad id with spaces' })
      )
    );

    // Dirty Dozen 6: Workspace mismatch
    await assertFails(
      setDoc(
        doc(ownerDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_ws_mismatch'),
        validLeadPayload({ id: 'lead_ws_mismatch', workspaceId: 'other_workspace' })
      )
    );

    // Dirty Dozen 7: Client-forged serverUpdatedAt
    await assertFails(
      setDoc(
        doc(ownerDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_ts'),
        validLeadPayload({ id: 'lead_ts', serverUpdatedAt: new Date() })
      )
    );

    // Dirty Dozen 8: Version rollback on update
    await assertFails(
      updateDoc(doc(ownerDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_1732610000000_ab12c'), {
        recordVersion: 1,
        serverUpdatedAt: serverTimestamp(),
      })
    );

    // Dirty Dozen 9: Immutable createdAt tampering
    await assertFails(
      updateDoc(doc(ownerDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_1732610000000_ab12c'), {
        createdAt: '2020-01-01T00:00:00.000Z',
        recordVersion: 2,
        serverUpdatedAt: serverTimestamp(),
      })
    );

    // Dirty Dozen 10: Invalid enum injection
    await assertFails(
      setDoc(
        doc(ownerDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_enum'),
        validLeadPayload({ id: 'lead_enum', status: 'Hacked' })
      )
    );

    // Dirty Dozen 11: Oversized notes string (> 6000)
    await assertFails(
      setDoc(
        doc(ownerDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_huge'),
        validLeadPayload({ id: 'lead_huge', notes: 'x'.repeat(6001) })
      )
    );

    // Dirty Dozen 12: updatedByEmail spoofing
    await assertFails(
      setDoc(
        doc(ownerDb, 'workspaces', WORKSPACE_ID, 'leads', 'lead_email_spoof'),
        validLeadPayload({
          id: 'lead_email_spoof',
          updatedByEmail: 'danycleanenpro@gmail.com',
        })
      )
    );

    // Pricing settings: 8 tiers succeeds, 7 tiers fails
    const validTiers = [
      { id: '1q_1b', label: '1 quarto, 1 banheiro', refSqFt: 700, semanal: 100, quinzenal: 110, mensal: 150, primeiraLimpeza: 150, deepClean: 240 },
      { id: '1q_2b', label: '1 quarto, 2 banheiros', refSqFt: 800, semanal: 110, quinzenal: 115, mensal: 135, primeiraLimpeza: 160, deepClean: 260 },
      { id: '2q_1b', label: '2 quartos, 1 banheiro', refSqFt: 900, semanal: 110, quinzenal: 120, mensal: 135, primeiraLimpeza: 170, deepClean: 280 },
      { id: '2q_2b', label: '2 quartos, 2 banheiros', refSqFt: 1100, semanal: 120, quinzenal: 130, mensal: 150, primeiraLimpeza: 190, deepClean: 320 },
      { id: '3q_2b', label: '3 quartos, 2 banheiros', refSqFt: 1400, semanal: 135, quinzenal: 150, mensal: 175, primeiraLimpeza: 230, deepClean: 390 },
      { id: '3q_3b', label: '3 quartos, 3 banheiros', refSqFt: 1700, semanal: 150, quinzenal: 165, mensal: 195, primeiraLimpeza: 260, deepClean: 440 },
      { id: '4q_2_3b', label: '4 quartos, 2-3 banheiros', refSqFt: 2000, semanal: 165, quinzenal: 180, mensal: 210, primeiraLimpeza: 290, deepClean: 490 },
      { id: '5q_3pb', label: '5 quartos, 3+ banheiros', refSqFt: 2600, semanal: 200, quinzenal: 220, mensal: 255, primeiraLimpeza: 360, deepClean: 700 },
    ];
    const basePricing = {
      workspaceId: WORKSPACE_ID,
      schemaVersion: 4,
      recordVersion: 1,
      updatedAt: '2026-11-26T09:00:00.000Z',
      serverUpdatedAt: serverTimestamp(),
      updatedByEmail: 'wagnergoisoficial@gmail.com',
      tiers: validTiers,
      moveInOutPercent: 10,
      conditionModeratePercent: 10,
      conditionHeavyPercent: 25,
      petOnePrice: 10,
      petTwoPlusPrice: 20,
      deepCleanRangeMarginPercent: 20,
      defaultDayOption1: 'Tuesday',
      defaultDayOption2: 'Thursday',
      cityFixedDays: [{ city: 'Stamford', weekday: 'Thursday' }],
      serviceBaseLocation: 'Stamford, CT 06901',
      serviceMaxRadiusMiles: 35,
      servedCities: ['Stamford', 'Norwalk'],
      companyFacts: 'Dany Clean Pro',
      extras: { forno: 35, geladeira: 35, janelaPorUnidade: 15, armarios: 40, roupaDeCama: 10 },
      visitaAvulsa: { fogaoEForno: 90, geladeira: 90, fornoEGeladeira: 125, soJanelasMinimo: 90 },
      negotiation: {
        competitiveDiscountPercent: 10,
        minimumFloorPercent: 20,
        twoHourPackagePrice: 140,
        defaultHibernateDate: '2027-03-20',
        seasonalPromo: { active: false, name: 'Spring Refresh', percent: 15, expiresAt: '' },
      },
    };
    await assertFails(
      setDoc(
        doc(ownerDb, 'workspaces', WORKSPACE_ID, 'settings', 'pricing'),
        { ...basePricing, tiers: validTiers.slice(0, 7) }
      )
    );
    await assertSucceeds(
      setDoc(
        doc(ownerDb, 'workspaces', WORKSPACE_ID, 'settings', 'pricing'),
        basePricing
      )
    );

    // Financeiro das casas
    const jobId = 'fj_evt123';
    const jobRef = (dbx: any, id = jobId) => doc(dbx, 'workspaces', WORKSPACE_ID, 'financeJobs', id);
    const validJob = (email: string, overrides: Record<string, unknown> = {}) => ({
      workspaceId: WORKSPACE_ID,
      schemaVersion: 1,
      updatedByEmail: email,
      serverUpdatedAt: serverTimestamp(),
      id: jobId,
      dateKey: '2026-12-10',
      clientName: 'TESTE Cliente',
      city: 'Stamford',
      amount: 190,
      status: 'limpa',
      source: 'agenda',
      calendarEventId: 'evt123',
      leadId: null,
      timeLabel: '09:00',
      doneAt: '2026-12-10T15:00:00.000Z',
      doneByEmail: email,
      notes: '',
      isTest: true,
      createdAt: '2026-12-10T15:00:00.000Z',
      updatedAt: '2026-12-10T15:00:00.000Z',
      ...overrides,
    });
    await assertSucceeds(setDoc(jobRef(businessDb), validJob('danycleanenpro@gmail.com')));
    await assertSucceeds(getDoc(jobRef(ownerDb)));
    await assertSucceeds(setDoc(jobRef(ownerDb), validJob('wagnergoisoficial@gmail.com', { status: 'pendente', doneAt: null })));
    await assertFails(getDoc(jobRef(attackerDb)));
    await assertFails(getDoc(jobRef(unauthDb)));
    await assertFails(getDoc(jobRef(unverifiedSpoofDb)));
    await assertFails(setDoc(jobRef(attackerDb), validJob('attacker@gmail.com')));
    await assertFails(setDoc(jobRef(ownerDb), validJob('danycleanenpro@gmail.com')));
    await assertFails(setDoc(jobRef(ownerDb), validJob('wagnergoisoficial@gmail.com', { amount: -5 })));
    await assertFails(setDoc(jobRef(ownerDb), validJob('wagnergoisoficial@gmail.com', { status: 'pago' })));
    await assertFails(setDoc(jobRef(ownerDb), validJob('wagnergoisoficial@gmail.com', { extra: 'x' })));
    await assertFails(setDoc(jobRef(ownerDb, 'fj_outro'), validJob('wagnergoisoficial@gmail.com')));
    await assertFails(deleteDoc(jobRef(ownerDb)));
    const paid = { paymentStatus: 'pago', paidAmount: 190, tipAmount: 20, paymentMethod: 'zelle', paidDateKey: '2026-12-10', paidAt: '2026-12-10T16:00:00.000Z' };
    await assertSucceeds(setDoc(jobRef(businessDb), validJob('danycleanenpro@gmail.com', paid)));
    await assertSucceeds(setDoc(jobRef(ownerDb), validJob('wagnergoisoficial@gmail.com', { paymentStatus: 'aguardando', paidAmount: null, tipAmount: 0, paymentMethod: null, paidDateKey: null, paidAt: null })));
    await assertFails(setDoc(jobRef(ownerDb), validJob('wagnergoisoficial@gmail.com', { ...paid, tipAmount: -1 })));
    await assertFails(setDoc(jobRef(ownerDb), validJob('wagnergoisoficial@gmail.com', { ...paid, paymentMethod: 'bitcoin' })));
    await assertFails(setDoc(jobRef(ownerDb), validJob('wagnergoisoficial@gmail.com', { ...paid, paymentStatus: 'talvez' })));
    await assertFails(setDoc(jobRef(ownerDb), validJob('wagnergoisoficial@gmail.com', { ...paid, paidDateKey: 'ontem' })));
    await assertFails(setDoc(jobRef(attackerDb), validJob('attacker@gmail.com', paid)));
    console.log('OK: financeiro');

    // Pagamento de Helper
    const hpRef = (dbx: any, id = 'hp_1') => doc(dbx, 'workspaces', WORKSPACE_ID, 'helperPayments', id);
    const validHp = (email: string, overrides: Record<string, unknown> = {}) => ({
      workspaceId: WORKSPACE_ID, schemaVersion: 1, updatedByEmail: email, serverUpdatedAt: serverTimestamp(),
      id: 'hp_1', helperId: null, helperName: 'TESTE Helper', workDateKey: '2026-12-10',
      houses: ['TESTE Ana'], jobIds: ['fj_evt123'], amount: 120, tipAmount: 10, paymentMethod: 'zelle',
      paidDateKey: '2026-12-10', notes: '', receiptNumber: 'R-20261210-01', status: 'pago', isTest: true,
      createdByEmail: email, createdAt: '2026-12-10T18:00:00.000Z', updatedAt: '2026-12-10T18:00:00.000Z',
      ...overrides,
    });
    await assertSucceeds(setDoc(hpRef(businessDb), validHp('danycleanenpro@gmail.com')));
    await assertSucceeds(getDoc(hpRef(ownerDb)));
    await assertSucceeds(setDoc(hpRef(ownerDb), validHp('wagnergoisoficial@gmail.com', { status: 'removido' })));
    await assertFails(getDoc(hpRef(attackerDb)));
    await assertFails(getDoc(hpRef(unauthDb)));
    await assertFails(setDoc(hpRef(attackerDb), validHp('attacker@gmail.com')));
    await assertFails(setDoc(hpRef(ownerDb), validHp('danycleanenpro@gmail.com')));
    await assertFails(setDoc(hpRef(ownerDb), validHp('wagnergoisoficial@gmail.com', { amount: -1 })));
    await assertFails(setDoc(hpRef(ownerDb), validHp('wagnergoisoficial@gmail.com', { paymentMethod: 'pix' })));
    await assertFails(setDoc(hpRef(ownerDb), validHp('wagnergoisoficial@gmail.com', { helperName: '' })));
    await assertFails(setDoc(hpRef(ownerDb), validHp('wagnergoisoficial@gmail.com', { extra: 1 })));
    await assertFails(setDoc(hpRef(ownerDb, 'hp_2'), validHp('wagnergoisoficial@gmail.com')));
    await assertFails(deleteDoc(hpRef(ownerDb)));
    console.log('OK: pagamento de helper');

    // Lançamentos avulsos (despesas e entradas extras)
    const cxRef = (dbx: any, id = 'cx_1') => doc(dbx, 'workspaces', WORKSPACE_ID, 'cashEntries', id);
    const validCx = (email: string, overrides: Record<string, unknown> = {}) => ({
      workspaceId: WORKSPACE_ID, schemaVersion: 1, updatedByEmail: email, serverUpdatedAt: serverTimestamp(),
      id: 'cx_1', kind: 'saida', dateKey: '2026-12-10', description: 'TESTE produtos', category: 'produtos',
      amount: 45.5, paymentMethod: 'cartao', notes: '', status: 'ativo', isTest: true,
      createdByEmail: email, createdAt: '2026-12-10T18:00:00.000Z', updatedAt: '2026-12-10T18:00:00.000Z',
      ...overrides,
    });
    await assertSucceeds(setDoc(cxRef(businessDb), validCx('danycleanenpro@gmail.com')));
    await assertSucceeds(getDoc(cxRef(ownerDb)));
    await assertSucceeds(setDoc(cxRef(ownerDb), validCx('wagnergoisoficial@gmail.com', { status: 'removido' })));
    await assertSucceeds(setDoc(cxRef(ownerDb), validCx('wagnergoisoficial@gmail.com', { kind: 'entrada', category: 'servico_extra', paymentMethod: null })));
    await assertFails(getDoc(cxRef(attackerDb)));
    await assertFails(getDoc(cxRef(unauthDb)));
    await assertFails(setDoc(cxRef(attackerDb), validCx('attacker@gmail.com')));
    await assertFails(setDoc(cxRef(ownerDb), validCx('danycleanenpro@gmail.com')));
    await assertFails(setDoc(cxRef(ownerDb), validCx('wagnergoisoficial@gmail.com', { amount: -1 })));
    await assertFails(setDoc(cxRef(ownerDb), validCx('wagnergoisoficial@gmail.com', { kind: 'emprestimo' })));
    await assertFails(setDoc(cxRef(ownerDb), validCx('wagnergoisoficial@gmail.com', { category: 'cassino' })));
    await assertFails(setDoc(cxRef(ownerDb), validCx('wagnergoisoficial@gmail.com', { paymentMethod: 'pix' })));
    await assertFails(setDoc(cxRef(ownerDb), validCx('wagnergoisoficial@gmail.com', { description: '' })));
    await assertFails(setDoc(cxRef(ownerDb), validCx('wagnergoisoficial@gmail.com', { extra: 1 })));
    await assertFails(setDoc(cxRef(ownerDb, 'cx_2'), validCx('wagnergoisoficial@gmail.com')));
    await assertFails(deleteDoc(cxRef(ownerDb)));
    console.log('OK: lançamentos');

    assert.ok(true, 'All Firestore security rule assertions passed');
    console.log('Firestore rules emulator tests: ALL PASSED');
  } finally {
    await testEnv.cleanup();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
