# Plataforma multiempresa para house cleaners: plano de engenharia

## Resumo executivo
- O app da Dany vira uma plataforma: cada house cleaner cria a conta, cadastra a empresa e usa o sistema como se fosse dela, com o nome dela nas telas e nas mensagens. A Dany Clean Pro vira a empresa nº 1, sem perder dados.
- O isolamento tem três camadas: regras do Firestore por associação (só membros da empresa entram), servidor que confere token, associação e plano em cada pedido, e cache do navegador separado por empresa.
- A plataforma roda num projeto Firebase novo, da empresa. O app atual (main publicado pelo AI Studio) fica intocado até o corte. O corte é feito por script, com conferência e plano de volta atrás.
- São dois planos. O Inicial tem 1 usuária, a operação completa e IA com cota. O Pro tem equipe, cota maior de IA e automações. A cobrança é feita pela Stripe.
- No lançamento, empresas novas não têm SMS, Messenger, Meta nem ligação por IA, porque isso depende do registro A2P, da revisão da Meta e do consentimento exigido pela TCPA. As mensagens saem do celular da própria cleaner, por links sms: e WhatsApp.
- A hospedagem fica na DigitalOcean App Platform, em app.verliks.net, sem mexer no www atual. A Netlify exigiria reescrever o servidor.
- Custo fixo no lançamento: cerca de US$ 5–15 por mês. Somam-se o uso do Firebase (cerca de US$ 0–5), a IA limitada pela cota de cada plano e cerca de 4–5% da Stripe por cobrança.
- Prazo com 1 engenheiro: o núcleo local fica pronto em 4–6 semanas e o lançamento comercial em cerca de 3–4 meses. As automações para empresas novas vêm depois.

## 1. Ponto de partida
- Hoje a única fronteira entre empresas é o texto `dany_clean_pro` nas regras (firestore.rules:42), mais uma lista de 3 e-mails repetida no app, no servidor e nas regras.
- O cliente monta cerca de 70 caminhos com a constante `WORKSPACE_ID`. Também guarda cerca de 30 chaves no localStorage sem prefixo, que são lidas antes do login e nunca são apagadas. A migração antiga, que copia os dados locais para a nuvem a cada login, levaria os clientes de uma empresa para outra se as duas usassem o mesmo navegador.
- O servidor guarda tudo em 11 documentos globais `serverOnly/*`. Caches, travas e credenciais ficam no módulo, e o código usa padrões da Dany: fatos da empresa, o brinde da geladeira, o número da Twilio, a página da Meta, o assistente da Vapi e o fuso de CT.
- O agendamento depende do GitHub Actions, que já falhou (commit ad4b195), e de um relógio que só roda no Cloud Run. Fora do Cloud Run, o servidor guarda o estado só na memória.
- O ramo `saas/multiempresa` é o main mais o redesign da Calculadora (bce7ae4), que ainda não foi aprovado. A árvore de trabalho está limpa e o ramo ainda não foi enviado ao GitHub.

## 2. Arquitetura e modelo de dados
São um app (SPA e API no mesmo domínio), um servidor Express e um projeto Firebase da plataforma. Cada empresa é um workspace.

| Caminho | Conteúdo | Quem grava | Quem lê |
|---|---|---|---|
| `workspaces/{wid}` | ownerUid, plan, planStatus, trialEndsAt, automationsEnabled, createdAt | servidor | membros |
| `workspaces/{wid}/members/{uid}` | email, role (owner ou staff), addedBy | servidor | regras |
| `users/{uid}` | workspaceId | servidor | servidor (/api/me) |
| `invites/{email}` | workspaceId, role | servidor | servidor |
| `…/settings/pricing` | tabela de preço, igual à de hoje | owner | membros |
| `…/settings/profile` (novo) | businessName, senderName, state, timeZone, baseZip, link de avaliação, WhatsApp da equipe | owner | membros e servidor |
| `…/leads`, `helpers`, `meta`, `financeJobs`, `cashEntries`, `helperPayments` | iguais aos de hoje, com workspaceId igual ao id do caminho | membros (excluir lead ou ajudante: só owner) | membros |
| `…/private/{nome}` | o que hoje está em `serverOnly/*`, mais integrations, leases e uso de IA | servidor | servidor |

