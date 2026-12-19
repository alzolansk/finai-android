# FinAI Android — histórico das entregas

Era a seção "Status atual" do `CLAUDE.md` até 16/11/2026, movida para cá sem mudança de conteúdo
para o guia não ser lido inteiro a cada sessão. As entregas mais recentes vêm primeiro. O estado
de hoje e as regras em vigor estão no `CLAUDE.md`; aqui ficam as causas, as decisões e o que foi
ou não validado em cada entrega. Algumas seções citam arquivos que já mudaram de nome.

## Entregas

**Início com o livre depois das metas, gráfico com escala e aportes legíveis (19/12/2026).** Pedido
do usuário depois do refinamento: o Início mostrava R$ 5.093,30 quando só R$ 4.612,05 ficavam livres
depois das metas; a projeção realista não tinha escala nem valores; o painel de aportes cortava os
textos.
- **Início (`(tabs)/index.tsx`):** valor principal = livre − o que as metas pedem no ciclo de hoje
  (`periodSummaries` do ciclo atual, o mesmo número do Planejar); por dia sobre esse valor; linha
  "Antes das metas R$ X · metas R$ Y"; barra com o trecho das metas; a conta aberta tem "Livre antes
  das metas", "Metas a separar no ciclo" e "Livre depois das metas". Sem meta no ciclo, segue "Livre
  até". O motor não mudou: `freeToSpend` continua sem metas (widget, Siri, notificações).
- **Gráfico (`MonthLowsChart` em `components/plan.tsx`):** escala em reais à esquerda com marcas
  redondas (`chart-scale.ts`, testado), linhas de grade, toque em cada mês (colunas transparentes por
  cima do SVG, que funcionam no iPhone e no navegador) com o quadro "menor saldo, sem e com a compra,
  quanto a compra tira, abaixo da margem"; leitor de tela lê o mesmo por mês.
- **Aportes (`goal-split.tsx`):** cada recebimento num bloco (ordem e data por extenso, nome, "Recebe
  R$ X", aporte à direita), o passo do percentual numa linha própria, "Um recebimento" com o dia.
- **Validado:** `tsc`, lint, 150 testes iOS e 294 web, e no navegador a 390 px (claro e escuro):
  Início com a conta aberta, gráfico realista com janeiro tocado, aportes com salário dividido nas três
  regras. **Não validado:** no iPhone (o toque no gráfico em especial).

**Refinamento do planejamento por ciclo e do "Posso comprar?" (19/12/2026).** Pedido do usuário
depois de validar a entrega anterior: diferenciar comprometido de provisionado, nomes do livre sem
contradição, aportes por recebimento à escolha, gráfico do simulador em duas perspectivas, critérios
sem tolerâncias arbitrárias, capacidade de poupança sem estimativa e menos texto fixo.
- **Saldos (`cycles.ts`):** `provisionedCents` virou `committedCents` ("Comprometido com contas": o
  dinheiro continua na conta). Novo `freeCents` (menor saldo − margem; no ciclo de hoje é o
  `freeToSpend` do Início, conferido nos seis backups do Android). `availableCents` agora é o "livre
  depois das metas". "Separado nas metas" é a soma do guardado das metas abertas (fora do saldo).
- **Aportes por recebimento (`split.ts`, `goalPlans`, `splitRanges`, `goalShares`):** o valor mensal
  de cada meta fica fixo no mês (`goalPlans`, com o que faltava no começo do mês ou do ciclo de hoje)
  e se divide entre os recebimentos do mês pela regra de `Meta.planejamento` (automática pelo valor,
  um recebimento pela ordem, ou percentuais). `allocate` garante a soma ao centavo. Aporte parcial: o
  que falta num ciclo encerrado vai para o próximo do mesmo mês, o que sobra abate. Saiu o rateio por
  dias. Mês sem recebimento fica com o intervalo que contém o último dia dele. `goalSplitPreview`
  mostra a divisão num mês típico. Backup: `web.planejamento`, só quando foi mudado (os golden não
  mudam); `readPlanning` cai no padrão com valor estragado.
- **Conselho (`purchaseAdvice`):** saíram `CATEGORY_OVER_TOLERANCE` e `GOAL_CUT_TOLERANCE` e o "perto
  da margem" do fluxo. Critérios pela ordem das prioridades (detalhe em `planning.md` §11); cada
  motivo tem `rule`. `goalCut` diz de qual meta sai (prioridade mais baixa primeiro);
  `category.otherRoomCents` é a sobra dos outros limites. `perspectives.lancado` (= `sim.months`) e
  `perspectives.realista` (dia a dia + metas), sem e com a compra.
- **Capacidade de poupança (`savingsCapacity`):** sem `- max(0, média − conhecido)`; o gasto lançado
  continua contando. `goalsStatus.dailyCents` leva a média para a tela.
- **iOS:** `components/info.tsx` (`InfoButton` com cartão por cima, `InfoLabel`, `Expandable`).
  Planejar › Fluxo: "Livre depois das metas" como número principal, a linha "Livre até dd/mm (igual ao
  Início)", "Ver a conta" com as duas contas, "Separado nas metas"; resumo do período com ⓘ no lugar
  das notas e "Metas: faltam R$ X" que abre a parte de cada meta. Planejar › Metas: "Capacidade de
  poupança antes dos gastos variáveis" e o painel "Aportes por recebimento" (`goal-split.tsx`), com a
  escolha "Compra que tira das metas". Início: ⓘ no livre, e na conta "Metas a separar no ciclo" e
  "Livre depois das metas". Simulador: motivos com o tópico e a regra no ⓘ, "Como o veredito é
  decidido", "Pelo lançado | Realista" no gráfico, mês a mês recolhido, "A compra" com os fatos.
- **Validado:** 294 testes web (12 novos: salário dividido nas três regras, ciclo que atravessa o
  mês, aporte parcial e a mais, ciclo encerrado sem aporte, mudança de data, mês-calendário, backup,
  `allocate`, capacidade sem estimativa, critérios e as duas perspectivas), 148 iOS (6 novos com os
  backups do Android: livre do ciclo = livre do Início, meses do meio somando o valor mensal), `tsc`
  e lint, e no navegador a 390 px (claro e escuro): Início, Fluxo com a conta aberta, o ⓘ, Metas com
  salário dividido em automática e personalizada, simulador nas duas perspectivas, console sem erro.
  **Não validado:** no iPhone; web (`web/src/ui`) e Android sem as telas.

**Planejar por ciclo salarial, conceitos de saldo e conselho do "Posso comprar?" (19/12/2026).**
Pedido do usuário: ver o planejamento por mês e por ciclo salarial (o salário de 30/12 paga até 14/01,
e a conta de 12/01 é desse ciclo), o consolidado antes do calendário, saldo atual, projetado,
provisionado, metas e disponível separados, e um simulador menos otimista. Estimativa do dia a dia só
no simulador. Decisões tomadas na implementação em `planning.md` §11.
- **Motor (`web/src/domain/cycles.ts`, compartilhado):** `payEvents` (recebimentos da renda principal,
  com exceções e mudanças de data), `salaryCycles` e `calendarMonths` (períodos com status passado,
  atual, futuro), `periodSummaries` (uma leitura de `settledMovements` + `project`, como o calendário):
  saldo inicial (fim da véspera; o "Saldo inicial" do cadastro e os ajustes de conciliação viram
  `adjustCents`, nunca receita), receitas, contas (contas, faturas, parcelas, gastos fixos), gastos
  lançados, aportes, saldo projetado, menor saldo, provisionado, entradas pendentes, o que cada meta
  pede no período (proporcional aos dias, menos o aporte lançado) e o disponível; grupos por dia com
  entradas, saídas e saldo no fim do dia. `settledMovements` passou a ser exportado (sem mudar nada).
- **Conselho (`purchaseAdvice` em `web/src/domain/plan.ts`):** três projeções com a compra (lançado;
  + dia a dia por `variableProvision`, que já tira o que foi lançado no mês; + o pendente das metas de
  cada período no primeiro dia dele) e o limite da categoria no mês da compra. Confortável, Apertado
  ou Não recomendado, com um motivo escrito por camada. `simulatePurchase` não mudou (paridade com o
  Android). O agente (`quando_posso_comprar`) usa o mesmo conselho: o cartão `compra` tem
  `verdict: AdviceLevel` e `reasons` no lugar de `estimateNote`.
- **iOS:** Planejar › Fluxo abre em "Por ciclo salarial" (ou "Mensal" sem renda principal), com
  ‹ período ›, "Seu dinheiro hoje" (saldo atual + entradas − provisionado − aportes agendados =
  projetado; menor saldo − margem − metas a separar = disponível), resumo do período, "Em atraso",
  "A pagar no ciclo", lançamentos por dia que abrem ao tocar ("Abrir todos") e, depois, calendário,
  projeção e comprometimento (`src/components/period.tsx`). Sai a lista "Movimentos do mês" (os grupos
  por dia a substituem). Simulador com categoria (automática pela descrição ou escolhida), selo do
  conselho, motivos e "Pelo que está lançado" com os meses; "Fiz a compra" leva a categoria.
- **Validado:** 282 testes web (15 novos: `cycles.test.ts`, `advice.test.ts`), 142 iOS (7 novos, com
  os seis backups do Android: cada período fecha com o saldo do calendário e o fim de um é o começo do
  outro), `tsc` e lint nas duas pastas, e no navegador a 390 px (claro e escuro, demonstração): ciclo
  atual, próximo ciclo, mensal, grupos abertos e o simulador com e sem limite de Lazer, console sem
  erro. **Não validado:** no iPhone; o web (`web/src/ui`) não tem as telas novas; o Android não mudou.

