# Custos da plataforma e margem por plano

Estimativas de 12/12/2026, feitas a partir do código atual e dos preços oficiais de cada fornecedor. Nada foi medido em uso real. Valores em US$.

## Resumo

1. Sem SMS e sem ligações, cada empresa custa pouco: US$ 2 a 12 por mês no Essential e US$ 3 a 21 no Professional. Depois da Stripe, a margem fica entre 56% e 89%.
2. O que encarece é o SMS automático (~US$ 0,28 por lead, mais US$ 3/mês de número) e a ligação por IA (~US$ 0,12 por minuto). Com os dois ligados, uma empresa grande no Professional dá prejuízo de ~US$ 10/mês.
3. A plataforma custa ~US$ 15/mês com 10 empresas e ~US$ 310 com 100, ou seja, US$ 1,5 a 3 por empresa. Acima de ~20 empresas, o Google Maps passa a ser o maior item.
4. Recomendação: cotas mensais de IA e de SMS em cada plano. O Essential fica sem SMS e sem ligação, e no Professional a ligação por IA é cobrada à parte.
5. O plano de US$ 149 faz sentido para empresas grandes que querem SMS e ligações: mantém ~38% de margem com 150 leads/mês.
6. Passar as tarefas simples para o Haiku 5.5 (20 vezes mais barato) e reaproveitar o texto fixo (cache) corta 40% a 50% do custo de IA. Se o Haiku passar no teste de negociação, o corte chega a ~90%.
7. Exemplo com 100 empresas (50 Essential, 40 Professional, 10 de US$ 149): ~US$ 6.600/mês de receita, e não US$ 14.900. Depois da Stripe e dos custos, sobram ~US$ 3.900.
8. Antes de fechar os preços, medir 2 a 4 semanas de uso real com os primeiros clientes.

## 1. Custo por ação (US$ por uso)

| Ação | Hoje (Sonnet 5.5) | Com a troca recomendada |
|---|---|---|
| Ler um lead colado | 0,005 | 0,0003 (Haiku 5.5) |
| Analisar fotos da casa (3 / 8 fotos) | 0,012 / 0,025 | 0,001 (Haiku 5.5, depois de testar) |
| Uma mensagem de negociação ou follow-up | 0,024 | 0,017 (cache) ou 0,001 (Haiku, se passar no teste) |
| Uma resposta do copiloto | 0,029 | 0,021 (cache) ou 0,0015 (Haiku) |
| Contexto do bairro no mapa (IA com pesquisa na web) | 0,06 (até 0,11) | 0,011 (Haiku, 1 pesquisa, resultado guardado) |
| Google Maps por lead (mapa, rota, tempos de carro, endereço) | 0 dentro da franquia grátis; ~0,065 acima dela | — |
| Conversa de SMS de um lead (~4 enviadas, ~2 recebidas, fotos) | ~0,20; até 0,35 se houver acento ou ’ … | ~0,20, sempre em texto simples |
| Alertas por SMS à dona, por lead e por telefone | ~0,075 | 0 (notificação no celular ou e-mail) |
| 1 minuto de ligação por IA (Vapi, voz e Twilio) | ~0,12 (0,10 a 0,15); uma ligação de 4 min ≈ 0,50 | — |

## 2. Custo por empresa por mês (como o código está hoje)

| O que gera custo | Plano | Pequena (20 leads) | Média (60) | Grande (150) |
|---|---|---|---|---|
| Copiloto de respostas (~2 por lead) | Professional | 1,2 | 3,5 | 8,8 |
| Mensagens de negociação (~2,2 por lead) | os dois | 1,1 | 3,2 | 7,9 |
| Contexto do mapa (0,4 por lead) | os dois | 0,5 | 1,4 | 3,6 |
| Fotos e leitura de lead | os dois | 0,1 | 0,3 | 0,8 |
| **IA no Essential** | | **1,6** | **4,9** | **12,3** |
| **IA no Professional** | | **2,9** | **8,5** | **21,1** |
| SMS com clientes (enviados e recebidos) | Professional | 4,0 | 12,0 | 30,0 |
| Alertas por SMS à dona (1 telefone) | Professional | 1,5 | 4,5 | 11,3 |
| Número de SMS e registro na operadora | Professional | 3,0 | 3,0 | 3,0 |
| Ligações por IA (~1 min por lead) | nenhum, ainda | 2,4 | 7,2 | 18,0 |
| **SMS automático + ligações** | | **10,9** | **26,7** | **62,3** |