- Empresas novas recebem um id aleatório. A Dany continua com `dany_clean_pro`.
- No MVP, cada conta tem uma empresa só (`users/{uid}.workspaceId`). O cabeçalho `X-Workspace-Id` já deixa espaço para várias empresas por conta, sem mudar as regras.
- Como o projeto é novo, não há convivência com o cliente antigo. Campos novos podem entrar nos documentos que já existem, sem regras de transição.

**Servidor**
- O `server.ts` passa a exportar o app, e um `start.ts` novo faz o listen. Testes e outros hosts usam o mesmo app, como numa fábrica, sem reindentar 4.600 linhas.
- Cada pedido roda num contexto próprio (AsyncLocalStorage do Node). O middleware confere o token, o e-mail verificado, a associação e o plano, e roda o pedido no contexto da empresa. Lojas, caches e travas saem do módulo e passam a existir por empresa. Ler dados fora de um contexto lança erro, ou seja, o sistema falha fechado.
- As integrações são resolvidas por empresa (`integrationsFor`). A Dany usa as credenciais atuais do ambiente, ligadas só ao id dela (`LEGACY_WORKSPACE_ID`). As outras empresas leem `private/integrations`, que é cifrado. Nenhum padrão da Dany fica no código.
- O agendador é um endpoint, `POST /api/cron/tick`, protegido por `CRON_SECRET`. Ele percorre as empresas com automações ligadas, cada uma sob um lease no Firestore. Um relógio interno de 1 minuto roda na DigitalOcean e um cron externo grátis serve de reserva; o lease impede que a mesma rodada aconteça duas vezes.
- Em produção, o servidor não sobe sem credencial do Firestore. Hoje ele passa a usar só a memória, sem avisar.

**Cliente**
- A casca do app faz o login e chama `GET /api/me`. Daí abre o cadastro da empresa, ou o app da empresa montado com `key={workspaceId}`.
- Os caminhos do Firestore usam `activeWorkspaceId()`. As chaves do localStorage ganham o prefixo `ws:{id}:` e são apagadas ao sair, depois de enviar a fila do financeiro. O tema continua global.
- O `apiFetch` envia `X-Workspace-Id`. A migração do localStorage para a nuvem é apagada.

## 3. Segurança
- **Regras do Firestore.** `isMember(w)` exige e-mail verificado e `exists(members/{uid})`. Essa checagem substitui `workspaceExists`, então um lote de 10 gravações continua dentro do limite de 20 leituras. Configurações e exclusões ficam só com a owner. O navegador não grava na raiz, em members, users, invites nem private. O workspaceId de cada documento tem de ser igual ao id do caminho, como segunda barreira. Não há curinga recursivo sob /workspaces.
- **Servidor.** O cabeçalho `X-Workspace-Id` nunca vale sozinho: a associação é lida em cada pedido, com 2 leituras, ao custo de cerca de US$ 0,03 por 100 mil pedidos. Passa a ser exigido o papel de dona nas rotas que hoje qualquer conta usa: modo automático, chave da Vapi, Gmail e Agenda, tabela do servidor, promoções e Meta CRM. O plano é conferido no servidor; o cliente só mostra o cadeado.
- **Webhooks e rodadas.** No webhook da Twilio, o servidor acha a empresa pelo número `To` e confere a assinatura com o token dela. No webhook da Stripe, confere a assinatura sobre o corpo bruto. O `CRON_SECRET` é uma chave nova, separada da `LEAD_ALERT_KEY`, que hoje também serve de chave do feed do site. As respostas trazem só contagens.
- **Segredos.** Os da plataforma ficam no ambiente cifrado do host. Os de cada empresa são cifrados com AES-256-GCM, com uma chave própria e versionada (`TENANT_SECRETS_KEY`), e não mais derivada do segredo do OAuth.
- **Abuso e custo.** As barreiras são: e-mail verificado, 1 empresa por conta, cota de IA por plano, limite por usuária e teste grátis com cartão. O corpo dos pedidos fica limitado a 1 MB, com 15 MB só nas fotos (hoje são 50 MB em tudo).
- **Dados pessoais.** Nenhum dado dos clientes finais entra nos logs. Excluir a conta apaga a árvore inteira da empresa. A plataforma só vê os dados de uma empresa se for convidada como membro, e o convite fica registrado. Não existe superusuário.
- **Testes.** Há uma matriz de regras empresa A × empresa B em todas as coleções e testes do servidor com duas empresas em paralelo. Há também testes que falham se aparecer `collection('serverOnly')` ou uma rota /api sem checagem. Tudo roda no CI do ramo.

