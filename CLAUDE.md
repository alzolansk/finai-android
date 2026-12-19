# FinAI Android — guia para sessões do Claude Code

Leia isto primeiro em toda sessão nova. Este arquivo diz *onde estamos* e *como trabalhar no repo*.
O que construir e por quê está em `planning.md` (fases 0–7) e `planning-v2.md` (v2, fases 0–11).
O histórico detalhado de cada entrega (causas de bugs, decisões, o que foi e não foi validado)
está em `docs/HISTORICO.md`: consulte a seção do assunto antes de mexer numa área, não leia inteiro.

## Estado atual (19/12/2026)

App de finanças pessoais, **uso pessoal** (não vai para a Play Store; `RELEASE.md` e `play-store/`
são só referência). Kotlin + Compose, Room **v22** (`FINAI_DB_VERSION`), `minSdk` 26, `targetSdk` 34.
Navegação: Hoje · Agenda · [+] · Gastos · Planos, com Caixa e Assistente no cabeçalho.

**Última entrega: melhorias pós check-up (no `main` desde 16/11).**
700 testes JVM, `assemblePessoal` e `compileDebugAndroidTestKotlin` verdes. O que entrou:
- **Conciliação:** o campo do saldo guarda só os dígitos e desenha a máscara por cima (`CentsMask`);
  reescrever o texto a cada tecla reiniciava o teclado (o "FinAI isn't responding" de 08/11).
  Com mais de uma conta, compara com o saldo da conta escolhida (`AccountBalance.byAccount`; o que
  não diz a conta fica na conta da renda principal).
- **Posso comprar?:** a estimativa do dia a dia aparece ao lado do veredito
  (`PurchaseOption.worstWithEstimate`, `estimateNote`), sem mudá-lo. Fecha a contradição com o
  "quanto posso guardar".
- **Assistente:** `comprar_cartao` (`CardEntries`, `RowChange.CardBuy`) grava pelo caminho do
  formulário, sempre com o sim; "em 3x" sem cartão dito pergunta o cartão ou "Não foi no cartão".
  Chamada de ferramenta lida de bloco de código, JSON em várias linhas ou aninhado
  (`AssistantTools.callObject`). **Function calling nativo não foi feito de propósito:** os modelos
  gratuitos da fila (o Gemma do OpenRouter, por exemplo) não aceitam `tools`, e a linha JSON é o
  que funciona nos cinco provedores.
- **IA:** `AiRouter` espera 50 s por provedor num escopo próprio (o `HttpURLConnection` não limita
  DNS); sem resposta nem erro, desiste em vez de tentar os outros.
- **Notificações:** mensagem de app escolhido com valor e formato desconhecido vira sugestão
  `MovementKind.Unrecognized` para revisão ("É um gasto" / "É uma entrada") em vez de sumir.
  Não aprende o formato: cada mensagem nova é perguntada de novo.
- **Metas:** `GoalRhythm` (aportes dos últimos 3 meses contra o que a meta pede). Selo "Em dia" só
  para quem guarda o que a meta pede; senão "Sem aporte recente" ou "Abaixo do ritmo".
- **Caixa:** `RecurringSuggestions` sugere conta fixa (mesmo lugar, uma vez por mês, valor e dia
  parecidos): "Tornar fixo" marca o lançamento mais recente como recorrente; "Não é fixo" não volta.
- **Backup automático** (`data/backup/AutoBackup.kt`): uma cópia por dia na pasta escolhida (SAF),
  7 mais recentes; app vazio não sobrescreve. Configurações → Privacidade e dados.
- **Widget** "Livre até o salário" (`data/widget/FreeWidget.kt`, RemoteViews) com atalho de lançar.
- **Bloqueio do app** (`ui/components/AppLock.kt`): biometria ou senha do aparelho, sem biblioteca
  nova; volta a pedir depois de 60 s fora. Com ele ligado o widget esconde o valor.
  **Correção de 16/11:** o app fechava ao abrir com o bloqueio ligado (`SecurityException: Must
  have USE_BIOMETRIC permission`). O `BiometricPrompt` do sistema exige essa permissão no manifesto
  (a biblioteca androidx a traria junto; aqui não há biblioteca). Agora está declarada e
  `promptUnlock` nunca lança: cai para a tela de senha do aparelho e, sem ela, abre. Reproduzido e
  conferido no emulador com PIN (abre o diálogo, a senha desbloqueia). Lição: função que depende
  de senha no aparelho tem de ser testada num emulador com senha.