**FinAI iOS: redesenho de telas (19/12/2026).** Pedido do usuário depois de usar no iPhone: "excesso
de informações na tela", perdido no Início e em Transações, ícones grandes. Regra dada: mudar o
design, não as páginas; Intelligence e o fluxo do "+" ficam como estão. O protótipo V2 em artifact
serviu só de ideia (livre primeiro, o resto atrás de um toque).
- **Base (`theme/type.ts`, `components/base.tsx`):** `Icon` padrão 22→18; `IconButton` 44→38 com
  `hitSlop` (toque continua 44) e ícone cinza 16; `MoneyRow` com marca 36→32, ícone 15, título em
  peso 500, valor 600, chevron mais apagado; selos viram texto no subtítulo ("Moradia · Nubank ·
  Repetição"). `Panel` sem borda. `headline` 28→26, `title` 22→20, `subtitle` 19→17; mais ar entre
  seções (`space.section` 22). `Choices` ganhou `scroll` (uma linha, rola de lado) e chips em pílula
  de 36 com `hitSlop`.
- **Início:** ordem nova: livre → próximos 7 dias (atrasados juntos, com uma linha "N em atraso") →
  Para você saber (2 visíveis; "Dispensar" virou ação de texto, o botão cheio fica para o que
  resolve) → cartões → objetivos (nome, selo, barra, guardado de alvo; o resto do texto está em
  Planejar › Metas) → entradas e saídas. `BalanceStrip` saiu: "Em conta hoje" fica no cartão do livre
  (abre a Carteira), menor saldo e "depois da renda" estão em "Como foi calculado?". `FlowPanel` mostra
  "Neste mês, sobrou R$ X" com entrou/saiu na legenda, no lugar das três linhas de total.
- **Transações:** a faixa de três totais virou uma linha ("4 lançamentos · entrou · saiu"), o período
  não quebra mais em duas linhas.
- **Planejar e outros:** notas de rodapé encurtadas ou tiradas quando repetiam o que a tela já mostra;
  ícones de Perfil, Categorias, Ecossistema, Importar e IA menores.
- **Conferido:** `tsc`, lint, `npm test` no `ios/` (nada compartilhado mudou, então o `web/` não foi
  rodado), Início, Transações e Planejar no navegador a 390 px, claro e escuro, console sem erro.
  **Não validado:** no iPhone (a barra nativa e o Dynamic Type grande com os tamanhos novos).

**FinAI iOS: teste de notificação, Siri e App Group (02/12/2026).** Relatado no iPhone:
- **O teste de notificação nunca chegava:** a tela dizia "pode sair do app para ver", e sair do app refaz o
  plano de avisos, que começava com `cancelAllScheduledNotificationsAsync`: o teste agendado para 5 s era
  cancelado junto. Agora só os avisos do plano são trocados (`finai-teste-*` fica). Teste com o
  `expo-notifications` falso em `ios/src/data/__tests__/notifications.test.ts`.
- **Siri respondia "Abra o FinAI uma vez":** o intent não achou o resumo. A causa exata não deu para ver
  daqui; o resumo passou a ser gravado antes do agendamento dos avisos (e as Atividades ao Vivo depois
  dele), e Perfil › Widgets, Siri e relógio mostra se foi gravado, quando, o App Group em uso e tem
  "Atualizar agora", que mostra o erro se houver.
- **App Group com o Sideloadly:** a instalação mostrou "Sem App Group". O nome do grupo agora é lido do
  `embedded.mobileprovision` de cada alvo (`FinaiGroup.swift`), para o caso de o Sideloadly ter assinado
  o grupo com outro nome. Se a assinatura não trouxer grupo nenhum, os widgets ficam sem dados; a Siri lê
  do armazenamento do próprio app e não depende do grupo.
- **Atalhos:** os atalhos do app não aparecem em "Todos os Atalhos" (só os criados pela pessoa); ficam em
  Atalhos de Apps › FinAI. A tela agora diz isso.
- **Validado:** 135 testes iOS e o build das duas variantes no Mac do GitHub. **Não validado:** no iPhone.

**FinAI iOS: pagar o que atrasou e corrigir o valor guardado (02/12/2026).** Pedido depois de testar no
iPhone. Causas e decisões:
- **Por que não dava para pagar:** o "Próximos compromissos" do Início (`homeWeek`) filtra de hoje para a
  frente, pela data de vencimento; a conta que venceu sem ser marcada saía da lista e só aparecia como
  "Atrasado" no Fluxo, onde as linhas de conta e parcela não abriam nada. `overdueCommitments` busca até
  12 meses para trás o que tem status "Atrasado" (conta, fatura, parcela de dívida).
- **Pagar no vencimento:** quem esqueceu de marcar quase sempre pagou no dia. A folha já abre em "No
  vencimento" quando a conta está atrasada; assim o histórico do saldo fica como foi. Nunca no futuro.
  `payBill` e `payDebtInstallment` já recebiam a data; só a tela fixava hoje.
- **"Já paguei" do aviso e "Pagar" do Início** deixaram de gravar direto com a conta principal: abrem a
  folha (conta de onde saiu e data). "Reabrir" continua direto.
- **Valor guardado:** porta do "Saldo atual" do `GoalEditScreen` do Android: troca o número sem criar
  movimento, então o saldo das contas e o livre não mudam. Abaixo do alvo, a meta concluída reabre.
- **Validado:** 267 testes web (3 novos), 134 iOS (1 novo) e o roteiro no navegador (390 px): reabrir a
  fatura de novembro da demonstração, vê-la em "Em atraso", pagar no vencimento e ela sair; corrigir a
  reserva de R$ 800 para R$ 1.980. **Não validado:** no iPhone.

**FinAI iOS, Fases 11 a 14: importar, modelo do iPhone, ecossistema Apple e finalização (02/12/2026).**
O que entrou está em `planning-ios.md` › Fases 11 a 14 › Implementação. Decisões e causas:
- **Leitura de arquivo no motor, plataforma injetada:** a detecção de formato e as mensagens de erro eram
  do web (`files/read.ts`); viraram `domain/importer/read.ts` com `Extractors` para PDF e OCR, e o web
  passou a usar a mesma função. Assim o iPhone e o web dão os mesmos erros e o mesmo resultado nos mesmos
  bytes. O agrupamento dos trechos em linhas (`linesFromRuns`) também é um só: o Swift só devolve texto
  com posição.
- **Sem `TextDecoder`:** o Hermes não garante o decodificador; UTF-8 estrito e Windows-1252 escritos à
  mão (OFX de banco antigo vem com `CHARSET:1252`).
- **Extrato de conta é regra nova:** o Android só importa fatura. Pagamento da fatura do cartão no
  extrato vem desmarcado, porque no FinAI o pagamento entra pela Carteira; marcar os dois tiraria o valor
  duas vezes do saldo. Importação de extrato guarda `faturaId: 0`, `destino: 'extrato'` e a conta em
  `cartao` para não mudar o formato do backup.
- **Siri no alvo do app, não numa extensão:** os atalhos que abrem uma tela precisam do
  `UIApplication.shared.open`, que extensão não tem, e o `AppShortcutsProvider` precisa estar no app.
  O `_shared` do apple-targets põe o arquivo no app e na extensão ao mesmo tempo (não compila); por isso
  o plugin próprio `with-finai-intents.js`.
- **Nenhuma conta no Swift:** widgets, Siri, Live Activity e relógio leem um resumo já formatado pelo
  motor (`glance.ts`). Só a contagem de dias até o salário é refeita no widget, pela data, para não ficar
  velha de um dia para o outro sem o app abrir.
- **Foundation Models ligado fraco** (`weak_frameworks` e `-disable-autolink-framework`): ligado forte, o
  app não abriria em iOS anterior ao 26.
- **Relógio fora do build padrão:** cada alvo gasta um App ID (10 por semana na conta grátis) e a
  instalação de app de relógio pelo Sideloadly é incerta; o `.ipa` padrão não arrisca o resto.
- **Build no Actions (02/12, macos-latest, Xcode mais novo):** as duas variantes compilaram de primeira,
  sem aviso do compilador nos arquivos novos: o `.ipa` padrão (23 MB) com `PlugIns/FinAIWidgets.appex`, e
  o completo (25 MB) com `Watch/FinAIRelogio.app`. A disparada manual pela API foi recusada nesta sessão;
  a conferência usou um gatilho temporário no push do branch (`ios-ci-branch.yml`, removido antes da main).
  Se a complicação ficou embutida dentro do app do relógio não foi conferido.
- **Validado:** 264 testes web (5 novos de OFX e extrato), 133 iOS (importação no SQLite, modelo do
  aparelho no roteador, resumo dos widgets e Live Activity, entrada do relógio, 2 anos de dados), `tsc`,
  lint, `expo prebuild` no Linux com os 4 alvos, build no Mac do GitHub e o roteiro no navegador (390 px):
  importar o OFX de exemplo pela tela (6 novos, R$ 383,55, o livre caindo o mesmo valor) e as telas novas.
- **Não validado:** nada no iPhone: PDF e foto (PDFKit/Vision), arquivo vindo de outro app, modelo da
  Apple, frases da Siri em português, automação da Carteira, widgets e App Group com a conta grátis, Live
  Activity, relógio.

**FinAI iOS, Fase 10: Perfil, segurança e notificações (02/12/2026).**
O que entrou está em `planning-ios.md` › Fase 10 › Implementação. Decisões e causas:
- **Dia útil = dia de banco, sem sábado.** A conta trabalhista conta o sábado, mas o dinheiro só cai em
  dia de banco, e o plano fixa o 5º dia útil de dez/2026 em 7/12. Carnaval e Corpus Christi entram como
  não úteis (os bancos fecham), mesmo não sendo feriado nacional por lei.
- **Por que `diaUtil` no `regularDate`:** é o único ponto por onde toda data de série passa; a próxima
  renda, o livre, a Agenda e a projeção mudaram sem tocar em nenhum outro cálculo. No primeiro mês a
  série também segue a regra (`occurrenceFor` não devolve a data gravada quando há `diaUtil`). Editar
  "esta e as próximas" mudando a data volta para dia fixo.
- **Notificações agendadas, não calculadas na hora:** sem rotina em segundo plano garantida no iPhone,
  cada abertura, saída e gravação refaz o plano dos próximos 7 dias. O que estava agendado e passou da
  hora é registrado como entregue, para o mesmo evento não voltar no mesmo dia. Por isso os horários
  são fixos (19h, 9h, 10h, 12h30/18h30, 18h) e não "daqui a X minutos".
- **Plugin do `expo-notifications` sem push:** por padrão ele grava o `aps-environment`, que a assinatura
  com Apple ID grátis recusa. `enableRemoteNotifications: false` no `app.json`.
- **Contraste:** o teste novo achou dois pares abaixo de 4,5:1 no tema claro (verde de entrada e vermelho
  de erro sobre `surfaceMuted`): `#0A7A69` → `#097564` e `#C2410C` → `#BA3D0A`.
- **Bug achado:** a faixa "saldo hoje · menor saldo · depois do salário" era um grupo acessível com
  rótulo próprio, e o VoiceOver não lia os valores. Agora lê, por extenso.
- **Validado:** 259 testes web (24 novos de dia útil, renda e notificações), 118 iOS (dia útil, regras do
  backup automático, bloqueio, leitura por extenso e contraste), `tsc`, lint, `expo export --platform ios`
  e, no navegador a 390 px (claro e escuro): começar do zero com salário dia 5, pôr o nome, trocar para o
  5º dia útil (o salário foi de sáb 5/12 para seg 7/12, próximos em 8/1 e 5/2), ligar as notificações e
  ver o resumo de domingo agendado, categorias e backup automático. **Não validado:** nada no iPhone.

**FinAI iOS, barra de abas nativa (01/12/2026).**
- **Por quê:** no iPhone, a barra desenhada mostrava "Intelligen…" e a lente não tinha a refração
  das referências do usuário (a lente de vidro do iOS 26, que amplia e refrata ao arrastar). Essa
  lente só existe na `UITabBar` do sistema; desenhá-la em Skia não reproduz o vidro nem segue os
  Ajustes de acessibilidade. Troca para `NativeTabs` (`expo-router/native-tabs`) só no iOS.
- **4 abas + círculo** (escolha do usuário): com 5 abas mais o círculo, cada aba nativa fica com uns
  50 pt e o iOS corta os rótulos. Perfil virou página (`app/perfil.tsx`) aberta pelo botão do topo
  do Início.
- **O círculo é uma aba:** a barra nativa não aceita um botão solto ao lado. A aba `role="search"` é
  posta pelo iOS 26.1+ numa superfície própria; ao ser escolhida, `(tabs)/acao.tsx` volta para a aba
  de origem (`state/tabs.ts`) e abre Lançar ou Simular. O toque longo para "Escrever ou ditar" não
  existe na barra nativa; a pílula do topo do Lançar continua.
- **Validado:** `tsc`, lint, `expo export --platform ios` e, no navegador, a barra desenhada com 4 abas
  e o Perfil pelo topo. **Não validado:** a barra nativa no iPhone, no Expo Go e no `.ipa`.

**FinAI iOS, Fase 9: Intelligence (01/12/2026).**
O que entrou está em `planning-ios.md` › Fase 9 › Implementação. Decisões e causas:
- **Por que o agente ficou atrás de uma interface (`AgentStore`):** `agent.ts` importava o `Store`
  do web, que puxa o `idb`, e `provider.ts` guardava a chave no IndexedDB. O iOS não pode carregar
  nada disso. O SQLite do iOS já cumpria o mesmo contrato (snapshot, commit, undo, kv), então bastou
  tipar contra ele e mover a configuração do web para `ui/provider-config.ts`.
- **Lançamento pelo chat pede o sim no iPhone, e no web não:** o design pede o cartão de registro com
  Confirmar/Editar/Cancelar e o "Pronto quando" diz "grava só depois do sim". O web grava o pedido
  explícito direto (decisão antiga, com testes); virou a opção `confirmarLancamentos` do agente.
- **O efeito antes do sim é calculado num rascunho que não grava** (`runAction` sobre uma cópia do
  snapshot): é o mesmo comando que o Confirmar roda, então o número da prévia é o que vai acontecer.
- **A compra no cartão pelo chat usava `nextInvoiceDue`** (a fatura conhecida) e gravava com o
  primeiro vencimento fixo. Com a Carteira (Fase 4) o formulário usa o fechamento (`resolveInvoice`);
  agora o chat também, e só passa o vencimento quando o cartão não tem os dias informados.
- **"Uber no meu" virava a descrição** de "Registre 45 reais de Uber no meu cartão": o intérprete não
  tirava o possessivo antes de "cartão". Corrigido no `parseEntryPhrase` (vale para o "+" também).
- **"Avisar aos 80%" é o acompanhamento de categoria do Android** em vez de um campo novo no
  orçamento: o backup já leva `acompanhamentos`, o Android reavalia a regra no `FinanceCheckWorker` e
  a chave do resultado inclui o mês, então dispensar não esconde o aviso do mês seguinte.
- **Gastos que subiram no começo do mês:** com a data de hoje (dia 1), a comparação era um dia contra
  um dia. Antes do dia 7 a resposta compara o mês que acabou, inteiro, com o anterior, e diz isso.
- **Composer invisível no navegador:** o fundo de vidro (posição absoluta) pintava por cima do campo,
  que não tinha posição. O campo ganhou uma View própria. O Metro também serviu código velho de novo
  depois de mudar arquivos com o servidor no ar; conferir sempre depois de `expo start --clear`.
- **Validado:** 224 testes web (`intelligence.test.ts`: intérprete das cinco sugestões, cartões,
  registro com sim, cancelar, cartão pelo fechamento, aviso e "Para você saber", começo do mês,
  roteador com cota, tempo esgotado e o motivo mais útil), 67 iOS (o agente sobre o SQLite: cartões
  sem gravar, Confirmar, reabrir com a conversa, Desfazer, o aviso no backup), `tsc`, lint, build do
  web e `expo export --platform ios`; no navegador (390 px, claro e escuro) as cinco sugestões,
  Confirmar, Cancelar, Editar abrindo o "+", o aviso e a lista em Orçamento, Perfil e as duas folhas.
  **Não validado:** nada no iPhone (teclado subindo o composer, ditado, Keychain), nenhuma chave real
  de provedor (sem rede para eles aqui), o aviso chegando em "Para você saber" pela tela (só no teste).

**FinAI iOS, Fase 8: Planejar › Orçamento e Metas (01/12/2026).**
O que entrou está em `planning-ios.md` › Fase 8 › Implementação. Decisões e causas:
- **Portas com os casos dos testes Kotlin:** `paceNote`, `LimitSuggestion`, `SubscriptionLines`,
  `GoalConflictResolver` (pedido, quem cede, selo), `GoalRhythm`, `DebtCalculator` (inclusive o
  Picpay que terminava em abr/27 pela amortização e termina em dez/26 pelo contrato), `DebtEntry` e
  `DebtPrepayment` (`web/tests/goals.test.ts`). Não há cenário golden novo: o critério "selos e fins
  iguais aos do Android" está coberto por esses casos, não por um backup gerado no Kotlin.
- **O `goalRhythm` antigo (`queries.ts`) dava "Concluída" para a reserva contínua** (alvo zero, então
  guardado ≥ alvo). O Início passou a usar o mesmo selo de Planejar (`goals-model.ts`): "Contínua".
- **"Manter" do conflito** vai com os avisos (`meta-conflito-<id>`, a chave do Android). Como no
  Android, com o conflito mantido o selo volta a seguir o ritmo.
- **Itens da meta** ficam no próprio registro (`Objetivo.itens`) e no backup em `web.metas`, que o
  Android ignora; a meta sem itens sai no backup igual a antes (o teste de ida e volta pegou um
  `itens: null` sobrando).
- **Meses de reserva** usam o custo essencial (regra nova): contas fixas, séries que se repetem,
  parcelas de dívida e o avulso de moradia, mercado, saúde, transporte, educação e serviços, na média
  dos 3 meses fechados. O Android mostra a reserva em dias de gasto total; aqui não há paridade.
- **Antecipar com renda extra:** a maior entrada avulsa futura ou conta a receber nos próximos 120
  dias. A primeira versão pegava a mais próxima e, na demonstração, escolhia um reembolso de R$ 240
  que não paga nenhuma parcela; a sugestão nunca aparecia. É só recomendação: nada grava.
- **Guardar e pagar parcela só saem de conta que entra no livre:** a primeira versão oferecia o
  vale-refeição e a Caixinha.
- **Metro guardou o pacote antigo duas vezes** depois de mudar `web/src/domain/goals.ts` com o
  servidor no ar; `expo start --clear` resolveu. Conferir no navegador depois de reiniciar limpo.
- **Validado:** 207 testes web, 64 iOS (inclui `goals.test.ts` no SQLite: gravar, reabrir com os mesmos
  números, desfazer a parcela), `tsc` e lint nos dois; no navegador (390 px, claro e escuro) as duas
  seções, marcar item, guardar com o efeito no livre, pagar parcela, nova meta, limite pela sugestão e
  "Usei hoje". **Não validado:** nada no iPhone; a tela do web (`web/src/ui`) não ganhou as seções novas.

**FinAI iOS, a bolha virou gota de água em Skia (01/12/2026).**
- **Por quê:** o usuário achou a bolha pouco "de vidro": queria uma gota que distorce o que está
  embaixo e entorta as letras enquanto muda de forma. O `GlassView` nativo só desfoca o fundo e não
  deforma o texto de dentro, então a bolha passou a ser um shader de refração no Skia
  (`@shopify/react-native-skia` 2.14.0, a versão do SDK 58, que já vem no Expo Go).
- **Shader de pintura, não filtro de imagem:** a primeira versão usou `RuntimeShader` como filtro sobre
  o grupo; no navegador o Skia não implementa esse filtro ("Not implemented on React Native Web").
  Agora a cena (grade, manchas e o texto como imagem desenhada fora da tela) é lida dentro do próprio
  shader, que funciona nos dois.
- **Dosagem:** a primeira refração separava demais as cores (arco-íris) e ampliava o texto até cortar
  na borda; ficou ampliação de 1/0,86, dobra na borda de 0,30 do raio e separação de cor de 0,4%.
- **`expo install` bloqueado pela rede desta máquina** (consulta um serviço da Expo); instalado pelo
  npm com a versão exata de `bundledNativeModules.json`.
- **Validado:** 63 testes iOS, `tsc`, lint, `expo export --platform ios`; no navegador (390 px, claro e
  escuro) a gota parada, com texto distorcido, pensando com o arco azul e no resultado.
  **Não validado:** nada no iPhone (desempenho do shader no aparelho, nitidez do texto).

**FinAI iOS, revisão do Lançar (01/12/2026).**
O que entrou está em `planning-ios.md` › Fase 6 › Revisão do Lançar. Decisões e causas:
- **Por quê:** a folha da Fase 6 era uma lista de blocos (categorias em chips, parcelas com mais e
  menos e atalhos) e não parecia o formulário do Android. Agora segue o `TransactionEntryScreen`:
  faixa de categorias, valor no centro, teclado embaixo, pílulas com painel.
- **Barra de parcelas por velocidade:** pedido do usuário. Abaixo de 650 px/s o arrasto anda de uma
  em uma; acima, vai para a quantidade comum mais perto (3, 6, 10, 12, 18, 24); ao soltar acima de
  900 px/s segue até a próxima delas no sentido do gesto. A força do arremesso foi reduzida depois do
  teste: com a projeção de 0,16 s um arremesso leve no 4× ia parar no 18×; ficou 0,035 s.
- **O `onChange` da barra é estável (`useCallback`):** o gesto é montado num `useMemo`; trocar o
  gesto a cada render (o pai renderiza a cada passo) cancelaria o arrasto no meio.
- **Uma regra para os dois jeitos de lançar:** `src/state/entry.ts` monta a gravação dos campos;
  formulário e frase gravam pela mesma função, e "Ajustar" só copia os campos.
- **Categoria da frase sem pista é Outros**, não a que estava marcada no formulário (o primeiro teste
  mostrou "Saúde" num tênis por herdar o formulário).
- **Navegador:** `TextInput` multilinha dentro do `GlassSurface` ficava por baixo do desfoque (no CSS,
  o fundo absoluto pinta por cima do irmão sem posição); o campo ganhou `position: 'relative'`.
  O Metro do navegador nesta máquina não recarregou as edições; foi preciso reiniciar com `--clear`.
- **Validado:** iOS 63 testes (10 novos em `src/components/__tests__/entry.test.ts`: barra de parcelas,
  bolha, frase em gasto, cartão 6× gravado em 6 parcelas, entrada, transferência com destino, conta
  futura e sem valor), `tsc`, lint, `expo export --platform ios`. No navegador (390 px, demonstração,
  claro e escuro): formulário, categoria, arrasto rápido parando no 6× com as faturas, painel da data,
  a bolha parada, com texto e pensando, o cartão do resultado e o Ajustar levando tudo ao formulário.
  **Não validado:** nada no iPhone (vidro nativo da bolha, toques, fluidez do arrasto, ditado).

**FinAI iOS, Fase 7 · Planejar › Fluxo e simulador (01/12/2026, `main`).**
O que entrou está em `planning-ios.md` › Fase 7 › Implementação. Decisões e causas:
- **Comprometimento da renda, regra nova.** Numerador: faturas, contas a pagar, gastos fixos e
  parcelas de dívidas do mês. Denominador: as entradas que se repetem (renda principal, receitas
  fixas, a receber fixo); receita extra não entra. Aporte em meta fica fora (é escolha, como a
  regra "recomendação não desconta do livre"). Sem renda no mês, não mostra porcentagem.
- **À vista não vira compromisso.** A primeira versão somava a compra no PIX como "fatura" e dava
  140% no mês; compromisso é o que se repete ou parcela, então o simulador só mostra o
  comprometimento para compra no cartão.
- **Parcelas pelos vencimentos do cartão, não "um mês depois".** O Android simula a primeira
  parcela no vencimento da próxima fatura e as seguintes de mês em mês; aqui cada parcela usa
  `resolveInvoice`, a mesma função de `addCardPurchase`. O teste grava a compra e compara: os
  meses batem até o centavo, menos o último, onde as parcelas além do horizonte pesam no último dia
  (comportamento do Android mantido de propósito: não somem da conta).
- **"Fiz a compra" abre o formulário em vez de gravar direto:** dá para trocar a categoria e conferir
  o efeito no livre, e o sim continua sendo um botão com o valor escrito. Sem categoria sugerida
  pelo nome, a compra vem como Compras (a mesma do simulador do Android).
- **Validado:** web 179 testes (18 novos em `tests/plan.test.ts`), iOS 53 (simular não grava; lançar
  e reabrir o SQLite dá os números simulados; lista de desejos sobrevive a reabrir; os seis backups
  do Android), `tsc`, lint e `expo export --platform ios`. No navegador (390 px, demonstração, claro e
  escuro): calendário, dia tocado, projeção, comprometimento de 53% em dezembro; simulação no cartão
  em 10× ("Cabe", livre não muda, compromissos de janeiro de 75% para 83%); à vista de R$ 4.500
  ("Não cabe", faltariam R$ 528, primeira data 05/12); guardar na lista de desejos; "Fiz a compra"
  abrindo o "+" preenchido. **Não validado:** nada no iPhone.

**FinAI iOS, Fase 6 · Lançar e Transações (30/11/2026, `main`).**
O que entrou está em `planning-ios.md` › Fase 6 › Implementação. Decisões e causas:
- **Duplicar abre o formulário preenchido** em vez de gravar uma cópia: dá para ajustar o valor e
  a data antes do sim, e não precisou de comando novo.
- **Compra parcelada numa linha só.** Como no Android, cada parcela é um item com a data da compra,
  então uma compra em 13× virava 13 linhas no mesmo dia. A lista agrupa pelo `compraId`; os totais
  não mudam (o consumo continua contando a compra no mês dela, como o `SpendingAnalysis`).
- **Erro achado no navegador:** a prévia mostrava "primeira fatura 12/12, última 12/12" numa compra
  em 13×; era o mesmo dia de dezembro em anos diferentes. A prévia passou a mostrar o ano.
- **Regra aprendida sem o número da parcela:** `learnCategory` tira o " · parcela 2/3" antes de
  normalizar, senão a regra ficaria presa àquela parcela.
- **Frase pelo intérprete do web, não por um novo:** o `parseEntryPhrase` (`web/src/agent/interpret.ts`)
  só importa o domínio, então entrou no iOS por um caminho `@agent/*` (tsconfig, Metro e Jest).
- **Validado:** web 161 testes (17 novos em `tests/transactions.test.ts`), iOS 45 (cada tipo gravado
  no SQLite sobrevive a reabrir e o desfazer volta; frase; regra aprendida), `tsc` e lint nos dois.
  No navegador (390 px, demonstração), 20 conferências: saída pelo teclado com categoria sugerida e
  Desfazer; frase "geladeira 3.900 em 13x no nubank crédito" preenchendo 13×; 24× pelo botão e não
  passando de 24; a compra numa linha só; busca; mudar categoria aprendendo e o formulário sugerindo
  a regra; excluir com "o livre passa de R$ 5.344,50 para R$ 5.380,40"; editar uma série pedindo o
  alcance; filtro por cartão; excluir a compra inteira. **Não validado:** nada no iPhone (teclado
  nativo, gestos da folha, Dynamic Type grande).

**FinAI iOS, Fase 5 · Início (30/11/2026, `main`).**
O que entrou está em `planning-ios.md` › Fase 5 › Implementação. Decisões e causas:
- **Dispensa no formato do Android, não numa tabela nova.** O backup do Android já traz os avisos
  (`avisos`, guardados em `meta.preservado` desde o web). Usar os mesmos ids (`conta-<id>-<mês>`,
  `limite-<categoria>-<mês>`, `fixo-<estabelecimento>`, `coach:v2:...`) e o mesmo registro faz a
  dispensa ir e voltar entre os aparelhos sem migração do SQLite nem do IndexedDB.
- **Coach do Início é o `HomeCoach`, não o `BehaviorCoach`.** O plano citava o `BehaviorCoach`,
  mas o Início do Android usa a regra 9 (`HomeCoach`: 1,6 vez a média dos três meses anteriores);
  o outro alimenta notificações antigas.
- **Fechamento do mês só com o resumo.** Os quatro passos do Android dependem de sugestão de
  limite e de meta recomendada, que são da Fase 8. O cartão aparece do dia 1 ao 7 com o resumo,
  a maior diferença e a cobrança que não veio.
- **Gráfico:** Semana mostra só o realizado; Mês inclui o previsto até o fim do mês (barra mais
  clara), para o mês não parecer sobrando antes das contas; 3 meses e Ano usam o fluxo do mês
  (`monthTotals`), os mesmos números da visão do ano do Android.
- **`brl0` arredonda meio real para o par**, como o `NumberFormat` do Java: a frase da visão do ano
  entra no golden e precisa ser igual.
- **Validado:** web 144 testes (27 novos em `tests/home.test.ts`), iOS 39 (dispensa no SQLite
  sobrevive a reabrir e sai no backup; o Início calcula nos seis backups do Kotlin com o mesmo
  livre), `tsc` e lint nos dois, `export:ios`. No navegador (390 px, demonstração, claro e escuro):
  dispensar um aviso, recarregar e ele não voltar; "Mostrar os dispensados"; pagar a conta de luz
  pela semana, Desfazer e Reabrir; "Tornar fixo"; os quatro períodos do gráfico; a conta do livre
  aberta. **Não validado:** nada no iPhone; o golden com a visão do ano (o Kotlin não roda aqui:
  sem acesso ao SDK do Android); backup real do celular com avisos dispensados no Android.

**FinAI iOS, Fase 4 · Contas e cartões, a Carteira (30/11/2026, branch `claude/practical-fermat-t1pu6c`).**
O que entrou está em `planning-ios.md` › Fase 4 › Implementação. Decisões e causas:
- **Nome como identidade, registro como detalhe.** Trocar `contaOrigem` por um id exigiria migrar
  todo lançamento e quebraria a paridade com o Android. O registro guarda só o que o nome não diz
  (tipo, dias do cartão), e o que não tem registro é derivado na leitura (`wallet(s)`). Por isso
  não houve migração de dados: o SQLite v2 só cria as tabelas.
- **Passo publicado não muda:** a versão 1 do SQLite criava as tabelas a partir de `STORES`, que
  cresceu nesta fase. A lista da v1 ficou fixa no `schema.ts` e um teste confere que toda tabela
  do snapshot é criada por algum passo. O IndexedDB do web ganhou o mesmo cuidado.
- **Fora do livre sem mexer no motor portado:** em vez de passar a lista de contas por todas as
  funções do `cashflow.ts` (e mudar as assinaturas que o golden usa), `spendable` entrega ao motor
  os lançamentos como ele deve vê-los: o que acontece dentro da reserva some, o aporte vira uma
  saída como o aporte em meta (`objetivoId = -1`), o resgate vira entrada `extra` (nunca confundida
  com salário). Sem conta fora do livre, devolve as mesmas listas.
- **Dois erros achados nos testes:** (1) com a fatura do primeiro ciclo já paga, cada parcela
  pulava a paga por conta própria e a 2 caía na mesma fatura da 1; agora o salto vale para a
  compra inteira. (2) Depois de pagar a fatura atual antes de fechar, a tela dizia "nenhuma em
  aberto" enquanto uma compra de hoje já iria para a seguinte; a "aberta" passou a ser a de
  `resolveInvoice`, a mesma regra da compra.
- **"O livre não muda" é calculado, não prometido:** a folha Pagar fatura usa `preview` (o
  comando sobre uma cópia na memória). Na demonstração a fatura vence depois do fim da janela do
  livre, então pagar hoje baixa o livre, e a folha diz isso.
- **Validado:** web 117 testes (19 novos em `tests/wallet.test.ts`: ciclo, parcelas, fatura paga,
  status das faturas, derivação nos seis golden, reserva, vale, `pagoCom`, renomear e desfazer,
  backup), iOS 31 (migração de uma base v1 com dados, compra depois do fechamento, pagar e desfazer
  no SQLite), `tsc` e lint nos dois. No navegador (390 px, demonstração): Carteira, cartão, conta
  de vale e de investimento, Transferir para a reserva (livre de R$ 5.380,40 para R$ 4.880,40) com
  Desfazer, Pagar fatura, Conferir saldo, Novo cartão com a prévia do ciclo. **Não validado:** nada
  no iPhone; backup real do celular com faturas; a ida e volta pelo Android.

**FinAI iOS, Fase 2 · Dados locais e migração do Android (29/11/2026, pasta `ios/`, `main`).**
- **Comandos compartilhados, não copiados:** o `Draft` saiu do `web/src/data/store.ts` para
  `web/src/data/draft.ts`, junto com as regras de gravar (`runAction`) e de desfazer (`planUndo`, a
  exceção da fatura incluída). O `store.ts` do web e o `ios/src/data/store.ts` só leem e gravam as
  mudanças que essas funções devolvem. `crypto.randomUUID` e `structuredClone` ganharam alternativa
  (`newId`, `clone`), porque o Hermes do iPhone não garante os dois. O cadastro inicial do web
  (que morava em `ui/hoje.tsx`) virou o comando `initialSetup`, usado pelos dois.
- **Esquema:** uma tabela por entidade com `id`, `rev` e o registro em JSON, mais `acoes`, `meta` e
  `kv`. Escolhido para um campo novo em `types.ts` (que o motor já sabe ler) não exigir migração;
  versão em `PRAGMA user_version`, banco de versão mais nova é recusado sem tocar em nada.
- **Gravação:** uma fila no `SqliteStore` (o duplo toque espera o primeiro e cai na idempotência) e
  a transação exclusiva do `expo-sqlite` no iPhone; depois de cada gravação o snapshot é relido do
  disco. Um arquivo por espaço (`finai-pessoal.db`, `finai-demo.db`).
- **Testes:** Jest (`jest-expo`) com um `SqlDb` sobre o `node:sqlite` do Node 22, pego por
  `process.getBuiltinModule` para o Jest não tentar resolver. Os backups do Kotlin em
  `web/tests/golden/` são gravados, fechados, reabertos (snapshot igual e o mesmo livre do Android)
  e exportados/reimportados.
- **Navegador:** o `expo-sqlite` web precisa de SharedArrayBuffer; o `metro.config.js` manda os
  cabeçalhos COOP/COEP. Para simular o seletor de arquivo no navegador do Claude foi preciso
  interceptar o `dispatchEvent` do `<input type=file>` (o picker do Expo não chama `click()`).
- **Validado:** `tsc`, lint, 22 testes, `expo export --platform ios`, web com 98 testes; no navegador
  (390 px): começar do zero (livre R$ 1.500 = saldo R$ 2.000 − margem R$ 500), recarregar mantendo,
  desfazer pelo histórico voltando ao primeiro uso, demonstração, e importar `multiplas_contas.json`
  com prévia e aplicar. **Não validado:** no iPhone, a folha de compartilhar, o seletor de Arquivos,
  backup real do celular Android.

**FinAI iOS, Fase 0 · Fundação (29/11/2026, pasta `ios/`, `main`).** Plano em `planning-ios.md`.
- **Por que sem EAS:** build do EAS para aparelho exige o Apple Developer Program pago para assinar.
  O caminho grátis é o `.ipa` sem assinatura (`expo prebuild` + `xcodebuild CODE_SIGNING_ALLOWED=NO`)
  num Mac do GitHub Actions, grátis porque o repositório é público, assinado pelo Sideloadly com o
  Apple ID grátis. O Expo Go não tem cota: é o ciclo do dia a dia.
- **Motor compartilhado:** o app importa `web/src/domain` (`@domain/*`). O domínio só depende de
  `fflate`; o Metro observa a pasta e um `resolveRequest` resolve o `fflate` pelo `ios/node_modules`,
  porque o `web/node_modules` não existe no build da nuvem e um arquivo fora das pastas observadas
  quebra o Metro. `web/src/data` (IndexedDB) ficou de fora; a Fase 2 separa o `Draft` do `store.ts`.
- **Abas:** as "headless" do Expo Router (`expo-router/ui`), porque o "+" do meio não é aba. Os
  `TabTrigger` precisam ser filhos diretos do componente dentro do `TabList asChild` (é ali que o
  `Tabs` os procura), por isso a ilha (`NavShell`) só desenha os filhos que recebe.
- **Fonte:** a Inter do Android carregada em tempo de execução com um nome por peso (`Inter-700`),
  que vale igual no Expo Go, no app instalado e no navegador. O plugin `expo-font` foi tirado: ele
  embute a fonte pelo nome PostScript, diferente no Expo Go.
- **Validado:** `tsc`, lint, `expo export --platform ios` no Windows, e no navegador (375 px) as cinco
  abas, Caixa, Assistente, Lançar e a troca de tema persistida, sem erro no console.
  **Não validado:** no iPhone. Também entraram aqui os commits pendentes da correção da biometria
  de 16/11 e do FinAI Web.

**FinAI Web, primeira entrega (16/11/2026, pasta `web/`, commitado em 29/11).** Briefing em
`Fable-implementar-FinAI-Web.md` e protótipo aprovado "FinAI Web" (Artifact de design, `Main.dc.html`):
o CSS, a navegação e os textos vieram dele; saíram a moldura do editor, a data fictícia e os dados de exemplo.
- **Por que portar e não compartilhar o motor:** o domínio Kotlin depende de `java.time`, `org.json` e das
  entidades do Room; virar Kotlin Multiplatform exigiria reestruturar o app com trabalho local pendente.
  A porta TypeScript fica presa ao Android por cenários de referência gerados pelo próprio Kotlin
  (`WebGoldenScenariosTest` → `web/tests/golden/*.json`), comparados até o centavo.
- **Datas:** o backup grava o início do dia em milissegundos no fuso do aparelho. A web converte para data
  civil: se todas as datas caem à meia-noite no fuso do navegador, usa o fuso local; senão, o deslocamento
  mais comum entre as datas do arquivo (uma data a uma hora dele é horário de verão). Evento com hora
  (`pagoEm`) usa só o deslocamento comum.
- **Armazenamento:** um banco IndexedDB por espaço (pessoal, demonstração). Cada ação grava os registros e
  o recibo (antes/depois) na mesma transação; o id da ação é a chave de idempotência; desfazer recusa se um
  registro mudou depois (o total da fatura é a exceção: é recalculado dos itens).
- **Importação:** cada linha guarda uma impressão digital do conteúdo (data, valor, estabelecimento
  normalizado, parcela e ordinal no arquivo), então o mesmo conteúdo em outro formato é reconhecido e duas
  compras idênticas continuam sendo duas. Estorno entra na categoria "Estornos". Fatura do mesmo cartão e
  vencimento recebe os itens em vez de nascer outra; uma conta prevista à mão pode virar a fatura.
- **Agente:** autorização do Android portada (`Authorization.classify`). O provedor, quando há, só escolhe a
  ferramenta (linha JSON, como no Android); valor em dinheiro que o usuário não escreveu descarta a
  interpretação. Proposta guarda registro e versão; qualquer outro assunto a encerra.
- **Validado:** 98 testes (`npm test`), `tsc`, `vite build`, e no navegador os dois fluxos pedidos, os quatro
  formatos da fatura de exemplo (OCR local, sem CDN), largura de celular e recarga com o servidor desligado.
- **Achados no teste de navegador, corrigidos:** tabela de revisão espremida em telas médias (agora se
  compacta pela própria largura), fatura atrasada sumia do dia do vencimento na Agenda, classe `.chip.in`
  herdava o estilo de campo `.in`, import circular entre o shell e as telas quebrava o recarregamento a quente.

**Check-up do assistente: parcelado, fontes e o que está cadastrado (15/11/2026, `main`, sem commit; não visto em
aparelho).** Relato com prints: "gasto de 274 na shein, pago em 4 parcelas quinzenais" virou "Parcela de dívida" e a
pergunta não aceitava "lance como gasto"; "faltariam R$ 61,83 em 14/12" não existia na Agenda (era a estimativa do dia a dia).
- **Compra parcelada fora do cartão** (`domain/assistant/InstallmentEntries.kt`, ação `criar_parcelado`): intervalo dito
  (quinzenal = 15 dias, semanal, "a cada N dias") ou forma fora do cartão (boleto, Pix, carnê) + nº de parcelas + valor →
  um gasto por parcela ("Shein · parcela 1 de 4"), centavos que sobram nas primeiras. **Sempre mostra as datas e pede sim.**
  "Em 3x" sem mais nada continua indo para o formulário (cartão). `pagar_parcela` não é mais disparado por "pago em N parcelas".
- **Pendência:** `PendingAction.text` guarda a frase original; "lance como gasto" / "é uma compra nova" numa pergunta do
  assistente refaz o lançamento a partir dela (`REDIRECT_TO_ENTRY` no orquestrador).
- **Fontes** (`AnswerSource`/`SourceRow`, `AnswerMetric.source`, `AssistantAnswer.sources`; `AnswerSources.kt`): botão
  "Agenda ›" / "Estimativa ›" / "Planos ›" ao lado do número; o toque abre uma janela (`SourceWindow`, `Dialog`) com os
  registros e "Abrir a Agenda". **Regra:** número com a fonte "Agenda" é sempre o saldo da projeção sem estimativa (o
  "fica" da Agenda); a estimativa do dia a dia aparece à parte, com a fonte dela. Codec grava as fontes (JSON, sem migração).
- **Guardar numa data** (`SavingsAnswer`): duas contas lado a lado (Agenda × com estimativa). Quando só a estimativa
  impede, diz quanto sobra pela Agenda para gastar e mostra o primeiro aperto (véspera da próxima renda, `firstSqueeze`),
  não o fim da janela de 3 meses. Passou a ter até 4 números nesse caso (era "até 3").
- **Correção de 16/11 (relato: "antes disso já falta dinheiro (R$ 74,54 em 14/12)" com a Agenda em R$ 659):** o
  "antes disso já falta" olhava a projeção **com** estimativa. Agora só uma falta que está na Agenda bloqueia (e diz
  "pela Agenda", com a fonte); aperto anterior que só existe na estimativa vira nota ("a Agenda mostra R$ X... estimativa")
  e não zera a resposta, porque o que conta para guardar no dia é dali para frente. "Sem considerar os gastos do dia a
  dia" / "só pela Agenda" (`agendaOnly`, arg `estimativa=nao`, também como emenda da última pergunta e botão
  "E só pela Agenda?") refaz a conta só com o que está lançado.