## 4. Planos e recursos
| Recurso | Inicial | Pro |
|---|---|---|
| Usuárias | 1 | até 5 (dona e equipe) |
| Calculadora, tabela, leads, negociação, Mandar hoje (copiar, WhatsApp, sms:) | sim | sim |
| Financeiro, ajudantes, promoções, backup | sim | sim |
| Google Agenda e agenda inteligente | sim | sim |
| IA (fotos, leitura de lead, mensagens, copiloto, resumo da região) | 100 ações por mês | 600 ações por mês |
| Equipe: convites, papéis, escala | não | sim |
| Captação: link público e entrada via Zapier ou Make | não | sim, Fase 5 |
| E-mail automático para lead novo | não | sim, Fase 5 |
| Número de SMS, caixa de SMS e atendimento automático | não | sim, Fase 5, depois do registro |
| Preço sugerido | US$ 29 por mês | US$ 79 por mês |

- Os ids internos são `inicial` e `pro`, em `shared/plans.ts`. O nome comercial muda num lugar só.
- A Dany fica no Pro com as integrações que já usa, ligadas só à empresa dela: SMS e atendimento automático na conta Twilio dela, Messenger, Lead Ads, Meta CRM, Vapi, Gmail, feed do site e relatório da agência.
- Custo de IA: o modelo atual, Claude Sonnet 5.5, custa US$ 2 por milhão de tokens de entrada e US$ 10 por milhão de saída. Isso dá cerca de US$ 0,03–0,06 por ação (estimativa). No pior caso, são cerca de US$ 6 por mês no Inicial e US$ 36 por mês no Pro. Guardar em cache o prompt fixo do playbook reduz o custo de entrada, porque a leitura do cache custa US$ 0,10 por milhão.