- **Visão do ano** (`domain/closing/YearOverview.kt`): em Gastos › ano, a sobra de cada mês e as
  categorias que mais mudaram.

**Conferido no emulador (Pixel 6 API 34, 16/11):** o app abre com o APK novo; digitar o saldo na
conciliação não trava ("123456", apagar, "7" = "1.234,57"); o saldo por conta, a visão do ano em
Gastos, os selos de ritmo em Planos e as seções Bloqueio e Backup automático aparecem; o widget
está registrado. 21 testes instrumentados verdes: `FinaiDatabaseMigrationTest`, migrações 17→22
(primeira execução), `AssistantIncomeActionsTest`, `CardPurchaseRepositoryTest`, `HomeV2Test`.

**Não validado:** no celular, nada desta entrega nem das três anteriores do assistente (janela de
fontes, chat novo, parcelado fora do cartão). No emulador não foram exercitados: a compra no cartão
pelo chat, gravar o backup numa pasta, a biometria em si (só a senha foi testada), cancelar o diálogo de desbloqueio, o widget
na tela inicial, a sugestão de conta fixa e a notificação não reconhecida. Notificação real de
banco e chave real de IA nunca foram testadas. O executor do assistente contra o Room segue sem
teste instrumentado.

**FinAI Web (pasta `web/`, 16/11, commitado em 29/11).** React + TypeScript + Vite, IndexedDB, PWA offline.
Guia próprio em `web/README.md` (como rodar, organização, inventário de controles, o que falta).
- O motor de saldo/projeção/livre e o importador foram **portados** para TypeScript (`web/src/domain/`),
  não compartilhados. A paridade é garantida por cenários: `app/src/test/.../web/WebGoldenScenariosTest.kt`
  grava backup + números do Kotlin em `web/tests/golden/`, e `web/tests/golden.test.ts` exige igualdade
  até o centavo. **Mudou regra em `domain/balance`, `domain/projection`, `MonthCashFlow`,
  `CashFlowTimeline.monthMovements`, `RecurringSeries`, `DebtSchedule` ou no `BackupCodec`? Regenere os
  cenários e rode `npm test` em `web/`.**
- Conferido no navegador (16/11): importar backup (números iguais aos do Android), fatura de exemplo em
  CSV/XLSX/PDF/foto por OCR, revisão com categoria corrigida, fatura na Agenda, agente respondendo
  transporte da fatura (R$ 23,45) e abrindo a linha, lançar pelo agente + desfazer com Hoje e Agenda
  voltando, celular (375 px) e modo offline do build.
- **Não feito:** sincronização Android↔web ("Conectar Android"), reembolsos, reserva para contas
  grandes, fechamento do mês, edição da divisão do salário. **Não validado:** provedor de IA ao vivo
  (sem chave nesta máquina), backup real do celular (testado com backups gerados pelo `BackupCodec`),
  "O que mudou no meu dinheiro?" (precisa de um segundo dia de uso).

**FinAI iOS (pasta `ios/`, 29/11, Fases 0 e 2).** Plano completo, da Fundação à 1.0, em
`planning-ios.md`; guia em `ios/README.md`. Expo SDK 58 + React Native + TypeScript + Expo Router,
**sem Mac e sem pagar**: Expo Go no dia a dia, `.ipa` sem assinatura do workflow
`.github/workflows/ios-ipa.yml` (Mac do GitHub, grátis em repo público) assinado pelo Sideloadly com
Apple ID grátis. Sem EAS.
- O motor é o do web (`@domain/*` → `web/src/domain`), **compartilhado, não copiado**: porta nova do
  Kotlin entra lá, com cenário golden. O `ios/metro.config.js` observa a pasta e resolve o `fflate`
  pelo `ios/node_modules`.
- Fase 0: tema claro/escuro e Inter do Android, abas Hoje · Agenda · + · Gastos · Planos, Caixa,
  Assistente, Configurações (tema), Lançar em folha.