Na empresa média com tudo ligado (~US$ 35/mês), o SMS responde por 55% do custo, a IA por 24% e as ligações por 20%. Dentro da IA, o copiloto e a negociação somam ~80%. O Google Maps está na tabela 3, porque a franquia grátis do Google é uma só para todas as empresas.

## 3. Custos da plataforma por mês

| Item | 10 empresas | 50 | 100 |
|---|---|---|---|
| Servidor (DigitalOcean) | 12 | 24 | 34 |
| Banco de dados (Firebase; o login é grátis) | 0 a 5 | ~15 | ~40 |
| E-mail automático (Resend) | 0 | 20 | 20 |
| Google Maps (o que passar da franquia grátis) | 0 | ~60 | ~190 |
| Vapi, pacote para mais de 4 ligações ao mesmo tempo (só se houver ligações) | 0 | 0 a 29 | 29 |
| Agendador (relógio no próprio servidor, já previsto no plano) | 0 | 0 | 0 |
| **Total** | **12 a 17** | **~120 a 150** | **~310** |
| **Por empresa** | **~1,5** | **~2,5 a 3** | **~3,1** |

Os tempos de carro esgotam a franquia grátis do Maps com ~20 empresas. Hoje eles ficam só na memória do servidor, que se perde a cada reinício. Guardá-los no banco reduz essa conta.

## 4. Margem por empresa por mês

Depois da Stripe (2,9% + US$ 0,30 + 0,7% por cobrança), sobram US$ 37,30 no Essential, US$ 76,81 no Professional e US$ 143,34 no de US$ 149. A margem abaixo desconta ainda a IA, o SMS, as ligações e US$ 3 de rateio da plataforma, e não considera cotas. Entre parênteses está a % sobre o preço.

| Plano e cenário | Pequena (20) | Média (60) | Grande (150) |
|---|---|---|---|
| Essential, sem SMS e ligações | 32,7 (84%) | 29,4 (75%) | 22,0 (56%) |
| Essential, com SMS e ligações (só para comparar) | 21,8 (56%) | 2,7 (7%) | −40,3 (−103%) |
| Professional, sem SMS e ligações | 71,0 (89%) | 65,3 (82%) | 52,7 (66%) |
| Professional, com SMS e ligações | 60,1 (75%) | 38,6 (48%) | −9,5 (−12%) |
| US$ 149, sem SMS e ligações | 137,5 (92%) | 131,9 (89%) | 119,2 (80%) |
| US$ 149, com SMS e ligações | 126,6 (85%) | 105,2 (71%) | 57,0 (38%) |

## 5. Recomendações

| | Essential US$ 39 | Professional US$ 79,99 | US$ 149 |
|---|---|---|---|
| Ações de IA por mês | 200 (≈ 60 leads) | 800 (≈ 150 leads) | 1.500 (≈ 300 leads) |
| SMS automático (enviados + recebidos) | não; a mensagem sai do celular dela, sem custo | 1.000 (≈ 65 leads) | 3.000 (≈ 200 leads) |
| Ligações por IA | não | à parte: US$ 0,25/min (custo ~0,12) | 150 min incluídos |
| Ao passar da cota | convite para subir de plano | SMS a US$ 0,03 (custo ~0,013); +500 ações de IA por US$ 20 | SMS a US$ 0,03; minuto a US$ 0,25 |
| Margem se usar todas as cotas (IA de hoje) | ~74% | ~43% | ~24% |