## 5. Cobrança
- A venda usa a Stripe Checkout (assinatura) e o Portal do Cliente (trocar de plano, cartão, cancelar no fim do período). Um webhook único (`/api/billing/webhook`) recebe `checkout.session.completed` e `customer.subscription.*`, relê as assinaturas do cliente na Stripe e grava plan e planStatus na raiz da empresa. Cartão recusado chega como `customer.subscription.updated` (`past_due`). Só o servidor escreve o plano. Código: `server/billing.ts` e `server/stripe.ts`.
- Conta Stripe (16/12/2026): a mesma do marketplace Verliks (verliks.com), separada por marca. Produtos, preços (chaves `verliks_plataforma_*`), Portal do Cliente e webhook são próprios e levam `metadata.app = verliks-plataforma`. O servidor ignora clientes e produtos que não são dele. Ficam em comum o saldo, os repasses e o nome da conta nos recibos e e-mails da Stripe. Para separar de vez, basta uma conta nova: `node scripts/stripe-setup.ts` com a chave dela e as duas variáveis `STRIPE_*` no DO.
- No modo real (16/12/2026): produtos `prod_Vp1KX4EkfQ8cho` (Essential) e `prod_Vp1K9Vj3TYZZ2g` (Professional), portal `bpc_1UnNMnLvoYmavE5XURtRKeZN` e webhook `we_1UnNNRLvoYmavE5XZdK9W1X4` (desligado até a `STRIPE_SECRET_KEY` estar no DO). O portal padrão da conta (`bpc_1UnNI5LvoYmavE5Xy4jZMfO3`) é o que a página do portal no painel da Stripe edita e o que o marketplace usa: ficou neutro (só faturas e cartão), sem os planos daqui.
- O teste grátis dura 14 dias e começa no cadastro, sem cartão. Quem assina durante o teste só é cobrada quando ele acabaria (`trial_end` na Stripe). Teste vencido sem assinatura perde os recursos e pode assinar a qualquer hora. As regras das bandeiras de cartão pedem um lembrete 7 dias antes do fim do teste (ligar em Stripe > Configurações > Billing).
- Taxas: 2,9% + US$ 0,30 do cartão e 0,7% da Stripe Billing. Isso dá US$ 1,34 num plano de US$ 29 e US$ 3,14 num de US$ 79.
- Imposto sobre vendas: alguns estados tributam SaaS. A Stripe Tax Basic custa 0,5% e só se aplica nos estados onde houver registro; o contador decide quais. A alternativa é a Stripe Managed Payments, em que a Stripe vende em nome da plataforma, por 3,5% a mais.
- Pré-requisitos: uma empresa com EIN e conta bancária nos EUA, e a política de privacidade e os termos de uso publicados.
- Inadimplência: em `past_due`, a cleaner recebe um aviso e mantém o acesso por até 21 dias (as novas tentativas da Stripe duram 2 semanas no padrão). Depois disso perde o acesso, mesmo que a conta deixe a assinatura em `past_due`. Em `canceled`, o app fica somente leitura, com exportação dos dados por 30 dias, e depois a empresa é excluída.
- Na conta Stripe, "Se todas as tentativas de um pagamento falharem" (Billing > Revenue recovery > Retries) deve cancelar a assinatura ou marcá-la como não paga. "Pausar" com "Deixar pausada" deixa a dona sem como retomar pelo portal. A opção vale para a conta toda, inclusive o marketplace.

## 6. Integrações por plano e conformidade
| Integração | Empresas novas | O que exige | Prazo e custo | Enquanto isso |
|---|---|---|---|---|
| Google Agenda (OAuth) | Inicial e Pro, já | Escopo sensível: verificação do app (domínio verificado, política de privacidade, vídeo) | US$ 0, até cerca de 10 dias. Até lá, aviso de app não verificado e teto de 100 usuárias | nada |
| E-mail para clientes | Pro, Fase 5 | Provedor transacional no domínio da plataforma; SPF, DKIM e DMARC num subdomínio; Reply-To da cleaner; rodapé CAN-SPAM com o endereço dela | Resend grátis até 3.000 por mês; SES a US$ 0,10 por mil | Ela copia e envia pelo próprio e-mail |
| Gmail (gmail.send) | não | Escopo sensível. Não precisa de CASA, que só se aplica a escopos restritos | Verificação do Google | E-mail transacional |
| SMS (Twilio) | Pro, Fase 5 | A marca registrada é a da cleaner. Número toll-free verificado (EIN desde fev/2026, salvo sole proprietor) ou A2P 10DLC via ISV. Opt-in comprovado, STOP e HELP, privacidade e termos | Toll-free: verificação grátis, 3–5 dias úteis, US$ 2,15 por mês. 10DLC: US$ 19,50 únicos mais US$ 2,65–11,15 por mês, 1–3 semanas. Uso: cerca de US$ 0,012 por segmento | Links sms: e WhatsApp do celular dela, sem registro |
| Facebook Lead Ads | Pro, Fase 5, via Zapier ou Make | API direta: Business Verification e App Review | 3–8 semanas (estimativa) | Zapier ou Make enviando para o webhook de entrada |
| Messenger | adiado | Permissão pages_messaging e revisão da Meta; resposta em até 24 h | nada | Link m.me da página |
| Meta CRM e Vapi | só a Dany | Meta CRM: um dataset por empresa. Vapi: consentimento prévio para voz artificial (TCPA) e aviso de gravação | nada | nada |
| Horário dos envios automáticos | todas | TCPA: 8h–21h no fuso de quem recebe; alguns estados são mais rígidos. Hoje o código usa a janela de CT | Revisão jurídica antes de anunciar conformidade | Fuso da empresa (Fase 2) e modo aprovar com 1 clique como padrão |