- **Consultas novas, sem IA** (`AssistantOverviews.kt`): `listar_dividas`, `listar_metas`, `listar_limites`, `listar_fixos`,
  `faturas` (com os itens do cartão), `agenda_do_dia`, `proximas_entradas`; `saldo_previsto` ganhou regra local e fonte.
- **Categoria:** lojas (Shein, Renner, Magalu, Mercado Livre, C&A...) saíam como "Lazer"; agora "Compras" (`MerchantClassifier`).
  `QuickEntryParser` ignora "preciso/quero lançar/registrar" na descrição.
- **Validação:** 677 testes JVM verdes (`AssistantCheckupTest`, 18 novos), `assemblePessoal` e `compileDebugAndroidTestKotlin`
  verdes. **Não conferido:** aparelho/emulador (a janela da fonte nunca foi vista), modelo real.

**Visual novo do chat (15/11/2026, `main`, sem commit; não visto em aparelho/emulador).** Só `ChatOverlay.kt` mudou
(mesma API). Fundo neutro (`Background`, sem degradê verde); cabeçalho com histórico à esquerda, título + estado ao
centro ("Analisando seus números" / "Respondendo"), nova conversa e fechar à direita; pergunta em balão cinza à
direita; resposta do assistente **sem balão**, num bloco só (`AssistantAnswerBlock`: marca + "FinAI" + assunto, frase,
porquê, números numa tabela, registros, explicação, "Ver a conta", botões). Campo de texto cresce até 5 linhas
(Enter agora quebra linha; envia pelo botão). A resposta que chega com o chat aberto é "digitada" (`Reveal` +
`revealUnits`, que têm de mudar juntos) com `HapticFeedbackConstants.CLOCK_TICK` a cada ~50 ms; sem permissão nova,
segue o ajuste de vibração ao toque do sistema; com animações do sistema desligadas não digita nem vibra. Só a
apresentação é gradual, o texto já está no Room. "Memória e acompanhamentos" saiu do topo da conversa: abre pela
tela vazia e pela lista de conversas. 659 testes JVM e `assemblePessoal` verdes.

**Assistente em linguagem simples (15/11/2026, `main`, sem commit; sem teste em aparelho).** Relato com prints: "quanto
devo guardar dia 12?" respondia para hoje, "contas de 12" virava compra de R$ 12, e o cartão despejava método e ressalvas.
- **Cartão:** `AssistantAnswer.details` ("a conta": método, hipóteses, limites) fica recolhido atrás de "Ver a conta ›" no
  `ChatOverlay`. À vista ficam: uma frase que responde (`headline`), o porquê e o próximo passo (`notes`, no máx. 2, logo
  abaixo da frase), até 3 números e os botões. `fullText()` (com a conta) é o que vai para a IA. Codec e sessão gravam os
  campos novos (JSON, sem migração).
- **Regra de escrita das respostas:** frase completa, sem "aporte", "tendência", "provisão", "menor saldo" (é "dia mais
  apertado"), sempre "margem de segurança" (o nome das telas), plural certo (`Fmt.count`, nunca "conta(s)"). Toda consulta
  de `AssistantTools`, `SavingsAnswer` e `PlanBuilder` foi reescrita assim.
- **Entendimento (`IntentParser`):** `futureDate` ("dia 12" = próximo dia 12, "12 de dezembro", "amanhã", "fim do mês");
  `asksSavings` ("vou poder reservar algo?", "dá pra guardar?", "vai sobrar depois das contas?"), com "consigo guardar 200?"
  respondendo sim/não; compra só é simulada com valor de verdade na frase; `followUp` + `AssistantSession.lastQuery`
  refazem a última consulta quando a pessoa manda só a data ("dia 12/12", "e dia 20?"); "folga", "quanto tenho", "quanto
  posso gastar" caem em `situacao`. As sugestões do chat agora são todas respondidas sem IA (menos "Onde economizar?").
- **Guardar numa data:** quando não dá, diz o dia que aperta e a primeira data com folga (`firstWithSlack`), com botão.
- **IA:** a explicação é cortada em 2 frases (`AssistantOrchestrator.brief`), o prompt proíbe repetir o cartão e a IA pode
  responder "OK" (nada a acrescentar, a explicação some).
- **Validação:** 659 testes JVM verdes (9 novos em `AssistantRequestsRegressionTest`), `assemblePessoal` e
  `compileDebugAndroidTestKotlin` verdes. **Não conferido:** aparelho/emulador, modelo real.
- **Em aberto (decisão do usuário):** a simulação de compra não conta o gasto do dia a dia estimado e "quanto guardar"
  conta, então as duas podem parecer se contradizer ("Cabe" × "não dá para guardar"). Igualar muda o veredito do "Posso comprar?".

**Reestruturação do assistente (14/11/2026, branch `claude/intelligent-curie-erx3os`, compila e testa; sem teste em
aparelho).** Plano: `docs/PLANO-ASSISTENTE-FINANCEIRO.md`; estado e limites: `handoff.md`. Cálculo local, IA só
escolhe ferramenta e explica; nenhuma escrita sem pedido explícito ou sim a uma proposta concreta; alcance padrão = um
registro ou uma ocorrência.
- **Domínio** (`domain/assistant/`, `domain/projection/`): `CashFlowProjection` é a projeção diária única (`FreeToSpend`
  delega a ela), com `PaymentWindow` e `ScenarioEngine`; 17 consultas em `AssistantTools`; `ActionPlanner` com 16 ações
  (salário recebido, conta/fatura, parcela, aporte, meta, limite, lançamento, série, exclusão, acompanhamento, memória,
  plano) que só calculam as linhas; `Authorization` (explícito × hipótese × sim × não) e `IntentParser` (regras locais);
  `AssistantOrchestrator` (pendência → regras → IA escolhe ferramenta, no máx. 3 rodadas); `FactGuard` confere centavos,
  sinal e ano da explicação da IA, que entra em `AssistantAnswer.explanation` só se passar. Série e exclusão sempre pedem sim.
- **Dados:** Room **v20** (`MIGRATION_19_20`: `mensagens_chat.estrutura`, `sessoes_assistente`, `acoes_assistente` com
  chave única de idempotência e recibo, `acompanhamentos`, `planos`); `20.json` gerado pelo KSP e commitado.
  `AssistantActionExecutor` revalida, grava numa transação e guarda o recibo (Desfazer); backup e "Apagar tudo" cobrem as tabelas novas.
- **UI:** `ChatOverlay` desenha o cartão da resposta (métricas, evidências, opções que reenviam o texto, Desfazer,
  "Ver na Agenda") e a lista de acompanhamentos (pausar/retomar/cancelar) junto de "Sei sobre você"; aviso
  `acompanhamento` na Caixa abre o chat.
- **Validação:** `assembleDebug`, `assemblePessoal`, `compileDebugAndroidTestKotlin` e 629 testes JVM verdes (novos:
  `AssistantActionsTest`, `AssistantOrchestratorTest`, `AssistantToolsTest`, `ProjectionTest`). Os testes acharam e
  corrigiram: "faça o que achar melhor" lido como sim; só a renda principal entrava na pergunta "qual salário caiu";
  excluir aporte por texto não achava o lançamento; a explicação da IA não chegava ao cartão. **Não executados:**
  `Migration19To20Test` e o executor contra Room (instrumentados), qualquer coisa em aparelho/emulador, modelos reais.
- **Limites:** tool calling por linha JSON (sem function calling nativo); compra no cartão segue pelo formulário; item de
  fatura só muda de categoria; antecipação de salário que cruza o mês cria recebimento avulso e suprime a ocorrência
  (Minha renda › regenerar depois disso não foi analisado).

**Merge de `claude/agenda-fatura-paga` (14/11/2026):** os dois branches tinham criado uma Room 17→18
diferente. Ficou a dela (`contas.pagoEm`, que já tinha APK gerado) como 17→18, e as três tabelas da v2
viraram `MIGRATION_18_19` (`Migration18To19Test`). Parcelamentos não volta (está em Planos ›
Compromissos); o histórico de pagamentos abre pelo link da Agenda "A seguir".

**FinAI v2: fases 5–11 implementadas (14/11/2026), sem build Gradle nem validação visual.** Navegação
Hoje · Agenda · [+] · Gastos · Planos; faixa Falar/Escrever no "+"; Gastos (absorve Limites);
Planos (Metas | Compromissos, absorve Dívidas e Parcelamentos); Posso comprar? como tela própria;
chat com lançamento pronto, consultas locais (`domain/assistant/`) e memória; fechamento do mês;
notificações com botões. Room **v19** (`memoria`, `regras_categoria`, `fechamentos` em `MIGRATION_18_19`; `19.json` gerado
à mão com o algoritmo do room-compiler, o primeiro build com KSP regrava). **Gradle não rodou**: o
Maven Central recusou este IP. A checagem de tipos do app inteiro e dos instrumentados e os 565 testes
JVM rodaram com kotlinc + plugin do Compose e jars AndroidX do maven.google.com (roteiro em
`handoff.md`). Falta: `./gradlew assembleDebug testDebugUnitTest assemblePessoal`, emulador, celular.
Estado e próximos passos: `handoff.md`; ressalvas: `planning-v2.md`.

**Fatura paga adiantada + histórico de pagamentos (14/11/2026, branch `claude/agenda-fatura-paga`, cópia de
`claude/awesome-hawking-pdynac`, sem commit).** Relato: na "A seguir", tocar sem querer em duas faturas de
dezembro as fazia sumir. Causa: conta paga só existia no mês do vencimento, e o saldo em conta
(`AccountBalance`) e o livre (`FreeToSpend`) só olhavam até o mês de hoje/da próxima renda. A fatura saía
da lista e o dinheiro "voltava" ao saldo da Hoje até a janela chegar a dezembro. Correção:
- **Room 17→18** (`MIGRATION_17_18`, `contas.pagoEm`; `18.json` gerado pelo KSP; `Migration17To18Test`
  escrito, não executado). O dia é gravado em `FinanceRepository.withPaymentDate` (todo caminho que salva a
  conta: Agenda, fatura, edição), apagado ao reabrir. Backup exporta/restaura.
- `ContaEntity.paidOn(today)` (`domain/ContaPayment.kt`): `pagoEm`; sem ele (pagas antes da v18), o
  vencimento ou hoje, o que vier antes. `CashFlowTimeline.monthMovements(paidOnPaymentDay = true)` põe a
  conta paga no dia do pagamento (`movedFrom` = vencimento); usado por `AccountBalance`, `FreeToSpend` e
  `AgendaBalance`. A aba do mês, a semana da Hoje e a Caixa continuam pelo vencimento. `PayCycle` usa `pagoEm` também.
- "A seguir": paga hoje aparece logo abaixo de "Hoje" ("paga 14/11 · vence 05/12", toque reabre); paga antes
  vai para "Movimentações anteriores". Link "Histórico de pagamentos ›".
- **Histórico** (`domain/PaymentHistory.kt`, `ui/screens/payments/PaymentHistoryScreen.kt`, camada
  por cima de tudo): faturas, contas, recebimentos e parcelas de dívida (pelo gasto `DebtSchedule.PAYMENT_ORIGIN`)
  por mês do pagamento, com vencimento e "N dias antes/depois"; filtros; tocar reabre a conta ou desfaz o
  último pagamento de cada dívida (`deleteTransacao`). Pagas antes da v18 ficam em "Sem o dia do pagamento".
- 475 testes JVM verdes (`PaymentHistoryTest` novo, cenário do relato em `AgendaBalanceTest`),
  `assemblePessoal` e `compileDebugAndroidTestKotlin` verdes. **Não conferido em aparelho/emulador.**

**FinAI v2: fase 4 (Agenda) implementada, validação visual adiada pelo usuário (08/11/2026).**
Abas "A seguir" | <mês> com `MoneyRow` (sem caixinha, selo, TalkBack "pago"). `AgendaBalance` segue as
regras do livre (atrasado de qualquer mês cai hoje; paga adiantada fica no lugar; entrada atrasada fora do
saldo); linhas em `domain/AgendaAhead.kt` (`AgendaAhead`, `AgendaMonth`). Mês: Entra/Sai/Sobra
(`MonthCashFlow.entraCents/saiCents/fechamentoCents`). Segurar a conta abre `BillSheet` (substitui o ⋮).
Parcelamentos saiu da Agenda e foi para Dívidas. 470 JVM verdes; números do quadro batem no cenário
demo. Emulador interrompido a pedido do usuário (sem smoke/capturas). Ressalvas: `planning-v2.md`.

**FinAI v2: fase 3 implementada e validada no emulador, com ressalvas (08/11/2026).**
Protótipo v2 acessado antes de implementar (Caixa em Play e regra 8). Caixa é rota própria no topo de
todas as telas e pelo intent das notificações financeiras: captura para confirmar, agir e acompanhar,
ações reais, vazio, dispensados/Desfazer tudo. Room **v17**: `avisos`, migração 16→17 não destrutiva e
schema gerado pelo KSP. Visto/dispensa/adiamento/resolução persistem; IDs não dependem do título/valor.
Catálogo/regras compartilhados com o worker, que usa o coach novo e respeita “Já sei”. Pontos de metas
saem de Objetivos. Backup/reset incluem os estados; capturas mantêm confirmação e desfazer transacionais.
Builds debug/androidTest e **461 JVM** verdes; **14 instrumentados** direcionados e smoke do app completo
em 390 dp e 320 dp/fonte 150%, claro/escuro, passaram. Botões empilham com fonte grande.
Celular/TalkBack real/APIs antigas/entrega de 24 h/suíte instrumentada completa não validados;
memória do assistente é fase 9, destinos Gastos/Planos são fases 6–7. APK pessoal não regenerado.
Status, diferenças e ressalvas para regularização: `planning-v2.md` e `docs/v2-qa/fase-3/README.md`.

**FinAI v2: fase 2 implementada e validada no emulador, com ressalvas (08/11/2026).** O login do usuário resolveu o bloqueio
do protótipo. Canvas e quadros Hoje/Livre/Agenda/Lançar/Regras acessíveis; cenário debug corrigido com
academia R$ 110, internet R$ 120 e Picpay R$ 410 em 18/11 (5/12). Comparações das fases 0–1 e diferenças
registradas em `docs/v2-qa/fase-0/` e `fase-1/`; fase 2 em `docs/v2-qa/fase-2/`.
Hoje usa cartão único de livre/falta + saldo, 7 dias com `MoneyRow` e toque paga/reabre, coach por novidade
(> 1,6× média de três meses; dispensa estável em DataStore) e duas metas. `FreeExplainedScreen` substitui
a folha de texto por gráfico, conta expansível, margem persistida e conferência do banco (lógica existente).
Room v16, sem migração. 448 testes JVM, 4 instrumentados e smoke do app completo em 390 dp e
320 dp/fonte 150%, nos dois temas, passaram. `assemblePessoal` verde; APK em
`app/build/outputs/apk/pessoal/app-pessoal.apk`. M1 no celular e TalkBack real pendentes.
Com fonte ampliada, navegação antiga trunca rótulos e a linha paga comprime título/subtítulo.
Detalhes, evidências e ressalvas para regularização em `planning-v2.md`.

**FinAI v2: fases 0 e 1 implementadas (08/11/2026, branch `claude/awesome-hawking-pdynac`).** Estado,
ressalvas e o que mudou de regra: seção "Status de implementação" do `planning-v2.md`. Em resumo: categorias
únicas (`Categorias.all`, 10), `MoneyRow`, cenário de demonstração debug (`DemoScenarioV2` + broadcast) e o
**motor de saldo contínuo** `domain/balance/` (`AccountBalance`, `NextIncomeFinder`, `FreeToSpend`; margem
R$ 300 em `FinaiPreferences.safetyMarginCents`) que alimenta `FinancialPlan`, Início, "Entenda este valor", IA
e `AgendaBalance`. O saldo **não zera mais no salário** (revoga a decisão de 10/10). O protótipo estava
inacessível naquela implementação; login e comparação foram regularizados na fase 2. Marco M1: testar
o conjunto das fases 0–2 no celular com o APK pessoal já gerado.

**FinAI v2 planejado (08/11/2026): ver `planning-v2.md`.** Auditoria + protótipo navegável em
https://claude.ai/artifact/Tzb24N1BzGMR8buHwVAtL9 (página "Protótipo v2" = referência visual de cada fase;
página "Auditoria" = fraquezas A/B/C e IA P1–P11). 12 fases (0–11), marcos de teste no celular M1–M4.
Fases 0–11 implementadas (5–11 sem build Gradle nem validação visual). Regras fixas: o formulário do "+" continua inteiro (jeitos novos entram
ao lado), Agenda sem caixinha (selo "Pago"), saldo não zera no salário, avisos dispensados não voltam.

**Saldo projetado contínuo + conciliação (08/11/2026, `main`, sem commit; telas 3a/3b do mesmo protótipo):**
- **Ajuste de saldo** = `TransacaoEntity` com `tipo = "Ajuste"` (`ADJUSTMENT_TYPE`, não é `TransactionType`, não
  aparece no "+"), valor **com sinal**, origem `conciliacao`. Fora de gasto/receita/limites/coach/balanço do
  mês (todos filtram o tipo pelo nome); `freeCashSign` = +1, então entra no saldo, no ciclo e nas
  projeções. Aparece na Agenda (mensal e "A seguir") com selo "Ajuste de saldo" e se exclui como qualquer
  lançamento; a folha dele não edita. Sem migração Room.
- **Saldo contado desde o ajuste mais antigo** (`AgendaBalance.startMonthFor`): sem ajuste parte do mês de
  hoje; com ajuste, do mês do mais antigo (o ajuste foi calculado contra o saldo contado desde ali, então a
  contagem não pode recomeçar depois dele). Meses anteriores ao de hoje só contam o efetivado. Excluir o
  ajuste volta ao saldo de antes. `AgendaBalance` agora traz `monthEnds` (4 meses), `lowest` e usa
  horizonte de 4 meses.
- **Estado da conciliação** em DataStore (`FinaiPreferences.reconciliation`: data, saldo, ajuste), limpo por
  "Apagar todos os dados"; **não vai no backup** (os ajustes vão, como lançamentos). Aviso da Início
  (`Reconciliation.notice`): âmbar se nunca ou > 30 dias; verde no dia. Conciliar com diferença zero só
  grava a data (sem ajuste).
- **UI:** `ui/screens/home/ProjectedBalanceCard.kt` (card "Saldo em conta hoje", barras, aviso) entra **abaixo**
  do card "Livre até o salário", que continua (decisão da Fase 7); `ui/components/ReconcileSheet.kt`.
  **Limitação:** com várias contas a folha deixa escolher a conta que vai no ajuste, mas o "saldo
  registrado" é o saldo geral do app, não por conta (contas a pagar e parcelas não têm conta).
- **Validação:** 413 testes JVM verdes (`ReconciliationTest`). No emulador: card, barras, aviso âmbar,
  folha e máscara conferidos; **depois de reinstalar, o app deu "FinAI isn't responding" ao digitar o
  saldo (cursor preso no fim com `TextFieldValue`) e não foi diagnosticado** (pode ser o emulador lento).
  Conferir no celular: digitar o saldo, lançar o ajuste, ver o aviso verde, o ajuste na Agenda e excluí-lo.

**Renda por competência + Agenda "A seguir" (08/11/2026, `main`, sem commit):** protótipo
"FinAI Melhorias - Renda Agenda Saldo" (telas 1a, 1b, 2a; 3a/3b conciliação ficaram de fora).
- **Salário em duas partes** (`domain/IncomeSplit.kt`, Kotlin puro): `IncomeSplit` (adiantamento em %
  ou valor fixo; o saldo é sempre o que sobra, então a soma é o salário em centavos), `IncomePlanner`
  (`generate`/`regenerate`/`current`/`familyOf`), `IncomeCompetence` (receita por competência).
  **Room 15→16** (`MIGRATION_15_16`, só `ADD COLUMN`; `Migration15To16Test` escrito, não executado):
  `transacoes.competenciaDeslocamento` (0; −1 no saldo, que cai no mês seguinte ao trabalhado),
  `rendaGrupo`, `rendaParte`, `rendaDivisao`. Salário existente continua "Integral" (padrões). São duas
  séries recorrentes (adiantamento dia 20, saldo dia 5), só o adiantamento é `rendaPrincipal` (o ciclo
  começa nele; o saldo é entrada dentro do ciclo). Regenerar só troca o que não foi efetivado: a divisão
  nova vale da primeira competência sem recebimento efetivado, e o saldo pendente da competência em
  curso vira "salário − adiantamento já pago". Caixa/Agenda seguem a data de recebimento;
  `MonthCashFlow.fechamentoCents` agrupa por competência e alimenta o "Balanço do mês" da Início,
  `SavingsCapacityCalculator` e `SavingsProjection` (`FinancialPlan` continua pelo caixa).
- **Telas:** `ui/screens/income/IncomeScreen.kt` ("Minha renda", aberta por Configurações → Minha renda
  e pelo link do formulário); `SplitIncomeCard` em `TransactionEntryScreen` (Receita Salário/Recorrente).
- **Agenda "A seguir"** (a aba "Sequencial" virou essa; abre nela por padrão): `domain/AgendaBalance.kt`
  (usa `CashFlowTimeline.monthMovements`, as mesmas regras do mês). **Decisão do usuário:** o saldo
  parte de zero no dia 1º do mês de hoje e acumula (sem saldo de banco, é o "saldo do app"); o ciclo do
  salário e o "Livre até o salário" não mudaram. A UI de ciclos da sequencial (cabeçalho de ciclo,
  "ver ciclo anterior") saiu; `CashFlowTimeline.build` continua alimentando a IA.
- **Validação:** 403 testes JVM verdes (`IncomeSplitTest`, 13 novos). Conferido no emulador Pixel 6
  API 34 (tema claro): assistente, Agenda, Minha renda e salvar em duas partes. Não conferidos: tema
  escuro, o toggle do formulário, a expansão do bloco "Movimentações anteriores", Playwright (o
  protótipo é HTML; a comparação foi visual).

**Lançamento por notificações (18/10/2026, `main`, sem commit):** o FinAI lê notificações dos apps
escolhidos, sugere o lançamento e só grava com confirmação. Guia de uso, formatos cobertos, roteiro
adb e limitações: `LANCAMENTO-POR-NOTIFICACAO.md`; decisões em planning.md §11; privacidade em
PRIVACY.md.
- **Domínio (Kotlin puro, `domain/capture/`):** `NotificationParser` (regras locais; crédito,
  débito, sem forma, parcelada com nº explícito, Pix enviado/recebido; estorno/fatura/TED só para
  revisão; recusada/propaganda/limite/sem valor ignorados; limite/saldo nunca viram valor; vários
  valores = ambíguo), `CaptureDedupe` (mesma notificação: chave do Android + assinatura do
  conteúdo; atualização não reabre resolvida), `SuggestionRules`/`SuggestionDraft` (o que falta;
  crédito usa `EntryOptions.resolveCardDue`), `SuggestionMatcher` (mesma compra já lançada: só
  avisa), `CaptureSamples` (os 13 exemplos da área de testes = os dos testes).
- **Room 14→15** (`MIGRATION_14_15`, SQL copiado do `15.json` gerado; `Migration14To15Test`):
  `sugestoes_lancamento` e `testes_notificacao`. Origem do lançamento confirmado =
  `NOTIFICATION_ORIGIN` ("notificacao"); a Agenda mostra o selo "Notificação".
- **Android (`data/capture/`):** `FinanceNotificationListener` (descarta pelo pacote antes de ler;
  do FinAI só o canal `finai_testes` com marcador), `CaptureProcessor` (parse → `register` →
  "Movimentação encontrada" só com o app fora da tela, `AppVisibility`), `CaptureRepository`
  (confirmação dentro de `withTransaction` com a checagem "ainda pendente": idempotente;
  `undo`, `ignore`, retenção), `CaptureNotifications` (toque abre a sugestão: `MainActivity`
  trata no `onCreate` e no `onNewIntent`, via `CaptureLinks`), `TestNotificationWorker`.
- **UI:** `ui/components/capture/SuggestionDialog.kt` (quadro central, `Dialog`), `CaptureOverlays.kt`
  ("Para confirmar", indicador, aviso de fila), `CaptureSettingsPages.kt` (Configurações →
  Lançamentos por notificações, apps, testes A/B), `TransactionEntryScreen(prefill = …)` para o
  Editar (instância própria; "Fechar" no lugar de "Lançar outro"; modo teste não grava).
  `FinanceViewModel.apagarTodosOsDados` pausa a captura; `FinanceRepository` limpa/exporta/restaura.