- Fase 2: SQLite (`ios/src/data/`, uma tabela por entidade, migração por `PRAGMA user_version`),
  Zustand (`ios/src/state/app.ts`), primeiro uso (backup do Android, do zero, demonstração em banco
  separado), exportar/importar backup, desfazer (aviso e histórico em Configurações). **Os comandos
  também são compartilhados:** `web/src/data/draft.ts` (rascunho, `runAction`, `planUndo`) e
  `commands.ts` servem ao IndexedDB do web e ao SQLite do iOS (`@data/*`); o cadastro inicial virou
  o comando `initialSetup`. Mudou regra de gravar/desfazer? É no `draft.ts`, e valem `npm test` nas duas pastas.
- Conferido: `tsc`, lint, `npm test` (22 testes da camada SQLite sobre `node:sqlite`, incluindo os
  seis backups do Kotlin com o mesmo livre depois de gravar e reabrir), `expo export --platform ios`
  e, no navegador (390 px): começar do zero, recarregar mantendo, desfazer pelo histórico,
  demonstração e importar um backup do Android pela tela. **Não validado:** nada no iPhone (Expo Go
  e `.ipa`), a folha de compartilhar e o seletor de Arquivos nativos, backup real do celular.
  Bundle id `com.finai.app.ios` não muda nunca.
- **Fase 4, Carteira (30/11):** contas com tipo e cartões com fechamento e vencimento em
  `web/src/domain/wallet.ts` (compartilhado). Conta ou cartão sem registro aparece derivado, então
  backup do Android abre igual e os golden não mudam. Compra cai na fatura pelo fechamento;
  investimento e vale-refeição ficam fora do saldo em conta e do livre (D5; D7 ainda a confirmar).
  **Todo número do livre no iOS e no web passa por `engine(s)`/`spendable(s)`, não por
  `s.contas, s.transacoes, s.dividas` direto.** Pagar fatura grava `pagoCom`. SQLite e IndexedDB
  na versão 2. Conferido: 117 testes web, 31 iOS, telas e gravações no navegador (390 px).
  **Não validado:** nada no iPhone; a ida e volta de um backup pelo Android (perde tipos e dias).
- **Fase 5, Início (30/11):** motor em `web/src/domain/home.ts` (compartilhado): saldo hoje ·
  menor saldo · depois do salário, gráfico Semana · Mês · 3 meses · Ano, visão do ano, próximos
  compromissos com pagar/reabrir, conta fixa, coach, fechamento do mês e o "Para você saber"
  (portas de `HomeWeek`, `HomeCoach`, `YearOverview`, `RecurringSuggestions`, `InboxCatalog`).
  **A dispensa de aviso fica em `meta.preservado.avisos`, no formato do Android** (vai e volta no
  backup). Conferido: 144 testes web, 39 iOS, telas e ações no navegador (390 px, claro e escuro).
  **Pendente:** regerar os golden no PC para a visão do ano entrar na comparação (o Kotlin já grava;
  aqui não há SDK do Android); nada no iPhone.
- **Fase 6, Lançar e Transações (30/11):** folha "Novo lançamento" de verdade (frase pelo intérprete
  do web em `@agent/*`, cartão de 1 a 24 parcelas, repetir por N meses, conta a pagar, efeito no livre,
  Editar e Duplicar), Transações com busca, filtros e compra parcelada numa linha, detalhe com mudar
  categoria aprendendo a regra e excluir com o efeito no livre. Motor em `web/src/domain/transactions.ts`;
  comandos `recategorize`, `learnCategory`, `addEntry` com `recorrenteAte`. Conferido: 161 testes web,
  45 iOS, o roteiro inteiro no navegador. **Não validado:** nada no iPhone.
- **Fase 7, Planejar › Fluxo e simulador (01/12):** motor em `web/src/domain/plan.ts` (compartilhado):
  calendário do mês com o saldo ao fim do dia, projeção em degraus até o fim do mês seguinte com a
  margem e o dia mais apertado, **comprometimento da renda** (regra nova: faturas, contas, gastos fixos
  e parcelas de dívidas contra a renda que se repete; aviso acima de 60%), simulador (porta do
  `PurchaseSimulatorV2`; parcelas pelos vencimentos de `resolveInvoice`, então simular e gravar dão os
  mesmos números) e lista de desejos (o web passou a usar a do motor). "Fiz a compra: lançar" abre o
  "+" preenchido; o sim é o salvar. Conferido: 179 testes web, 53 iOS, as telas no navegador (390 px,
  claro e escuro). **Não validado:** nada no iPhone.