- Quando a IA escreve como se fosse a dona, leis de divulgação de robôs, como a da Califórnia, podem atingir o modo automático. É preciso revisar antes da Fase 5.
- O Gmail da Dany continua até o e-mail transacional ficar pronto. Depois disso, o escopo gmail.send pode sair do app.

## 7. Hospedagem, domínio e custos
- **App.** DigitalOcean App Platform, região NYC, com 1 serviço web sempre ligado. Ela roda o Express atual sem reescrita. Começa com 512 MiB (US$ 5; o Render grátis já roda este servidor com 512 MB) e sobe para 1 GiB (US$ 10–12) se faltar memória. A credencial do Firebase vai numa variável cifrada, porque o DO não injeta arquivos.
- **Netlify.** As Functions pedem reescrita: 60 s por chamada, 30 s nas agendadas, corpo de até 6 MB e nenhum estado entre chamadas. O Netlify Server fica em Early Access até jan/2027, escala a zero e dá só 20 s até a primeira resposta. A Netlify serve para a landing estática.
- **Staging.** Um serviço grátis na Render (dorme após 15 minutos, o que basta para testes) e um projeto Firebase de staging no plano Spark.
- **Firebase em produção.** Plano Blaze, que exige cartão. Firestore em us-east4, perto de NYC (a região não muda depois). Alerta de orçamento em US$ 10 e export semanal para um bucket. O login Google é por popup, então não precisa de proxy `/__/auth`.
- **Domínio.** A DNS está na GoDaddy e é editada à mão. app.verliks.net vira um CNAME para o app do DO, sem mexer no www (app landingpages) nem na raiz. O e-mail transacional usa um subdomínio próprio. Depois, app.verliks.net entra nos domínios autorizados do Firebase Auth, nas origens do cliente OAuth e no referrer da chave do Maps.

| Item | Custo por mês |
|---|---|
| DigitalOcean (app) | US$ 5–12 |
| Landing estática (DO ou Netlify) | US$ 0–3 |
| Firebase Blaze | cerca de US$ 0–5 no começo |
| Staging (Render e Firebase Spark) | US$ 0 |
| IA (Claude) | variável, até a cota: no máximo cerca de US$ 6 por empresa Inicial e US$ 36 por empresa Pro |
| Google Maps | cota grátis do Google; acima dela, cobrança por chamada, medida por empresa |
| E-mail transacional | US$ 0 até 3.000 por mês |
| Stripe | 2,9% + US$ 0,30 + 0,7% por cobrança |
| SMS (Fase 5, por empresa Pro) | cerca de US$ 8–17 |
| Domínio | já pago |

## 8. Migração e corte da Dany (empresa nº 1)
Três princípios: o banco antigo só é lido, nunca alterado; só um servidor de cada vez roda as automações da Dany; e o corte só acontece depois de um ensaio aprovado.

**Antes do corte**
- A Fase 2 tem de estar pronta, com um ensaio completo em staging sobre uma cópia dos dados, conferido e aprovado pela Dany.
- O Wagner, dono do projeto antigo, roda o export ou dá acesso de leitura temporário. Os segredos do AI Studio (Twilio, Meta, CAPI, feed do site e chave da agência) são copiados para o DO e ligados a `LEGACY_WORKSPACE_ID=dany_clean_pro`.
- Um PR pequeno e só de leitura vai para o main, com o OK do Wagner. Ele traz o botão Baixar dados deste aparelho, que junta num JSON as chaves locais do app, e um aviso de que o app mudou de endereço, que aparece a partir da data do corte. O Wagner republica no AI Studio.