O código de hoje prevê 100 e 600 ações, mas ainda não bloqueia quando elas acabam. Além disso, 100 ações cobrem só ~30 leads.

- **Plano de US$ 149: sim.** É para empresas com 100 ou mais leads por mês, ou com equipe, que querem SMS e ligações. Leva tudo do Professional, mais 150 min de ligação por IA (feitas e recebidas), 3.000 SMS, 1.500 ações de IA e até 10 usuárias. Fica no topo do Jobber e do Housecall Pro e no meio dos planos do GoHighLevel. Lançar depois de testar com 3 a 5 empresas grandes.
- **IA mais barata sem perder qualidade:** usar já o Haiku 5.5 na leitura de lead, na primeira mensagem de SMS e no contexto do mapa. Nas fotos, só depois de conferir 20 casos reais. Na negociação e no copiloto, manter o Sonnet 5.5 com o playbook e as regras fixas em cache (−25% a −30%). Comparar o Haiku 5.5 em 50 conversas reais e trocar só se a qualidade for igual.
- **Contexto do mapa:** fazer 1 pesquisa em vez de até 3 e guardar o resultado no lead. Hoje cada clique paga tudo de novo, e um cliente pode gastar ~US$ 50/mês só nesse botão.
- **SMS:** trocar ’, …, — e acentos por caracteres simples antes de enviar, porque um só desses caracteres dobra o preço da mensagem inteira. Também vale encurtar o primeiro orçamento para 2 SMS e mandar os alertas à dona por notificação ou e-mail.
- **Sem trabalho em dobro:** o automático e os botões "Sugerir" e "Mandar hoje" às vezes redigem a mesma mensagem e pagam duas vezes.
- Com essas mudanças, a margem do Professional grande com SMS e sem ligações sobe de ~US$ 8 para ~US$ 28/mês.

## Premissas

- Preços oficiais de 12/12/2026, sem descontos de volume: Anthropic, Twilio, Vapi, Google Maps, DigitalOcean, Firebase, Resend e Stripe. O Sonnet 5.5 cobra US$ 2 por milhão de tokens de entrada e US$ 10 por milhão de saída; o Haiku 5.5, US$ 0,10 e US$ 0,50. A pesquisa na web custa US$ 0,01.
- O uso por lead foi tirado do código, sem medição: metade dos leads responde, com ~3 mensagens por conversa; 30% dos orçamentos têm fotos; 40% dos leads abrem o mapa. Isso dá ~3 ações de IA por lead no Essential e ~5 no Professional, já com ~20% de repetições.
- Os tokens (pedaços de texto que a IA cobra) foram estimados pelo tamanho dos textos. Com o cache, o texto que se repete igual custa 20 vezes menos.
- SMS: ~11 SMS de 160 caracteres enviados por lead, em texto simples, com alertas para 1 telefone da dona. O número local custa US$ 1,15/mês, o registro na operadora US$ 1,50 a 2/mês e há ~US$ 20 de taxa única. O toll-free custa US$ 2,15/mês, com verificação grátis, mas exige EIN.
- Ligações: ~1 min por lead, contando as recebidas. Hoje o código só liga quando o cliente pede (~0,2 min por lead).
- O Professional sem SMS mantém o copiloto, porque o Messenger é grátis. Na plataforma, a média é de 60 leads por empresa, todas usando tempos de carro. Os valores do Firebase e do servidor com 50 e 100 empresas são estimativas.
- Exemplo das 100 empresas: Essential e Professional no perfil médio (o Professional com SMS e sem ligações) e o de US$ 149 no perfil grande, com tudo ligado.
- Fora da conta: salários, suporte, marketing, impostos (Stripe Tax de 0,5%), estornos e os 14 dias de teste grátis.
- Não verificado: o uso real, os minutos reais de ligação, o custo do Firebase em escala e se o repositório da Dany é privado. Se for, o cron atual no GitHub Actions custa ~US$ 40 a 60/mês ou para sem aviso. O plano da plataforma já troca esse cron pelo relógio do servidor.