- **Revisão do Lançar (01/12, antes da Fase 8):** a folha do "+" segue o formulário do Android
  (faixa de categorias com ícone, valor no centro, teclado e salvar fixos embaixo, pílulas com painel)
  e a barra de parcelas de 1 a 24 anda de uma em uma devagar e pula entre 3, 6, 10, 12, 18 e 24
  rápido. "Escrever ou ditar" (pílula do topo ou toque longo no "+") abre a tela da bolha: o texto
  dentro dela, a bolha pensando e o cartão "Entendi assim" com Salvar e Ajustar. A bolha é uma gota
  de água em Skia com shader de refração (as letras entortam embaixo dela); no navegador, SVG até o
  CanvasKit carregar. A frase ainda passa pelo intérprete local; a Fase 9
  liga a IA no mesmo ponto. Campos e gravação em `ios/src/state/entry.ts`, compartilhados pelos dois
  jeitos. Conferido: 63 testes iOS e o roteiro no navegador. **Não validado:** nada no iPhone.

- **Fase 8, Planejar › Orçamento e Metas (01/12):** motor em `web/src/domain/budget.ts` e
  `goals.ts` (compartilhado; portas de `paceNote`, `LimitSuggestion`, `SubscriptionLines`,
  `GoalConflictResolver`, `GoalRhythm`, `DebtCalculator`, `DebtEntry`, `DebtPrepayment`, testadas com
  os casos dos testes Kotlin). Orçamento com gasto variável, selos Cabe/Atenção/Passou e "Restam",
  sugestão de limite e assinaturas com custo no ano ("sem uso" só com "Usei hoje"). Metas com o que
  pedem, conflito ("Manter" nos avisos, chave do Android), ritmo, **itens** (backup em `web.metas`),
  reserva contínua em **meses do custo essencial** (regra nova), dívidas com fim previsto, "Paguei a
  parcela", parcelados e a **sugestão de antecipar** com a maior renda extra prevista (não grava).
  Conferido: 207 testes web, 64 iOS e as telas e gravações no navegador (390 px, claro e escuro).
  **Não validado:** nada no iPhone; o web (`web/src/ui`) não tem as seções novas.

- **Fase 9, Intelligence (01/12):** o agente de `web/src/agent/` passou a ser compartilhado com o iOS
  (fala com um `AgentStore`; o IndexedDB do web ficou em `web/src/ui/provider-config.ts`). Respostas em
  cartão (`Reply.card`): livre, registro com Confirmar/Editar/Cancelar (no iOS todo lançamento pelo
  chat pede o sim: `confirmarLancamentos`), compra parcelada (`simulatePurchase`), metas (`goalsStatus`,
  agora no motor) e gastos que subiram (`web/src/domain/watches.ts`) com "Avisar aos 80%", que grava o
  acompanhamento de categoria do Android e aparece em "Para você saber". Chaves dos cinco provedores
  no Keychain (`ios/src/data/ai-keys.ts`), roteador com 50 s por provedor (`routedProvider`).
  Conferido: 224 testes web, 67 iOS, `expo export` iOS e o roteiro no navegador sem chave (390 px,
  claro e escuro). **Não validado:** nada no iPhone (teclado, ditado, Keychain), nenhuma chave real.
- **Barra de abas nativa no iPhone (01/12, D8 do `planning-ios.md`):** `NativeTabs` do Expo Router
  (vidro, lente e refração do iOS 26) com Início, Transações, Planejar e Intelligence; o círculo de
  Lançar/Simular é a aba `role="search"` (`(tabs)/acao.tsx` volta para a aba de origem e abre a folha).
  Perfil saiu da barra: botão no topo do Início, página `app/perfil.tsx`. Web e Android seguem com a
  barra desenhada, agora com 4 abas. **Não validado:** a barra nativa no iPhone (nem no Expo Go).