**Mapeamento**
- `workspaces/dany_clean_pro/**` vai para o mesmo caminho, com os mesmos ids, numa cópia exata.
- `serverOnly/{autopilot, autopilotContext, quoteConfig, promotions, leadAlerts, leadResponses, metaCrm, campaignOutcomes}` vai para `workspaces/dany_clean_pro/private/{mesmo nome}`. Isso inclui a lista de STOP, que não pode se perder.
- `serverOnly/googleCalendar` e `gmailSender` não são copiados, porque o cliente OAuth é novo: Agenda e Gmail são reconectados em 2 cliques. Do `vapiCaller` vão só os ids; a chave da Vapi é colada de novo.
- O novo `settings/profile` recebe o nome da empresa, Dany, CT, America/New_York, 06901, o link de avaliação e o WhatsApp da equipe. Esses dois últimos vêm do quoteConfig e dos arquivos dos aparelhos. Dos mesmos arquivos vêm os campos de equipe dos ajudantes, a escala, os lembretes enviados e os vínculos de SMS.
- A raiz recebe plan pro, planStatus active (cortesia) e automationsEnabled true. Se a Dany nunca salvou promoções, a promoção da geladeira é gravada explicitamente. Wagner e Dany recebem convites como donas: entram de novo (com Google, 1 clique) e o convite vira associação. O SMS continua na conta Twilio dela, com o histórico.

**Dia do corte (cerca de 2 horas, num domingo à noite)**
1. Em cada aparelho: abrir o app antigo online até o financeiro mostrar que está na nuvem, e baixar os dados do aparelho.
2. Pôr o atendimento automático em aprovar com 1 clique. Desativar os workflows aviso-lead-novo e registro-campanha no GitHub, sem commit.
3. Rodar export, depois import (primeiro em simulação, depois de verdade), depois verify. O verify compara contagem e hash de cada documento e não pode achar nenhuma diferença.
4. Apontar o webhook do número Twilio dela para https://app.verliks.net/api/sms, com `TWILIO_WEBHOOK_URL` igual, e ligar o agendador novo.
5. Dany e Wagner entram, reconectam Agenda e Gmail e colam a chave da Vapi.
6. Testar: criar um lead de teste, mandar um SMS para o próprio número e conferir se os totais do financeiro batem com os de antes. Depois, voltar o atendimento automático ao modo que ela usa. Por fim, apontar o registro-campanha.yml para o novo endereço (1 linha no main) e religá-lo.

**Volta atrás.** Até o passo 4, basta religar os workflows. Depois dele, é preciso devolver o webhook ao AI Studio e religar os workflows. O banco antigo continua intacto. O app antigo fica no ar, sem uso, por 30 dias, e o export cifrado é guardado por 90 dias.

**Se ficarmos no projeto Firebase atual.** Os passos são os mesmos, sem a cópia: members, users e private são criados no próprio banco, e as regras novas são publicadas no momento em que o servidor antigo para. O cliente antigo continua funcionando, porque Dany e Wagner são membros.

## 9. Fases
| Fase | Objetivo e entregas | Esforço (1 engenheiro) |
|---|---|---|
| 1. Núcleo multiempresa local | Cadastro que cria a empresa; regras por associação; todos os caminhos do cliente e do servidor separados por empresa; agendador com lease; padrões neutros; Dany importada como nº 1 nos emuladores; campo de plano e cadeado; testes e CI | 4–6 semanas (cerca de 3 com cliente e servidor em paralelo) |
| 2. Produto por empresa e infraestrutura | Nome e remetente da cleaner em mensagens, modelos, prompts, e-mails, recibos e telas; regras de voz por empresa (as da Dany só para ela); fuso e estado por empresa; CEPs de todos os estados; dados de equipe na nuvem; cadastro com âncora de preço e fatos da empresa; seções Empresa e Plano em Configurações; medição e cota de IA; idempotência de envio no Firestore; limites de corpo e de taxa; Firebase de staging e de produção; DO em app.verliks.net; staging na Render | 5–6 semanas |
| 3. Corte da Dany | Ensaio, corte e 2 semanas de acompanhamento | 1 semana |
| 4. Lançamento comercial | Stripe; convites de equipe; termos e privacidade; verificação do Google; landing minimalista; e-mails de login com a marca; exportar e excluir conta; script de administração; beta fechado e grátis com 3–5 cleaners, depois aberto | 3–4 semanas |
| 5. Automações para empresas novas | Captação (link público e webhook); e-mail automático; SMS por número toll-free verificado (ISV na Twilio), com caixa de SMS e atendimento automático; depois, se valer a pena, 10DLC e revisão da Meta | 4–8 semanas, boa parte esperando aprovações |