- **Importação:** `DuplicateDetector.check(..., card)` reconhece compra confirmada pela notificação
  (±1 dia + mesmo lugar = provável; só valor = possível), cartão diferente nunca é provável,
  parcela só bate com o mesmo número e total.
- **Achado no emulador:** `return@Column` dentro do quadro corrompia os grupos do Compose e
  derrubava o app ao salvar (corrigido com if/else). Não usar retorno antecipado em composable.
- **Validação:** Gradle Android roda nesta máquina. `assembleDebug`, `assemblePessoal`, 390 testes
  JVM verdes. Instrumentados no emulador Pixel 6 API 34: 39 verdes (novos: `CaptureRepositoryTest`,
  `CaptureListenerE2ETest`, `SuggestionLinkTest`, `Migration14To15Test`; mais migrações,
  repositórios e o formulário). `TransactionEntryFlowTest.transferRoomAndAgenda` falha **antes
  desta entrega** (espera "Salvar transferência" com o destino padrão "Reserva"). Captura real
  conferida no emulador: listener autorizado, `com.android.shell` como "banco" via adb, app em
  segundo plano → "Movimentação encontrada" → toque abre a sugestão → salvar → Agenda; app aberto
  → quadro sozinho; app fora da lista descartado; reenvio/atualização sem duplicar; Editar de
  parcelada (3 faturas) e Desfazer; testes A e B pela tela. **Não testado em aparelho físico nem
  com notificação real de banco.**

**Novo lançamento (11/10/2026): fluxo do playbook implementado; falta build Android e teste no aparelho.**
Referência: `uploads/design-gasto/finai-gasto-playbook.pdf` (14 páginas; a pasta `uploads/` é
ignorada pelo Git). Estado completo, decisões e o que falta: `handoff.md`. Primeira etapa (Codex,
commit `267ea2a`): teclado `EntryKeypad`, salvar fixo com trava, X, abas e valor responsivo.
Segunda etapa (esta sessão, sem commit):
- **`domain/EntryOptions.kt`** (Kotlin puro, `EntryOptionsTest`): `PaymentMethod` (Débito/Pix,
  Crédito, Parcelado), `IncomeKind` (Salário, Recorrente, Avulsa, Extra, exclusivos), `TransferTarget`,
  categorias por uso recente, contas e cartões recentes, parcelas em centavos (sobra nas primeiras),
  vencimento da fatura (`resolveCardDue`: só é "seguro" com fatura aberta do cartão, fechamento
  informado e a compra antes dele; senão é sugestão e a tela pede confirmação), prévia do aporte
  (`GoalMove`: % só com alvo; reserva contínua = saldo antes → depois e cobertura em dias), valor
  por extenso para o TalkBack, `EntryReceipt`/`GoalReceipt`, `AgendaHighlight`, `ContributionRecord`.
- **Room 12→13** (`MIGRATION_12_13`, `Migration12To13Test`): `transacoes.objetivoId` e
  `transacoes.contaDestino`, anuláveis. O `13.json` foi gerado à mão em 11/10 (ver "Edição na Agenda").
- **Aporte = transferência ligada ao objetivo** (`FinanceRepository.registrarAporte`, numa transação):
  `freeCashSign` é a regra única do livre (aporte −1, transferência entre contas 0) usada por
  `PayCycle`, `MonthCashFlow` (`aportesCents` sai do saldo, fora de `toPayCents`), `CashFlowTimeline`,
  `PeriodProjection`, `SafeToSpendCalculator` e a Agenda. Fora de orçamento/coach. O valor guardado
  nunca é lido como livre, então conta uma vez. A folha "Registrar aporte" de Objetivos usa a mesma
  operação (pedido de 29/09); excluir a transferência na Agenda tira o valor do objetivo.
- **`desfazer(receipt)`** reverte tudo numa transação: itens e faturas criadas pela compra, total da
  fatura reaproveitada, aporte. Fatura paga nesse meio-tempo bloqueia (e nada muda).
- **Tela** (`TransactionEntryScreen.kt` reescrita, mesma API de rascunho em `rememberSaveable`; o
  estado unificado do playbook não foi criado, ver handoff): topo X + tipo, valor 54/42 sp com linha
  de ajuda, faixa de categorias 76 × 84 dp (cresce com a fonte), seletor de pagamento, cartão de
  parcelas com slider 2–24 e linha da fatura, 4 tipos de receita, destino Reserva/Objetivo/Outra
  conta (0 = criar, 1 = já escolhida, 2+ = "Qual reserva?"), pílulas de 38 dp com painéis de 380 ms,
  "Todo mês" só no gasto no débito. Sem `Dialog`: confirmação na base (check por tipo ou cartão da
  reserva com count-up 350 + 1000 ms, halo 600 ms, anúncio só do valor final), aviso de vidro no topo
  com Desfazer (volta ao formulário preenchido), Lançar outro (mantém o tipo) e Ver na agenda (abre
  no mês com o item destacado). Histórico de aportes nos detalhes do objetivo.
- **Validação nesta sessão:** Gradle Android **não roda aqui** (dl.google.com bloqueado). 279 testes
  JVM de `domain/`+backup verdes com kotlinc avulso; 8 cenários do repositório contra um banco falso
  com rollback (no scratchpad, não versionado); checagem de tipos com o plugin do Compose contra o
  Compose Desktop 1.6.0 de todas as telas alteradas; a tela foi dirigida e capturada no Compose
  Desktop (412×892, 320×640 a 150%, 640×360, claro e escuro). Testes instrumentados atualizados e
  novos (`TransactionEntryFlowTest`, `CardPurchaseFlowTest`, `EntryKeypadLayoutTest`,
  `ContributionRepositoryTest`, `Migration12To13Test`) **escritos, não executados**. Rodar
  `./gradlew assembleDebug testDebugUnitTest connectedDebugAndroidTest` antes de gerar APK.
- **Bug de desenho em Objetivos e Agenda corrigido (11/10):** cartões sobrepostos, cortados e
  buracos na lista, vistos no celular. Eram as duas únicas telas com `animateItemPlacement`
  (cada item vira uma camada e se move sem regravar a tela) e, desde a barra de vidro, a tela
  era desenhada a partir da cópia que o `glassSource` grava para o blur. Agora a tela é
  desenhada direto (a cópia só alimenta o vidro) e as duas listas não usam mais
  `animateItemPlacement`. Diagnóstico pelos prints; não reproduzido em emulador nesta sessão.

**Edição na Agenda (11/10/2026, branch `ccr-b624b561-61c00g`):** tocar num lançamento ou parcela abre
uma folha inferior com informações e ações (`ui/screens/agenda/AgendaSheets.kt`); "+" ao lado de
Mensal/Sequencial abre o lançamento no mês da tela. Decisões em planning.md §11 ("Edição na Agenda").
- **Recorrente** (`domain/RecurringSeries.kt`, Kotlin puro, `AgendaEditTest`): nada é gravado por mês.
  "Somente este mês" vira uma exceção no próprio registro da série (`transacoes.excecoes`, texto
  codificado por `OccurrenceCodec`, chave = mês de referência; também guarda "excluída só neste mês").
  "Este mês e os próximos" segmenta: o registro termina no mês anterior (`recorrenteAte`), um novo
  começa no mês editado (`serieId` aponta o primeiro trecho, `diaRecorrencia` guarda o dia-base) e os
  trechos seguintes da mesma série são substituídos, levando as exceções deles. O dia-base só muda se a
  data foi mudada na edição; dia 31 em mês curto cai no último dia sem mudar a regra. A data de uma
  ocorrência fica no próprio mês (nunca duas cobranças no mesmo mês). **Toda projeção** passa por
  `occurrenceFor` (`transactionsInMonth` e `PayCycle.payDates`), então Agenda, ciclo, balanço, plano,
  simulador e IA veem as exceções. Excluir um recorrente também pergunta o alcance.
- **Parcela de dívida** (`DebtSchedule.withInstallmentDate`/`withDueDayFrom`, `dividas.ajustesVencimento`
  = "2026-05=2026-05-31"): "Editar parcela" muda só a data daquela parcela, no mesmo mês; valor, número e
  dia combinado não mudam. À parte, "Mudar o dia desta e das próximas" troca `diaVencimento` e grava as
  parcelas anteriores com a data que tinham. Parcela paga sai da projeção, então não é editável.
- **Formulário**: o mesmo `TransactionEntryScreen`, com `edit = EntryEditTarget` (instância própria em
  `FinaiApp`, o rascunho do "+" fica intacto): título "Editar gasto", sem troca de tipo, pagamento,
  tipo de receita ou "Todo mês"; o primeiro número digitado substitui o valor; recorrente pergunta o
  alcance num painel ao salvar; salvar fecha e a Agenda destaca a linha. Repositório:
  `editarLancamento`/`excluirOcorrencia` numa transação. Item de fatura recalcula o total da fatura
  (fatura paga bloqueia mudar o valor) e não troca de cartão; aporte e pagamento de parcela não editam.
- **Room 13→14** (`MIGRATION_13_14`, só `ADD COLUMN`; `Migration13To14Test`): `transacoes.recorrenteAte`,
  `diaRecorrencia`, `excecoes`, `serieId`, `dividas.ajustesVencimento`. Backup exporta/restaura os cinco.
  **`13.json` e `14.json` gerados à mão** (o banco nunca foi compilado na v13): `12.json` + colunas, com o
  `identityHash` calculado pelo algoritmo do Room (reimplementado e conferido contra 4, 11 e 12). O
  primeiro build regrava o `14.json`; se mudar, commitar.
- **Validação nesta sessão:** Gradle Android não roda aqui (dl.google.com bloqueado). 295 testes JVM
  (`domain/` + backup) verdes com kotlinc avulso; repositório real contra DAOs em memória (scratchpad);
  checagem de tipos com o plugin do Compose de Agenda, folhas, formulário, repositório, DAOs e banco;
  telas renderizadas no Compose Desktop 1.5.12 nos dois temas (edição, alcance, calendário do mês,
  folhas, Agenda). `FinanceViewModel` e `FinaiApp` revisados à mão. `AgendaEditRepositoryTest` e
  `Migration13To14Test` **escritos, não executados**. Rodar `./gradlew assembleDebug testDebugUnitTest
  connectedDebugAndroidTest` e conferir no aparelho.