- **Fase 10, Perfil, segurança e notificações (02/12):** renda no **Nº dia útil** (`web/src/domain/workdays.ts`,
  feriados nacionais e dias sem banco; `Transacao.diaUtil` entra pelo `regularDate`, backup em `web.linhas`),
  "Minha renda" portada (`income.ts`, comando `saveIncome`, divisão em adiantamento e saldo), Perfil com nome
  (só no aparelho), margem − / +, categorias; bloqueio com Face ID (`expo-local-authentication`, nunca fecha
  o app); notificações locais agendadas ao abrir e sair (`notify.ts`: 9h às 21h, 2 por dia fora de
  vencimento, sempre com o livre, resumo de domingo; plugin sem push remoto); backup automático diário em
  Arquivos (7 cópias, app vazio não grava); CSV; valores por extenso no VoiceOver e contraste AA em teste.
  Conferido: 259 testes web, 118 iOS, `expo export` iOS e o roteiro no navegador (390 px, claro e escuro).
  **Não validado:** nada no iPhone (Face ID, notificação com o app fechado, pasta em Arquivos só no `.ipa`).

- **Fases 11 a 14 (02/12):** detalhe em `planning-ios.md` (Implementação de cada fase) e `docs/HISTORICO.md`.
  **11 Importar:** OFX no motor (`importer/ofx.ts`), leitura compartilhada com o web (`importer/read.ts`,
  PDF e OCR injetados), extrato de conta (`importStatement`), folha Importar com foto e "Compartilhar ›
  FinAI"; PDF e foto pelo módulo Swift `ios/modules/finai-native` (PDFKit, Vision). **12:** modelo da Apple
  no aparelho como primeiro provedor (`apple-ai.ts`, ligado fraco). **13:** resumo formatado no App Group
  (`state/glance.ts`), App Intents da Siri no alvo do app (`plugins/with-finai-intents.js`), widgets e Live
  Activity (`ios/targets/widget`, `@bacons/apple-targets`), relógio só com `FINAI_RELOGIO=1`. **14:**
  `docs/PARIDADE-IOS.md`, `release.test.ts` (2 anos de dados, backup estragado, troca de iPhone),
  `PRIVACY.md`. **O Swift só compila no Mac do GitHub** (workflow `ios-ipa.yml`, opções `extensoes` e
  `relogio`). Conferido: 264 testes web, 133 iOS, prebuild com os 4 alvos e o build no Actions.
  **Não validado:** nada no iPhone (PDF/foto, modelo da Apple, Siri, widgets, Live Activity, relógio, App
  Group com a conta grátis); a tag `ios-v1.0` espera a semana de uso.

- **Correções do uso no iPhone (02/12):** conta, fatura e parcela de dívida que venceram sem marcar
  apareciam como "Atrasado" sem lugar para pagar (o `homeWeek` começa em hoje). Agora `overdueCommitments`
  (`web/src/domain/home.ts`) põe "Em atraso" no Início e no Planejar › Fluxo; toda linha de conta ou
  parcela abre a folha de pagar, que passou a servir para conta, fatura e "Recebi", com **quando foi
  pago** (no vencimento, hoje ou outra data; `components/paid-on.tsx`). Meta e reserva ganharam
  "Quanto está guardado hoje" (`saveGoal` com `guardadoCentavos`, como o "Saldo atual" do Android:
  corrige o número sem criar movimento). 267 testes web, 134 iOS. **Não validado:** no iPhone.

- **Redesenho do iOS (19/12):** menos informação por tela, sem mudar páginas nem recursos. Ícones
  menores (padrão 18; linhas 15 em marca de 32), painéis sem contorno, títulos um degrau abaixo.
  **Início:** livre com "Em conta hoje" e "Como foi calculado?", depois "Próximos 7 dias" (atrasados
  primeiro), 2 avisos visíveis (dispensar virou texto), objetivos em uma linha e entradas e saídas
  por último com uma frase ("Neste mês, sobrou"). Saiu a faixa de três saldos (o "depois da renda"
  foi para a conta do livre). **Transações:** totais numa linha, período rolando de lado, selos
  dentro do subtítulo. Planejar com menos notas de rodapé. Lançar e Intelligence não mudaram.
  Conferido: `tsc`, lint, `npm test` e as telas no navegador (390 px, claro e escuro).
  **Não validado:** no iPhone.