## 10. Riscos
1. **Vazamento entre empresas por estado global do servidor.** O Admin SDK ignora as regras do Firestore. Mitigação: contexto que falha fechado, lojas por empresa, testes com duas empresas em paralelo e uma checagem automática de rotas.
2. **Conteúdo da Dany nas mensagens das outras empresas.** Por exemplo: fatos da empresa, 2.000 limpezas em CT, a geladeira, a proibição de deep clean. Mitigação: padrões neutros na Fase 1, marca e regras de voz na Fase 2, e um teste que confere byte a byte o texto da Dany.
3. **Perda de dados no corte.** Em risco: dados que só existem no aparelho, a fila do financeiro e as chaves de criptografia. Mitigação: export só de leitura, arquivo de cada aparelho, conferência por hash e plano de volta atrás. A conta Twilio da Dany não muda.
4. **Dois servidores agindo sobre os mesmos leads.** Mitigação: um agendador ativo de cada vez, com os workflows desligados no corte.
5. **Aprovações externas lentas (A2P, Google, Meta).** Mitigação: o lançamento não depende delas, e a verificação do Google começa na Fase 4.
6. **Custo de IA e Maps com cadastro aberto.** Mitigação: cota por plano, e-mail verificado, teste grátis com cartão e alerta de orçamento.
7. **Envio fora do horário legal em outros fusos.** Mitigação: fuso por empresa, e automação para empresas novas só depois de revisão jurídica.
8. **Uma pessoa operando, com uma só instância.** Mitigação: backups semanais, CI, roteiro escrito e alertas de orçamento e de erro.
9. **Código comercial num repositório público.** Fica para decisão dos donos.
10. **Interface só em português.** Fica para decisão dos donos.
11. **O ramo inclui o redesign ainda não aprovado.** Se ele for recusado, basta reverter aquele commit.

## 11. Fora do escopo
- Reescrita para Netlify Functions; várias regiões ou alta disponibilidade.
- Domínio ou subdomínio por empresa; apps nativos com a marca de cada empresa.
- Seletor de várias empresas na mesma conta (o modelo de dados permite; a tela não).
- Messenger, Lead Ads direto, Meta CRM, Vapi e Gmail para empresas novas no lançamento.
- Cobrar os clientes das cleaners (Stripe Connect).
- Integração com o marketplace Verliks.
- SSO e MFA (Identity Platform).
- Interface em inglês ou espanhol, enquanto o público não for decidido.
- Relatório da agência e feed do site para outras empresas.
- Superusuário da plataforma com acesso a todas as empresas.

**Não verificado:**
- as regras realmente publicadas no banco ao vivo, e se o AI Studio as publica;
- os segredos atuais no AI Studio e no GitHub;
- o volume real dos dados da Dany;
- se a conta DO ainda tem apps estáticas grátis;
- os preços do Google Maps.

Os prazos externos são estimativas das fontes consultadas em 12/12/2026.

## Decisões tomadas

- 12/12/2026: os planos se chamam **Essential (US$ 39/mês)** e **Professional (US$ 79,99/mês)**. No código, os ids internos continuam `inicial` e `pro`; nomes e preços ficam só em `shared/plans.ts`. A análise de mercado fala em três planos, mas só dois foram definidos.
