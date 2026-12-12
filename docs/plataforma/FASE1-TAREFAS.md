# Fase 1: tarefas
Lista gerada a partir do plano (docs/plataforma/PLANO.md). Cada tarefa traz arquivos, dependências e critério de aceitação.

## P1-01: Ferramentas, emulador demo e CI do ramo
- Depende de: nada
- Arquivos: package.json, scripts/local.sh, firebase.json, src/utils/firebaseClient.ts, .gitignore, .github/workflows/plataforma-ci.yml (novo), bun.lock (apagar)

Criar os scripts npm: test (node --test nos testes de server/ e de shared/), test:rules e test:emu (os dois com npx -y firebase-tools@15 emulators:exec --only auth,firestore --project demo-plataforma) e typecheck (tsc --noEmit). O local.sh passa a usar o projeto demo-plataforma, com uma pasta de dados própria (.firebase-local-plataforma, no .gitignore). No modo emulador, o cliente inicializa com projectId demo-plataforma e nunca com o projeto real. Criar o CI do ramo, disparado por push em saas/** e por PR: npm ci --legacy-peer-deps, typecheck, vite build, testes do servidor, testes de regras com Java 21 e um teste de arranque, que sobe em produção contra o emulador e responde a um GET. Apagar o bun.lock, que diverge do package-lock.

**Aceitação e testes:** npm test, npm run test:rules e npm run local funcionam numa máquina limpa. Em modo local, nenhuma chamada sai para o projeto real (o projectId começa com demo-). O CI fica verde no ramo.

## P1-02: Testes de referência do texto da Dany (antes de refatorar)
- Depende de: P1-01
- Arquivos: server/tenant1Golden.test.ts (novo), server/fixtures/tenant1/ (novo: config, leads, saída esperada), scripts/tenant1/gerar-defaults.mjs (novo, esbuild como build-first-quote.mjs), scripts/tenant1/defaults.json (gerado)

Congelar hoje o texto que os clientes da Dany recebem. O teste roda a saída de buildServerFirstOffers do pacote server/generated/firstQuote.js para cerca de 10 leads de exemplo, com a configuração atual (DEFAULT_PRICING_CONFIG e a promoção da geladeira). Também guarda o resultado de humanizeClientText e do tratamento dos fatos da empresa. Gerar, por script e nunca à mão, o scripts/tenant1/defaults.json com os padrões atuais da Dany. A importação vai usar esse arquivo quando os padrões do código ficarem neutros.

**Aceitação e testes:** O teste passa no commit atual. Qualquer mudança no texto gerado com a configuração da Dany faz o teste falhar. Rodar o script duas vezes gera o mesmo defaults.json.

## P1-03: Planos e recursos num módulo compartilhado
- Depende de: nada
- Arquivos: shared/plans.ts (novo), shared/plans.test.ts (novo)

Criar um módulo sem imports, usado pelo servidor (./shared/plans.ts) e pelo cliente. Ele define: PlanId 'inicial' ou 'pro'; PlanStatus 'trialing', 'active', 'past_due' ou 'canceled'; Feature, com os valores ai, calendar, team, automations, sms, leadIntake e legacyIntegrations; PLAN_FEATURES; PLAN_LIMITS (members e aiActionsPerMonth); PLAN_LABELS, com os nomes comerciais num lugar só. A função featuresFor(plan, status) falha fechado: plano desconhecido ou cancelado não recebe nenhum recurso pago.

**Aceitação e testes:** Os testes cobrem os dois planos, os status past_due e canceled e um plano desconhecido. Nenhum recurso pago é liberado sem plano válido.

## P1-04: Regras do Firestore por associação e matriz de testes A × B
- Depende de: P1-01
- Arquivos: firestore.rules, firestore.rules.test.ts, security_spec.md (apagar), firebase-blueprint.json (apagar)

Trocar isAuthorizedUser, isValidWorkspaceId e workspaceExists por isVerified(), isMember(w) (exists em members/{uid}) e isOwner(w) (get no mesmo documento). Raiz: get para membros; list, create, update e delete negados. settings/pricing e o novo settings/profile, este com validador hasOnly: só owner grava. leads e helpers: membros gravam, só owner exclui. Financeiro e meta: membros. members, users, invites e private ficam sem match, ou seja, com negação padrão; deixar um comentário explicando. Remover /test/connection e as listas de e-mail. Manter em todos os validadores a exigência de workspaceId igual ao id do caminho.

**Aceitação e testes:** Semear a empresa A (dany_clean_pro) e a empresa B (id aleatório), cada uma com owner e staff. Para cada coleção: um membro de A lê e grava em A conforme o papel, e get, list, create, update e delete em B são negados. Conta verificada sem associação e membro não verificado são negados. Staff não grava configurações nem exclui. Ninguém grava na raiz, em members, users, invites ou private. Documento com workspaceId diferente do caminho é negado. Um lote de 10 leads passa (limite de 20 leituras).

## P1-05: Servidor exportável, ponto de entrada e Firestore obrigatório em produção
- Depende de: P1-01
- Arquivos: server.ts, start.ts (novo), server/googleCalendarOAuth.ts, server/gmailSender.ts, server/vapiCaller.ts, package.json, scripts/local.sh

O server.ts passa a exportar o app e um getDb() único, eliminando o segundo handle do googleCalendarOAuth. O start.ts faz o listen: usa o Vite em dev e o dist em produção. O fallback da SPA deixa de responder /api/*, que passa a dar 404 em JSON. O relógio interno só liga com INTERNAL_CLOCK=1. A credencial vem do ADC ou de FIREBASE_SERVICE_ACCOUNT_JSON, porque o DO não injeta arquivos. Em NODE_ENV=production sem credencial, o processo para com erro claro, em vez de usar só a memória. A dependência de K_SERVICE sai.

**Aceitação e testes:** npm run local funciona como antes. Os testes importam o app e sobem na porta 0. Em produção sem credencial, o processo sai com código diferente de 0. GET /api/nao-existe devolve 404 em JSON, não o index.html.

## P1-06: Autenticação por empresa: /api/me, cadastro da empresa, convites, papéis e plano
- Depende de: P1-03, P1-05
- Arquivos: server/tenancy.ts (novo), server/workspaceContext.ts (novo), server.ts, .env.example, server/tenancy.test.ts (novo)

verifyUser confere o token com verifyIdToken e exige email_verified. requireWorkspace lê X-Workspace-Id, confere members/{uid} e o plano na raiz, anexa req.workspace (id, role, plan, planStatus, features) e roda o resto do pedido no contexto da empresa (AsyncLocalStorage); currentWorkspace() lança erro fora de contexto. requireOwner protege as rotas de dona; requireFeature(feature) devolve 402 com code plan_required. GET /api/me: se users/{uid} existe, devolve empresa, papel, plano e nome; se não, e houver invites/{email}, uma transação cria member e users e apaga o convite; nos demais casos, devolve needsOnboarding. POST /api/workspaces exige conta verificada e sem empresa; uma transação cria a raiz (ownerUid, plan inicial, planStatus trialing, trialEndsAt em 14 dias, automationsEnabled false), members/{uid} como owner, users/{uid} e settings/profile, com businessName, senderName, state e timeZone validados. Apagar DEFAULT_ALLOWED_EMAILS, ALLOWED_USER_EMAILS e verifyAuthorizedIdToken. Trocar requireApiAuth por requireWorkspace em todas as rotas. Pôr requireOwner em /api/autopilot/settings, POST /api/autopilot/quote-config, PUT /api/promotions, /api/meta-crm/settings, /api/vapi/key e connect/disconnect de Agenda e Gmail. Pôr requireFeature('automations') nas rotas de SMS, Messenger, atendimento automático, Meta, Vapi, Gmail e respostas a leads, e requireFeature('ai') nas rotas de IA.

**Aceitação e testes:** Com os emuladores de Auth e Firestore: sem token, 401; e-mail não verificado, 403; sem cabeçalho, 400; cabeçalho de empresa alheia, 403; membro, 200 com papel e plano. Segundo cadastro da mesma conta, 409. Um convite só pode ser usado uma vez. Staff em rota de dona, 403. Recurso fora do plano, 402.

## P1-07: Dados privados do servidor por empresa
- Depende de: P1-06
- Arquivos: server/workspaceContext.ts, server/promotionsStore.ts, server/autopilotStore.ts, server/leadAlerts.ts, server/leadResponses.ts, server/metaCrm.ts, server/campaignDaily.ts, server/googleCalendarOAuth.ts, server/gmailSender.ts, server/vapiCaller.ts, server.ts, server/isolation.test.ts (novo)

privateDoc(wid, nome) aponta para workspaces/{wid}/private/{nome}. Cada fábrica de loja passa a receber o id da empresa: promoções, atendimento automático e contexto, avisos de lead, respostas a leads, Meta CRM, campanha, quoteConfig e as conexões de Agenda, Gmail e Vapi. O registro workspaceCtx(wid) guarda as lojas de cada empresa. As leituras de workspaces/dany_clean_pro/leads (server.ts:4237-4270) passam a usar o id do contexto. As conexões passam a ser cifradas com TENANT_SECRETS_KEY (campo keyId), e não mais com uma chave derivada do segredo do OAuth.

**Aceitação e testes:** Promoções salvas em A não aparecem em B. O estado do atendimento automático e o quoteConfig ficam separados por empresa. Há um teste que falha se aparecer collection('serverOnly') em server/ ou no server.ts.

## P1-08: Caches e travas em memória por empresa
- Depende de: P1-07
- Arquivos: server.ts, server/autopilot.ts, server/leadAlerts.ts, server/leadResponses.ts, server/metaCrm.ts, server/googleCalendarOAuth.ts, server/gmailSender.ts, server/facebookLeads.ts, server/facebookMessenger.ts, server/siteLeads.ts, server/isolation.test.ts

Mover para o contexto da empresa tudo o que hoje é estado do módulo. No server.ts: smsThreadsCache, lastWebhookAt, smsSendResults, messengerSendResults, quoteConfigCache, autopilotContextCache, quoteCalendarCache, leadNamesForAlert, leadRoundRunning e lastTestLeadAlertAt. Na Agenda: cachedToken e pendingRefresh. No Gmail: cached. Em leadAlerts: running, lastCheckAt, lastResult e lastTestAt. Em leadResponses: noReplyRunning. Também a fila de metaCrm, a trava running do autopilot.ts (com chave por empresa vinda dos deps) e os caches de Facebook, Messenger e feed do site. Esses caches só existem por desempenho e têm prazo de validade.

**Aceitação e testes:** Pedidos intercalados de A e B (Promise.all) recebem cada um a própria tabela e as próprias conversas, com a Twilio simulada via TWILIO_API_BASE_URL. O token da Agenda de A nunca é entregue a B. Uma rodada de A em andamento não faz a de B pular. currentWorkspace() fora de contexto lança erro.

## P1-09: Integrações resolvidas por empresa, sem padrões da Dany no código
- Depende de: P1-08
- Arquivos: server/integrations.ts (novo), server/integrations.test.ts (novo), server.ts, server/facebookLeads.ts, server/facebookMessenger.ts, server/metaCrm.ts, server/vapiCaller.ts, server/siteLeads.ts, server/leadAlerts.ts, server/campaignDaily.ts, .env.example

Criar integrationsFor(wid). Se wid for igual a LEGACY_WORKSPACE_ID, ela devolve, a partir do ambiente: Twilio, Meta (página, token, dataset), feed do site, telefones de alerta, ids da Vapi e a chave do relatório da agência. Para as demais empresas, lê private/integrations; na Fase 1 esse documento está vazio, então tudo fica como não configurado. getTwilioConfig, getMetaConfig e as demais funções leem do contexto. Apagar os padrões +12183575938, a página 466854713179419, o dataset 1096937758561129, os ids da Vapi e danycleanpro.com; o feed do site deixa de cair na LEAD_ALERT_KEY. O webhook /api/sms descobre a empresa pelo número To (por enquanto, só o número do ambiente leva à empresa legada), confere a assinatura com o token dela e limpa só o cache dela; número desconhecido dá 404. GET /api/campaign/daily fica preso à empresa legada e usa uma chave própria (CAMPAIGN_REPORT_KEY).

**Aceitação e testes:** Na empresa B, sem integrações, o status de SMS, Facebook, Gmail e Vapi aparece como não configurado, e o fetch simulado registra zero chamadas para a Twilio e para a Meta. A empresa legada continua usando o ambiente. Webhook com número To desconhecido dá 404; assinatura inválida dá 403.

## P1-10: Agendador único com lease por empresa
- Depende de: P1-09
- Arquivos: server/scheduler.ts (novo), server/scheduler.test.ts (novo), server.ts, start.ts, .env.example

POST /api/cron/tick, protegido por CRON_SECRET com comparação em tempo constante, substitui /api/autopilot/tick e /api/lead-alerts/check, que saem. Ele lista as empresas com automationsEnabled igual a true. Para cada uma, pega o lease private/lease_tick numa transação (cria o lease ou assume um vencido; validade de 4 minutos). Depois roda, dentro de runForWorkspace(wid) e com orçamento de tempo, o aviso de lead novo, a rodada de respostas e o atendimento automático, e solta o lease. A resposta traz só contagens. Com INTERNAL_CLOCK=1, o start.ts chama a mesma função a cada 60 s. /api/lead-responses/tick e /api/autopilot/tick-app continuam como estão, por empresa, chamadas pelo app aberto.

**Aceitação e testes:** Em duas chamadas sobrepostas, a segunda pula a empresa com lease ativo. Um lease vencido é assumido. Empresa sem automações é pulada. A rodada de A não toca nas lojas de B. Segredo errado dá 401.

## P1-11: Padrões neutros para empresas novas
- Depende de: P1-02, P1-07
- Arquivos: src/data/defaultPricing.ts, src/utils/storage.ts, server.ts, server/promotionRules.ts, server/promotionsStore.ts, server/generated/firstQuote.js (regerado), server/tenant1Golden.test.ts

O DEFAULT_PRICING_CONFIG fica neutro. Mantém as 8 faixas e os percentuais; companyFacts, servedCities, cityFixedDays e serviceBaseLocation ficam vazios; a data de hibernação passa a ser relativa (90 dias à frente). Os sanitizadores do storage.ts deixam de recorrer a Stamford e aos fatos da Dany. No servidor, sanitizeCompanyFactsForPrompt deixa de usar DEFAULT_COMPANY_FACTS: com os fatos vazios, o prompt diz que não há políticas cadastradas e marca a resposta para confirmação. As promoções passam a ter [] como padrão para todas as empresas. Regerar o pacote com npm run build:first-quote. O teste de referência passa a usar a configuração da Dany materializada em scripts/tenant1/defaults.json.

**Aceitação e testes:** O teste de referência da Dany continua igual byte a byte. O prompt e a primeira mensagem de uma empresa nova não contêm Connecticut, Stamford, 2,000, Zelle nem a geladeira. Uma empresa nova começa com promoções vazias. O CI Conferir 1ª mensagem fica verde.

## P1-12: Cliente: empresa ativa, caminhos e localStorage por empresa
- Depende de: P1-04, P1-06
- Arquivos: src/utils/workspace.ts (novo), src/utils/workspace.test.ts (novo), src/utils/firestoreSync.ts, src/utils/financeSync.ts, src/utils/storage.ts, src/data/defaultPricing.ts, src/hooks/useFinanceJobs.ts, src/hooks/useCloudRecords.ts, src/hooks/useLeadResponses.ts, src/hooks/useMessengerInbox.ts, src/utils/smsInbox.ts, src/utils/clientReminders.ts, src/utils/teamSchedule.ts, src/utils/claudeOrders.ts, src/utils/driveTimes.ts, src/utils/facebookLeads.ts, src/utils/metaCrm.ts, src/utils/testLead.ts, src/utils/financeJobs.ts, src/utils/helperPayments.ts, src/utils/cashEntries.ts, src/utils/apiClient.ts, src/utils/firebaseClient.ts, src/utils/googleCalendarAuth.ts

O workspace.ts define setActiveWorkspace, activeWorkspaceId() (lança erro se não houver empresa ativa), wsKey(base), que devolve ws:{id}:{base}, e clearWorkspaceStorage(id). Trocar WORKSPACE_ID por activeWorkspaceId() nos cerca de 70 usos. Apagar WORKSPACE_NAME, WORKSPACE_OWNER_EMAIL, ensureWorkspaceRoot (agora o servidor cria a raiz) e runSafeLocalToFirestoreMigration, junto com o backup pré-migração. Os cerca de 40 acessos ao localStorage passam por wsKey() no momento do uso; o tema continua global. O apiFetch envia X-Workspace-Id. No firebaseClient: a lista de e-mails dá lugar a isVerifiedUser, a sondagem /test/connection sai e o idioma dos e-mails passa a seguir o navegador. No googleCalendarAuth: sai o e-mail fixo da Dany (usa o calendarEmail da conexão) e sai o signInWithPopup de reserva, que trocava a usuária logada.

**Aceitação e testes:** O workspace.test.ts cobre o wsKey, a limpeza só do prefixo da empresa e o erro sem empresa ativa. Um teste varre o src/ e falha se achar acesso ao localStorage sem wsKey (exceto o tema) ou o texto dany_clean_pro. tsc e vite build passam sem erros.

## P1-13: Cliente: casca do app, cadastro da empresa, saída segura e cadeado de plano
- Depende de: P1-12, P1-03, P1-06
- Arquivos: src/App.tsx, src/components/OnboardingView.tsx (novo), src/components/PlanLock.tsx (novo), src/components/AuthGate.tsx, src/utils/firestoreSync.ts, src/utils/firebaseClient.ts

O App vira uma casca: faz o login e chama GET /api/me. Se a conta ainda não tem empresa, abre o OnboardingView: nome da empresa, primeiro nome, estado, fuso (pré-preenchido pelo navegador) e CEP opcional; ele chama POST /api/workspaces e grava a tabela neutra com savePricingToFirestore. Se já tem, abre o WorkspaceApp com key={workspaceId}; é o componente atual renomeado, com authStatus fixo em autenticado. Se a usuária muda em outra aba, o app é desmontado na hora. Ao sair: se houver fila pendente do financeiro, o app tenta enviá-la e pede confirmação; depois roda clearWorkspaceStorage e signOut. A barra lateral e o cabeçalho mostram o businessName de settings/profile (assinatura nova), no lugar de Dany Clean Pro. O AuthGate passa a usar o nome da plataforma numa constante, sem Acesso restrito da equipe e sem Connecticut. Os navItems ganham requires?: Feature; um item fora do plano aparece com cadeado e um painel dizendo que está disponível no Pro, ainda sem cobrança. Para staff, Configurações fica só para leitura. O visual segue o atual: sem sombras novas, sem ícones em caixas e com poucas cores.

**Aceitação e testes:** Roteiro nos emuladores. Uma conta nova faz o cadastro com e-mail e senha, abre o link de verificação do emulador, cadastra a empresa e chega ao app vazio, com o nome dela na barra lateral. Ao sair, nenhuma chave ws:{id}: fica no localStorage. Outra conta no mesmo navegador não vê nada da primeira. Itens do Pro aparecem com cadeado no plano Inicial.

## P1-14: Importador da empresa nº 1: exportar, importar e conferir
- Depende de: P1-04, P1-06, P1-07, P1-11
- Arquivos: scripts/tenant1/export.mjs (novo), scripts/tenant1/import.mjs (novo), scripts/tenant1/verify.mjs (novo), scripts/tenant1/fixture/ (novo), scripts/tenant1/tenant1.test.ts (novo), package.json, .gitignore (scripts/tenant1/dados/)

O export.mjs só lê. Recebe --project, --database e --out; lê a raiz e as subcoleções conhecidas de workspaces/dany_clean_pro e os 11 documentos de serverOnly; grava um JSON que preserva os tipos do Firestore (Timestamp), com contagem e sha256 por coleção. O import.mjs recebe --in, --device-backup (os arquivos dos aparelhos), --member email:papel e --dry-run, e recusa um alvo que não seja emulador sem --confirm-prod. Ele mantém ids e caminhos e copia serverOnly/X para private/X. Pula googleCalendar e gmailSender, que serão reconectados, e a chave da Vapi, levando só os ids. Grava a raiz com plan pro, planStatus active e automationsEnabled true. Monta settings/profile a partir do defaults.json, do quoteConfig e dos backups dos aparelhos. Grava a promoção da geladeira se não houver documento de promoções, e cria os convites. É idempotente. O verify.mjs compara origem e destino (contagem, hash por documento e mapeamento para private) e sai com código diferente de 0 em qualquer diferença. A fixture é sintética, no formato real, e inclui a lista de STOP e as filas. Dados reais só entram com autorização do Wagner, em scripts/tenant1/dados/, fora do git.

**Aceitação e testes:** Nos emuladores, com dois projetos demo (origem e destino): semear a origem com a fixture no formato antigo, rodar export, import e verify, sem nenhuma diferença. Rodar o import duas vezes não duplica nada. Uma conta da Dany vira owner pelo convite e lê tudo pelas regras. Uma conta de outra empresa não lê nada.

## P1-15: Portão de segurança e roteiro ponta a ponta da Fase 1
- Depende de: P1-10, P1-13, P1-14
- Arquivos: server/routes.audit.test.ts (novo)

Um teste percorre as rotas do app exportado. Ele falha se uma rota /api não tiver requireWorkspace, exceto as rotas da plataforma (/api/me, /api/workspaces, /api/sms, /api/cron/tick e /api/campaign/daily), e confere requireOwner nas rotas de dona. Revisão manual: todo caminho do Admin SDK usa o id do contexto; nenhum segredo ou dado de cliente aparece nos logs; as respostas do agendador trazem só contagens. Roteiro nos emuladores: duas empresas novas e a Dany importada, cada uma no próprio navegador e depois no mesmo navegador, em sequência.

**Aceitação e testes:** O teste de rotas passa. No roteiro, nenhuma empresa vê leads, financeiro, promoções, conversas ou tabela de outra empresa, nem pela interface nem chamando a API com o cabeçalho de outra empresa. A Dany vê os dados dela, com o texto da primeira mensagem igual ao do teste de referência. npm test, test:rules e o build passam no CI.

# Decisões dos donos

- **Qual é o nome da plataforma? Ele aparece no login, nos e-mails, na tela de permissão do Google, na landing e na Stripe.**
  - Opções: Verliks (já tem verliks.net e verliks.com); Gussle (nome já pensado para um SaaS de limpeza); Outro nome, com domínio novo
  - Recomendação: Verliks, com o app em app.verliks.net. O domínio já existe e a DNS está pronta; um nome novo atrasa o lançamento e custa um domínio. Se o marketplace Verliks e a ferramenta para as cleaners precisarem de nomes diferentes, basta um sufixo (por exemplo, Verliks Pro), no mesmo domínio.
  - Bloqueia: Fase 2 (textos, e-mails e tela do Google). A Fase 1 usa uma constante.

- **A plataforma vai rodar num projeto Firebase novo, da empresa, ou continua no projeto do AI Studio do Wagner (gen-lang-client-0389558667)? A decisão de 10/12 de manter o mesmo banco valeu para a cópia do app atual na Render.**
  - Opções: Projeto novo da empresa, com a Dany migrada por script no corte; Continuar no projeto do Wagner, com os dados da Dany no mesmo lugar
  - Recomendação: Projeto novo, com Herminio e Wagner como donos e um cartão no plano Blaze (cerca de US$ 0–5 por mês no começo). O app ao vivo não corre risco durante o desenvolvimento, a tela do Google passa a mostrar a marca da plataforma e não são precisas regras de transição. O Herminio também ganha o acesso de administrador que hoje não tem. O custo é Dany e Wagner reconectarem a Agenda e o Gmail uma vez.
  - Bloqueia: Fase 2 (staging e produção). A Fase 1 roda nos emuladores e não depende disso.

- **Para quem é o lançamento: cleaners que falam português nos EUA ou todas as cleaners dos EUA?**
  - Opções: Português primeiro (interface pt-BR; mensagens aos clientes em inglês, como hoje); Inglês desde o início (mais 2–3 semanas de tradução e revisão); Os dois idiomas desde o início
  - Recomendação: Português primeiro. A interface e os e-mails já estão prontos, o público é a rede de vocês e não há custo extra. O inglês entra depois do beta, se houver procura.
  - Bloqueia: Fase 2 (textos, e-mails de login e landing)

- **Quais serão os nomes, os preços, as cotas e o teste grátis dos dois planos?**
  - Opções: Inicial a US$ 29 e Pro a US$ 79, com 14 dias de teste com cartão; Inicial a US$ 19 e Pro a US$ 49, com 14 dias de teste com cartão; Beta grátis por convite e preços definidos depois
  - Recomendação: Inicial a US$ 29 por mês (1 usuária, 100 ações de IA). Pro a US$ 79 por mês (até 5 usuárias, 600 ações de IA e as automações, quando forem liberadas). Teste de 14 dias com cartão, para segurar o abuso de IA. O beta fechado, com 3–5 cleaners, pode ser grátis, e a Dany fica no Pro como cortesia.
  - Bloqueia: Fase 4 (cobrança). As Fases 1 e 2 usam ids internos.

- **Onde hospedar o app?**
  - Opções: DigitalOcean App Platform (US$ 5–12 por mês); Render pago (US$ 7 por mês); Netlify (exige reescrever o servidor em funções)
  - Recomendação: DigitalOcean App Platform, região NYC, com 1 instância. Roda o servidor atual sem reescrita e é a conta que vocês já usam. O app novo não toca nas apps landingpages e brclean. A Netlify pode ficar só com a landing estática, se preferirem.
  - Bloqueia: Fase 2

- **Confirmam o app em app.verliks.net, com um CNAME novo e sem tocar no www? E onde fica a landing page?**
  - Opções: A landing substitui o site atual em www.verliks.net (app landingpages); A landing fica num endereço novo (por exemplo, pro.verliks.net) e o site atual continua; A landing fica na raiz verliks.net, que hoje é só um redirecionamento da GoDaddy
  - Recomendação: app.verliks.net já na Fase 2. A landing é montada num endereço novo e só ocupa o www, com o vosso OK explícito, no dia do lançamento. Assim o site atual não sai do ar antes da hora.
  - Bloqueia: Fase 2 (app) e Fase 4 (landing)

- **Qual empresa, com EIN e conta bancária nos EUA, assina os termos e a privacidade e abre a Stripe, a verificação do Google e, mais tarde, o registro de SMS na Twilio?**
  - Opções: Uma LLC americana que vocês já têm; Abrir uma LLC para a plataforma; Stripe Managed Payments (a Stripe vende em nome de vocês, com 3,5% a mais por cobrança)
  - Recomendação: Uma LLC americana da plataforma, nova ou já existente, e um contador para decidir em que estados cobrar imposto sobre o SaaS. Sem essa empresa não há Stripe, verificação do Google nem SMS.
  - Bloqueia: Fase 4

- **O código da plataforma fica no repositório público do Wagner (Cantinho-da-Dany-) ou num repositório privado da empresa?**
  - Opções: Repositório privado da empresa; Continuar no repositório público, num ramo
  - Recomendação: Repositório privado da empresa, criado a partir do ramo saas/multiempresa, que ainda não foi enviado ao GitHub. O código comercial e o roteiro de operação ficam fechados. O AI Studio da Dany continua puxando o main do repositório antigo até o corte.
  - Bloqueia: Envio do ramo ao GitHub e CI (fim da Fase 1)

- **Quem autoriza e executa o corte da Dany, e quem é dono da empresa dela na plataforma? O Wagner teria de aprovar o PR de preparação no main e republicar no AI Studio, rodar o export ou dar acesso de leitura temporário, mudar o webhook da Twilio e escolher a data.**
  - Opções: Wagner e Dany como donos; Herminio como membro de suporte, com o OK deles; Wagner e Dany como donos; Herminio sem acesso aos dados da empresa
  - Recomendação: Wagner e Dany como donos. O Herminio entra como membro de suporte enquanto prestar suporte, com isso registrado. O corte acontece num domingo à noite, depois do ensaio aprovado em staging.
  - Bloqueia: Fase 3

- **Como as empresas novas do plano Pro vão ter SMS automático?**
  - Opções: A plataforma fornece o número (toll-free verificado para cada empresa; custo de cerca de US$ 8–17 por mês embutido no Pro); Cada cleaner traz a própria conta Twilio e faz o próprio registro; Sem SMS da plataforma; só links que abrem o celular dela
  - Recomendação: Lançar sem SMS da plataforma: os links que abrem o celular da cleaner não precisam de registro. Na Fase 5, o Pro passa a incluir um número toll-free verificado, com o custo no preço. Trazer a própria conta Twilio deixa o registro A2P nas mãos da cleaner e gera suporte demais.
  - Bloqueia: Fase 5