- **Planejar por ciclo salarial e "Posso comprar?" com conselho (19/12):** Planejar › Fluxo tem
  "Por ciclo salarial" (de um recebimento da renda principal à véspera do próximo, atravessando
  meses) e "Mensal", com o consolidado primeiro: saldo inicial (não é receita), receitas, contas,
  aportes, saldo projetado; no período de hoje, saldo atual, provisionado, metas, margem e
  "disponível de verdade"; lançamentos por dia que abrem ao tocar; calendário depois. Motor em
  `web/src/domain/cycles.ts`. O simulador dá Confortável, Apertado ou Não recomendado
  (`purchaseAdvice`: fluxo lançado, dia a dia, metas e limite da categoria), o mesmo no
  Intelligence. Decisões em `planning.md` §11. **Não validado:** no iPhone; web e Android sem as
  telas novas.
- **Refinamento do planejamento (19/12):** "Comprometido com contas" (ainda na conta) separado de
  "Separado nas metas"; no Planejar, "Livre até dd/mm" (o do Início, no ciclo de hoje) e "Livre depois
  das metas". Aportes divididos pelos recebimentos do mês (automática pelo valor, um recebimento ou
  personalizada; `web/src/domain/split.ts`, `Meta.planejamento`, backup em `web.planejamento`), com o
  aporte parcial passando para o próximo ciclo do mês. Simulador sem os 20%/25%: critérios pela ordem
  das prioridades e "metas na compra" escolhido pelo usuário; gráfico pelo lançado e realista.
  "Capacidade de poupança antes dos gastos variáveis" sem estimativa. Explicações em ⓘ
  (`ios/src/components/info.tsx`). Decisões em `planning.md` §11. **Não validado:** no iPhone.
  Depois (19/12): o Início mostra o **livre depois das metas** como valor principal (o livre antes
  delas logo abaixo); o gráfico do simulador tem escala em reais e mostra os valores do mês tocado
  (`components/chart-scale.ts`); "Aportes por recebimento" em blocos com data, nome e valor de cada
  salário. Widget, Siri e notificações seguem com o livre antes das metas.

## Regras que continuam valendo

Decisões do usuário e do projeto. Não reabra sem pedir.
- **Cálculo é local; IA só escolhe ferramenta e explica.** Nenhuma escrita sem pedido explícito ou
  sim a uma proposta concreta. Série, exclusão, parcelado e compra no cartão sempre pedem sim.
- **Saldo contínuo:** não zera no salário nem na virada do mês (`domain/balance/`). O "livre" é o
  menor saldo previsto até a véspera da próxima renda, menos a margem de segurança (padrão R$ 300).
- **Recomendação não desconta do livre.** Aporte e pagamento só mudam o saldo quando registrados.
  O "livre depois das metas" (valor principal do Início e do Planejar) é outro número: tira o que as
  metas ainda pedem no período; o livre do motor (`freeToSpend`) continua sem descontar metas.
  Conta prevista é "comprometido", não "separado".
- **Número com a fonte "Agenda" é o saldo sem estimativa.** A estimativa do dia a dia aparece
  sempre à parte, com a fonte dela. Projeções, ciclos, calendário, livre, capacidade de poupança e
  conflito de metas nunca a descontam; só o "Posso comprar?" do iOS/web a usa (veredito e projeção
  realista, junto com metas e limite da categoria).
- **Avisos dispensados não voltam** (só se piorarem). Agenda sem caixinha: selo "Pago".
- **O formulário do "+" continua inteiro.** Jeitos novos de lançar entram ao lado.
- **Tema:** escolha só em Configurações; nenhum botão de tema em outro lugar.
- **Escrita das respostas do assistente:** frase completa, "margem de segurança", "dia mais
  apertado", plural certo (`Fmt.count`); método e ressalvas ficam em "Ver a conta".
- **Compose:** não usar retorno antecipado (`return@Column`) dentro de composable; não guardar
  token de `FinaiColors` em `val` fora da composição; listas sem `animateItemPlacement`.