- **Correção (11/10, relato com print):** parcela movida só ela para o dia do salário ("Editar
  parcela", Picpay 30/10 → 31/10) sumia da Agenda sequencial. O ciclo atual termina na véspera do
  salário e `PeriodProjection.rollDebts` dava a parcela como paga antes do ciclo seguinte, porque
  olhava `proximoVencimento` (a data da regra). Agora usa `DebtSchedule.nextDue` (com o ajuste).
  Vale também para o simulador de compra. Teste `DebtDueEditCycleTest`. Primeira vez que o Gradle
  Android rodou nesta branch: `assemblePessoal` e 338 testes JVM verdes (o SDK foi instalado em
  `/opt/android-sdk`, com dl.google.com liberado no ambiente).

**Fase 0 (Fundamentos), Fase 1 (MVP sem IA), Fase 2 (camada de IA com um
provedor), Fase 3 (multi-provedor e resiliência), Fase 4 (importação de
fatura), Fase 5 (notificações proativas e coach comportamental) e Fase 6
(endurecimento e lançamento, no que depende de código) — concluídas. Fase 7
(clareza e confiança) — implementada e mergeada no `main` em 28/09/2026, a pedido do
usuário, depois do primeiro ajuste pós-teste (letras um degrau menores; Agenda volta ao
"toca na linha, paga").**
Ver `planning.md` §9 para a lista de fases.

Fase 0: projeto Gradle (Kotlin 1.9.22, AGP 8.3.1, Compose BOM 2024.02.01,
Navigation-Compose 2.7.7, Room 2.6.1/KSP, DataStore 1.1.1), `applicationId`/namespace
`com.finai.app`, `minSdk` 26/`compileSdk`+`targetSdk` 34, fonte Roboto do sistema.

Fase 1 — o que mudou:
- **Room é a fonte de verdade.** `data/repository/FinanceRepository.kt` envolve os
  DAOs (agora com update/delete reais); `data/repository/FinanceSeeder.kt` insere um
  dataset inicial realista uma única vez (`FinaiPreferences.seeded`), do jeito que uma
  importação de fatura faria — não há mais tela vazia num install novo, mas também
  não há dado fixo/mock disfarçado de real: tudo que aparece na tela é lido do banco.
- **Cálculo determinístico em `domain/`** (planning.md §6): `SafeToSpendCalculator`,
  `SavingsCapacityCalculator`, `GoalCalculator`, `DebtCalculator` (juros + projeção de
  quitação por amortização), `BudgetCalculator`, `SubscriptionCalculator`. Sem nenhuma
  chamada de IA. Cobertos por testes de unidade em `app/src/test/java/.../domain/`
  (`./gradlew testDebugUnitTest`).
- **`state/FinanceViewModel.kt`** (novo, `AndroidViewModel`) — combina os Flows do
  Room, roda os calculators e expõe `FinanceUiState` (goals/debts/budgets/bills já no
  formato que a UI espera) mais as funções de CRUD (`addTransacao`, `saveConta`,
  `saveObjetivo`, `contribuirParaObjetivo`, `saveDivida`, `setBudgetLimit`,
  `toggleAssinatura`, deletes). **Decisão de arquitetura:** ficou um ViewModel só para
  todos os dados financeiros, não um por tela — com um banco local só e nenhuma
  paginação/lifecycle por tela ainda, dividir mais viraria wrapper fino repetido em
  cima dos mesmos Flows. `state/AppViewModel.kt` continua existindo só para estado de
  overlay (chat, sheets, cursor do mês da Agenda) — não mexe em dado persistido.
- **Entrada manual real**: diálogos em `ui/components/EntryDialogs.kt`
  (`AddTransactionDialog`, `AddGoalDialog`, `AddContaDialog`, `AddDividaDialog`,
  `ContributionDialog`, `BudgetLimitDialog`) — Material3 `AlertDialog` simples, sem o
  visual bespoke do resto do app (ver "Pendências" no PR/relatório da sessão).
  Objetivos e dívidas têm exclusão pela própria tela; lançamentos aparecem e podem ser
  excluídos na tela Limites.
- **Textos que dependem de IA viraram placeholder honesto, não dado inventado**: a
  seção "Decisões para você" (Início), a "leitura da IA" de cada objetivo, o roteiro
  de negociação e o chat deixam claro que a Fase 2 ainda não chegou, em vez de mostrar
  texto fixo do protótipo como se fosse análise real em cima dos números reais agora
  na tela. "Linha do tempo do ano" e "Próximos 7 dias", por outro lado, viraram reais
  (lidos de `ContaEntity`), porque são só filtragem de dado, não geração de linguagem.
- `data/fixtures/FinaiFixtures.kt` ficou só com o que é genuinamente Fase 2/4/5
  (chat canned, import simulado, notificações) ou config de UI sem dado pessoal
  (rótulos do menu do FAB, presets do simulador).
- Build (`./gradlew assembleDebug`) e testes (`./gradlew testDebugUnitTest`) verdes
  neste ambiente; **não rodado ainda num aparelho/emulador real** — ver pendências.

Fase 2 — o que mudou:
- **Uma única abstração de IA**: `data/ai/AiProvider.kt` (`interface AiProvider`,
  `AiRequest`, `AiResponse`, `AiText`). `data/ai/GeminiAiProvider.kt` é a única
  implementação — chama o endpoint REST `generateContent` do Gemini direto do app via
  `HttpURLConnection`/`org.json` (sem Retrofit/Ktor: um único provedor não justificava a
  dependência; reavaliar se a Fase 3 trouxer um cliente HTTP compartilhado entre
  provedores). Nenhum ViewModel importa Gemini fora do construtor deles mesmos —
  dependem do tipo `AiProvider`. Modelo padrão em `GeminiAiProvider.DEFAULT_MODEL`
  (`gemini-2.5-flash`); trocar só essa constante se o modelo for descontinuado.
- **Chave guardada com `EncryptedSharedPreferences`/Android Keystore**
  (`data/prefs/AiKeyStore.kt`, singleton via `.get(context)` como `FinaiDatabase.get`),
  nunca em texto puro (planning.md §7.4). Configurada pelo usuário no diálogo atrás do
  ícone de engrenagem na topbar (`ui/components/AiSettingsDialog.kt`) — não há chave
  nenhuma no repositório. `backup_rules.xml`/`data_extraction_rules.xml` excluem esse
  arquivo do backup/transferência (a chave do Keystore que o decifra não viaja entre
  aparelhos mesmo).
- **`state/AiViewModel.kt`** (novo) é o único lugar que fala com o `AiProvider` para os
  quatro pontos ligados a `FinanceViewModel`: leitura da IA por objetivo, veredito do
  simulador, roteiro de negociação de dívida, "Decisões para você". Cada `ensureX` é
  memoizado por uma cache key derivada dos números de entrada, pra não regastar cota a
  cada recomposição. `FinaiApp.kt` dispara os `ensureX` via `LaunchedEffect` por tela e
  passa o resultado (`AiText`: `Loading`/`Ready`/`Unavailable`) pra baixo — nenhuma tela
  fala com IA diretamente.
- **Chat continua em `AppViewModel`** (agora `AndroidViewModel`, com seu próprio
  `GeminiAiProvider`): `sendMessage`/`sendDraft` passam a receber o resumo financeiro
  mínimo (`FinanceUiState.toAiSummaryText()`) e chamam o Gemini de verdade; sem chave ou
  com erro, cai em `FinaiFixtures.offlineReply` (dica local + o motivo da
  indisponibilidade), não trava o chat.
- **Prompts centralizados em `domain/AiPromptBuilder.kt`** — recebem só números/labels já
  computados (Goal/Debt/Budget/Subscription, nunca entidade Room crua), nunca nome
  completo/CPF/conta (planning.md §4); é o único lugar que decide o que vai no prompt.
- **Sem fallback entre provedores, sem controle de cota, sem cache de resposta entre
  dias** — deliberadamente fora do escopo da Fase 2 (planning.md §9 reserva isso pra
  Fase 3); a resiliência aqui é só "sem chave/erro → texto explicativo indisponível,
  números continuam reais" (planning.md §4).
- Build e testes (`testDebugUnitTest`, inalterados — calculators de domínio continuam
  sem IA) verdes neste ambiente. Fluxo de IA **não testado em aparelho real nem com uma
  chave Gemini de verdade** nesta sessão — ver "AÇÃO MANUAL NECESSÁRIA" no relatório da
  sessão.

Fase 3 — o que mudou:
- **`AiProvider` virou interface implementada por seis classes**: `GeminiAiProvider`
  (formato bespoke do Gemini, inalterado), `OpenAiCompatibleAiProvider` (classe base
  abstrata para o formato `chat/completions` estilo OpenAI, com `Authorization: Bearer`)
  e suas quatro subclasses finas — `GroqAiProvider`, `OpenRouterAiProvider`,
  `MistralAiProvider`, `CerebrasAiProvider` — mais `AiRouter`, que também implementa
  `AiProvider` e é o único que `AiViewModel`/`AppViewModel` constroem agora. Nenhum
  ViewModel importa um provedor concreto.
- **`AiRouter`** (`data/ai/AiRouter.kt`) tenta os provedores na ordem do planning.md
  §7.3 (Gemini → Groq → OpenRouter → Mistral → Cerebras), pulando um provedor sem
  chave configurada ou já esgotado hoje, e só devolve `Unavailable` (com mensagem de
  degradação graciosa) quando todos falham. Nunca muda de modelo/tier dentro de um
  provedor ao falhar — um provedor que falha é só pulado.
- **`AiResponse.Unavailable` ganhou `kind: AiFailureKind`** (`NO_KEY`, `AUTH_ERROR`,
  `RATE_LIMITED`, `MODEL_UNAVAILABLE`, `TIMEOUT`, `NETWORK_ERROR`, `EMPTY_RESPONSE`,
  `UNKNOWN`) — cada adaptador classifica o status HTTP/exceção; o roteador só marca um
  provedor como esgotado do dia (`ProviderUsageStore`) quando `kind == RATE_LIMITED`.
- **`ProviderUsageStore`** (`data/ai/ProviderUsageStore.kt`, DataStore próprio
  `finai_ai_usage`, sem PII) guarda por provedor a contagem de chamadas do dia e a data
  em que ele foi marcado esgotado (planning.md §5 `UsoProvedorIA` / §7.3). Reativo, não
  preditivo: só esgota depois de um 429 de verdade, nunca chuta o limite diário de um
  provedor (que muda sem aviso). Testável via a interface `UsageTracker` que a classe
  implementa.
- **`AiResponseCache`** (`data/ai/AiResponseCache.kt`, `object` em memória, chave =
  hash de task+system+prompt, só resposta do dia corrente) evita regastar cota para a
  mesma pergunta/simulação repetida no mesmo dia — planning.md §7.3.
- **`AiKeyStore` guarda uma chave por provedor** (`ProviderId`: `GEMINI`, `GROQ`,
  `OPENROUTER`, `MISTRAL`, `CEREBRAS`), ainda em `EncryptedSharedPreferences`/Android
  Keystore, com migração automática de uma vez da chave antiga do Gemini (Fase 2)
  para o novo esquema por provedor. `ui/components/AiSettingsDialog.kt` virou uma
  lista de 5 campos (um por provedor), nenhum obrigatório.
- **Modelos gratuitos configurados** (cada um documentado com a URL de docs
  conferida e a data da conferência, no companion object do respectivo arquivo —
  conferir lá antes de trocar): Gemini `gemini-3.7-flash` (**correção da Fase 6:** esta
  seção afirmava que o modelo tinha sido trocado para `gemini-2.5-flash`, mas o código
  nunca mudou — e não precisava: `gemini-3.7-flash` está listado como modelo estável
  com free tier em ai.google.dev/gemini-api/docs/models e /pricing, conferido em
  12/09/2026), Groq `llama-3.1-8b-instant` (**trocado em 28/09/2026 para `openai/gpt-oss-120b`**, com `reasoning_effort: low` e `include_reasoning: false`, porque o Llama 8B saiu do plano Free do Groq), OpenRouter
  `google/gemma-4-31b-it:free` (confirmado ao vivo via `GET
  https://openrouter.ai/api/v1/models`), Mistral `mistral-small-latest`, Cerebras
  `gpt-oss-120b` (confirmado ao vivo via `GET
  https://api.cerebras.ai/public/v1/models`, que hoje só lista dois modelos). Nenhum é
  de tier pago; ver o relatório da sessão para os avisos de "nunca adicionar cartão"
  específicos de Cerebras/Groq.
- **Testes novos**: `app/src/test/java/.../data/ai/AiRouterTest.kt` — fallback ao
  receber 429 do provedor principal, provedor esgotado é pulado sem nova chamada,
  degradação graciosa quando todos falham, mensagem distinta quando nenhuma chave está
  configurada, e cache servindo a segunda chamada idêntica no mesmo dia. Usa fakes de
  `AiProvider`/`UsageTracker`, nunca rede real ou Context Android — por isso `AiRouter`
  tem um construtor secundário `(Context)` além do primário `(UsageTracker,
  List<Pair<ProviderId, AiProvider>>)`. Precisou de
  `android.testOptions.unitTests.isReturnDefaultValues = true` no `app/build.gradle.kts`
  porque `android.util.Log` (chamado pelo roteador/adaptadores) explode em teste JVM
  puro sem esse flag.
- Build (`./gradlew assembleDebug`) e testes (`./gradlew testDebugUnitTest`) verdes
  neste ambiente. **Nenhuma chave real de nenhum provedor foi testada nesta sessão**
  (nem Gemini, que já vinha pendente da Fase 2) — ver "AÇÃO MANUAL NECESSÁRIA" no
  relatório da sessão para como configurar e verificar cada uma.

Fase 4 — o que mudou:
- **Cinco camadas separadas, nenhuma delas dentro de Composable ou ViewModel**:
  seleção/IO (`data/importer/StatementImporter.kt` — o único lugar que conhece
  `Uri`/`ContentResolver`), extração de texto (`data/importer/DocumentTextExtractor.kt`:
  `PdfTextExtractor`, `ImageTextExtractor`, `SpreadsheetTextExtractor` + `OcrEngine`),
  parsing determinístico (`domain/importer/`), decisão/classificação
  (`domain/importer/ImportAnalyzer.kt`) e persistência (`state/ImportViewModel.kt` →
  `FinanceRepository`). Room continua sendo a fonte de verdade: importação só grava
  `TransacaoEntity(origem = "importado")` e, para recorrência confirmada,
  `AssinaturaEntity` — nenhum schema novo, nenhuma migração.
- **OCR on-device com ML Kit** (`com.google.mlkit:text-recognition:16.0.1`, variante
  *bundled*: o modelo latino vai no APK, então funciona offline e sem Play Services
  baixar nada). `OcrEngine.toReadingOrderLines` reagrupa os blocos do ML Kit por
  proximidade vertical e ordena por x — sem isso, uma tabela de fatura vira três
  colunas soltas e nenhum lançamento é reconhecido.
- **PDF via `PdfRenderer` + OCR, não via biblioteca de PDF.** O Android não expõe
  leitura da camada de texto de um PDF; rasterizar a 3x e passar no OCR cobre PDF
  digital e escaneado com o mesmo caminho e sem somar vários MB ao APK. Custo: é mais
  lento e depende do render (teto de 20 páginas por importação). PDF com senha falha
  com mensagem explicando que é preciso remover a senha.
- **Planilha sem dependência externa**: `CsvReader` (detecta `;`/`,`/tab, trata aspas,
  cai para ISO-8859-1 quando não é UTF-8 válido) e `XlsxReader` (o .xlsx é um ZIP de
  XML — `java.util.zip` + varredura de tags, com `sharedStrings` e data em número de
  série do Excel). **.xls binário antigo não é suportado** de propósito: exigiria
  Apache POI (>10 MB) para um formato que o Excel já exporta como .xlsx/.csv.
- **Parsing determinístico** (`BrazilianStatementFormats`, `StatementTextParser`,
  `SpreadsheetStatementParser`): datas (`12/03`, `12/03/26`, `2026-03-12`, `12 MAR`,
  `15 de janeiro`, número de série do Excel), moeda brasileira (`R$ 1.234,56`,
  `89,90-`, `(35,90)`, `123,00 CR`, `1234.56` de planilha exportada), parcelas
  (`03/10`, `PARC 3/10`, `PARCELA 2 DE 6`), descrição quebrada em várias linhas
  (linha com data inicia o bloco, linhas sem data são continuação), estorno como valor
  negativo, compra internacional usando o valor em R$ e não o em USD, e descarte de
  linha de cabeçalho/total/rodapé. Planilha de banco com gasto negativo tem o sinal
  invertido no arquivo inteiro, para bater com a convenção do app (gasto positivo).
- **IA só no que a regra local não resolveu** (planning.md §6): `MerchantClassifier`
  (tabela de estabelecimentos brasileiros), `DuplicateDetector` (mesma data + mesmo
  valor + mesmo estabelecimento = `LIKELY`; valor igual com data/descrição próximas =
  `POSSIBLE`) e `RecurrenceDetector` (assinatura conhecida ou mesma cobrança em 2+
  meses = `LIKELY`) rodam primeiro. Só os `POSSIBLE`/sem categoria vão para
  `data/ai/ImportAiAssistant.kt`, que usa o **mesmo `AiRouter` da Fase 3** (nada de
  integração paralela), em **no máximo 3 chamadas por importação** (uma por tipo de
  pergunta, em lote de até 25 itens) em vez de uma por lançamento.
- **O arquivo nunca sai do aparelho.** O que vai no prompt é `"3. mercado sao joao —
  R$ 189,90 em 12/03"`: estabelecimento normalizado por
  `MerchantClassifier.normalizeMerchant` (tira prefixo de adquirente, sufixo de razão
  social e **qualquer sequência de 4+ dígitos**, que é o que carregaria final de cartão
  ou código de loja), valor e dia/mês. Nem nome de arquivo, nem linha original, nem
  imagem. Há teste que falha se isso regredir (`ImportAnalyzerTest`).
- **Sem IA o fluxo continua inteiro**: item ambíguo fica com "Outros" + selo "a
  revisar" (honesto, não chutado), duplicata/recorrência mantêm o veredito local, e a
  tela mostra o motivo da IA estar indisponível. Exceção na camada de IA é capturada —
  importação nunca cai por causa dela.
- **Tela de revisão real** (`ui/screens/importer/ImportScreen.kt`, reescrita): seletor
  PDF/Planilha/Foto via SAF (`ActivityResultContracts.OpenDocument`, sem permissão
  nova no manifesto), etapas visíveis do processamento, lista revisável com checkbox
  por item, troca de categoria por menu, selos de duplicata/assinatura/parcela/estorno
  e barra de confirmação com total. Duplicata provável entra **desmarcada**. O estágio
  simulado da Fase 0 (`FinaiFixtures.importSteps/importTitle/...`, `importStage` no
  `AppViewModel`) foi removido.
- **Testes**: 31 testes de unidade novos em `app/src/test/java/.../domain/importer/`
  (formatos, parser de texto, parser de planilha incluindo .xlsx montado em memória,
  classificação, duplicata, recorrência e o pipeline completo com fake de `AiProvider`
  — com IA, sem IA, offline e com exceção). Mais **11 testes instrumentados** em
  `app/src/androidTest/.../data/importer/`, que rodam OCR de verdade no emulador
  (`./gradlew connectedDebugAndroidTest`) sobre as faturas de exemplo em `samples/`.
- **`samples/`** tem a mesma fatura em .csv, .xlsx, .pdf e .png (ver `samples/README.md`)
  — serve tanto para testar à mão no aparelho quanto como asset do teste instrumentado
  (`app/build.gradle.kts` aponta os assets de `androidTest` para essa pasta).
- Build (`assembleDebug`), `testDebugUnitTest` (66 testes) e `connectedDebugAndroidTest`
  (11 testes, Pixel 6 API 34) verdes. Fluxo conferido à mão no emulador: escolher
  arquivo → revisar → salvar → reimportar o mesmo arquivo e ver as 6 duplicatas
  sinalizadas. **Não testado com uma chave de IA real** (nenhum provedor foi
  configurado nesta sessão) nem com uma fatura real de banco.

Revisão pré-Fase 5 (auditoria de mock/fixture vs. critérios de aceite das Fases 1–4):
- **Status de conta virou cálculo, não campo gravado** (`domain/BillStatusCalculator.kt`,
  novo). `"atrasado"`/`"vence_hoje"` estavam declarados no schema mas nenhum código os
  escrevia: a Agenda mostrava "Pendente" numa conta vencida há meses. Agora
  `toUiBill`/`toUiWeekBill` derivam o status do vencimento vs. hoje (planning.md §6 lista
  status de conta como cálculo local determinístico); `ContaEntity.status` guarda só o que
  a data não revela (`"pago"`/`"pendente"`). `BillStatus` ganhou `Expected` ("Previsto")
  para conta a receber.
- **Avisos do sino saíram da fixture** (`domain/AlertCalculator.kt`, novo). O badge da
  topbar era a constante `FinaiFixtures.notifCount = 1` e o dropdown mostrava um item fixo
  "chega na Fase 5". Agora a lista é calculada do Room — conta atrasada, conta vencendo em
  até 3 dias, categoria estourada ou projetada acima do limite, assinatura parada, entrada
  prevista em até 7 dias (exatamente os casos de planning.md §3.9), ordenada por
  severidade, e o badge é `alerts.size`. Nenhuma IA envolvida: o que a **Fase 5** ainda
  acrescenta é a *entrega* proativa fora do app (`WorkManager`) e o texto redigido por IA,
  não a existência da lista.
- **Histórico do chat passou a ser persistido** (`data/repository/ChatRepository.kt`,
  novo). A tabela `mensagens_chat` e o `MensagemChatDao` existiam desde a Fase 0 e nada os
  usava: a conversa vivia em memória e todo restart voltava para uma mensagem de boas-vindas
  fixa (`FinaiFixtures.initialMessages`), que parecia resposta de IA e não era. Agora
  `AppViewModel` coleta `ChatRepository.mensagens` (Room é a fonte de verdade, planning.md
  §5) e grava pergunta e resposta; a tela vazia mostra um cartão de apresentação, não uma
  mensagem falsa. Corrigida também a linha "lê seus últimos 90 dias" do cabeçalho do chat —
  a IA recebe o resumo agregado de `FinanceUiState.toAiSummaryText()`, não o extrato
  (planning.md §4).
- **`FinaiFixtures` não tem mais nenhum dado financeiro** — sobrou só config de UI sem dado
  pessoal (presets do simulador, sugestões de pergunta, rótulos do FAB) e `offlineReply`.
  `NotificationItem`/`NegotiationStep` (models órfãos) foram removidos.
- Revisado e **sem mock**: Início, Agenda, Objetivos, Dívidas, Limites e Importar já liam
  tudo de Room/`domain/`; os textos de IA são `AiText.Loading/Ready/Unavailable` com
  fallback determinístico honesto (veredito do simulador, roteiro de negociação genérico),
  não texto de protótipo disfarçado.
- Pendências conhecidas, **deliberadamente não mexidas** nesta revisão: (a)
  `FinanceSeeder` continua inserindo um dataset inicial realista no primeiro run — é dado
  real e editável no Room, não fixture de tela, e a decisão está documentada na Fase 1;
  (b) Agenda não tem a "dica contextual da IA sobre ordem de pagamento" de planning.md
  §3.2 (não está na lista de pontos de IA da Fase 2); (c) o simulador não mostra o efeito
  na cobertura da reserva de emergência (planning.md §3.7); (d) não há ação de "marcar
  conta como paga" na UI — o único jeito de uma conta virar `"pago"` hoje é pelo seeder.
- Build (`assembleDebug`) e testes verdes: **76 testes de unidade** (66 anteriores + 10
  novos em `BillStatusCalculatorTest` e `AlertCalculatorTest`). Instrumentados não
  reexecutados nesta sessão.

Fase 5 — o que mudou:
- **`FinanceCheckWorker`** (`data/work/`, `CoroutineWorker`) é a rotina periódica
  (planning.md §5/§9) — `PeriodicWorkRequestBuilder(24h, flex 4h)`, `KEEP` policy,
  sem restrição de rede (a detecção é local e deve funcionar offline). Agendado uma vez
  em `FinaiApplication.onCreate()` (novo `android:name` no manifesto); sobrevive a app
  fechado e a reboot porque o próprio WorkManager persiste o agendamento — nenhum
  `BroadcastReceiver` de boot foi necessário.
- **Quatro camadas separadas, nenhuma dentro do Worker ou de um Composable** (exigência
  explícita desta fase): **detecção** — `domain/AlertCalculator.kt` (estendido: agora
  recebe `List<GoalPlan>` e também sinaliza objetivos que precisam de atenção e "entrada
  extra confirmada", planning.md §3.9) e `domain/BehaviorCoach.kt` (novo, o "coach de
  comportamento" real); **conteúdo** — `data/notifications/NotificationContentBuilder.kt`
  (só decide o *texto*, nunca se o evento existe); **entrega** —
  `data/notifications/FinaiNotifier.kt` (único lugar que fala com
  `NotificationManagerCompat`); **deduplicação** —
  `data/notifications/NotificationDedupeStore.kt`, sobre uma tabela Room nova
  (`NotificacaoEnviadaEntity`/`notificacoes_enviadas`, `FinaiDatabase` versão 2→3).
- **Dedup por dia, não por evento único**: cada `FinanceAlert.id`/`BehaviorPattern.id` só
  notifica uma vez por data local (`ultimoEnvio`); o mesmo id continua "existindo" (e
  volta a notificar no dia seguinte) enquanto o problema não for resolvido — uma conta
  atrasada lembra todo dia, um orçamento estourado também, exatamente o critério de
  aceite da Fase 5 ("no máximo as notificações relevantes daquele dia, não uma por
  hora", planning.md §10). Quando o id some da lista que `AlertCalculator`/`BehaviorCoach`
  devolvem (conta paga, orçamento normalizado), `pruneExcept` limpa o registro.
- **IA só entra quando já existe evento, nunca mais de 2 chamadas por execução**: uma
  para o lote de `FinanceAlert`s "novos hoje" (resumidos numa única notificação se houver
  mais de um) e uma para o padrão do coach — nunca uma chamada por alerta. Usa o mesmo
  `AiRouter` da Fase 3 (`AiTask.PROACTIVE_ALERT`/`BEHAVIOR_COACH` novos em
  `AiProvider.kt`, prompts em `AiPromptBuilder.kt`); sem eventos, o Worker não instancia
  o router — zero chamadas de IA num dia sem nada relevante. Sem IA disponível, a
  notificação sai igual com o texto determinístico do próprio alerta/padrão (nunca "IA
  indisponível" como corpo da notificação).
- **`domain/BehaviorCoach.kt`** é o "coach de comportamento" de planning.md §3.1,
  substituindo o placeholder da Fase 1 ("maior categoria de gasto... chega na Fase 5").
  Como `TransacaoEntity.data` só guarda o dia (sem hora), os padrões são por dia da
  semana e repetição, não por horário como o protótipo sugeria: crescimento de categoria
  mês a mês (≥30%), estabelecimento repetido ≥4x no mês (hábito, exclui assinatura já
  conhecida), gasto concentrado no fim de semana (≥60%) ou em dias úteis (≥85%). Cálculo
  100% determinístico; a IA (`ensureCoachInsight` em `AiViewModel`) só redige
  `pattern.detail` em linguagem mais natural, com o texto determinístico como fallback
  imediato — mesma convenção do simulador. O cartão "Coach" da Início
  (`HomeScreen.CoachCard`) some quando não há padrão relevante, em vez de mostrar texto
  fixo.
- **Permissão de notificação (Android 13+)**: `POST_NOTIFICATIONS` no manifesto, pedida
  em runtime por `MainActivity` via `ActivityResultContracts.RequestPermission()` — negada
  ou não, o app continua funcionando por completo (`FinaiNotifier.hasNotificationPermission()`
  faz o Worker pular só o `notify()`, nunca falhar). Diagnóstico e um botão "Testar agora"
  (dispara `FinanceCheckWorker.runOnce`, um `OneTimeWorkRequest` avulso que não mexe no
  agendamento periódico) foram colocados na tela de configuração de IA
  (`AiSettingsDialog.kt`), por ser o lugar existente mais próximo de "diagnóstico do app".
- **Fechada uma lacuna que a Fase 5 dependia para ser testável**: não havia nenhuma ação
  de UI para uma conta sair de `"pendente"` (só o seeder gravava `"pago"`). Agenda ganhou
  toque para alternar paga/pendente em `BillRow`
  (`FinanceViewModel.marcarContaPaga`) — sem isso não dava para simular "conta atrasada
  resolvida" nem "entrada extra confirmada" de verdade.
- **Testes novos** (20): `BehaviorCoachTest` (crescimento, hábito frequente, concentração
  fim de semana/dia útil, prioridade entre padrões), `AlertCalculatorTest` estendido
  (objetivo Reassess/Priority, entrada confirmada vs. prevista, salário recorrente não
  conta como "extra"), `NotificationContentBuilderTest` (fallback determinístico sem IA,
  uma chamada só para vários alertas, nunca chamada sem evento) e
  `NotificationDedupeStoreTest` (dedup por dia, prune) — todos com fakes, sem Room/Context
  real, mesmo padrão de `AiRouterTest`/`ImportAnalyzerTest`.
- Build (`assembleDebug`) e testes (`testDebugUnitTest`, **96 testes**) verdes neste
  ambiente. **Não executado em aparelho/emulador real nesta sessão** (sem `adb`/emulador
  disponível) — ver "AÇÃO MANUAL NECESSÁRIA" no relatório da sessão para o roteiro de
  teste manual do Worker, da permissão de notificação e do dedup ao vivo.

Correções pós-Fase 5 (bug fix nos fluxos de lançamento manual e importação):
- **Causa raiz identificada: a Agenda nunca leu `TransacaoEntity`.** `agendaDataFor`
  (`FinaiApp.kt`) só filtrava `ContaEntity` (contas/vencimentos); um gasto manual ou um
  item importado grava só `TransacaoEntity` (arquitetura correta desde a Fase 1/4 —
  planning.md §8, `Transacao` ≠ `Conta`), então nunca aparecia na Agenda. Isso não era
  visível ao ler `FinanceViewModel`/`FinanceRepository` isoladamente — a persistência em
  si sempre funcionou (confirmado ao vivo em emulador: o dado sobrevivia a
  fechar/reabrir o app e já entrava nos cálculos de orçamento/saldo seguro); só a tela
  Agenda ficava cega para esse dado. O sintoma "nada acontece" ao lançar um gasto era
  essa lacuna de exibição, não perda de dado. Confirmado que o próprio app já direcionava
  o usuário para lá: o botão "Ver na Agenda" da tela de importação, e o texto "já
  entraram nos seus números" do card de sucesso, ambos pressupunham que a Agenda
  mostraria o que acabou de ser importado — o que planning.md §3.6 também prevê
  ("lançamentos prontos para revisar antes de entrar na Agenda").
- **Correção:** `FinanceUiState` ganhou `rawTransacoes` (lista completa, sem filtro de
  mês — `rawTransacoesDoMes` já existia mas só cobria o mês corrente do relógio, não o
  mês que a Agenda estiver navegando). `agendaDataFor` passou a filtrar também as
  transações pelo mês/ano selecionado e `AgendaScreen` ganhou uma seção "Lançamentos
  deste mês" que lista cada uma (categoria, dia, selo "importado" quando aplicável) com
  exclusão, espelhando a ação que já existia na tela Limites. Contas (`a_pagar`/
  `a_receber`) continuam sendo o único componente dos totais "Contas a pagar"/
  "Recebimentos" do topo — uma transação já é dinheiro gasto, não um compromisso futuro,
  então somá-la ali distorceria o significado do total.
- **Validado ao vivo num emulador** (Pixel/API 34, já rodava com `adb` disponível nesta
  sessão — diferente das anteriores): lançar um gasto manual aparece imediatamente na
  Agenda sem reiniciar o app; `force-stop` + reabrir o app confirma que o dado persiste
  no Room; importar `samples/fatura-exemplo.csv` e confirmar mostra os 6 lançamentos na
  Agenda do mês de cada data (março de 2026 nesse arquivo de exemplo), com o selo
  "importado".
- **Corrigido também `gradlew.bat`**, que estava com `set CLASSPATH=` vazio em vez de
  `set CLASSPATH=%APP_HOME%\gradle\wrapper\gradle-wrapper.jar` — o wrapper não rodava
  por linha de comando neste ambiente (`Error: -classpath requires class path
  specification`) com o JDK 20 instalado aqui, o que teria impedido compilar/testar via
  `./gradlew` nesta sessão.
- Build (`assembleDebug`) e testes (`testDebugUnitTest`, **96 testes**, sem alteração de
  quantidade) verdes.

Refatoração do lançamento manual (12/09/2026):
- Referências lidas integralmente: os 13 slides de `project/ref/Finai Mobile App Design.pdf`,
  `lancamento.png` e `categoria.png`. O antigo `AddTransactionDialog` foi substituído
  por `ui/components/TransactionEntryScreen.kt`, camada Compose dedicada em tela cheia.
  Header e teclado próprio de 240 dp são fixos; só o formulário rola. Em paisagem,
  teclado e formulário ficam lado a lado. Rascunho usa `rememberSaveable` e é
  preservado ao voltar, inclusive após recriação da Activity.
- Inter 400–800 está empacotada em `res/font`, usada somente no novo fluxo;
  licença OFL em `assets/licenses/Inter-OFL.txt`. Ícones vetoriais próprios usam
  grid 24, traço 1,8 e tamanho 21 dp. Categorias têm a grade fixa de nove opções,
  seleção verde, fechamento em um toque e cancelamento pelo fundo.
- `domain/TransactionEntry.kt` concentra tipos, categorias e entrada em centavos
  (string, máximo 9 dígitos, 4 → 3 → 00 = 4300; apagar = 430).
  Salvar exige apenas valor positivo e categoria; descrição vazia usa a categoria
  como nome na Agenda. Conta padrão vem das origens já usadas, com Carteira como
  fallback local; o seletor permite informar outra conta sem inventar bancos.
- **Migração Room 3→4 não destrutiva:** acrescenta `TransacaoEntity.tipo`,
  com `Gasto` como padrão para registros existentes. Receita soma ao saldo,
  transferência é neutra e nenhuma das duas entra no orçamento/coach como gasto.
  Não há cadastro de saldos bancários ou conta de destino no modelo/referência:
  transferência registra tipo, valor, categoria e origem, sem inventar débito/crédito
  em contas bancárias inexistentes. Repositório e ViewModels existentes são mantidos.
- Recorrência projeta uma ocorrência por mês a partir da data inicial, ajustando
  dia 29–31 para o último dia quando necessário, sem criar cópias no banco.
  A Agenda e os números do mês usam essas ocorrências; excluir uma recorrência
  exclui o registro da série. Sucesso aparece somente após Room concluir;
  falha mantém o formulário e permite tentar novamente. “Ver lançamento” limpa
  o rascunho e abre a Agenda no mês/ano da data salva.
- Validação: `assembleDebug`, 100 testes JVM, 5 testes instrumentados dedicados
  (`TransactionEntryFlowTest`: três tipos/Room reaberto/Agenda, rascunho e migração).
  Fluxos exercitados no emulador API 34 em 412×892, 320×640 e 640×360 dp.
  Nenhuma chave de IA ou rede é necessária no fluxo. Não testado em aparelho físico.
- Diferenças da plataforma: sombras são nativas; o teclado usa gradiente claro
  sobre fundo fixo. O desfoque Compose do formulário atrás do sheet funciona em
  Android 12+, com scrim sem blur nas APIs 26–30. Calendário é Material 3.
  Menu de ações e rodapé global ficaram fora desta refatoração do lançamento.

Fase 6 — o que mudou (endurecimento e lançamento):
- **Build de release de verdade** (`app/build.gradle.kts`): `isMinifyEnabled`/
  `isShrinkResources` ligados, `buildConfig = true` (é o que apaga log em release),
  `versionName` 1.0.0, idiomas limitados a pt/pt-rBR/en, `lint { abortOnError = true }`
  para release, e assinatura lida de `keystore.properties` (gitignored, modelo em
  `keystore.properties.example`). **Sem esse arquivo o `assembleRelease` continua
  passando e gera APK não assinado** — de propósito, para o R8 poder ser validado por
  quem não tem o keystore. `app/proguard-rules.pro` foi escrito do zero, com o motivo
  de cada regra; a mais importante é o keep de `ListenableWorker`: o WorkManager
  instancia `FinanceCheckWorker` por reflexão a partir do nome gravado no banco dele, e
  sem a regra a rotina da Fase 5 pararia de rodar depois de um update **sem crash e sem
  log** — o pior tipo de falha. Conferido no `mapping.txt` que a classe sobrevive com o
  nome original enquanto `domain/`/`ui/` são ofuscados normalmente.
- **Chave do Gemini saiu da query string** (`GeminiAiProvider`): agora vai no header
  `x-goog-api-key`. Motivo concreto: `HttpURLConnection` repete a URL chamada na
  mensagem de várias exceções de IO, então `?key=AIza...` acabava no logcat e em
  qualquer bug report do aparelho.
- **`util/FinaiLog.kt` (novo) é o único lugar do app que chama `android.util.Log`.**
  `d`/`i` somem em release (guardados por `BuildConfig.DEBUG`, que o R8 resolve como
  constante); `w`/`e` ficam, mas sem stack trace e sem mensagem de exceção — só a classe
  — porque stack trace de rede carrega URL e mensagem de IO carrega caminho de arquivo.
  Corpo de resposta de provedor só é logado em debug, e passa por `redactKeys`.
  Verificado ao vivo no release: o log virou `W/GeminiAiProvider: Gemini respondeu HTTP
  400`, sem corpo, onde antes ia a resposta inteira.
- **Room deixou de apagar os dados do usuário num update.** `fallbackToDestructiveMigration()`
  saiu; entraram `MIGRATION_1_2` (`dividas.valorOriginalCentavos`) e `MIGRATION_2_3`
  (tabela `notificacoes_enviadas`), que nunca tinham sido escritas — só `MIGRATION_3_4`
  existia, e o fallback mascarava o buraco. `exportSchema = true` + `app/schemas/`
  versionado. Sobrou `fallbackToDestructiveMigrationOnDowngrade()`, que só dispara se o
  usuário instalar um APK mais antigo por cima. Coberto por
  `androidTest/.../FinaiDatabaseMigrationTest.kt`, que cria um banco v1 com dados e abre
  pelo Room de verdade (roda 1→2→3→4 e valida o schema). Não usa `MigrationTestHelper`
  porque ele exige o JSON das versões antigas, que não existe — `exportSchema` só foi
  ligado agora.
- **Nenhuma escrita de banco pode mais derrubar o app.** `FinanceViewModel` ganhou
  `launchSafely` (toda escrita passa por ele) mais `persistenceError`, e o `combine`
  que monta o estado ganhou `.catch`; `ImportViewModel` protege importar e confirmar;
  `AppViewModel` protege o chat com `finally` (sem isso, uma falha deixava o indicador
  de "pensando" girando para sempre); `ProviderUsageStore` trata `IOException` do
  DataStore; `AiRouter.generate` passou a nunca lançar. Antes, tudo isso eram
  `viewModelScope.launch { }` sem `try` — exceção de SQLite era crash.
- **Permissões revisadas.** As do app continuam duas (`INTERNET`, `POST_NOTIFICATIONS`).
  Descoberto e documentado que o manifest merger acrescenta mais quatro vindas do
  WorkManager (`ACCESS_NETWORK_STATE`, `WAKE_LOCK`, `RECEIVE_BOOT_COMPLETED`,
  `FOREGROUND_SERVICE`); as três primeiras são requisito real da rotina proativa
  (removê-las a derruba com SecurityException) e `FOREGROUND_SERVICE` ficou com o
  trade-off registrado em RELEASE.md — o app nunca cria trabalho expedido/foreground.
- **`network_security_config.xml` (novo)** com `cleartextTrafficPermitted="false"`.
  Sem certificate pinning de propósito: um pin desatualizado derrubaria a camada de IA
  inteira sem o usuário poder fazer nada, num app que não guarda segredo de servidor.
- **`android:allowBackup="false"`** — decisão de privacidade, registrada em planning.md
  §11 aguardando confirmação. Com backup ligado, o `finai.db` inteiro ia para a conta
  Google. Custo assumido e explícito: trocar de aparelho perde os dados, porque não há
  export manual. `backup_rules.xml`/`data_extraction_rules.xml` foram completados
  (banco + DataStore, além das chaves) para que religar seja um atributo só.
- **Dois defeitos de UI achados testando o release e corrigidos**: (a) `ChatOverlay` não
  tratava insets — o cabeçalho ficava sob a barra de status e **o botão de fechar não
  respondia ao toque**, porque caía embaixo do relógio do sistema; ganhou
  `statusBarsPadding`/`imePadding`/`navigationBarsPadding`. (b) `AiRouter` citava o
  motivo do *último* provedor da fila na mensagem de degradação, que é sempre o que o
  usuário não configurou — dizia "Nenhuma chave do Cerebras configurada" quando o
  problema real era a chave do Gemini estar inválida. Agora escolhe o motivo mais
  acionável (`reasonRank`), com dois testes novos.
- **Documentos de lançamento (novos)**: `PRIVACY.md` (auditoria do que sai e do que fica,
  cada afirmação apontando para o arquivo que a implementa), `RELEASE.md` (runbook de
  build/assinatura/publicação, com tudo que depende do usuário marcado **[VOCÊ]**),
  `play-store/ficha-loja.md`, `play-store/data-safety.md`, `play-store/politica-de-privacidade.md`,
  `keystore.properties.example`.
- **Validação**: `assembleDebug`, `assembleRelease` (R8 + shrink), 102 testes JVM e os
  instrumentados verdes. O APK de release **minificado** foi instalado e navegado no
  emulador (Pixel 6 API 34): todas as telas leem o Room normalmente sob R8,
  `EncryptedSharedPreferences` grava e lê a chave (conferido que o XML em disco está
  cifrado, chave e valor), a chamada de IA sai e degrada graciosamente, e o worker
  sobrevive à ofuscação. **Nada testado em aparelho físico** e **nenhuma chave real de
  provedor foi usada** (o teste de IA foi com chave inválida, exercitando só o caminho
  de erro) — ver "AÇÃO MANUAL NECESSÁRIA" no relatório da sessão e o checklist em
  RELEASE.md.

Remoção do dataset de demonstração + tour guiado + reset (12/09/2026):
- **Causa raiz do "app nunca começa vazio": `FinanceSeeder`.** Desde a Fase 1,
  `FinanceViewModel.init` chamava `FinanceSeeder.seedOnce(...)` na primeira execução
  (guardado por `FinaiPreferences.seeded`) e gravava direto no Room um dataset fixo
  (salário, aluguel, condomínio, fatura de cartão, três objetivos, três dívidas,
  cinco limites de categoria, dez lançamentos e três assinaturas — tudo com nomes/
  valores de exemplo tipo "Portugal — 10 dias" e "iPhone 15 Pro Max"). Era dado real
  do ponto de vista do Room (editável, computado pelos calculators de `domain/`), mas
  não era dado do usuário — a decisão da Fase 1 era deliberada ("padrão de
  fatura importada até a Fase 4 existir"), só nunca foi revertida depois que a
  importação de fatura (Fase 4) e a entrada manual (Fase 0/1) tornaram esse
  substituto desnecessário. Removido por completo: `FinanceSeeder.kt` apagado, a
  chamada em `FinanceViewModel.init` removida, e a flag `FinaiPreferences.seeded`
  (DataStore `finai_prefs`) removida — não há mais nenhum código de produção que
  escreva dado financeiro sem ação explícita do usuário. Uma instalação nova (ou um
  "Apagar todos os dados") deixa Início/Agenda/Objetivos/Dívidas/Limites vazios até o
  usuário lançar algo manualmente ou importar uma fatura.
- **Tour guiado na primeira abertura** (`ui/components/OnboardingTour.kt`, novo):
  overlay de tela cheia com 7 passos curtos (boas-vindas + Início, Agenda, Objetivos/
  Dívidas, Limites, Ação rápida/FAB, Assistente), indicador de progresso, botão
  "Pular" sempre visível e "Próximo"/"Concluir" no último passo. Estado persistido em
  `FinaiPreferences.onboardingComplete` (a flag já existia no DataStore desde a Fase 0,
  nunca tinha sido usada). `AppViewModel.onboardingComplete` expõe um `StateFlow<Boolean?>`
  — `null` só enquanto o DataStore ainda não emitiu o primeiro valor real (evita
  desenhar e esconder o tour no mesmo frame para quem já concluiu); `false` é o valor
  real de "ainda não concluído", que cobre tanto a instalação nova quanto o pós-reset.
  `FinaiApp.kt` desenha `OnboardingTour` por cima de tudo (mesma ideia do `Scrim` dos
  outros overlays, bloqueando toque no que está atrás) quando o valor é `false`.
  "Rever tour guiado" nas Configurações (`AiSettingsDialog.kt` → `DataPrivacySection`)
  chama `AppViewModel.restartOnboarding()`, que só regrava a flag — nenhum dado é
  tocado.
- **"Apagar todos os dados"** nas Configurações (mesma seção "Dados e privacidade"),
  com um `AlertDialog` de confirmação explicando que a ação é irreversível antes de
  executar. `FinanceRepository.apagarTodosOsDados()` (novo) limpa, numa única
  transação Room (`androidx.room.withTransaction`), as oito tabelas com dado do
  usuário — `transacoes`, `contas`, `objetivos`, `dividas`, `orcamento_categorias`,
  `assinaturas`, `mensagens_chat`, `notificacoes_enviadas` — via `deleteAll()` novos
  em cada DAO. `FinanceViewModel.apagarTodosOsDados()` chama isso mais
  `AiResponseCache.clear()` (cache de resposta de IA em memória — novo `clear()`) e
  `FinaiNotifier.cancelAll()` (descarta notificações já entregues sobre dados que não
  existem mais — novo `cancelAll()`), e só depois avisa `onDone`, que em `FinaiApp.kt`
  encadeia `AiViewModel.resetMemoizedState()` (novo — descarta leitura de IA
  memoizada por objetivo/dívida/decisões/coach, que fica indexada por id e podia
  mostrar texto de um item já apagado por um instante), `ImportViewModel.reset()`,
  `AppViewModel.restartOnboarding()` e navega de volta para a Início — ou seja, o
  reset também reabre o tour, como "voltar ao estado de instalação nova" pede.
  Deliberadamente fora do reset: chaves de provedor de IA (`AiKeyStore`,
  `EncryptedSharedPreferences`) e a contagem de cota diária (`uso_provedor_ia`/
  `ProviderUsageStore`) — são configuração técnica, não dado financeiro, e o pedido
  foi explícito em não apagá-las sem necessidade.
- A tela antes rotulada "Configurações da IA" (`FinaiDestination.AiSettings`) virou
  "Configurações" — já não é só sobre chaves de IA.
- **Teste novo**: `app/src/androidTest/.../data/repository/FinanceRepositoryResetTest.kt`
  — popula as oito tabelas via `FinanceRepository`/DAO, chama `apagarTodosOsDados()` e
  confere que todas ficam vazias. Não executado nesta sessão (sem `adb`/emulador
  disponível no ambiente) — ver "AÇÃO MANUAL NECESSÁRIA" no relatório da sessão.
  `NotificationDedupeStoreTest`'s `FakeDao` ganhou `deleteAll()` para continuar
  implementando `NotificacaoEnviadaDao` depois do método novo.
- Build (`assembleDebug`, `assembleRelease` com R8/shrink) e testes
  (`testDebugUnitTest`, **102 testes**, mesma contagem — nenhum teste de domínio foi
  afetado) verdes neste ambiente. Instrumentados (`connectedDebugAndroidTest`) não
  rodados nesta sessão.

Saldo do mês + parcelas de dívida na Agenda + nova tela de dívida (26/09/2026):
- **Saldo atual (Início) passou a ser só do mês corrente** — `BalanceCalculator.saldoDoMesCents`
  usa `transactionsInMonth` (recorrentes contam uma vez por mês); meses anteriores não se acumulam.
- **Parcelas de dívida projetadas até a última** (`domain/DebtSchedule.kt`). Antes a Agenda
  mostrava a dívida só no mês corrente, porque não havia vencimento. `DividaEntity` ganhou
  `parcelasTotais` e `proximoVencimento` (**Room 5→6**, `MIGRATION_5_6`, não destrutiva);
  cada parcela restante aparece no mês em que vence (dia 29–31 cai no último dia do mês),
  com "Parcela N de M", atrasada em vermelho. Nada é gravado por parcela: "Paguei a parcela"
  (`DebtSchedule.afterPayment`) decrementa o restante e avança o vencimento em um mês. Só a
  parcela mais antiga em aberto é tocável. Dívida antiga sem vencimento fica ancorada no mês
  corrente, "sem dia definido", até ser editada.
- **`ui/components/DebtEntryScreen.kt`** substitui o `AddDividaDialog` (removido): tela cheia
  no visual do lançamento (componentes `Entry*` de `TransactionEntryScreen.kt` viraram
  `internal`), Parcelada/Sem parcelas, teclado próprio para valores, total/já pagas com
  stepper, vencimento pelo calendário, juros opcional, saldo devedor estimado (sobrescrevível)
  e resumo "faltam N parcelas… até mês/ano". Regras em `domain/DebtEntry.kt`.
- Testes: `BalanceCalculatorTest`, `DebtScheduleTest` (JVM) verdes; migração coberta em
  `FinaiDatabaseMigrationTest` (não reexecutado). Conferido no emulador Pixel 6 API 34:
  cadastro 24x/5 pagas → parcela 6/24 em out/2026 … 24/24 em abr/2028, nada em mai/2028.
  O passo de dívidas do `InitialSetupWizard` continua sem vencimento (vira "sem dia definido").

Entrada extra, 7 dias sem itens de fatura, página da fatura (26/09/2026):
- **`TransacaoEntity.extra`** (**Room 6→7**, `MIGRATION_6_7`): receita marcada como entrada
  extra (13º, bônus, restituição). A "Linha do tempo do ano" (`domain/ExtraIncomeTimeline.kt`)
  junta conta a receber avulsa + receitas `extra` do ano — antes só lia `ContaEntity`, que não
  tem mais cadastro na UI, então ficava sempre vazia. No lançamento, Receita ganhou o switch
  "Entrada extra" (exclusivo com Recorrente); o "+" da linha do tempo já abre com ele ligado.
  Na Agenda, receitas têm "Marcar extra"/"Extra ✓" para corrigir as já lançadas.
- **"Próximos 7 dias" ignora itens de fatura** (`faturaId != null`): eles têm a data da
  compra, não do pagamento. Quem aparece é a conta da fatura, pelo vencimento.
- **`ui/screens/invoice/InvoiceScreen.kt`** substitui o `AlertDialog` de itens da fatura:
  cartão com total/vencimento/status e "Marcar fatura como paga", "Para onde foi" (categorias),
  "Onde você mais usou" (estabelecimentos agrupados), "Parcelamentos" (lê `(01/02)`,
  `PARC 3/10`, `parcela 2 de 6`), filtros Todos/Compras/Estornos/Parcelados e itens por dia.
  Números em `domain/InvoiceSummary.kt`, testados em `InvoiceAndTimelineTest`.
- Build `pessoal` (novo em `app/build.gradle.kts`): release minificado assinado com a chave
  de debug, só arm64 — `./gradlew assemblePessoal` gera um APK de ~16 MB que instala por
  cima do debug. Não usar `-Pandroid.injected.build.abi` (marca o APK como testOnly).
- Testes JVM verdes. **Não conferido em emulador/aparelho** nesta rodada (emulador foi
  encerrado por falta de memória); APK enviado ao usuário para teste no celular.

Saldo = Agenda, "Livre em" pelo contrato, nova logo (26/09/2026):
- **`domain/MonthCashFlow.kt`** é a única conta de "o que entra/sai no mês": totais da Agenda
  e "Saldo atual" da Início (= recebimentos − contas a pagar do mês). Substitui o
  `BalanceCalculator`, que ignorava parcelas de dívida e contava itens de fatura pela data da
  compra. "Paguei a parcela" agora grava um Gasto (`DebtSchedule.PAYMENT_CATEGORY`/`ORIGIN`,
  fora do coach) para o valor não "voltar" ao saldo quando a parcela sai da projeção.
- **"Livre em"** (`DebtCalculator`): dívida com contrato de parcelas termina na última parcela;
  a amortização só vale para dívidas sem contrato (reaplicar juros estendia a data).
- Logo: `res/drawable-nodpi/finai_mark.png` (folha recortada da arte do usuário) no header;
  ícone adaptativo com a folha em `mipmap-*/ic_launcher_foreground.png` sobre fundo branco.
- 121 testes JVM verdes. Não conferido em aparelho.

Ciclo do salário e recorrência de fim de mês (26–27/09/2026, feito no branch `experimento`,
já mergeado no `main`):
- **`domain/PayCycle.kt`**: "até o próximo salário", segunda camada ao lado do balanço do
  mês. Salário = receita com "salário"/"holerite" na descrição, avulsa ou recorrente
  (sem acento/caixa; "13º"/"férias"/extra ficam de fora); sem nenhuma, a maior receita
  recorrente. Pelo nome e não por flag porque o experimento não podia migrar o Room
  (voltar a um APK v7 com banco v8 apagaria os dados). Sem salário futuro lançado, o
  próximo é estimado em +1 mês. O usuário não quer informar saldo de banco.
  Ciclo = [último salário, véspera do próximo);
  entradas do ciclo − saídas (gastos, contas pelo vencimento, parcelas; vencido não pago
  do ciclo anterior entra como devido hoje). Sobra do ciclo anterior **não** é carregada.
  `shortfall` acha o primeiro dia em que o saldo corrido fica negativo.
- Início: novo `PayCycleCard` (livre, entradas/já saiu/a pagar, alerta de falta); o antigo
  "Saldo atual" virou "Balanço de <mês>". "Pode gastar hoje" usa
  `SafeToSpendCalculator.fromCycle` (livre − metas ÷ dias até o salário) quando há ciclo.
- **Recorrência de fim de mês** (`monthlyOccurrence` em `domain/TransactionEntry.kt`): série
  que começa no último dia do mês (30/09, 28/02) segue o último dia (31/10, 30/11); qualquer
  outro dia continua igual. Vale para lançamentos recorrentes, salário do ciclo e parcelas
  de dívida (projeção, "Paguei a parcela" e "Livre em"). **Limitação:** a dívida só guarda o
  próximo vencimento, não o dia contratado — uma dívida de dia fixo 29/30 que, ao pagar,
  cai num fim de mês (30/11, 28/02) passa a seguir o fim de mês. Corrigir exige um campo
  `diaVencimento` (migração Room).
- 137 testes JVM verdes. O cartão do ciclo foi visto funcionando no celular do usuário
  (APK `pessoal`); a regra de fim de mês (lançamentos e dívidas) ainda não foi confirmada
  por ele. Nada conferido em emulador.
- **Pendências combinadas com o usuário:** (a) campo `diaVencimento` em `DividaEntity` e
  marcação explícita "é salário" na receita — as duas pedem Room 7→8, marcar como salário
  na migração as receitas cujo nome já casa com `PayCycle.isSalary`; (b) "Pode gastar
  hoje" desconta o aporte mensal das metas (R$ 2.052 no caso dele) mesmo quando os cartões
  de meta dizem "sem capacidade de poupança" — o usuário não entendeu a divergência e
  pediu para voltar nisso depois; (c) Limites não aparece na barra de baixo (só pelo
  "Ajustar limites" do cartão preto) — o usuário não achava a tela. **(c) encerrada em
  28/09/2026 por decisão do usuário:** Limites continua só por esse caminho e pelos avisos.
  **(b) resolvida** em "Capacidade de poupança = balanço do mês" (seção da IA, 27/09).

Configurações viraram central de gerenciamento (27/09/2026):
- **`ui/components/SettingsScreen.kt`** (antes `AiSettingsDialog.kt`, as menções acima a esse
  arquivo e a `DataPrivacySection` são históricas) — a página principal só mostra *estado*:
  quatro linhas compactas (IA e assistente, Notificações, Contas e cartões, Privacidade e
  dados) com subtítulo de status e chevron, mais "Rever tour guiado" num grupo "Ajuda" à
  parte (saiu de "Dados e privacidade"). Formulário só aparece dentro da subpágina.
- Subpáginas ficam num `rememberSaveable` dentro da própria tela, não em rotas do NavHost
  (pilha rasa: principal → IA → provedor); por isso a tela desenha a própria
  `FinaiSettingsTopBar` e `FinaiApp` não desenha topbar nessa rota. `BackHandler` volta um nível.
- **IA e assistente**: "<provedor> está em uso" + explicação do fallback automático, lista
  numerada na ordem fixa do `AiRouter` com selo Em uso / Reserva / Sem cota hoje. "Em uso" =
  primeiro com chave e não esgotado hoje (`ProviderUsageStore.exhaustedTodayFlow`, novo).
  **Ordem não é configurável** — continua a de planning.md §7.3.
- **Página do provedor**: conectado não mostra campo — "Chave configurada ••••" + Trocar,
  "Testar conexão" e "Desconectar" (com confirmação). Sem chave: campo + "Conectar", que
  salva e já testa; link de onde tirar a chave; modelo gratuito usado (lido de `DEFAULT_MODEL`).
- **Testar conexão** (`AiViewModel.testProvider`, `AiRouter.adapterFor`): chamada mínima direto
  no adaptador, sem roteador/cache, sem dado financeiro no prompt; 429 marca esgotado do dia.
  Limite de 20s via `async` + `withTimeoutOrNull`, porque **o timeout do `HttpURLConnection`
  não cobre DNS** — no emulador sem DNS a chamada ficava presa indefinidamente
  (`InetAddress.getAllByName`). O mesmo vale para as chamadas normais do `AiRouter`, que não
  foram mexidas: numa rede sem DNS o "carregando" da IA pode durar muito.
- Notificações: permissão relida a cada ON_RESUME (`rememberOnResume`), linha que abre os
  ajustes do sistema, "Verificar agora" (o antigo "Testar agora").
- Nota: o `DEFAULT_MODEL` do Gemini hoje é `gemini-3.5-flash-lite` (a seção da Fase 3 cita outro).
- Build e 137 testes JVM verdes; telas conferidas no emulador Pixel 6 API 34 (sem rede real,
  então o teste de conexão só foi visto no caminho de falha).

Painel de avisos refeito + versionCode automático (27/09/2026):
- **`NotificationsPanel`** (`ui/components/NotificationsOverlay.kt`, substitui `NotificationsCard`):
  antes o cartão ficava a 12 dp do topo da tela, **sob a barra de status**. Agora abre logo
  abaixo da topbar (`statusBarsPadding` + `TopBarContentHeight`), com uma seta apontando o
  sino e crescendo a partir dele (`scaleIn` com `TransformOrigin` no centro do sino, medido
  por `FinaiTopBar.onBellCenterX`). Cabeçalho com resumo ("1 pede ação agora · 2 para
  acompanhar") e botão X, grupos por urgência (Agir agora / Acompanhar / Boas notícias),
  linhas com ícone por tipo e "Ver na Agenda"/"Ver em Limites"/"Ver objetivos". Tocar leva
  à tela. Voltar do sistema fecha.
- `FinanceAlert` ganhou `kind: AlertKind` (Bill, Budget, Subscription, Income, Goal), definido
  em `AlertCalculator`, para o painel não depender do formato do id.
- **Ícone do app não atualizava no celular**: os recursos estavam certos; o `versionCode` era
  fixo em 1, e launchers (o da Samsung em especial) guardam o ícone em cache por
  pacote + versionCode. Agora `versionCode` = número de commits (`git rev-list --count HEAD`,
  fallback 1). **Consequência:** um APK gerado de um commit mais antigo tem versionCode menor
  e o Android recusa instalar por cima; é preciso desinstalar, o que apaga os dados.
- Build e 137 testes JVM verdes. **Não conferido em emulador nem no celular** (o emulador foi
  encerrado por falta de memória).

Botão voltar do sistema fecha a camada de cima (27/09/2026):
- **Causa:** chat, menu do "+", simulador "Posso comprar?", tour e assistente inicial não
  tinham `BackHandler`. O voltar ia para o `NavController`, que trocava a tela *atrás* da
  sobreposição (Agenda → Início) com ela ainda aberta, e o voltar seguinte fechava o app.
  Reproduzido no emulador com o chat aberto na Agenda.
- **Correção:** um `BackHandler` central em `FinaiApp` fecha chat > simulador > menu do "+" >
  avisos, nessa ordem. Além disso, `navController.enableOnBackPressed(false)` fica ligado
  enquanto houver qualquer camada aberta (inclusive lançamento, fatura, dívida, tour e
  assistente, que têm tratador próprio). Assim a tela de trás nunca reage, seja qual for a
  ordem de registro dos tratadores. Tour e assistente inicial: voltar = passo anterior.
- **Limites e Importação** deixaram de ser tratados como abas em `navigateTo`: empilham sobre a
  tela atual, então voltar retorna para onde se estava (ex.: Agenda → aviso → Limites → Agenda).
  As quatro abas da barra continuam trocando entre si, e voltar numa aba leva à Início.
- Conferido no emulador Pixel 6 API 34 (chat, "+", simulador, avisos, Limites a partir de um aviso).

IA mais integrada: formatação, conversas, contexto (27/09/2026):
- **`domain/AiReplyFormat.kt`** (Kotlin puro, `AiReplyFormatTest`) lê qualquer resposta de IA:
  `**negrito**` vira ênfase, título/asterisco solto somem, R$ e % são marcados (negativo à parte),
  `{{rótulo|valor}}` vira cartão de destaque (só o chat pede). `ui/components/AiRichText.kt`
  desenha isso em todo texto de IA (chat, objetivos, decisões, coach, simulador, roteiro).
  Notificação usa `AiReplyFormat.plain`. `SYSTEM_BASE` pede no máximo dois valores e que a IA
  interprete em vez de repetir números da tela; "oi" não cita valores.
- **Chat em conversas** (**Room 7→8**, `MIGRATION_7_8`): `mensagens_chat.conversaId` (histórico
  antigo = conversa 0) e `contexto`. O prompt leva só a conversa atual, e o resumo leva a data de
  hoje. Antes, mensagens antigas com números velhos iam no prompt, e isso parecia número inventado.
  Chat tem "Nova conversa" e "Conversas anteriores" (reabrir, apagar). O ícone da topbar continua a
  conversa de hoje ou começa uma nova.
- **Botões contextuais** (`domain/AssistantTopic.kt`): "Conversar sobre isso" (coach), "Simular"
  (objetivo), "Ensaiar a ligação" (dívida: a IA faz o papel do atendente), "Perguntar" (simulador)
  e "Conversar" em cada decisão → `AppViewModel.askAbout`: conversa nova, pergunta já enviada, e o
  contexto invisível do card vai no prompt da conversa inteira.
- **`ObjetivoEntity.descricao`** (mesma migração): campo opcional no diálogo, que aparece no card.
  A leitura da IA vem em "Agora / Próximo passo / Risco" (`AiReplyFormat.labeled`, com fallback
  para o texto inteiro). "Decisões para você" vem em "ação | porquê" (`AiReplyFormat.decisions`).
- 147 testes JVM verdes; migração coberta em `FinaiDatabaseMigrationTest` (compilado, não executado).
  **Não conferido em emulador nem com chave real nesta rodada.** Os formatos pedidos no prompt
  dependem do modelo. As telas têm fallback se ele não seguir, mas vale conferir com o Gemini real.
- **Falso "faltam R$ 2.053" corrigido** (resolve a pendência (b) do ciclo do salário). A
  capacidade de poupança lia só `ContaEntity` recorrente (sem UI), ignorava salário e contas
  lançados como transação e saía negativa. Agora `SavingsCapacityCalculator` usa o balanço do mês
  de `MonthCashFlow` (o mesmo da Agenda e da Início), sem receitas `extra`.
  `GoalPlan.monthlyContributionFundedCents` é a parte do aporte que cabe. "Pode gastar hoje"
  reserva só essa parte, e `safeNote` separa "faltam R$ X para as contas" de "a meta não cabe".
  O resumo da IA diz quanto as metas pedem e quanto cabe, com a regra: meta que não cabe não é
  falta de dinheiro.
- **Metas julgadas pela sobra projetada até o prazo** (`domain/SavingsProjection.kt`): balanço de
  cada mês (`MonthCashFlow`), do mês atual até a meta mais distante (mínimo 12 meses). Parcelas de
  dívida pesam só enquanto existem, e lançamentos futuros e extras contam. **Salário avulso:**
  depois do último salário lançado, mês sem salário recebe o valor do último como estimativa (o
  resumo da IA avisa). `GoalCalculator.plan(..., projection)` define o status pela sobra acumulada
  até o prazo, descontadas as metas de maior prioridade. O aporte reservado no "Pode gastar hoje"
  continua limitado ao mês atual. A IA recebe a sobra do mês ("só o mês atual"), a projetada de
  12 meses e, por meta, a projetada até o prazo (`Goal.projectionNote`).

Metas concluídas e dívidas quitadas (27/09/2026):
- **Room 8→9** (`MIGRATION_8_9`): `objetivos.concluidoEm`, `dividas.quitadaEm`. As regras ficam em
  `domain/Completion.kt`: meta concluída = guardado ≥ alvo; dívida quitada = parcelas do contrato
  zeradas ou saldo zero. A transição grava a data e dispara a comemoração. Subir o alvo reabre a meta.
- **Não existe botão "Quitar"** (o usuário pediu para tirar). A dívida é quitada só quando a última
  parcela é paga ("Paguei a parcela", que agora pede confirmação).
- `ui/components/CelebrationOverlay.kt`: viagem (tipo "Viagem") = avião em arco com rastro
  pontilhado e nuvens; outras metas = troféu + confete; dívida = selo de feito + confete. A
  comemoração vem de `FinanceViewModel.celebration` e fecha com toque ou voltar.
- Telas: "Metas concluídas" (aceita aporte, mostra o que passou do alvo) e "Dívidas quitadas"
  (histórico, fora de total/estratégia/negociação/projeção).
- **Desfazer pagamento:** excluir na Agenda o gasto "X · parcela N de M" chama
  `DebtSchedule.undoPayment` (a parcela volta, o vencimento recua um mês e a dívida sai de quitadas).
  O elo é o nome da dívida, porque o gasto não guarda o id.
- Conferido no emulador Pixel 6 API 34: as três comemorações, as duas listas e o desfazer.
  Screenshots via `adb emu screenrecord screenshot` (o `screencap` saiu branco com a GPU swiftshader).

Fase 7 — Clareza e confiança (branch `v2-clareza`, aberta em 27/09/2026 a partir de
`747ee3e` no `main`): roteiro de 12 itens derivado de uma crítica de UX/produto, registrado
em `planning.md` §9 "Fase 7". Ordem: (1) veredito único de disponibilidade — falta prevista
comanda o "Pode gastar hoje"; (2) "Entenda este valor"; (3) Home por urgência; (4) contraste
e tipografia; depois renda principal explícita, onboarding mínimo e o resto. `main` continua sendo a versão em uso no celular.

- **Item 1 feito — veredito único de disponibilidade.** `PayCycle.floor` = menor saldo
  corrido de hoje até a véspera do salário; `SafeToSpendCalculator.fromCycle` parte dele,
  não de `livreCents` (sobra final). `PayCycle.shortfall` passou a olhar só de hoje em
  diante (buraco passado já coberto não conta) e ganhou `causa` (o compromisso que abriu o
  buraco). Com falta: "Pode gastar hoje" vira "VAI FALTAR ANTES DO SALÁRIO · Faltam R$ X",
  o cartão do ciclo troca "R$ X livres" por "Faltam R$ X", o aporte das metas não é
  reservado, o `safeNote` e o resumo da IA dizem quando/por quê, e o sino/rotina diária
  ganham o aviso `falta-ciclo` no topo. Sem ciclo (nenhum salário), o cálculo pelo mês
  (`calculate`) não enxerga falta intra-mês; nele a falta é a do mês inteiro (conta
  negativa antes das metas vira `shortfall` com a data de hoje, e o cartão diz "VAI FALTAR
  ESTE MÊS"). 5 testes novos em `PayCycleTest`.
- **Item 2 feito — "Entenda este valor".** `domain/SpendExplanation.kt` monta, dos números
  que `PayCycle`/`SafeToSpendCalculator` já calcularam, os passos da conta (já entrou, vai
  entrar, já saiu, vai sair, sobra do ciclo, ajuste do dia mais apertado, reserva das metas,
  livre ÷ dias), a lista do que ainda vai sair, o que o app supõe (não é saldo do banco, sem
  sobra do ciclo anterior, cartão pela fatura, salário estimado) e o que falta cadastrar
  (salário deduzido pela maior recorrente — `PayCycle.salarioPeloNome` —, próximo salário
  não lançado). Folha em `ui/components/SpendExplanationSheet.kt`, aberta pelo link de 48 dp
  "Entenda este valor ›" no cartão preto (`AppViewModel.explainOpen`, fecha com voltar).
  Os passos somam o valor final (testado em `SpendExplanationTest`). Conferido no emulador
  só no caminho sem salário; o do ciclo está coberto por teste JVM.
- **Achado no emulador para o item 5/6:** o assistente inicial grava a renda como "Renda
  mensal" (recorrente), que não casa com `PayCycle.isSalary`: o ciclo funciona pela "maior
  receita recorrente", mas a folha "Entenda este valor" pede para renomear. A marcação
  explícita de renda principal resolve.
- **Decisões do usuário (28/09/2026):** número principal da Início = livre até o salário;
  tour vira dicas por tela com destaque no componente; Limites não ganha acesso novo; ele
  **só testa no celular com a fase inteira pronta** — não mandar APK por item.
- **Itens 3 a 12 feitos (28/09/2026), numa sessão só:**
  - **3 · Início por urgência** (`domain/HomeSituation.kt`): um bloco de situação no topo
    (frase, "LIVRE ATÉ O SALÁRIO · dd/MM" = `safeToday.slackThisMonthCents`, "cerca de R$ Y
    por dia", "Entenda este valor", **uma** ação: Ver compromissos / Informar renda / Posso
    comprar?, e "Ajustar limites" secundário). `PayCycleCard`/`SafeToSpendCard` saíram.
    Depois: Próximos 7 dias, e "PLANEJAMENTO" (balanço, objetivos, decisões, linha do tempo,
    coach). O resumo da IA fala do mesmo número. Conferido em 412×892 e 320×640 dp.
  - **4 · Legibilidade**: Inter em todo o app (`ui/theme/Type.kt`, `EntryFont` virou alias),
    escala curta (34/20/16/15/14/13/12), nada útil < 12 sp. Cores medidas pela fórmula WCAG:
    `TextMuted` #6B6B73, `TextTertiary` #63636B, `EmeraldDark` #047857 (texto e botão com
    texto branco), `RoseDark` #BE123C; `Emerald` só como acento. Ações em `Common.kt`:
    `TextAction`, `ActionButton`, `SectionHeader`, `EmptyStateCard`, `SelectChip`,
    `OverflowMenu` — todas com 48 dp. Topbar em tela < 360 dp mostra só o ícone do Assistente.
  - **5 · Renda principal + dia da dívida** (**Room 9→10**, `MIGRATION_9_10`, constante
    `FINAI_DB_VERSION`): `transacoes.rendaPrincipal` (a migração marca o que casava com
    `isSalary`, ou a maior receita recorrente) e `dividas.diaVencimento` (dia do próximo
    vencimento; último dia do mês vira 31). `PayCycle.salariesOf`: marcada > nome > maior
    recorrente; `salarioPeloNome` virou `salarioDefinido`. `DebtSchedule.dueFor` usa o dia
    combinado (29/01 → 28/02 → 29/03). UI: switch "É minha renda principal" na Receita
    (exclusivo com Extra), "Marcar como renda principal" no ⋮ da Agenda. Editar agora parte
    do registro guardado (`originalOf`), não da ocorrência projetada do recorrente.
    Teste: `androidTest/.../Migration9To10Test.kt` (MigrationTestHelper a partir do 9.json).
  - **6 · Onboarding mínimo**: `InitialSetupWizard` reescrito — renda + próximo recebimento,
    contas desta semana (opcional), resultado real ("Até o próximo pagamento você tem R$ X").
    Regras em `domain/InitialSetup.kt` (a renda é gravada como recorrente a partir do último
    pagamento; `seriesStart` evita o "dia 30 vira 31"). O tour de 7 passos saiu
    (`OnboardingTour.kt` apagado): **dicas por tela** — `domain/TipScript.kt` (roteiro, Kotlin
    puro) + `ui/components/Tips.kt` (`Modifier.tipTarget`, recorte com `PathFillType.EvenOdd`,
    balão). `FinaiPreferences.tipsSeen` (quem concluiu o tour antigo conta como tendo visto
    tudo); "Rever tour guiado" e "Apagar todos os dados" limpam. Voltar fecha a dica.
  - **7/8/9**: Agenda, Limites, Dívidas viraram listas com divisor; ações frequentes são
    botões ("Marcar paga", "Paguei a parcela" — com confirmação também na Agenda, "Registrar
    aporte"); editar/excluir no ⋮. Roxo/índigo saiu (selo Prioridade, Coach, roteiro de
    negociação, chips da Agenda/Importação/Fatura); cartão de dívida é grafite, vermelho só
    para atraso. Vazios com ação ("Lançar conta", "Importar fatura", "Criar objetivo",
    "Cadastrar dívida"); Dívidas sem cadastro não mostra "R$ 0 em aberto".
  - **10 · "+"**: "Lançar gasto" em destaque; importar/simular/novo objetivo como "Mais ações".
  - **11 · Importação**: barra de confirmação fixa no rodapé; filtro "Precisa revisar"
    (`ImportItem.needsReview`).
  - **12 · Exportar/restaurar** (Configurações → Privacidade e dados): `data/backup/
    FinaiBackup.kt` (JSON via org.json; `testImplementation("org.json:json")` para o teste
    JVM), `FinanceRepository.exportar/restaurar` (transação, mesmos ids), SAF, sem chaves de
    IA. Registrado em PRIVACY.md.
- 188 testes JVM verdes (`Fase7ClarezaTest`, `BackupCodecTest` novos). Conferido no emulador
  Pixel 6 API 34: assistente, dicas (Início, Agenda, Objetivos, Dívidas, Limites, chat), a
  folha "Entenda este valor" batendo com o topo da Início **no caso com salário**, "+",
  lançamento com o switch novo, Configurações/backup (tela; exportação não executada até o
  fim), importação do CSV de exemplo com barra fixa e filtro.
- **Entrega final:** ver `FASE7-PROXIMOS-PASSOS.md` (o que falta: o teste do usuário no
  celular e o merge no `main`).

Plano financeiro central (28/09/2026, depois da Fase 7):
- **Crítica que motivou:** cada tela recomendava a própria sobra. Os R$ 114 do mês apareciam como
  aporte possível em três metas ao mesmo tempo, e a IA de "Decisões" e a leitura de cada meta
  podiam mandar o mesmo dinheiro para a dívida. Faltava uma decisão única.
- **`domain/FinancialPlan.kt`** (`FinancialPlan.build`) é a única conta de "quanto está livre e
  para onde vai". Quatro conceitos separados: `saldoDoMesCents` (balanço da Agenda),
  `comprometidoCents` (ainda sai até o salário), `reservadoFuturoCents` (sobra final que precisa
  ficar parada porque uma obrigação vence antes da próxima entrada, pela simulação dia a dia do
  `PayCycle.floor`) e `disponivelCents` (o menor saldo previsto até a véspera do salário). Sem
  renda cadastrada, a conta é do mês inteiro (menor entre a folga e o balanço da Agenda).
- **Destino único (`allocate`)**: falta prevista bloqueia tudo; depois dívida com juros ≥ 3% a.m.
  (`EXPENSIVE_DEBT_BASIS_POINTS`), da maior taxa para a menor, até o saldo em aberto; depois metas
  por prioridade, cada uma até o aporte mensal que pede. O teto é o menor entre o disponível e a
  sobra do mês (`SavingsCapacityCalculator`). O resto fica para o dia a dia. Cada real sai uma vez.
- Quem lê o plano: `FinanceViewModel` (Início, Objetivos, Dívidas, simulador, "Entenda este
  valor", sino) e `FinanceCheckWorker` (mesma conta na rotina diária). `GoalPlan.monthlyContributionFundedCents`
  agora é o que o plano destinou; `SafeToSpendResult.reservedForGoalsCents` virou
  `reservedForPlanCents` (inclui amortização). Meta sem aporte diz por quê (`goalNote`: "a sobra vai
  para "Rotativo"); a dívida que recebe mostra "Destino da sobra…" (`debtNote`). O cartão preto
  de Objetivos virou "Disponível para destinar" com o resumo da divisão. O simulador usa o livre do
  plano (e diz quando a compra tira dinheiro do destino).
- **IA só explica, e gasta menos:** "Decisões para você" deixou de chamar IA (`FinancialPlan.decisions`,
  determinístico; `AiTask.DECISIONS` e `ensureDecisions` removidos). A leitura das metas virou
  **uma** chamada para até 4 metas (`AiPromptBuilder.goalInsights`, resposta em seções `[n]` lidas
  por `AiReplyFormat.numberedSections`), em vez de uma por meta repetindo o bloco de todas. O chat e
  essa leitura recebem `FinancialPlan.aiBlock()` (curto) no lugar da divisão antiga; o
  `SYSTEM_BASE` diz que destino e prioridades já foram decididos.
- Testes: `FinancialPlanTest` (mesma sobra com um destino só, dívida barata deixa para as metas,
  obrigação antes da entrada segura dinheiro, falta bloqueia destino) e dois novos em `AiContextTest`.
  **Build Android não rodado nesta sessão**: o ambiente bloqueia dl.google.com, então o Gradle não
  baixa o AGP. A camada `domain/` foi compilada com kotlinc avulso (stubs de Room/Compose) e os 131
  testes JVM de `domain/` passaram; ViewModels e telas foram revisados à mão. Rodar
  `./gradlew assembleDebug testDebugUnitTest` antes de gerar APK.

Plano central: recomendação separada do livre + correção do dia do salário (28/09/2026):
- **Relato do usuário:** "Balanço de setembro +R$ 114", mas folga R$ 0 no chat e "sem folga" em
  todas as telas. Duas causas:
  1. **Bug em `PayCycle.floor`:** o saldo "antes de hoje" contava como candidato a menor saldo
     antes de somar as entradas do próprio dia. No dia do salário o ciclo começa hoje, esse
     saldo é zero, e o livre saía R$ 0 com o salário caindo no mesmo dia. Agora o floor usa
     saldo de **fim de dia** a partir de hoje (entrada e saída do mesmo dia se compensam).
     Teste `onPaydayTheSalaryThatLandsTodayCounts` falhava com o código antigo (conferido).
  2. **A regra da seção anterior descontava a destinação do livre** (a dívida cara levava os
     R$ 114 e o "Livre até o salário" ia a zero). **Decisão do usuário:** o plano só
     **recomenda**; recomendação nunca reduz o livre, que só muda quando o pagamento ou o aporte
     é registrado. Registrado também em planning.md §11.
- `FinancialPlan` agora tem três camadas: comprometido/reservado (`comprometidoCents`,
  `reservadoFuturoCents`, a reserva só existe quando um dia fica mais apertado que o fim do
  ciclo), livre (`livreCents`, menor saldo de fim de dia até a véspera do salário, com todas
  as entradas lançadas no intervalo, inclusive extras como rescisão) e recomendação
  (`recommendations`/`Recommendation`, antes `allocations`). `recommend` segue a mesma ordem
  (dívida ≥ 3% a.m., depois metas por prioridade), sem teto pela sobra do mês, e cada real é
  recomendado uma vez só. `safe` é calculado com reserva zero.
- "Entenda este valor" auditável: saldo atual do ciclo, entradas previstas até o salário
  (lista com data), compromissos (lista com data), sobra no fim do ciclo, reserva necessária
  (com o dia apertado) e livre; a recomendação aparece à parte, dizendo que não desconta.
- Textos: metas dizem "Recomendação…: guardar R$ X" ou "O plano recomenda usar o livre primeiro
  em "Y""; dívida diz "Recomendação…: usar R$ X do livre para amortizar"; decisões dizem que o
  valor continua livre até registrar; o simulador compara a compra com o livre e avisa quando
  sobra menos para a recomendação; o bloco da IA separa livre ("folga"), recomendação e balanço
  do mês (outra janela de tempo).
- **Reserva ≠ dinheiro que ainda vai entrar** (29/09, relato com print): com R$ 5.000 hoje e o
  ciclo só ganhando depois (salário, rescisão), a folha mostrava "Reserva necessária − R$ 631" e
  "em 28/09 o saldo cai", sem nenhuma saída no dia. A diferença entre sobra final e livre era
  chamada toda de reserva. Agora: reserva = saldo de hoje − menor saldo previsto
  (`PayCycle.saldoHojeCents`, `reservadoFuturoCents`), só quando uma saída vence antes da próxima
  entrada; sobra final − livre é `aindaVaiEntrarCents` ("vira livre quando cair"). A folha tem a
  conta do livre (saldo de hoje, reserva para compromissos, livre) e, à parte, "O ciclo inteiro"
  (hoje + entradas − saídas depois de hoje = sobra final) com a nota do que ainda vai entrar.
- **Pendente, pedido do usuário (29/09):** registrar um aporte em meta deve tirar o valor do
  livre. Hoje `contribuirParaObjetivo` só soma no guardado, sem lançar saída. Ideia: gravar um
  gasto com origem própria (como `DebtSchedule.PAYMENT_ORIGIN`), fora do coach, com "Desfazer
  aporte" na Agenda. Metas sem aporte registrado já não reduzem o livre.
- 135 testes JVM de `domain/` verdes (kotlinc avulso, mesmo motivo da seção anterior: sem acesso
  a dl.google.com). ViewModels e telas revisados à mão; rodar `./gradlew assembleDebug
  testDebugUnitTest` antes de gerar APK.

Tema escuro (29/09/2026, branch `claude/dark-theme-settings-vy84ft`):
- **Escolha só em Configurações → Aparência → Tema** (Claro / Escuro / Igual ao sistema). O
  usuário pediu explicitamente **nenhum botão de tema no cabeçalho ou em outro lugar**. Padrão
  sem escolha gravada = Claro (o visual de antes). Gravado em `FinaiPreferences.themeMode`
  (`ThemeMode`), fora do "Apagar todos os dados".
- **`FinaiColors` virou getters**: cada token tem valor claro e escuro, escolhido por
  `FinaiColors.isDark` (estado do Compose, escrito por `FinaiTheme`). As centenas de
  `FinaiColors.X` não mudaram; quem lê é redesenhado na troca. Por isso **não guardar token em
  `val` fora da composição** (top-level, enum, `remember`): fica congelado no tema da hora.
  Cor fixa do tema claro guardada em enum/modelo (`FinaiModels`, `UiMappers`, ícones da Agenda)
  é adaptada na hora de desenhar com `Color.themedText`/`Color.themedFill` (`ui/theme/Color.kt`).
- Tokens novos: `EmeraldButton`/`RoseButton` (fundo de botão com texto branco, iguais nos dois
  temas: `EmeraldDark`/`RoseDark` viraram cor de *texto* e clareiam no escuro), `InkStrong`/
  `OnInkStrong` (selecionado e botão principal: preto no claro, quase branco no escuro),
  `TextStrong`, `TextDisabled`, `EmeraldSoftStroke`, `RoseSoftStroke`.
- `MainActivity` lê o tema antes do primeiro quadro (sem piscar branco), ajusta ícones das barras
  do sistema e o fundo da janela. `Theme.kt` tem `darkColorScheme` com os containers do M3
  preenchidos (diálogo, menu, calendário) para não saírem arroxeados.
- **Não compilado com o Gradle** (sem acesso a dl.google.com). `ui/theme/` e `FinaiModels.kt`
  passaram pela análise de tipos do kotlinc 1.9.22 contra Compose Desktop 1.6.0; o resto foi
  revisado à mão. Rodar `./gradlew assembleDebug testDebugUnitTest` e olhar as telas no escuro
  antes de gerar APK.

Simulação de cenários de compra no chat (29/09/2026, branch `ccr-180beb76-nngee1`):
- **Motivo:** perguntas como "posso comprar uma cadeira de R$ 1.000 em 4x?" iam para a IA só com o
  resumo em texto, e ela improvisava contas e recomendações.
- **`domain/scenario/`** (Kotlin puro): `PurchaseIntentParser` extrai a intenção sem IA (valor,
  "4x", "4x de R$ 250", "à vista sai 900", "10% de desconto à vista", Pix/débito/cartão/boleto,
  "dia 10", "10/11", "hoje", "depois do salário"; `answer` completa uma pergunta pendente e
  `variation` refaz a última compra com "e em 6x?"). `PurchaseIntent.missing()` diz o que falta:
  parcelado ou cartão sem data da 1ª parcela/fatura → pergunta (`ScenarioQuestions`, sem IA, cita
  faturas em aberto); sem parcelas nem forma → pergunta; "à vista" sem forma = Pix/débito hoje, dito
  na resposta. `PurchaseScenario` tem as saídas com data; `asTransactions()` (id negativo, origem
  `simulacao`) só existe na memória da simulação e `toRecords()` é o que "Registrar compra" grava.
- **`PeriodProjection`** leva o fluxo central adiante: usa o próprio `PayCycle.of` em cada ciclo
  futuro com "hoje" no dia do salário, sobre um retrato rolado em memória (conta vencida antes vira
  paga, parcela de dívida vencida sai via `DebtSchedule.afterPayment`, salário avulso não lançado é
  copiado como estimativa). Sem renda principal, os períodos são meses (`MonthCashFlow`). Até 13
  períodos. Sobra não passa de um período para o outro (regra do `PayCycle`), e a resposta diz isso.
- **`ScenarioSimulator`**: período atual pelo `FinancialPlan.build` (mesmo "Livre até o salário" da
  Início, e a recomendação antes/depois); futuros pelo piso de cada ciclo. Por período: livre
  antes → depois, dia da falta, parcelas de dívida já previstas, fatura em aberto que vence até 3
  dias da parcela. Veredito: cabe / apertado (< 10% das entradas, mínimo R$ 100) / não cabe /
  já faltava. Opções comparadas quando fazem sentido: à vista hoje e esperar o próximo salário
  (preço à vista quando informado). `factsBlock()` é o que a IA recebe; `reply()` é a resposta pronta.
- **Chat** (`AppViewModel.send`): `PurchaseAssistant.handle` roda antes da IA. Pergunta de volta sem
  IA; simulado → `AiPromptBuilder.purchaseScenario` (`AiTask.PURCHASE_SCENARIO`) e a resposta passa
  por `ScenarioReplyGuard`: qualquer R$ ou dd/MM fora do `factsBlock` descarta a resposta e vale
  `reply()`. Sem IA, também `reply()`. O chat normal foi instruído a não calcular compra.
- **Registrar** é separado: cartão "Compra simulada · nada foi lançado" no chat com Descartar e
  Registrar compra (diálogo lista cada gasto) → `FinanceViewModel.registrarCompra` →
  `FinanceRepository.salvarTransacoes` (transação Room, um gasto "X · parcela N de M" por saída,
  categoria Compras). A compra pendente e a intenção pendente vivem só em memória e somem ao trocar
  de conversa. `FinaiApp` passa a cópia das listas do Room por `AppViewModel.setFinanceSnapshot`.
- Testes: `PurchaseIntentParserTest`, `ScenarioSimulatorTest` (21 novos; 193 JVM de `domain/`
  verdes com kotlinc avulso). **Build Android não rodado** (sem acesso a dl.google.com); ViewModels,
  `ChatOverlay` e `FinaiApp` revisados à mão. Rodar `./gradlew assembleDebug testDebugUnitTest`.
- Limitações: parcelas no cartão viram gasto no vencimento informado, sem entrar na fatura; se a
  fatura for importada depois, o `DuplicateDetector` pode não reconhecer (data diferente). A IA pode
  ter a resposta descartada por escrever um valor de outro jeito ("R$ 1 mil").

Tela Objetivos mais enxuta + status real das metas (10/10/2026, branch `claude/loving-brahmagupta-u3sz58`):
- **Status novo na tela** (`GoalPace` em `domain/GoalCalculator.kt`): Não iniciado, No ritmo, Atenção,
  Atrasado, Concluído. `GoalStatus` (capacidade: a sobra projetada cobre o que falta?) continua igual e
  segue alimentando alertas e IA. **Inconsistência corrigida:** o card mostrava `GoalStatus` direto, então
  meta com R$ 0 guardados aparecia "No ritmo" só porque a sobra cobriria; e meta com prazo vencido podia
  dizer "R$ X/mês mantém a data" (`monthsUntil` trava em 1). Regra: alvo atingido = Concluído; prazo
  vencido = Atrasado; sem sobra prevista até o prazo = Atrasado; sobra parcial = Atenção; sobra cobre e
  nada guardado = Não iniciado (Atenção se o prazo é este mês ou o próximo); sobra cobre e já há valor =
  No ritmo. Sem data de criação nem histórico de aportes no Room, não há como medir "ritmo esperado até
  hoje", por isso nada guardado nunca vira No ritmo. `GoalBadge` acompanhou (selos novos, Atrasado em rosa).
- **Card da meta**: nome, selo, guardado/alvo, %, barra (cor pelo selo), "R$ X/mês até <prazo>", uma linha
  curta só quando acrescenta algo (`Goal.headline`) e "Sugestão do plano: guardar R$ X" só na meta que o
  plano recomenda (`Goal.recommended`). "Adicionar valor" e "Detalhes"; os detalhes (falta, sobra prevista,
  por que o plano não sugere aporte, descrição, "Simular cenários", "Ver análise da IA") abrem no próprio card.
- **"Leitura da IA" saiu do card fixo** e virou "Ver análise da IA", sob demanda: `FinaiApp` não chama mais
  `ensureGoalInsights` ao abrir a tela, só quando a primeira análise é aberta (continua uma chamada para até
  4 metas). Prompt pede linhas de até 15 palavras e proíbe "no ritmo" para meta não iniciada; "Risco: nenhum
  relevante" some da tela.
- **Card do topo**: "Livre até o salário · dd/MM", valor, `FinancialPlan.shortRecommendation` (só falta
  prevista ou dívida prioritária; aporte em meta aparece no card da meta, para não repetir) e "Entenda este
  valor", que abre a mesma folha da Início.
- Testes: `GoalPaceTest` (novo) e asserções em `FinancialPlanTest`; 164 testes JVM de `domain/` verdes com
  kotlinc avulso (sem os de importação). **Tela não compilada aqui** (sem acesso ao AGP); o usuário vai
  testar no Android Studio.

Objetivos como central de planejamento (10/10/2026, mesmo branch):
- **Reserva contínua** (tipo Reserva + "Sem valor-alvo" no diálogo): `valorAlvoCentavos = 0`,
  `ObjetivoEntity.isOpenReserve`, `GoalPace.Open`, selo "Reserva contínua". Sem barra, percentual,
  prazo ou "Concluído"; mostra saldo e o aporte mensal planejado opcional (`aporteMensalCentavos`,
  **Room 10→11**, `MIGRATION_10_11`, teste `Migration10To11Test`; o `11.json` é gerado no primeiro
  build e precisa ser commitado). **Bug corrigido:** alvo zero dava "falta zero" e a meta virava
  "Concluído" (era a "Reserva geral concluída com sucesso" da IA). Meta comum agora exige alvo > 0;
  `Goal.progress` não divide por zero. Saldo de meta/reserva nunca é tratado como dinheiro livre (o
  plano não lê `valorGuardado`; a IA recebe a regra explícita).
- **`domain/GoalPlanning.kt`**: `GoalsOverview` (necessário/mês = falta ÷ meses, só metas com alvo, em
  andamento e prazo à frente; vencidas à parte; reservas pelo aporte planejado; recomendação do plano
  até o salário; sobra média projetada de 12 meses, nula sem renda) e `insights` (regras
  determinísticas, cada uma só quando muda uma decisão): falta prevista, sem renda, metas pedem mais
  que a sobra, dívida cara antes das metas, pagamento antes da próxima entrada com livre menor que os
  aportes, adiar a meta de menor prioridade 6 meses (valor recalculado), metas com palavra comum no nome
  (contagem dupla; some se a descrição diz "fora"/"separado"), prazo vencido, parcela de dívida
  terminando em até 6 meses. Topo mostra até 3; os de uma meta aparecem nos detalhes dela. Cada ponto
  tem ação real (`InsightAction`: editar prazo, comparar cenários no chat, Dívidas, Agenda, lançar renda).
- **IA**: a leitura fixa por meta saiu (`goalInsights`/`ensureGoalInsights`/`GOAL_INSIGHT_LABELS`
  removidos). "Analisar com IA" (planejamento inteiro ou uma meta) manda `GoalPlanning.factsBlock`
  (confirmado × projeção × dados que o app não tem, cenários +6/+12 meses já calculados, pontos que o
  usuário já vê) para `AiPromptBuilder.goalsPlanAnalysis`/`goalAnalysis` (`AiTask.GOALS_PLAN`/
  `GOAL_INSIGHT`). Resposta: até 3 linhas "ação | porquê", "Pergunta:" quando falta dado, ou `NADA`.
  Passa por `ScenarioReplyGuard`: valor ou data fora dos fatos descarta a resposta. Memoizado pelos fatos
  (`AiViewModel.analyzeGoals`, chave `PLAN_ANALYSIS_KEY` ou id da meta). Nenhuma chamada sem toque.
- **Tela**: card escuro com "Aportes mensais necessários", nomes, sobra prevista com barra de
  cobertura e "Faltam/Cabe", e o livre até o salário com "Entenda ›" (o `shortRecommendation` saiu:
  a dívida prioritária virou ponto de atenção). Card de meta recolhido: nome + selo, guardado / alvo +
  %, barra, "Meta: <prazo>" + "R$ X/mês", "Adicionar valor" e "Detalhes". Editar/Excluir foram para os
  detalhes. "Nada guardado ainda" saiu (o R$ 0 já diz).
- 175 testes JVM de `domain/` verdes (kotlinc avulso; `GoalPlanningTest` novo). **UI e Room não
  compilados aqui**: rodar `./gradlew assembleDebug testDebugUnitTest` no Android Studio.

Ciclo antes do primeiro salário (10/10/2026, mesmo branch):
- **Relato com print:** "Faltam R$ 1.500" até o salário com R$ 5,2 mil recebidos no mês (rescisão +
  VT). Causa: sem salário antes de hoje, `PayCycle.of` começava o ciclo **hoje**; tudo que entrou antes
  ficava fora, o saldo partia de zero e as faturas (já pagas, vencimento futuro) e o Picpay viravam falta.
- **Correção:** sem salário anterior, o ciclo começa no **dia 1º do mês** (`PayCycle.contaDesde`). O que
  entrou e saiu desde então forma o saldo de hoje. A regra "sobra do ciclo anterior não entra" continua
  valendo quando há salário anterior. A folha "Entenda este valor" diz desde quando soma.
- Teste `beforeFirstSalaryMoneyReceivedThisMonthCounts` com os números do relato (livre R$ 3.192, sem
  falta); conferido que falha com a regra antiga (saldo 0). 176 testes JVM de `domain/` verdes.
- Limite conhecido: dinheiro recebido no mês anterior, antes do primeiro salário, continua fora.

Dispensar pontos de atenção (10/10/2026, mesmo branch):
- **Relato:** o aviso "X e Y podem ser o mesmo gasto" não tinha saída; o usuário já tinha decidido manter as
  duas metas separadas. Agora todo ponto aberto tem um botão de dispensa ao lado da ação.
- Sobreposição: "Manter separadas", permanente (`GoalInsight.permanentDismiss`, chave
  `sobreposicao-<menor id>-<maior id>`, não muda com aporte). A IA recebe "DECISÃO DO USUÁRIO: são metas
  separadas" nos fatos. Os outros pontos: "Dispensar", com a chave `id|título`; como o título leva os
  números, o aviso volta se a situação mudar.
- Gravado em `FinaiPreferences.dismissedInsights`, lido no `combine` do `FinanceViewModel`
  (`GoalPlanning.visible`). "Mostrar dispensados (N)" na seção desfaz tudo; "Apagar todos os dados" limpa.
- 178 testes JVM de `domain/` verdes. UI não compilada aqui.

Objetivos mais limpos (10/10/2026, branch `claude/exciting-meitner-5ptbtq`):
- **Card escuro do topo reordenado:** primeiro "Livre até o salário · dd/MM" (ou "Falta…") com
  "Entenda ›"; embaixo, no máximo **uma** recomendação: o ponto mais grave entre falta prevista,
  dívida antes das metas e pagamento antes da próxima entrada (`GoalPlanning.isPlanTip`), que abre
  porquê/ação/dispensa ao tocar. Depois uma linha "Metas pedem × Sobra prevista" com barra e
  "Faltam/Cabe". Nomes por meta, horizonte da média, salário estimado, metas vencidas e "Comparar
  cenários" ficam em "Ver planejamento". "Analisar com IA" saiu da seção de pontos e foi para o
  rodapé do card; a análise aparece num bloco próprio, com "Fechar".
- **Sem repetição:** o ponto que vira recomendação do card e o "conflito" (`GoalPlanning.CONFLICT_ID`,
  já dito pela linha da sobra) não aparecem em "Pontos de atenção". A seção some quando não sobra
  nenhum ponto (antes mostrava "Nada pede atenção agora").
- **Card da meta mais baixo:** nome + selo; "R$ X de R$ Y" e % na mesma linha; barra; "Até <prazo>"
  e "R$ Z/mês". Os dois botões de 48 dp viraram "+ Adicionar valor" e um chevron; tocar no card
  também abre os detalhes. Detalhes: porquê do selo (`headline`), números, `Goal.planShort`
  (`FinancialPlan.goalNoteShort`, uma linha, no lugar do `goalNote` longo, que continua indo para a
  IA/chat), "Simular aporte" (o antigo "Simular cenários", mesmo destino) e "Analisar com IA" /
  "Ocultar análise". A análise perdeu o rodapé "Feita só com os números…"; "NADA" vira "Nada novo
  além do que já está na tela." e "Atualizar" só aparece como "Tentar de novo" quando falhou (a
  análise é memorizada pelos números, então refazer com os mesmos dados não chamava a IA).
- **Status sem renda cadastrada corrigido:** a projeção só tinha saídas e a meta saía "Atrasado"
  por falta de dado. `GoalPace.of(..., capacityKnown)`: sem renda, nada guardado = Não iniciado
  (Atenção com prazo perto); com valor guardado = Atenção ("Sem renda cadastrada, não dá para
  confirmar o ritmo"), nunca No ritmo; prazo vencido continua Atrasado. A "sobra prevista até o
  prazo" não aparece nos detalhes sem renda.
- 164 testes JVM de `domain/` verdes (kotlinc avulso). `GoalsScreen.kt` passou pela análise de
  tipos do kotlinc 1.9.22 contra Compose Desktop 1.6.0 (sem o plugin do Compose; os únicos erros
  foram dos ícones da biblioteca estendida, não baixada, em código que não mudou). **Gradle Android
  não rodado** (sem acesso a dl.google.com): rodar `./gradlew assembleDebug testDebugUnitTest`.

Novo design de aporte, novo objetivo e edição (10/10/2026, referências em `uploads/design-metas`):
- **Registrar aporte** (`ui/components/GoalContributionSheet.kt`, ref. 1a): folha sobre a tela desfocada
  (`Modifier.blur` no conteúdo em `FinaiApp`, Android 12+), −/+, controle deslizante com halo e balão,
  atalhos e prévia ("vai para R$ X · cobre N dias"/"% da meta"). Confirmação na mesma folha: check com
  dois anéis estáticos, contagem de R$ 0 ao aporte e barra/percentual do antigo ao novo, 1 s, ease-out
  cubic (`EaseOutCubic`), começando depois do fade de entrada; "Desfazer" tira o valor
  (`FinanceViewModel.desfazerAporte`). A comemoração de meta concluída espera o "Concluir"
  (`releaseContributionCelebration`), para não cobrir a confirmação. `contribuirParaObjetivo` virou
  `registrarAporte` (centavos).
- **Novo objetivo** (`GoalCreateScreen.kt`, ref. 1b): tipo (Viagem/Compra/Reserva/Outro) e nome com
  sugestões → valor (R$ 500–50.000) e já guardado → prazo (1–60 meses, linear como a referência) com
  aporte mensal e selo Folgado/Apertado/Não cabe/Sem renda contra a sobra média de `GoalsOverview` →
  "Objetivo criado". Reserva tem o interruptor "Reserva contínua" no passo 2; aí o passo 3 vira
  "Quanto por mês?" (aporte planejado opcional). Descrição só na edição.
- **Editar objetivo** (`GoalEditScreen.kt`, ref. 1c): chips de todos os objetivos (ordem fixa por
  id), prévia, campos em cartões, "O que vai mudar" (`GoalFlow.changes`), "Salvar · N alterações",
  aviso "Alterações salvas" e fica na tela. Trocar de objetivo/voltar com alteração pendente pede
  confirmação.
- Regras em `domain/GoalFlow.kt` (`GoalFlowTest`): faixas dos controles, prazo, aporte necessário,
  encaixe na sobra, cobertura da reserva (gasto médio diário = média das saídas de `MonthCashFlow`
  no mês atual e nos dois anteriores ÷ 30) e textos. Peças visuais em `GoalFlowKit.kt` (`GoalUi`:
  no escuro, as cores das referências; no claro, o mesmo layout com as superfícies claras).
  `AddGoalDialog`/`ContributionDialog` removidos.
- 265 testes JVM verdes. Conferido no emulador Pixel 6 API 34 nos dois temas: as três telas, arraste
  com halo, confirmação, Desfazer, aviso de salvo e a contagem (gravação de tela). Não testado no celular.

Agenda sequencial (10/10/2026, branch `claude/youthful-volta-00b7pa`):
- **Seletor Mensal | Sequencial** no topo da Agenda (`AgendaModeTabs`, estado em
  `FinaiUiState.agendaSequential`; "Ver na Agenda" de outras telas volta para a mensal). A mensal
  não mudou.
- **`domain/CashFlowTimeline.kt`** monta a sequencial **sem conta própria**: o ciclo atual é o
  `plan.cycle` do `FinancialPlan`, os seguintes vêm de `PeriodProjection.projectCycles` (extraído
  do simulador de compra, que passou a usar a mesma função) e o anterior é `PayCycle.of` na véspera
  do último salário, só com o realizado. Daqui saem ordem (`PayCycle.ordered`, agora público),
  saldo depois de cada movimento, estado visto de hoje (`MovementStatus`) e a marca do menor saldo.
  `CycleEntry` ganhou `source` (lançamento, conta ou parcela) e `movedFrom`.
- **"Livre até o salário" conferido:** é o menor saldo de fim de dia de hoje até a véspera do
  salário, com todas as entradas e saídas do intervalo. A fórmula virou `PayCycle.availableCents`
  (o `FinancialPlan` lê dali). O saldo recomeça a cada salário; a sobra do ciclo aparece no rodapé.
- **Mudança de regra no `PayCycle`:** conta paga (ou recebida) antes do vencimento conta **hoje**
  (`movedFrom` = vencimento), porque o dinheiro já saiu; a mensal continua pelo vencimento.
  `PayCycle.of(..., asOf)` evita que ela reapareça num ciclo projetado. Um teste antigo
  (`beforeFirstSalaryMoneyReceivedThisMonthCounts`) mudou o saldo de hoje esperado; o livre não mudou.
- UI em `ui/screens/agenda/SequentialAgenda.kt`: resumo do ciclo (livre, saldo hoje, a receber,
  a pagar, sobra no fim), ciclos com cabeçalho, divisor de mês sem zerar saldo, marca "Hoje",
  salário destacado, selo "Menor saldo", rodapé com a sobra. Tocar na conta alterna paga; na
  parcela mais antiga em aberto pede confirmação e paga. Sem renda: aviso + "Informar renda" e a
  lista sem saldo. Ciclo anterior e ciclos além do próximo ficam atrás de "Ver…".
- **IA:** `CashFlowTimeline.aiBlock()` vai no resumo do chat (`FinanceUiState.aiCashFlowBlock`):
  quanto entrou, já saiu e vai sair do ciclo, % comprometido, saldo de hoje, os próximos
  movimentos com o saldo depois de cada um, menor saldo, livre, sobra e o próximo ciclo. O prompt
  do chat manda usar isso, não o balanço do mês. "Se eu gastar R$ 500 hoje" agora é simulado
  (Pix/débito hoje, dito na resposta) pelo `ScenarioSimulator`, em vez de perguntar a forma.
- Testes: `CashFlowTimelineTest` (13, cenário 30/10 → fatura 12/11 → 30/11 com despesas no meio,
  fatura paga adiantada, parcela paga, ciclo seguinte, itens de fatura/transferência/meta, ciclo
  anterior, sem renda, bloco da IA, "gastar hoje"). 245 testes JVM de `domain/` verdes com kotlinc
  avulso. `AgendaScreen.kt`/`SequentialAgenda.kt` passaram na análise de tipos contra Compose
  Desktop 1.6.0; ViewModels e `FinaiApp` revisados à mão. **Gradle Android não rodado** (sem
  acesso a dl.google.com): rodar `./gradlew assembleDebug testDebugUnitTest` e olhar a tela nos
  dois temas.

Parcelamentos: cartão compacto na Agenda + tela própria (10/10/2026, referência em `uploads/design-parcelas`):
- **`domain/InstallmentsSummary.kt`** (Kotlin puro, `InstallmentsSummaryTest`) só agrupa o que
  `CardPurchase`/`salvarCompraCartao` já gravam (parcela = `TransacaoEntity` com `compraId`, na fatura do
  mês). Mês da parcela = vencimento da fatura; paga = conta da fatura paga (mesma regra da Agenda).
  Nada gravado, e as parcelas continuam dentro da fatura na linha do tempo: o cartão só resume.
  Parcelas de fatura **importada** ("(01/03)", "PARC 3/10", sem `compraId`, lidas por `InvoiceSummary.installmentOf`)
  também entram: faturas de meses diferentes da mesma compra (nome, cartão, nº de parcelas, mês da 1ª, valor)
  viram uma compra; parcelas antes da primeira fatura importada contam como pagas e as depois da última são
  **estimadas** (mesmo valor, mês a mês, avisado na tela). Importar a fatura seguinte troca a estimada pela real.
- Agenda (mensal): o antigo `InstallmentsOverview` (removido) virou `InstallmentsAgendaCard`, abaixo dos
  totais: "R$ X neste mês · N compras" do mês navegado + miniatura dos 5 meses seguintes. Some sem parcela
  no mês e sem compra ativa.
- `ui/screens/installments/InstallmentsScreen.kt`: camada por cima de tudo (`showInstallments` em `FinaiApp`),
  entrando da direita, como a fatura. Foi rota do NavHost, mas a topbar do app sumia na troca e a Agenda pulava
  (glitch relatado). `FinaiSettingsTopBar` ganhou `subtitle`. Conteúdo: total em
  aberto, parcelas restantes, "livre a partir de", gráfico "Comprometido por mês" (em aberto, tocável; > 6
  meses rola de lado) e as compras ativas por valor em aberto (traço por parcela; > 24 parcelas vira barra).
- Build e testes JVM verdes; conferido no emulador Pixel 6 API 34 (tema escuro): cartão, tela, seleção de
  mês e voltar do sistema. Tema claro e telas estreitas não conferidos.

Barra de navegação de vidro (10/10/2026, branch `claude/nav-vidro-3a`; playbook em
`uploads/design-nav/finai-nav-playbook.pdf`):
- **`ui/components/FinaiBottomNav.kt` reescrito** no design 3a: pílula flutuante (12 dp das
  laterais, 16 dp + inset da navegação acima da base), 64 dp expandida / 52 dp recolhida com
  escala 0,94, quatro abas + "+" (56 × altura − 14). Todas as medidas, curvas e durações ficam
  em `FinaiNavBarSpec`. Indicador: `Animatable` com mola (amortecimento 0,6, rigidez 380) e um
  coletor só, para toques seguidos partirem da posição e velocidade atuais; esticar
  1,22 × 0,86 em 280 ms, voltando aos 240 ms. Altura, escala e posição do indicador são lidas
  só em layout/desenho (sem recompor por quadro). Abas com `Role.Tab` e o nome lido mesmo
  recolhida; "+" e abas sem ripple, escala 0,92 ao pressionar. Tocar na aba ativa só expande.
- **Vidro próprio, sem Haze** (`ui/components/GlassBackdrop.kt`): o Haze 0.7.x (o único
  compatível com o Compose 1.6) não tem saturação, só desfoca na API 32+ e subiria o Compose e
  o core-ktx do app. O `glassSource` grava as telas num `RenderNode`; a barra desenha esse nó
  num segundo nó com `RenderEffect` (blur 22 dp + saturação 180%). **Dois achados no
  emulador:** (1) o nó com efeito vira camada em cache no HWUI e não é refeito quando só o
  conteúdo muda, por isso a fonte regrava o efeito a cada quadro dela; (2) converter os 22 dp
  para o "sigma do CSS" dava raio de ~113 px, e o blur saía **vazio** (sem erro). Ficou o raio
  22 dp direto, como o Haze faria com o valor do playbook. API < 31: tinta #27272A a 92%, com
  borda e brilho; a sombra (y 12, blur 32, preto 45%, desenhada só por fora da pílula) só
  existe na API 28+. Campos `RenderNode` são `Any?` para nada carregado na API 26–30 depender
  do tipo.
- **Recolher ao rolar** (`ui/components/NavBarCollapse.kt`, `NavBarCollapseStateTest` JVM): um
  `NestedScrollConnection` em volta do `NavHost` cobre todas as telas. Conta só a rolagem
  consumida (overscroll não conta) e exige 6 dp seguidos na mesma direção, com a contagem
  zerada a cada troca, para não piscar. Trocar de tela volta expandida. Animações do sistema
  desligadas = nunca recolhe e tudo troca direto. Teclado aberto esconde a barra
  (`derivedStateOf` sobre o inset, sem recompor o app a cada quadro do teclado).
- **Decisões do usuário:** vidro escuro nos dois temas, com o degradê da base (130 dp,
  85% → 0) na cor de fundo do tema; as abas continuam restaurando a posição de rolagem (o
  playbook dizia "começa no topo"). A distância do topo é contada desde a troca de tela, então
  numa aba restaurada já rolada a barra só recolhe depois de mais 60 dp.
- `ScreenContentPadding` virou getter `@Composable`: 140 dp + inset da navegação. A barra de
  confirmação da importação, o aviso de erro de gravação e o menu do "+" passaram a somar o inset.
- 286 testes JVM verdes. Conferido no emulador Pixel 6 API 34 (tema escuro) em 360, 412 e
  480 dp: vidro, recolher/expandir, troca de aba quadro a quadro (overshoot contido na pílula)
  e animações desligadas. **Não conferido:** API < 31 (o AVD API 27 não subiu por falta de
  memória), tema claro, TalkBack, celular. `lintDebug` falha com 5 erros que já existiam no
  `main` (`PathParser` restrito, BOM, `AnimatedContent`), nenhum nos arquivos novos.

Cabeçalho 4a (10/10/2026, branch `claude/youthful-cori-f2x03u`; playbook em
`uploads/design-header/finai-header-playbook.pdf`):
- **`ui/components/FinaiPageHeader.kt` (novo)** substitui o `FinaiTopBar` (removido): símbolo
  oficial (`finai_mark`, 30 dp, raio 10) à esquerda, sino e engrenagem (traço 2 dp, #D4D4D8,
  desenho do Lucide) e o orbe do Assistente (radial #34D399 → #047857, brilho 18 dp a 35%,
  escala 0,92 com mola ao pressionar). 56 dp abaixo da status bar, 18/14 dp de lado, 6 dp
  visíveis entre botões (toque de 48 dp, visual de 40 dp, passo de 46 dp). Medidas em
  `PageHeaderSpec`; contas da transição em `PageHeaderMotion` (`PageHeaderMotionTest`, JVM).
- **Fica por cima do conteúdo**: o `FinaiApp` deixou de ser `Column(topbar, conteúdo)`; o
  conteúdo ocupa a tela e começa em status bar + 56 + 6 dp (`ScreenContentPadding`). O
  cabeçalho fica **fora** do `glassSource` (senão entraria no próprio desfoque). Rolado
  (> 8 dp): `drawGlassRect` (novo em `GlassBackdrop.kt`, mesmo `RenderNode` da barra de baixo,
  blur 20 dp + saturação 160%) sob #09090B 72% e linha branca 5%, ligando em 300 ms. API < 31:
  #09090B 96%. A superfície só se registra na fonte enquanto o vidro aparece. Toque no vidro
  não atravessa para o card de baixo.
- **Títulos**: `PageTitle` (32 sp, 800, −0,04 em, heading) é o primeiro item de cada
  `LazyColumn`; o compacto (16 sp, 700) mora no cabeçalho. Os dois leem
  `p = clamp((rolagem − 10)/30)` só em `graphicsLayer` (rolar não recompõe). Rolagem =
  offset do item 0; passou dele, p = 1. Animações desligadas: só opacidade. Tocar no compacto
  volta a lista ao topo. Centralizado na largura da tela; quando isso o jogaria sobre os
  botões (360 dp), desliza para o espaço livre, e só então corta com reticências.
- **Rolagem por aba**: as listas das quatro abas são criadas no `FinaiApp` (`tabLists`), para o
  cabeçalho ler a aba aberta no mesmo quadro da troca. Limites e Importação criam a própria a
  cada visita (`rememberSecondaryList`) e mostram a seta de voltar no lugar do símbolo. A
  barra de baixo continua com o `NestedScrollConnection` dela, sem mudança.
- **Ponto de notificação** (8 dp, #F43F5E, anel de 2 dp, sem número): avisos ainda não vistos.
  Abrir a central marca todos; aviso que some e volta conta como novo. Guardado só em
  `rememberSaveable` (sem persistência nova), então reabrir o processo mostra o ponto de novo.
- Títulos: `FinaiDestination.screenLabel` virou `headerTitle` (Início, Agenda, Objetivos,
  Dívidas, Limites do mês, Importar fatura, Configurações). A saudação da Início virou o
  subtítulo do título grande. `FinaiSettingsTopBar` (Configurações, Parcelamentos) usa o mesmo
  cabeçalho, com seta, sem ações e sempre no estado rolado (fundo sólido).
- Tema claro: o mesmo layout com o fundo do tema a 72%/96%, linha preta 6% e ícones `TextBody`.
- **Validação**: Gradle Android não roda aqui (dl.google.com bloqueado). `FinaiPageHeader.kt`,
  `FinaiTopBar.kt` e o teste foram compilados com kotlinc 1.9.22 + plugin do Compose 1.5.8
  contra Compose Desktop 1.6.0 (4 testes verdes) e o cabeçalho foi renderizado com
  `ImageComposeScene` (Desktop 1.5.12) em 360/412/480 dp, nos dois temas, em 0/9/25/60 dp de
  rolagem. Sem blur nessa renderização (stub), sem toque/TalkBack. `FinaiApp` e as telas foram
  revisados à mão. **Rodar `./gradlew assembleDebug testDebugUnitTest`** e conferir no aparelho:
  vidro real, API < 31, TalkBack, troca de aba rolada, mola do assistente.

**Decisão (26/09/2026): o app é para uso pessoal, não vai ser publicado na Play
Store.** Isso fecha a Fase 6: os itens que só existiam por exigência da loja
(keystore de assinatura de produção, `targetSdk` mínimo da Play, ficha/imagens/
formulário de segurança de dados, política de privacidade em URL pública —
`RELEASE.md` §2, §3, §6) **não serão feitos**. `RELEASE.md` e `play-store/`
ficam no repo só como referência caso essa decisão mude. O teste em aparelho
físico foi feito pelo usuário nesta data; o feedback detalhado dele ainda não
foi registrado aqui — próxima sessão deve perguntar e anotar.

**Próximo passo:** nenhuma pendência de lançamento. Para instalar em uso
pessoal, `./gradlew assembleDebug` (ou `assembleRelease` sem
`keystore.properties`, que gera APK não assinado) já basta — ver a nota em
`planning.md` §9 Fase 6. Se houver trabalho de sessão anterior ainda não
commitado no working tree, resolver isso primeiro (ver passo 2 de "Como
retomar uma sessão" abaixo).