- **Room:** migração nunca destrutiva; o `N.json` gerado pelo KSP é commitado.
- **APK:** `./gradlew assemblePessoal` gera `app/build/outputs/apk/pessoal/app-pessoal.apk`
  (minificado, chave de debug, só arm64). `versionCode` = número de commits: um APK de commit mais
  antigo não instala por cima.

## Pendências conhecidas

- `TransactionEntryFlowTest.transferRoomAndAgenda` (instrumentado) falha desde antes de 18/10.
- `lintDebug` tem 5 erros antigos (`PathParser` restrito, BOM, `AnimatedContent`).
- Saldo por conta: no Android, conta a pagar, fatura e parcela não guardam de qual conta saíram
  (iria exigir uma coluna nova); caem na conta principal, e a tela diz isso. iOS e web gravam
  `pagoCom` ao pagar.
- Antecipação de salário que cruza o mês cria recebimento avulso; regenerar "Minha renda" depois
  disso não foi analisado.
- Item de fatura pelo assistente só muda de categoria; valor e data, só pela fatura na Agenda.

## Como retomar uma sessão

1. Leia este arquivo. De `planning.md`, `planning-v2.md` e `docs/HISTORICO.md`, leia a parte
   da área em que vai mexer antes de propor a mudança.
2. Rode `git log --oneline -20` e `git status` pra ver o que já foi commitado e o
   que está pendente no working tree.
3. Se for continuar uma fase em andamento, procure por comentários `// TODO` e
   por divergências entre o código e a seção "Estado atual" acima — se algo aqui
   estiver desatualizado, corrija este arquivo como parte do trabalho.
4. Ao terminar uma entrega, **atualize a seção "Estado atual" acima** (curta: o que entrou,
   o que não foi validado) e acrescente o detalhe no topo de `docs/HISTORICO.md`. O guia
   precisa continuar curto: regra que deixa de valer sai; causa de bug e roteiro de teste
   vão para o histórico.
5. Perguntas que ficaram em aberto durante o trabalho (arquitetura, escopo, UX)
   devem ser resolvidas com o usuário e a resposta registrada em `planning.md`
   §11 ("Perguntas em aberto") — não deixe a resposta só na conversa.

## Convenções do projeto

- **Commits**: um commit por fase ou por sub-tarefa fechada dentro de uma fase,
  não um commit gigante no fim. Mensagem explica o *porquê* quando a escolha não
  é óbvia (ex.: por que um ViewModel único, por que essa versão do AGP).
- **Fixtures antes de lógica real**: ao implementar uma tela nova, comece pela UI
  com dados fixos (como a Fase 0), só then plugue Room/cálculo real — mais fácil
  de revisar visualmente antes de misturar com lógica.
- **IA é só linguagem, cálculo é local** (planning.md §6): não chame nenhum provedor
  de IA para números que dá pra calcular em Kotlin puro. Isso é o que faz o app
  caber no free tier — não regrida nisso "pra simplificar".
- **Privacidade por padrão** (planning.md §4): nenhum dado financeiro sai do
  aparelho sem necessidade; toda chamada de IA (`domain/AiPromptBuilder.kt`)
  minimiza o que entra no prompt e nunca envia documento original, nome
  completo, CPF ou nº de conta.
- **Sem chave de API em texto puro** — nunca commitar chave em código-fonte ou
  em `local.properties`/`gradle.properties` versionado. Desde a Fase 2 (e agora
  para os cinco provedores da Fase 3), toda chave fica em
  `EncryptedSharedPreferences`/Android Keystore (`data/prefs/AiKeyStore.kt`,
  planning.md §7.4), configurada pelo usuário via diálogo — nunca hardcoded.
- **Nunca fallback para modelo/tier pago** (planning.md §4/§9): cada adaptador em
  `data/ai/` hard-coda um `DEFAULT_MODEL` gratuito documentado com a fonte
  conferida; `AiRouter` só pula um provedor que falhou, nunca troca de modelo
  dentro dele. Antes de trocar qualquer `DEFAULT_MODEL`, confira a documentação
  atual do provedor (citada no comentário da constante) — nomes/gratuidade mudam
  sem aviso.

## Onde procurar o quê

- Requisitos, arquitetura, estratégia de IA, roadmap, critérios de aceite: `planning.md`; a v2 (navegação, saldo contínuo, Caixa, Gastos, Planos, assistente): `planning-v2.md` e `docs/PLANO-ASSISTENTE-FINANCEIRO.md`.
- Histórico de cada entrega: `docs/HISTORICO.md`. Estado e limites do assistente: `handoff.md`.
- Endurecimento e lançamento (Fase 6): `RELEASE.md` (build de release, assinatura,
  checklist da Play — tudo que depende do usuário está marcado **[VOCÊ]**),
  `PRIVACY.md` (o que sai do aparelho vs. o que fica), `play-store/` (ficha, data
  safety, política de privacidade), `app/proguard-rules.pro`, `util/FinaiLog.kt`
  (único ponto de log do app), `app/schemas/` (schema do Room por versão) e
  `androidTest/.../FinaiDatabaseMigrationTest.kt` (migração 1→4 com dados).
- Protótipo original (referência visual/copy, não para copiar estrutura de código):
  `project/FinAI Mobile.dc.html`, `project/support.js`, `project/ref/*.png`.
- Transcript de design (intenção por trás de cada decisão de UX): `chats/chat1.md`.
- Design tokens já extraídos: `app/src/main/java/com/finai/app/ui/theme/`.
- Cálculo real (Fase 1): `app/src/main/java/com/finai/app/domain/` — inclui
  `BillStatusCalculator` (status de conta derivado da data), `AlertCalculator`
  (eventos financeiros — sino da topbar e notificações, planning.md §3.9) e
  `BehaviorCoach` (padrões de gasto do coach comportamental, planning.md §3.1).
- Simulação de compra no chat: `domain/scenario/` (intenção, projeção por ciclo, simulador,
  perguntas, trava contra número inventado), ligada em `state/AppViewModel.kt`.
- Importação de fatura (Fase 4): `domain/importer/` (parsing, classificação,
  duplicata, recorrência — Kotlin puro, testável na JVM), `data/importer/`
  (Uri/OCR/PDF/planilha), `data/ai/ImportAiAssistant.kt` (o único ponto de IA da
  importação), `state/ImportViewModel.kt`, `ui/screens/importer/ImportScreen.kt`.
  Faturas de exemplo para teste manual e instrumentado: `samples/`.
- Dado real (Room): `data/local/`, `data/repository/` (`FinanceRepository` para os
  números, `ChatRepository` para o histórico do chat). O que resta em
  `data/fixtures/FinaiFixtures.kt` é só config de UI sem dado pessoal.
- Camada de IA (Fase 2/3): `data/ai/` — `AiProvider` (interface),
  `GeminiAiProvider`/`OpenAiCompatibleAiProvider`+4 subclasses (adaptadores),
  `AiRouter` (fallback), `ProviderUsageStore` (cota diária),
  `AiResponseCache` (cache em memória); `data/prefs/AiKeyStore.kt` (chaves, uma
  por provedor); `domain/AiPromptBuilder.kt` (prompts); `state/AiViewModel.kt`
  (goal insight/veredito/negociação/decisões + gestão das chaves) e o chat em
  `state/AppViewModel.kt`. Testes do roteador:
  `app/src/test/java/.../data/ai/AiRouterTest.kt`.
- Notificações proativas e coach (Fase 5): `data/work/FinanceCheckWorker.kt` (a rotina
  periódica, orquestra as camadas abaixo, nenhuma regra de detecção mora nele),
  `data/notifications/` (`NotificationContentBuilder` — texto; `FinaiNotifier` — entrega,
  único lugar que usa `NotificationManagerCompat`; `NotificationDedupeStore` — "não
  notificar o mesmo evento duas vezes no dia"; `FinaiNotificationChannels`),
  `FinaiApplication.kt` (agenda o Worker e cria os canais na subida do processo).
  Detecção continua em `domain/` (`AlertCalculator`, `BehaviorCoach`). Testes:
  `app/src/test/java/.../domain/{AlertCalculatorTest,BehaviorCoachTest}.kt` e
  `.../data/notifications/{NotificationContentBuilderTest,NotificationDedupeStoreTest}.kt`.
