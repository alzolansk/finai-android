# FinAI iOS — plano completo (da Fundação ao app pronto)

Criado em 29/11/2026. Este arquivo é para o iOS o que `planning.md` e `planning-v2.md` são para o
Android: o que construir, em que ordem, e quando cada fase está pronta. Atualize o **Status** ao
fechar cada fase.

**Reorganizado em 29/11 com o design Liquid Glass** ("FinAI for iOS — Protótipo Liquid Glass",
<https://claude.ai/artifact/3fn4yH6qxNGyBTd8Z8sFV4>). O design é a base de todas as telas daqui
para a frente; onde ele não dá para fazer, contradiz uma regra do projeto ou está com defeito, a
seção 4 diz o que fazemos no lugar.

## Status

| Fase | Situação |
|---|---|
| 0 · Fundação | feita (29/11); falta conferir no iPhone |
| 1 · Primeiro app instalado | não começada (depende de você instalar o `.ipa`) |
| 2 · Dados locais e migração do Android | feita (29/11); conferida no Node e no navegador, falta no iPhone |
| 3 · Sistema visual Liquid Glass e navegação | implementada (29/11). Revisão de 30/11 implementada e conferida no navegador. Novo aceite no iPhone pendente |
| 4 · Contas e cartões (Carteira) | implementada (30/11); conferida no Node e no navegador, falta no iPhone. D7 aguarda sua confirmação |
| 5 · Início | implementada (30/11); conferida no Node e no navegador, falta no iPhone. O cenário golden da visão do ano precisa ser regerado no PC (Gradle) |
| 6 · Lançar e Transações | implementada (30/11); conferida no Node e no navegador, falta no iPhone (P3: fluidez e teclado) |
| 7 · Planejar › Fluxo e simulador | implementada (01/12); conferida no Node e no navegador, falta no iPhone |
| 8 · Planejar › Orçamento e Metas | implementada (01/12); conferida no Node e no navegador, falta no iPhone |
| 9 · Intelligence | implementada (01/12); conferida no Node e no navegador sem chave de IA. Falta no iPhone, com teclado e ditado, e com uma chave real. Barra nativa do iOS (D8) a conferir no iPhone |
| 10 · Perfil, segurança e notificações | implementada (02/12); conferida no Node e no navegador. Falta no iPhone: Face ID, notificação chegando com o app fechado e o backup em Arquivos (este só no `.ipa`) |
| 11 · Importar fatura e extrato | implementada (02/12); conferida no Node e no navegador (CSV, XLSX, OFX). PDF e foto só no `.ipa` (módulo Swift) |
| 12 · Intelligence no aparelho | implementada (02/12); conferida no Node com modelo falso. Falta num iPhone com Apple Intelligence, em modo avião |
| 13 · Ecossistema Apple | implementada (02/12): Siri/Atalhos, automação da Carteira, widgets, Live Activity e relógio (opcional). Compilada no Mac do GitHub; falta instalar no iPhone |
| 14 · Finalização | implementada (02/12) no que não depende do iPhone: paridade em `docs/PARIDADE-IOS.md`, desempenho e robustez em teste, privacidade e docs. Falta a semana de uso e a tag `ios-v1.0` |

## 1. Decisões (não reabra sem pedir)

- **Uso pessoal, sem Mac, sem pagar.** Nada de App Store, TestFlight, EAS Build nem Apple Developer
  Program. O app é compilado num Mac da nuvem (GitHub Actions, grátis porque o repositório é
  público) como `.ipa` **sem assinatura**, e o **Sideloadly** assina com o Apple ID grátis na
  instalação, com renovação automática a cada 7 dias.
- **Dia a dia no Expo Go** (SDK 58 no iPhone): o código roda direto do PC, com recarga ao salvar.
  Não há cota no Expo Go. O `.ipa` serve para conferir o app "de verdade" e, a partir da Fase 11,
  para os módulos nativos que o Expo Go não tem.
- **Mesmo repositório, pasta `ios/`.** Expo + React Native + TypeScript + Expo Router.
- **Uma regra, um lugar:** o motor (`web/src/domain/`) e os comandos (`web/src/data/`) são
  **compartilhados** entre web e iOS, não copiados. Tudo o que for portado do Kotlin, ou for regra
  nova do design, entra em `web/src/domain/` com teste; o que existe no Android entra com cenário
  de paridade (`WebGoldenScenariosTest` → `web/tests/golden/`).
- **Mesmas regras do Android** (`CLAUDE.md` › "Regras que continuam valendo"): cálculo local, IA só
  escolhe ferramenta e explica, nenhuma escrita sem sim, saldo contínuo, livre = menor saldo até a
  véspera da renda − margem, recomendação não desconta do livre, avisos dispensados não voltam,
  formulário do "+" inteiro, tema só em Configurações (no iOS: Perfil › Aparência), nunca modelo pago.
- **Chave de IA no Keychain** (`expo-secure-store`), digitada pelo usuário. Sem backend.
- **Visual:** a partir da Fase 3, o design Liquid Glass é a base (seção 4).
- **Bundle id `com.finai.app.ios` fixo para sempre.** Trocar faz o reassinar instalar outro app e
  os dados ficam no antigo.

## 2. O que o iOS não permite (e o que fazemos no lugar)

| Android ou design | iOS |
|---|---|
| Ler notificação/SMS do banco | Impossível. Fase 13: automação do app **Atalhos** (gatilho "Transação" da Carteira, ou mensagem recebida) que chama um App Intent do FinAI. |
| Rotina periódica (`FinanceCheckWorker`) | Sem garantia de execução em segundo plano. Notificações **locais** agendadas sempre que o app abre ou vai para segundo plano. |
| Push remoto | Exige conta paga. Não usamos. |
| Backup automático numa pasta (SAF) | Cópia diária na pasta do app, visível em Arquivos › No meu iPhone › FinAI, mais "Compartilhar" para iCloud Drive. |
| "Backup no iCloud" do design | O contêiner do iCloud (iCloud Drive do app, CloudKit) exige conta paga. No lugar: a cópia diária acima, que também entra no **backup do iPhone no iCloud** quando ele está ligado nos Ajustes, e exportar para o iCloud Drive pela folha de compartilhar. |
| Avisos que supõem conexão com o banco ("PIX recebido? Vi no extrato", "débito automático às 18h") | Sem Open Finance nem servidor. Só vale para o que veio de extrato importado (OFX/CSV, Fase 11) ou de lançamento previsto. |
| Widget, Atalhos, Live Activity, Watch | Código Swift compilado na nuvem (Fase 13). Cada extensão gasta um dos 10 App IDs por semana da conta grátis. Watch é incerto com conta grátis. Live Activity só se atualiza com o app aberto (sem push). |

Limites da conta grátis: app expira em 7 dias (renovação automática do Sideloadly), no máximo
3 apps instalados assim, 10 App IDs por semana. O iPhone precisa do **Modo de Desenvolvedor**
(Ajustes › Privacidade e Segurança).

## 3. Arquitetura

```
ios/                      app Expo (SDK 58)
  src/app/                rotas (Expo Router). A partir da Fase 3: (tabs)/ Início · Transações ·
                          Planejar · Intelligence · Perfil, botão contextual ao lado da barra,
                          carteira (página), folhas: lancar, lancamento, filtros, importar,
                          simular, pagar-fatura, transferir
  src/theme/              tokens claro/escuro, tipografia, raios, receita do vidro
  src/components/         componentes base, vidro, folhas, teclado de valor, gráficos
  src/data/               SQLite (expo-sqlite): tabelas, migrações, snapshot, gravação numa
                          transação, backup (Fase 2)
  src/state/              estado da interface (Zustand): snapshot em memória + derivados
  src/native/             módulos Swift próprios (Fase 11 em diante)
web/src/domain/           motor compartilhado (saldo, projeção, livre, séries, dívidas,
                          backup, importador, consultas) — portas do Kotlin e regras novas
web/src/data/             comandos (as únicas funções que mudam dados) e o Draft, compartilhados
.github/workflows/ios-ipa.yml   build do .ipa sem assinatura no Mac da nuvem
```

- **Fluxo dos dados (igual ao web):** o snapshot inteiro fica em memória; cada ação do usuário,
  da importação ou do assistente vira um comando que edita um rascunho (`Draft`), e o rascunho é
  gravado no SQLite numa transação, com recibo antes/depois para desfazer e `rev` para invalidar
  proposta velha.
- **Testes:** o motor segue testado por `npm test` em `web/` (Vitest, golden do Kotlin). O iOS
  tem Jest para a camada SQLite, os comandos e os componentes com lógica.
- **Build:** `workflow_dispatch` ou tag `ios-v*` → `npm ci` → `expo prebuild -p ios` →
  `pod install` → `xcodebuild` Release, `CODE_SIGNING_ALLOWED=NO` → `Payload/FinAI.app` →
  `FinAI.ipa` (artefato do Actions e anexo da release da tag).

## 4. O design Liquid Glass

### 4.1 O que ele muda

- **Navegação:** cinco abas numa barra de vidro flutuante, **Início · Transações · Planejar ·
  Intelligence · Perfil**, e um botão redondo ao lado que muda com a aba (lançar em Início e
  Transações, simular compra em Planejar). A Carteira (contas e cartões) é uma página aberta do
  Início e do Perfil. Tudo o que grava abre numa folha (sheet) por cima da tela.
- **Para onde vai o que existe:** Hoje → Início; Agenda → Planejar › Fluxo e "Próximos
  compromissos" do Início; Gastos → Transações (lista) e Planejar › Orçamento; Planos →
  Planejar › Metas; Assistente → Intelligence; Configurações → Perfil; Caixa → "Para você saber"
  no Início (decisão D3).
- **Visual:** dados em superfícies sólidas; vidro só no que flutua (barra, botão contextual,
  busca, composer do Intelligence, folhas, avisos), nunca vidro sobre vidro. Marca na cor íris
  (`#4A3FDB` claro, `#A59DFF` escuro); verde só para dinheiro que entra; saída sem cor, com o
  sinal de menos. Fonte do sistema (SF Pro), número herói 58/700 com centavos menores, escala da
  Apple (34, 28, 22, 17, 15, 13, 11), algarismos tabulares, Dynamic Type até AX3. Gráfico de
  linha suave para o histórico e em degraus para o saldo futuro. Háptica e microinterações
  definidas; "Reduzir transparência" cai para superfície sólida e "Reduzir movimento" só esmaece.
- **Princípios:** um número por tela (o livre antes do saldo), detalhe sob demanda (tocar no
  número abre a conta), nada grava sozinho, cálculo é local. São os mesmos do Android.

### 4.2 Funções do design que o FinAI ainda não tem

| Função | Fase | Observação |
|---|---|---|
| Ocultar valores (olho no topo, "abrir com valores ocultos", VoiceOver lê "valor oculto") | 3 | Nova, só interface. |
| Saudação com o nome e perfil local | 10 | O nome fica no aparelho e nunca entra em prompt de IA. |
| Contas com tipo: corrente, dinheiro, **vale-refeição** (só mercado e restaurantes, recarga dia 1), **investimento** (Reserva) | 4 | **Arquitetura** (seção 6). |
| Cartão com **dia de fechamento**, vencimento e final do número | 4 | **Arquitetura**. Sem limite (D1). |
| Faturas por mês: fechada, aberta e futura prevista; parcelas por cartão | 4 | A fatura futura prevista é nova (parcelas e assinaturas já lançadas). |
| Compra no cartão cai na fatura certa pela **data de fechamento** | 4 | Hoje quem lança escolhe o primeiro vencimento. Regra nova no motor. |
| Gráfico do Início com período Semana · Mês · 3 meses · Ano (entradas, saídas, sobra) | 5 | O "Ano" usa a porta de `YearOverview`. |
| Saldo hoje · menor saldo · depois do salário, abaixo do livre | 5 | Números já existem; a composição é nova. |
| Transações com busca, filtros por tipo, conta, categoria e período, totais e grupos por dia | 6 | O filtro por conta é novo; o resto é porta de Gastos. |
| Duplicar lançamento; efeito no livre ao excluir ("Excluir este lançamento? o livre sobe R$ X") | 6 | Novos. |
| Calendário do mês com pontos de entrada/saída e saldo previsto no fim do dia | 7 | A Agenda já calcula; o calendário é novo. |
| **Comprometimento da renda** (moradia, parcelas, empréstimo, assinaturas sobre a renda líquida; avisa acima de 60%) | 7 | Novo no motor; o Android tem `CommitmentsSchedule` (valores, sem a porcentagem). |
| Simulador com sobra de 6 meses com e sem a compra, primeira e última parcela, escolha de cartão ou PIX e data, "Fiz a compra: lançar" | 7 | Amplia o "Posso comprar?"; depende do fechamento (Fase 4). |
| Orçamento dos gastos variáveis do mês com "Cabe / Passou / Restam" | 8 | Limites já existem; o total variável e os selos são novos. |
| Assinaturas com custo anual e "sem uso desde…" | 8 | O Android guarda `ultimoUso`; o iPhone não sabe se você usou um app (seção 4.3). |
| Itens dentro da meta (passagens, hotel…) e "meses de reserva" (custo essencial) | 8 | Novos. |
| Sugestão de antecipar parcelas com renda extra (13º) | 8 | Nova; é recomendação, não desconta do livre. |
| Respostas do Intelligence em cartões (livre, registro com Confirmar/Editar/Cancelar, compra parcelada, metas, gastos que subiram com tabela mês contra mês) | 9 | O Android responde em texto; os cartões são novos. |
| "Avisar aos 80% de uma categoria" | 9 | Limite de aviso por categoria, novo. |
| Ditado no Intelligence | 9 | Pelo microfone do teclado do iPhone, sem código nativo; botão próprio só com módulo nativo (Fase 11). |
| Salário no "**5º dia útil**" | 10 | Regra nova no motor, com feriados nacionais. |
| Notificações com regras anti-ruído (no máximo 2 por dia fora vencimento, das 9h às 21h, sempre com o efeito no livre) e **resumo de domingo** | 10 | O resumo semanal é novo. |
| Exportar CSV | 10 | Novo (o backup já existe). |
| Extrato **OFX** | 11 | Formato novo no importador. |
| Intelligence no aparelho ("no aparelho primeiro", nuvem só para textos longos) | 12 | **Arquitetura** (seção 6). |
| Widgets (pequeno, médio com lançamento, objetivo, resumo do mês), tela bloqueada, Live Activity "Até o salário", Dynamic Island, Siri e Atalhos, automação da Carteira, Apple Watch | 13 | **Arquitetura**; o design mesmo chama de "conceitos futuros". |

### 4.3 Onde não seguimos o design (e por quê)

| No design | O que fazemos |
|---|---|
| Limite do cartão (usado, disponível, "limite livre" na Carteira) | **Não entra** (D1): cartão sem limite, como no Android. |
| 15 categorias (Mercado e Restaurantes separados, Renda extra, Investimentos…) | **Lista do Android** (D2), cada categoria com uma cor e um ícone no estilo do design. |
| Interruptor "Confirmar antes de gravar" no Perfil | **Sai.** Nenhuma escrita sem sim é regra do projeto: não dá para desligar. |
| "Modelo na nuvem: envia só a pergunta e totais" | **Sem totais** (D4). A regra do Android e do web é não mandar valores ao provedor; a nuvem recebe a pergunta e nomes, como hoje. |
| Aparência só com Claro e Escuro | Mantemos também **"Igual ao iPhone"**, que já existe e é o padrão. |
| Assinatura "sem uso desde agosto" | O iPhone não informa uso de outros apps. Vira "sem uso desde…" só quando você marca o último uso (o campo `ultimoUso` do Android), ou sai. |
| "Seus lançamentos ficam no iPhone (SQLite, criptografado)" | O texto só promete o que é verdade: os arquivos do app são cifrados pelo iOS com o aparelho bloqueado. Banco cifrado por senha própria (SQLCipher) exige build nativo e fica para a Fase 11, se você quiser. |
| "Backup no iCloud" como interruptor | Ver seção 2: cópia diária na pasta do app mais o backup do iPhone. |
| Salário "5º dia útil" com o salário caindo em 4/12 | O protótipo se contradiz: o 5º dia útil de dezembro de 2026 é segunda, 7/12. O app calcula a data pela regra. |
| "Livre para gastar até sex, 4 de dezembro" (o dia do salário) | O livre vai **até a véspera** da renda (regra). O título usa a véspera ou diz "até o salário". |
| Desfazer por 4 s | 8 s, como já está na Fase 2 (4 s é pouco para ler o aviso e tocar). |
| Sem Caixa, sem conciliação, sem lista de desejos, sem recorrência no "Novo lançamento" | Ficam: avisos e "para confirmar" em "Para você saber" (D3); "Conferir saldo" na página da conta; lista de desejos no simulador; "Repetir" no "Novo lançamento" (o formulário do "+" continua inteiro). |
| Barra de abas: o design desenha a própria barra de vidro com o botão contextual | **No iPhone, a barra nativa do iOS 26** (`NativeTabs`, decisão D8 de 01/12): o vidro, a lente que amplia ao arrastar e a refração são do sistema. O círculo de Lançar/Simular é a aba `role="search"`, que o iOS põe numa superfície própria. No navegador e no Android continua a barra desenhada da Fase 3. |
| Cinco abas com Perfil | **Quatro abas** (Início, Transações, Planejar, Intelligence) e o círculo; Perfil abre pelo botão redondo no topo do Início (D8). |

## 5. Decisões sobre o design (respondidas em 29/11)

- **D1 · Limite do cartão: como no Android.** Cartão sem limite (decisão de 08/11 mantida). Do
  design saem o limite usado e disponível e o "limite livre" da Carteira; ficam fechamento,
  vencimento, faturas e parcelas.
- **D2 · Categorias: como no Android.** A mesma lista única do Android (10 + as de sistema), sem
  as 15 do design. Do design fica só a apresentação: uma cor e um ícone para cada categoria do
  Android, e a cor só no ícone e nas barras.
- **D3 · Caixa: vira "Para você saber" no Início.** Avisos, coach, sugestão de conta fixa e
  "para confirmar" viram cartões ali, com um selo no Início quando houver algo para confirmar.
  Dispensado continua não voltando.
- **D4 · IA na nuvem: nenhum valor ao provedor**, como hoje. Os "totais" do design não são
  enviados.
- **D5 · Conta de investimento (Reserva): fora do saldo em conta e do livre**, como reserva;
  aporte e resgate são transferências; o rendimento é só informativo, digitado por você, sem
  buscar taxa na internet.
- **D6 · Android: as funções novas ficam só no iOS e no web por agora.** O backup carrega os
  campos novos sem o Android perder nada ao importar e reexportar.
- **D7 · Vale-refeição: fora do saldo em conta e do livre, como a reserva.** *Proposta da
  implementação da Fase 4 (30/11), a confirmar.* O livre é o dinheiro que serve para qualquer
  gasto; o saldo do vale só paga as categorias permitidas, então contá-lo faria o livre prometer
  o que não pode ser gasto. O saldo do vale aparece à parte na Carteira, a recarga entra todo mês
  na própria conta e o gasto pago com ele não mexe no livre. Se preferir o vale dentro do livre,
  a troca é uma linha (`outsideFree` em `web/src/domain/wallet.ts`).

- **D8 · Barra de abas nativa no iPhone, com 4 abas e o círculo (01/12).** Pedido depois de ver a
  barra desenhada com "Intelligen…" cortado e sem a refração das referências. Com 5 abas mais o
  círculo, cada aba nativa fica com uns 50 pt e o iOS corta os rótulos; com 4 cabe inteiro, como nas
  referências. Perfil virou o botão redondo do topo do Início (o padrão da App Store e da Música).

## 6. O que precisa de arquitetura dedicada

1. **Contas e cartões como registros próprios (Fase 4).** Hoje conta e cartão são só nomes
   (`meta.contasBancarias`, `contaOrigem`). O design pede tipo, fechamento, vencimento, final do
   número, restrição do vale-refeição e rendimento (sem limite, D1). Isso muda `web/src/domain/types.ts`,
   os comandos, a migração do SQLite (Fase 2), o formato do backup (com os campos que o Android
   não conhece guardados à parte e devolvidos na exportação) e a regra de qual fatura recebe a
   compra. Toca o motor compartilhado, então o web muda junto e os cenários golden têm de
   continuar iguais para quem não usa os campos novos.
2. **Data da renda por dia útil (Fase 10).** Calendário de feriados nacionais no motor; a próxima
   renda, a janela do livre e a projeção passam a depender dele. O Android não tem: o cenário de
   paridade só vale para renda em dia fixo.
3. **Intelligence no aparelho (Fase 12).** O modelo da Apple que roda no iPhone (Foundation
   Models) só existe em iPhone com Apple Intelligence (15 Pro ou mais novo, iOS 26) e exige um
   módulo Swift próprio, então só funciona no app instalado, não no Expo Go. Sem ele, o app segue
   com o intérprete local e os provedores gratuitos.
4. **Ecossistema Apple (Fase 13).** Widgets, Live Activity e Watch leem os dados fora do app:
   o SQLite (ou um resumo dele) vai para um App Group compartilhado, com extensões em Swift. App
   Group aparece como liberado para conta grátis, mas só instalando para confirmar; cada extensão
   gasta App IDs da cota semanal.

## 7. Fases

Cada fase termina com commit, Expo Go conferido no iPhone e, quando a fase mexe em algo nativo,
um `.ipa` instalado pelo Sideloadly. "Pronto quando" é o critério de aceite. Toda tela nova segue
o design (seção 4) e começa com dados fixos antes de ligar no motor.
Tamanho: P (1–2 sessões), M (3–4), G (5+).

### Fase 0 · Fundação — M (feita)

Projeto Expo em `ios/`, tema claro/escuro do Android com Inter, navegação (Hoje · Agenda · + ·
Gastos · Planos, com Caixa, Assistente e Configurações no cabeçalho), componentes base, telas com
dados fixos, a Hoje calculando o livre com o motor compartilhado, workflow do `.ipa`, docs.
**Pronto quando:** o Expo Go abre as 5 abas e as telas do cabeçalho; o tema troca em
Configurações; o "Livre até…" sai de `freeToSpend`; o Actions gera o `FinAI.ipa`.

### Fase 1 · Primeiro app instalado — P

Você instala o `.ipa` pelo Sideloadly (Modo de Desenvolvedor ligado, renovação automática). Eu
ajusto o que aparecer só no app de verdade: ícone, tela de abertura, nome "FinAI", textos de
permissão (`NSFaceIDUsageDescription` e outros, já declarados para as fases seguintes).
**Pronto quando:** o FinAI abre no iPhone sem o Expo Go e continua abrindo depois de uma
renovação (com o mesmo bundle id).

### Fase 2 · Dados locais e migração do Android — G (feita)

- SQLite (`expo-sqlite`) com migrações versionadas e nunca destrutivas, uma tabela por entidade
  do snapshot (`web/src/domain/types.ts`).
- Separar o `Draft` de `web/src/data/store.ts` (que hoje importa o IndexedDB) para que
  `commands.ts` sirva aos dois apps sem cópia.
- Estado com Zustand: snapshot em memória, recarregado depois de cada gravação.
- **Importar o backup do Android** (`decodeBackup`, arquivo escolhido em Arquivos/iCloud) com
  prévia, e **exportar** (`encodeBackup`, folha de compartilhar). É a ponte Android ↔ iOS.
- Primeiro uso: "Importar meu backup do Android", "Começar do zero" (configuração inicial: renda
  principal, conta, margem) ou "Ver demonstração" (espaço separado).
**Pronto quando:** um backup real do Android importado mostra na Hoje o mesmo livre do celular
Android (centavo a centavo); fechar e reabrir o app mantém tudo; exportar e reimportar devolve o
mesmo estado; desfazer funciona.

### Fase 3 · Sistema visual Liquid Glass e navegação nova — G

- Tokens do design nos dois temas (fundo, superfície, texto, íris, entrada, excesso, alerta,
  investimento), fonte do sistema, escala tipográfica, número herói, espaçamentos e cantos
  concêntricos, uma cor e um ícone para cada categoria do Android (D2).
- Vidro: `expo-glass-effect` no iOS 26, `expo-blur` abaixo dele, sólido com "Reduzir
  transparência". Conferir no Expo Go o que roda nele e no `.ipa` o resto.
- Barra flutuante Início · Transações · Planejar · Intelligence · Perfil com o botão contextual;
  folhas média e grande (arrastar ou tocar fora fecha); aviso com Desfazer; teclado de valor
  (centavos primeiro); estados vazio, carregando (esqueleto, sem spinner solto) e erro;
  microinterações com `react-native-reanimated` e `expo-haptics`; "Reduzir movimento".
- **Ocultar valores** (olho, VoiceOver "valor oculto").
- Ícone do FinAI para a Tela de Início do iPhone, com aparência padrão em íris, versão escura e
  versão em escala de cinza para o modo Tingido do iOS.
- As telas que já existem (primeiro uso, dados, Configurações → Perfil) passam para o visual novo;
  as abas novas nascem com dados fixos.
**Pronto quando:** as cinco abas, o botão contextual e uma folha batem com o design nos dois
temas, no iPhone; com "Reduzir transparência" e "Reduzir movimento" ligados nada quebra.

#### Revisão após uso no iPhone (30/11)

- **P1 · Lente na barra.** Usar a referência do Claude e a captura de 30/11 como critérios
  de comparação. Ao tocar e segurar ou arrastar pela barra, a lente deve acompanhar o dedo e
  ampliar visualmente ícones e rótulos que passam sob ela, inclusive os das abas vizinhas.
  A tela fica na aba atual durante o arraste. A seleção muda ao soltar sobre uma aba válida;
  cancelar ou soltar fora volta à seleção anterior. Comparar a barra personalizada com a
  Liquid Glass nativa no iPhone e trocar de implementação se necessário. Rever também a
  presença do vidro nas superfícies flutuantes previstas na seção 4.1.
- **P2 · Composição e escala.** Revisar as cinco abas lado a lado com o protótipo no
  iPhone. Ajustar tamanhos padrão, respiros, alinhamento e hierarquia onde a tela ficou grande
  ou difícil de ler. Manter Dynamic Type e as áreas de toque. O fluxo da conversa entra no
  aceite da Fase 9.
- **P3 · Bloqueio na folha de lançamento.** Conferir saída e entrada com o teclado de valor
  e com o teclado do iOS aberto na descrição. Deve dar para dispensar o teclado sem fechar a
  folha, retomar a rolagem e voltar à aba de origem pelo botão Fechar, pelo gesto para baixo
  ou pelo toque fora. Rolar o formulário para cima não deve fazer a folha voltar ao lugar nem
  prender a pessoa. Testar esses caminhos no iPhone mesmo na prévia, antes do formulário
  completo da Fase 6.
- **P4 · Fluidez do vidro.** Comparar a troca de abas, o arraste da lente e a abertura e
  dispensa de folhas com os gestos do FinAI Android. Conferir no iPhone se o movimento
  acompanha o toque, termina sem saltos e responde a gestos consecutivos. Preservar o
  comportamento com Reduzir Movimento ativado.

Implementação da revisão: lente com gesto dedicado, escala mais compacta nas cinco abas,
perguntas de exemplo visíveis ao abrir o Intelligence e teclado separado do gesto da folha.
O navegador serviu para conferir a troca de aba ao soltar, o cancelamento fora da barra e
a dispensa dos teclados e das folhas. No iPhone ainda falta comparar a lente e a fluidez com
as referências e testar o teclado nativo, Reduzir Transparência e Reduzir Movimento.

### Fase 4 · Contas e cartões (Carteira) — G · arquitetura

Segue D1, D5 e D6.
- Registro de conta (corrente, dinheiro, vale-refeição com categorias permitidas e recarga,
  investimento fora do saldo e do livre) e de cartão (fechamento, vencimento, final; sem
  limite), no motor compartilhado, com migração e backup compatível com o Android.
- Fatura escolhida pela data de fechamento; faturas fechada, aberta e futura prevista; parcelas
  por cartão.
- Página Carteira (saldo nas contas, reserva à parte, faturas abertas), detalhe da conta (movimentos, Transferir,
  Lançar, **Conferir saldo** com a conciliação do Android) e do cartão (faturas, Pagar fatura,
  compras parceladas). Folhas Pagar fatura (com "o livre não muda") e Transferir.
**Pronto quando:** um backup do Android abre com as contas e cartões que ele tinha, os números
de sempre não mudam, e uma compra feita depois do fechamento cai na fatura seguinte.

Implementação (30/11):
- **Motor** (`web/src/domain/wallet.ts`, compartilhado com o web): `ContaBancaria` (tipo,
  categorias e recarga do vale, rendimento informado) e `Cartao` (fechamento, vencimento, final)
  como registros; o nome continua sendo a identidade, como no Android. Conta ou cartão sem
  registro aparece **derivado** (conta corrente; cartão com os dias lidos das faturas), então o
  backup do Android abre com o que tinha sem migração de dados e os seis cenários golden dão o
  mesmo livre. `resolveInvoice` escolhe a fatura pela data de fechamento (compra até o dia do
  fechamento entra nela, depois dele na seguinte, fatura paga não recebe compra); `cardInvoices`
  dá paga, fechada, aberta e futura prevista; `cardInstallments`, as compras parceladas;
  `spendable`/`engine`, a visão do livre sem as contas de vale e investimento (aporte sai do
  livre, resgate volta); `walletBalances`, o saldo de cada conta.
- **Comandos** (`web/src/data/commands.ts`): `saveAccount`, `saveCard` (renomear troca o nome nos
  lançamentos, faturas e itens, numa ação só), `deleteAccount`, `deleteCard`; `addCardPurchase`
  sem vencimento usa o fechamento; `payBill` grava de qual conta saiu (`pagoCom`, só iOS/web: o
  saldo por conta deixa de jogar a fatura paga na principal); `addEntry` recusa no vale-refeição
  categoria não permitida. `preview` (em `draft.ts`) calcula o "efeito no livre" sem gravar.
- **Armazenamento:** SQLite versão 2 (tabelas `contasBancarias` e `cartoes`; a lista da versão 1
  ficou fixa, antes vinha de `STORES`) e IndexedDB versão 2 no web. Backup: chave
  `web.carteira` e `web.pagamentos`, que o Android ignora.
- **Telas:** Carteira (saldo nas contas, reserva e vale à parte, faturas a pagar, contas,
  cartões), conta (saldo, recarga ou rendimento, movimentos de 90 dias, Transferir, Conferir
  saldo, Lançar), cartão (fatura aberta, a fechada para pagar, faturas com os itens ao tocar,
  parceladas) e as folhas Transferir, Pagar fatura (com o efeito no livre calculado, não
  presumido: pagar antes do vencimento que cai depois do livre muda o livre, e a folha diz),
  Conferir saldo (teclado de centavos com sinal), Nova/Editar conta e Nova/Editar cartão.
- **Fica para depois:** o botão Lançar da conta abre a prévia do formulário (que grava na Fase 6);
  assinaturas não entram na fatura futura prevista (só parcelas já lançadas); um backup que passa
  pelo Android volta sem os tipos de conta e os dias informados do cartão (o Android não guarda
  chaves que não conhece); os dias do cartão reaparecem lidos das faturas.

### Fase 5 · Início — M

Saudação, data e olho; livre até o salário com a conta aberta ao tocar (saldo, contas até o
salário, margem de segurança, fonte "Agenda" e a estimativa do dia a dia à parte); saldo hoje,
menor saldo e depois do salário; gráfico com Semana · Mês · 3 meses · Ano (porta de
`YearOverview` com cenário golden); próximos compromissos (pagar/reabrir); cartões; objetivos
com ritmo (porta de `GoalRhythm`); **"Para você saber"** com os avisos (porta de
`AlertCalculator`, dispensado não volta), o coach (`BehaviorCoach`), a sugestão de conta fixa
(`RecurringSuggestions`) e o que há para confirmar (D3); fechamento do mês do dia 1 ao 7.
**Pronto quando:** os números batem com o Android no mesmo backup e um aviso dispensado não volta.

Implementação (30/11):
- **Motor** (`web/src/domain/home.ts`, compartilhado com o web): `homeBalances` (saldo hoje, menor
  saldo, depois do salário, contas até a renda e a estimativa do dia a dia à parte), `homeWeek`
  (porta de `HomeWeek`: 7 dias pela data de vencimento, conta paga continua para reabrir),
  `periodFlow` (Semana e Mês pelos movimentos da Agenda; 3 meses e Ano pelo fluxo do mês),
  `yearOverview` e `categoryTrends` (porta de `YearOverview`), `fixedSuggestions` (porta de
  `RecurringSuggestions`), `homeCoach` (porta de `HomeCoach`, a regra do Início do Android; o
  `BehaviorCoach` antigo não foi portado), `monthClosing` (o resumo de `MonthClosing`: entrou,
  saiu, sobrou contra a média, maiores diferenças, cobrança que não veio) e o catálogo do
  "Para você saber" (`inboxItems`, `visibleInbox`, `dismissInbox`, portas de `InboxCatalog` e
  `InboxRules`, com os mesmos ids). `goalRhythm` já existia. Comando novo: `makeRecurring`
  ("Tornar fixo"). Teste: `web/tests/home.test.ts`.
- **Dispensa:** guardada em `meta.preservado.avisos`, no formato do `AvisoEntity` do Android. Vai
  no backup e volta dele, e o Android lê a mesma dispensa (mesmos ids). Volta só se piorar
  (atrasou ou o valor mudou mais de 20%); conta fixa recusada, coach e fechamento nunca voltam.
  "Mostrar os dispensados" devolve todos menos o coach, como no Android.
- **Tela** (`ios/src/app/(tabs)/index.tsx`, peças em `src/components/home.tsx`, números em
  `src/state/home-model.ts`): saudação pela hora, o livre com a conta aberta ao tocar (fonte
  Agenda e a estimativa à parte, que não muda o livre), a faixa saldo hoje · menor saldo · depois
  do salário, "Para você saber" com selo "N para confirmar" e os três primeiros avisos à vista,
  o gráfico de entradas e saídas por período, próximos compromissos com Pagar, Recebi e Reabrir
  (fatura abre a folha Pagar fatura), cartões com a fatura fechada ou aberta, objetivos com o selo
  de ritmo. Toda gravação passa pelo aviso com Desfazer.
- **Golden:** `WebGoldenScenariosTest` passou a gravar `yearOverview` (meses, tendências e a frase).
  Os arquivos em `web/tests/golden/` ainda são os da Fase 4: esta máquina não alcança o SDK do
  Android. Até regerar no PC (`./gradlew testDebugUnitTest --tests "*WebGoldenScenariosTest*"`),
  o teste da visão do ano só confere que ela calcula; depois de regerar, compara até o centavo.
- **Fica para depois:** os quatro passos com ação do fechamento do mês do Android (lançar a
  cobrança que faltou, aplicar limites, guardar a sobra, avisar a categoria) entram com Orçamento
  e Metas (Fase 8); aviso de assinatura sem uso (Fase 8); "adiar" um aviso; o selo na barra de
  abas.

### Fase 6 · Lançar e Transações — G

- Folha "Novo lançamento": saída, entrada, transferência; teclado de valor; categoria; conta ou
  cartão; parcelas quando é cartão; data; **Repetir** (recorrente e série); conta a pagar;
  lançamento por frase (intérprete local do web). Desfazer em toda gravação.
- **P3 · Fluidez e parcelamento.** Comparar os percursos completos de saída e entrada com
  o formulário do Android. Conferir no iPhone a ordem das ações e as transições entre valor,
  detalhes e confirmação. Para compra no cartão, permitir selecionar qualquer quantidade de
  2 a 24 parcelas, como no formulário Android, além de pagar à vista. Validar 13× e 24×,
  incluindo prévia e confirmação.
- Transações: busca, filtros (tipo, conta, categoria, período), totais, grupos por dia, selos
  (Importado, Repetição). Detalhe: editar, mudar categoria com a regra aprendida ("lançamentos
  parecidos passam a usar esta categoria"), duplicar, excluir ("só esta" / "esta e as próximas")
  mostrando o efeito no livre.
**Pronto quando:** cada tipo de lançamento aparece certo no Início, em Transações e no Fluxo, e o
desfazer volta os três.

Implementação (30/11):
- **Motor** (`web/src/domain/transactions.ts`, compartilhado): `listTransactions` (busca sem acento,
  tipo, conta ou cartão, que também acha a conta de destino, categoria e período; série recorrente
  uma vez por mês até hoje, com o mês da ocorrência; item de cartão pela data da compra; compra
  parcelada numa linha só com o total; totais sem transferência, aporte e ajuste; grupos por dia),
  `suggestCategory` (a regra que você ensinou antes da lista de estabelecimentos), `occurrence`,
  `entryKind`, `purchaseItems`. Comandos novos: `learnCategory` e `recategorize` (só a categoria,
  com alcance na série, e a regra se pedida); `addEntry` aceita `recorrenteAte` (repetir por alguns
  meses). Teste: `web/tests/transactions.test.ts`, com o critério da fase (saída, entrada,
  transferência, série, cartão em 13× e 24×, conta a pagar: aparecem em Transações, no Fluxo e no
  Início, e o desfazer volta os três).
- **Folha "Novo lançamento"** (`ios/src/app/lancar.tsx`): saída, entrada e transferência; frase
  ("35,90 de farmácia hoje no pix") pelo `parseEntryPhrase` do web (caminho `@agent/*`), que só
  preenche os campos; teclado de valor; categoria sugerida enquanto digita a descrição; conta ou
  cartão; cartão de à vista a 24× (botões de mais e menos e atalhos), com o valor da parcela e a
  primeira e a última fatura; data (hoje, ontem ou digitada); "já saiu" ou "vou pagar" (conta a
  pagar ou a receber); Repetir (uma vez, todo mês, por N meses); efeito no livre antes do sim;
  Desfazer depois. A mesma folha abre para Editar (com "só esta" ou "esta e as próximas") e Duplicar.
- **Transações** (`(tabs)/transacoes.tsx`, folha `filtros.tsx`): busca, período, filtros com selo
  e "Limpar filtros", totais, grupos por dia com o gasto do dia, selos Repetição, Importado e Cartão.
- **Detalhe** (`lancamento.tsx`): o que é o lançamento, Editar, Mudar categoria (com "lançamentos
  parecidos passam a usar esta categoria"), Duplicar e Excluir com o efeito no livre; compra
  parcelada exclui a compra inteira ou só a parcela e muda a categoria de todas.
- **Fica para depois:** escolher a data num calendário (hoje é digitada: sem biblioteca nativa
  nova no Expo Go); editar o valor ou o número de parcelas de uma compra parcelada (exclua e lance
  de novo, ou Duplicar); P3 no iPhone (ordem e transições comparadas com o Android).

Revisão do Lançar (01/12, antes da Fase 8), pedida por estar diferente do Android:
- **Formulário** (`ios/src/app/lancar.tsx`, peças em `src/components/entry.tsx`, campos e gravação em
  `src/state/entry.ts`): tipo no topo com o indicador que desliza; valor grande no centro; teclado de
  valor e salvar fixos embaixo (o `Sheet` ganhou `header` e `footer`); faixa horizontal de categorias
  com ícone, as usadas por último primeiro; "Pix ou débito · Cartão"; **barra de parcelas** de 1 (à
  vista) a 24 (`parcel-scale.ts`): devagar anda de uma em uma, rápido pula entre 3, 6, 10, 12, 18 e
  24, e um arremesso segue até a próxima delas, com toque leve a cada passo; pílulas (data, conta ou
  cartão, para, descrição, repetir, já saiu / vou pagar, vale para) que abrem um painel pequeno.
  Sai a lista de blocos de categoria e os atalhos de parcelas.
- **Escrever ou ditar** (`src/components/entry-playground.tsx`, bolha em `bubble.tsx` e `blob.ts`): a
  pílula do topo (ou o toque longo no "+") abre a tela da bolha; o texto aparece dentro dela enquanto
  a pessoa digita ou dita pelo microfone do teclado; ao enviar, a bolha pensa (deforma mais rápido,
  arco azul na borda) e encolhe para o cartão "Entendi assim" com o efeito no livre. Salvar grava pelo
  mesmo caminho do formulário; Ajustar leva os campos para o formulário. A bolha é uma gota de água em
  Skia (`liquid-drop.tsx`, `@shopify/react-native-skia`, que vem no Expo Go): um shader de refração lê
  por uma lente a cena de baixo (texto do pedido, grade de pontos e manchas de cor), então as letras
  entortam enquanto o contorno muda num ritmo assimétrico. O vidro nativo do iOS não serve aqui: ele
  só desfoca o que está atrás e não distorce o texto. No navegador a gota espera o CanvasKit
  (`npm run web` copia o `canvaskit.wasm` para `public/`) e, enquanto isso, aparece a bolha em SVG. Quem entende a frase ainda é o intérprete local
  (`parseEntryPhrase`, sem rede); a Fase 9 liga os provedores no mesmo ponto. Regras novas da frase:
  "todo mês" repete, data futura fora do cartão vira conta a pagar ou a receber, na transferência a
  segunda conta citada é o destino, e categoria não reconhecida fica Outros.
- **Não validado:** nada no iPhone. A gota em Skia (desempenho do shader, nitidez do texto), a fluidez
  do arrasto das parcelas e os toques só valem lá.

### Fase 7 · Planejar › Fluxo e simulador — G

- Fluxo: calendário do mês com pontos de entrada e saída, saldo previsto no fim do dia tocado e o
  que vence nele; projeção em degraus até o fim do mês seguinte com a linha da margem; dia mais
  apertado; **comprometimento da renda** (regra nova no motor, aviso acima de 60%).
- Simulador (botão contextual do Planejar e "Posso comprar?" de outras telas): valor, cartão ou
  PIX, parcelas, data; sobra prevista de 6 meses com e sem a compra; primeira e última parcela;
  comprometimento; livre; primeira data viável (`paymentWindow`); lista de desejos; "Fiz a compra:
  lançar" com o sim. A estimativa do dia a dia aparece ao lado do veredito, sem mudá-lo.
**Pronto quando:** os cenários de virada de mês, renda atrasada e fatura paga aparecem iguais aos
do Android, e uma compra simulada só grava depois do sim.

Implementação (01/12):
- **Motor** (`web/src/domain/plan.ts`, compartilhado): `flowCalendar` (o mês da Agenda com o saldo
  ao fim de cada dia), `flowProjection` (de hoje ao fim do mês seguinte, dia mais apertado e o que
  leva até ele), `incomeCommitment` (regra nova: faturas, contas a pagar, gastos fixos e parcelas de
  dívidas contra a renda que se repete no mês; aviso acima de 60%; gasto do dia a dia e aporte não
  entram), `simulatePurchase` (porta do `PurchaseSimulatorV2`: menor saldo de cada mês com e sem a
  compra até 6 meses à frente, Cabe/Apertado/Não cabe com a folga de R$ 300, parcelas além do
  horizonte no último dia, estimativa do dia a dia ao lado sem mudar o veredito), `purchaseSchedule`
  (as parcelas nos vencimentos de `resolveInvoice`, a mesma regra de `addCardPurchase`: simular e
  gravar dão os mesmos números) e `wishlistPlan` (a lista de desejos que estava na Agenda do web,
  que agora usa a do motor). Teste: `web/tests/plan.test.ts` e `ios/src/data/__tests__/plan.test.ts`.
- **Fluxo** (`(tabs)/planejar.tsx`, peças em `src/components/plan.tsx`): calendário com pontos de
  entrada, saída e em aberto, o dia mais apertado marcado, ‹ › e voltar para hoje; o dia tocado com
  o saldo ao fim dele e o que vence nele (lançamento abre o detalhe); projeção em degraus com a
  linha da margem; comprometimento do mês mostrado; movimentos do mês. Sai a prévia de exemplo.
- **Simulador** (`simular.tsx`, "Posso comprar?"): valor, descrição, à vista (PIX ou débito) ou
  cartão de 1 a 24 parcelas, hoje ou outro dia; veredito com a frase, estimativa do dia a dia à
  parte, primeira data que cabe mantendo a margem (com "Simular em…"), parcelas com a primeira e a
  última, o livre antes e depois, comprometimento no mês em que a parcela mais pesa (só no cartão),
  gráfico e tabela dos meses. "Fiz a compra: lançar" abre o formulário do "+" preenchido (valor,
  descrição, cartão, parcelas, dia; categoria sugerida ou Compras): o sim é o salvar de lá.
  Lista de desejos embaixo (guardar, ordem, simular, remover), na chave `desejos` do espaço, como no
  web (fora do backup).
- **Fica para depois:** desconto à vista e juros do parcelado (o Android tem; o plano não pediu);
  tocar no gráfico da projeção para ver um dia; os cenários de virada de mês, renda atrasada e
  fatura paga conferidos só pelo motor (o golden), não lado a lado com a tela do Android.

Revisão de 19/12 (pedido do usuário): o Fluxo ganhou "Por ciclo salarial" e "Mensal", com o
consolidado do período antes do calendário (`web/src/domain/cycles.ts`, `src/components/period.tsx`),
os saldos separados (atual, projetado, provisionado, metas, disponível de verdade) e os lançamentos
por dia que abrem ao tocar. O simulador passou a dar Confortável, Apertado ou Não recomendado com o dia
a dia, as metas e o limite da categoria (`purchaseAdvice`); o menor saldo de cada mês pelo que está
lançado continua embaixo. Detalhe em `docs/HISTORICO.md`; decisões em `planning.md` §11.

### Fase 8 · Planejar › Orçamento e Metas — M

- Orçamento: gasto variável do mês contra o total, categorias com "Cabe / Passou / Restam",
  editar limite; assinaturas com custo mensal e anual ("sem uso" só com o último uso marcado, seção 4.3).
- Metas: criar, editar, guardar, concluir; ritmo; **itens da meta**; reserva contínua com
  **meses de reserva** (custo essencial); dívidas e parcelados com progresso e fim previsto
  (`DebtSchedule`, registrar parcela); **sugestão de antecipar parcelas** com renda extra.
**Pronto quando:** selos, saldos e fins previstos iguais aos do Android no mesmo backup.

Implementação (01/12):
- **Motor** (compartilhado, teste em `web/tests/goals.test.ts` com os casos dos testes Kotlin):
  `web/src/domain/budget.ts`: `paceNote` (porta de `SpendingAnalysis.paceNote`, com selo Cabe,
  Atenção, No limite ou Passou), `budgetMonth` (gasto variável contra fixo, soma dos limites, média
  variável dos 3 meses fechados, categorias com limite mesmo sem gasto, "repetir os limites do mês
  passado"), `limitSuggestions` (regra 10), `subscriptionLines` (meses seguidos de cobrança, custo no
  ano, "sem uso" só com o último uso marcado há 45 dias). `web/src/domain/goals.ts`: `goalAsks`,
  `resolveConflict` e `goalSeal` (porta de `GoalConflictResolver`), `rhythmOf` (`GoalRhythm`),
  `goalItems`, `essentialCost` e `reserveMonths` (regra nova), `debtSummary` e `debtEnd`
  (`DebtCalculator`: contrato termina na última parcela, sem contrato pela amortização, parcela menor
  que o juro não acaba), `prepayment` (`DebtPrepayment`), `prepaySuggestion` (a maior renda extra
  prevista em 120 dias contra a dívida mais cara acima de 3% a.m.), `installmentsOverview` (falta
  pagar em parcelas e o mês livre, como `CommitmentsSchedule`).
- **Comandos:** `saveGoal` aceita reserva contínua, aporte planejado e itens; `toggleGoalItem`,
  `completeGoal`, `deleteGoal`, `moveGoal` (prioridade); `removeLimit`, `repeatLimits`;
  `saveSubscription`, `markSubscriptionUsed`, `setSubscriptionActive`, `deleteSubscription`;
  `saveDebt` (porta de `DebtEntry.build`) e `deleteDebt`. Itens da meta no backup em `web.metas`.
- **Orçamento** (`(tabs)/planejar.tsx`, peças em `src/components/goals.tsx`): gastos variáveis até
  hoje com o fixo e a média ao lado, o total contra a soma dos limites com selo e frase, categorias
  com ícone, barra, selo e "Restam…", assinaturas com o custo mensal e anual. Folhas `limite.tsx`
  (teclado de centavos, sugestão pela média, selo que o limite daria, tirar o limite) e
  `assinatura.tsx` (nome, valor, ano, "Usei hoje", cancelada, excluir).
- **Metas:** quanto cabe guardar contra o que as metas pedem, o conflito com "Mudar para…" e
  "Manter", cada meta com selo, progresso, o que pede por mês, o porquê do selo, itens marcáveis,
  último aporte e ritmo, Guardar e Editar; reserva contínua com os meses do custo essencial;
  concluídas com Reabrir; dívidas da mais cara para a mais barata com fim previsto, juros do mês e
  "Paguei a parcela"; parcelado no cartão; a sugestão de antecipar. Folhas `meta.tsx` (com valor ou
  contínua, prazo por mês, itens, concluir, excluir), `guardar.tsx` (com o efeito no livre),
  `divida.tsx` (contrato ou saldo, fim previsto antes de salvar) e `pagar-parcela.tsx`. O Início
  usa o mesmo selo (`src/state/goals-model.ts`).
- **Fica para depois:** o roteiro de negociação e o "Ensaiar a ligação" do Android (dependem do
  Intelligence, Fase 9); editar o vencimento de uma parcela só; resgatar de uma meta; a tela do web
  com as seções novas; os quatro passos do fechamento do mês do Android (lançar a cobrança que faltou,
  aplicar limites, guardar a sobra, avisar a categoria).

### Fase 9 · Intelligence — G

Porta do agente do web (`web/src/agent/`: autorização, intérprete local, ferramentas validadas,
propostas com versão), compartilhada como o motor. Tela do design: sugestões, conversa nova,
respostas em cartões (livre, registro com Confirmar / Editar / Cancelar, compra parcelada,
objetivos, gastos que subiram com a tabela mês contra mês e "Avisar aos 80%"), "Calculando com os
seus dados…", ditado pelo teclado. Cinco provedores com o modelo gratuito fixado no Android, 50 s
por provedor, nunca troca para pago; chave no Keychain; prompt sem valores (D4). "Sei sobre você"
e "Ver a conta" continuam.

**P2 · Clareza da conversa.** Ao abrir a aba pela primeira vez ou iniciar uma conversa nova,
a ação de escrever ou usar uma sugestão precisa estar visível. Ao enviar, a pergunta, o
estado de cálculo, a resposta e a eventual confirmação devem ter hierarquia clara. Conferir
esses percursos no iPhone com e sem o teclado aberto.

**Pronto quando:** sem chave ele entende pedidos diretos; com uma chave real responde, propõe e
grava só depois do sim; desfazer funciona pelo chat.

Implementação (01/12):
- **Agente compartilhado de verdade.** `web/src/agent/` não depende mais do IndexedDB: o agente fala
  com um `AgentStore` (snapshot, `commit`, `undo`, `kvGet`, `kvSet`), que o `Store` do web e o
  `SqliteStore` do iOS cumprem; a configuração do provedor do web foi para `web/src/ui/provider-config.ts`.
  O iOS usa o mesmo `Agent`, o mesmo intérprete local, as mesmas ferramentas e propostas com versão.
- **Respostas em cartão** (`Reply.card`, todo número do motor): `livre` (valor, por dia, dia mais
  apertado, saldo, saídas até ele, margem, a estimativa do dia a dia só como fonte), `registro`
  (Confirmar, Editar e Cancelar; o efeito no livre calculado antes do sim num rascunho que não grava),
  `compra` (porta do simulador: `simulatePurchase`, veredito, parcela, menor saldo de 7 meses com e
  sem a compra, "Abrir no simulador"), `metas` (`goalsStatus`, o mesmo selo de Planejar, agora no
  motor) e `subiram` (categoria a categoria contra o mês anterior até o mesmo dia; antes do dia 7,
  o mês que acabou inteiro contra o anterior). Ferramentas novas: `metas`, `gastos_que_subiram`,
  `avisar_categoria`; `quando_posso_comprar` aceita parcelas e cartão.
- **Registro sempre com o sim no iPhone:** opção `confirmarLancamentos` do agente. "Gastei 35,90 na
  farmácia" vira proposta; o web continua gravando direto o pedido explícito (com Desfazer). A
  compra no cartão pelo chat passou a usar a fatura pelo fechamento (`resolveInvoice`), o mesmo
  caminho do formulário; "Editar" abre o "+" preenchido (valor, descrição, categoria, conta ou
  cartão, parcelas, data).
- **"Avisar aos 80%"** (`web/src/domain/watches.ts`): é o acompanhamento de categoria do Android
  (`WatchRules.CATEGORY`: tipo `categoria`, alvo = categoria, valor = 80% do limite do mês), então
  vai e volta no backup. Sem limite, o botão vira "Definir limite". Quando passa, aparece em "Para
  você saber" no Início e volta a cada mês; a lista com "Desligar" fica em Planejar › Orçamento.
  Pergunta ("pode me avisar…?") não cria: oferece o botão.
- **Cinco provedores** (`ios/src/data/ai-keys.ts`): uma chave por provedor no Keychain
  (`expo-secure-store`, só com o aparelho desbloqueado, fora do backup), o modelo gratuito do
  Android, a ordem do Android, 50 s por provedor e, sem resposta, desiste em vez de tentar os
  outros (porta do `AiRouter`: `routedProvider` em `provider.ts`); cota esgotada pula o provedor até
  o dia seguinte. Perfil › Intelligence: salvar, testar e remover cada chave. Prompt sem valores (D4).
- **Tela** (`(tabs)/intelligence.tsx`, cartões em `src/components/intelligence.tsx`): tela vazia com a
  esfera, a data, as cinco sugestões do design e "Nada é gravado sem a sua confirmação"; a pergunta
  em balão, "Calculando com os seus dados…" enquanto calcula, a resposta em cartão; composer de vidro
  fixo acima da barra (sobe com o teclado; ditado pelo microfone do teclado); "Nova"; a linha de
  status do provedor; fontes que abrem o lançamento, a fatura, o dia no Fluxo, Metas ou Orçamento;
  "Ver a conta" com origem, período, ferramenta e quem interpretou; Desfazer na própria resposta (o
  aviso de Desfazer global não aparece para o que o chat gravou). "Sei sobre você" (`memoria.tsx`)
  lista e exclui o que foi pedido para lembrar. Com "Ocultar valores", o texto também esconde os reais.
- **Fica para depois:** o roteiro de negociação e o "Ensaiar a ligação" do Android; o cartão de
  "Avisar aos 80%" não aparece no web (lá a resposta é o texto); transferência pelo chat; o botão de
  microfone próprio (Fase 11, módulo nativo); a categoria de "almoço" cai em Outros (o classificador
  do importador não conhece; mudar ali mexe nos golden).

### Fase 10 · Perfil, segurança e notificações — M

- Perfil: nome, contas e cartões, margem − / +, renda (dia fixo ou **Nº dia útil**, divisão e
  adiantamento), categorias (a lista do Android, D2) e orçamentos, Aparência (Igual ao iPhone, Claro, Escuro).
- Segurança: **Face ID** ou código do iPhone (`expo-local-authentication`), volta a pedir depois de
  60 s fora e nunca fecha o app se o pedido falhar (a lição de 16/11 do Android); abrir com
  valores ocultos.
- Notificações locais (`expo-notifications`): contas a vencer, fatura fechada, gasto fora do
  padrão, **resumo de domingo**, com as regras anti-ruído do design; texto de
  `NotificationContentBuilder` portado; um aviso por evento por dia.
- Dados: exportar CSV e backup, importar, **backup automático** diário (7 mais recentes; app vazio
  não sobrescreve).
- Acessibilidade: VoiceOver em todos os controles, valores lidos por extenso, gráficos com
  resumo, Dynamic Type, contraste AA.
**Pronto quando:** testado no iPhone com Face ID, notificação chegando com o app fechado, backup
aparecendo em Arquivos.

Implementação (02/12):
- **Dia útil no motor** (`web/src/domain/workdays.ts`): segunda a sexta sem os dias sem banco no país
  (feriados nacionais fixos, Consciência Negra desde 2024, Sexta-feira Santa, segunda e terça de
  Carnaval e Corpus Christi, pela Páscoa). Feriado estadual e municipal não entra. `Transacao.diaUtil`
  faz a série cair no N-ésimo dia útil pelo `regularDate`, então a próxima renda, a janela do livre e a
  projeção seguem sozinhas. Vai no backup em `web.linhas`; o Android lê o `diaRecorrencia` (o dia em que
  caiu no primeiro mês). Golden sem mudança.
- **Renda** (`web/src/domain/income.ts`, comando `saveIncome`): porta do `IncomeSplit`/`IncomePlanner`
  do Android (adiantamento por porcentagem ou valor fixo, saldo no mês seguinte, regenerar sem mexer no
  que já caiu), com o salário integral ou o saldo podendo cair no dia útil. Testes portados do
  `IncomeSplitTest`. Perfil › Renda mostra os próximos três recebimentos (com o nome do feriado quando
  pula um) e o efeito no livre antes de salvar.
- **Perfil:** nome (só no aparelho; saudação "Boa tarde, Clara" no Início), contas e cartões, renda,
  margem − / + de R$ 50, categorias e orçamentos (a lista do Android com o gasto e o limite do mês),
  Intelligence, Segurança, Avisos, Aparência e Seus dados.
- **Segurança:** Face ID ou código (`expo-local-authentication`), volta a pedir depois de 60 s fora,
  capa sobre a tela no seletor de apps, nunca fecha o app (sem senha ou com erro, abre; cancelar deixa o
  botão de tentar de novo). Ligar exige um desbloqueio que funcionou. Com o bloqueio ou "abrir com
  valores ocultos", as notificações saem sem valores.
- **Notificações locais** (`web/src/domain/notify.ts`): o iPhone não roda rotina garantida em segundo
  plano, então o app agenda os próximos 7 dias ao abrir, ao sair e depois de gravar, e troca o
  agendamento inteiro a cada vez. Contas a vencer (véspera às 19h e dia às 9h, as do mesmo dia juntas,
  atrasadas num aviso só), fatura fechada (dia seguinte ao fechamento, 10h), gasto fora do padrão
  (limite, falta prevista, coach e avisos pedidos no Intelligence, às 12h30 ou 18h30, pelo menos 2 h
  depois de agendar) e resumo de domingo às 18h. Regras: 9h às 21h, no máximo 2 por dia fora de
  vencimento (por prioridade: falta, fatura, limite, aviso pedido, resumo, coach), sempre com o livre,
  um aviso por evento por dia (o que já passou da hora conta como entregue). Textos do
  `NotificationPlanner` do Android. Tocar abre a tela. "Mandar um teste" chega em 5 s.
- **Dados:** exportar CSV (ponto e vírgula, vírgula decimal, BOM, fórmula vira texto), backup e
  importar como antes, e o **backup automático** diário em `Documents/Backups` (7 mais recentes, só a
  base pessoal, app vazio não grava, grava num temporário e troca).
- **Acessibilidade:** valores por extenso no VoiceOver ("mil duzentos e trinta e quatro reais e
  cinquenta e seis centavos") em todo `Txt financial` e nos resumos dos gráficos; a faixa "saldo hoje ·
  menor saldo · depois do salário" passou a ler o valor (antes lia só o rótulo); − / + como controles
  ajustáveis; contraste AA conferido em teste nos dois temas (o verde de entrada e o vermelho de erro do
  tema claro escureceram um pouco para passar sobre os campos cinza).
- **Fica para depois:** feriado da cidade; aprender o "último uso" de assinatura pela notificação; ações
  dentro da notificação ("Já paguei" sem abrir o app, como no Android), que pedem categorias de
  notificação e um caminho de gravar fora da tela; VoiceOver conferido tela a tela no iPhone.

### Fase 11 · Importar fatura e extrato — G

- CSV/TXT, XLSX (`fflate`) e **OFX** no Expo Go.
- PDF com texto e foto por OCR: **módulo Swift próprio** (PDFKit e Vision da Apple, sem rede).
  A partir daqui o desenvolvimento usa um **build de desenvolvimento** (`expo-dev-client`, bundle
  `com.finai.app.ios.dev`, segundo dos 3 apps) instalado pelo Sideloadly, com recarga do PC.
- Folha Importar do design (fonte, lendo, "3 novos, 15 já estavam no app"), categorias sugeridas
  pelo histórico, duplicatas pela impressão digital, desfazer. Abrir arquivo vindo de outro app
  ("Compartilhar › FinAI"). Se quiser: banco cifrado com SQLCipher.
**Pronto quando:** as faturas de `samples/` (CSV, XLSX, PDF, PNG) importam as mesmas 6 linhas
(R$ 383,55) e reimportar marca tudo como já importado.

Implementação (02/12):
- **Motor compartilhado:** o OFX (1.x SGML e 2.x XML) em `web/src/domain/importer/ofx.ts`; a decisão de
  formato e a leitura saem de `web/src/files/read.ts` para `web/src/domain/importer/read.ts`, com o texto
  de PDF e o OCR injetados (`Extractors`): pdf.js e Tesseract no web, PDFKit e Vision no iPhone. UTF-8
  estrito com volta para Windows-1252 sem `TextDecoder` (o Hermes não garante).
- **Extrato de conta (regra nova):** `analyzeStatement` e o comando `importStatement`. Saída vira gasto,
  entrada vira recebimento avulso ("Renda", `extra`), já acontecidos; o pagamento da fatura do cartão vem
  desmarcado (no FinAI ele entra ao pagar a fatura na Carteira, senão sairia duas vezes). A importação
  guarda `destino: 'extrato'`. O OFX diz se é cartão (`CCSTMTRS`) ou conta; nos outros formatos a
  pessoa escolhe na revisão.
- **Módulo Swift próprio** (`ios/modules/finai-native`, Expo Modules): `readPdf` (texto por linha com a
  posição; sem camada de texto, as páginas viram imagem e passam pelo Vision), `recognizeImage` (foto,
  com a orientação da câmera) e `copyIn` (arquivo vindo de outro app, com o acesso de segurança). Quem
  junta os trechos em linhas é o motor (`linesFromRuns`), igual no web.
- **Folha Importar** (`ios/src/app/importar.tsx`, modelo em `ios/src/state/import-model.ts`): Arquivo do
  banco, Foto da fatura, Fotografar agora (`expo-image-picker`) e Backup do Android; lendo; colunas
  desconhecidas; revisão com "6 novos" / "0 novos, 6 já estavam no app", fatura ou extrato, cartão ou
  conta, vencimento (avisa se já passou), efeito no livre, categoria com "usar sempre"; gravado, com
  "Ver a fatura" e "Desfazer esta importação".
- **Abrir de outro app:** `CFBundleDocumentTypes` (CSV, texto, XLSX, PDF, imagem, OFX declarado em
  `UTImportedTypeDeclarations`) e `src/app/+native-intent.tsx`, que manda o `file://` para a folha.
- **Não feito:** o build de desenvolvimento (`expo-dev-client`, segundo app) não foi criado: o módulo é
  pequeno e conferido pelo `.ipa`. SQLCipher ("se quiser") ficou de fora.
- **Pronto quando, conferido:** as faturas de `samples/` em CSV, XLSX e OFX importam as 6 linhas (R$ 383,55)
  e a reimportação diz "0 novos, 6 já estavam no app" (`ios/src/state/__tests__/import.test.ts`). PDF e PNG
  dependem do PDFKit/Vision: só no `.ipa`.

### Fase 12 · Intelligence no aparelho — G · arquitetura · desejável

Módulo Swift com o modelo da Apple no aparelho (Foundation Models) como primeira opção para
escolher a ferramenta e redigir a resposta, sem rede; os provedores gratuitos ficam para quando o
aparelho não tem Apple Intelligence ou para textos longos (Perfil › Intelligence). Mesmas travas:
nenhum número vem do modelo, nenhuma escrita sem sim.
**Pronto quando:** num iPhone compatível as perguntas da Fase 9 funcionam em modo avião; num
incompatível o app segue como na Fase 9, sem erro.

Implementação (02/12):
- `modules/finai-native/ios/AppleIntelligence.swift`: estado do modelo (`SystemLanguageModel.default`)
  e `LanguageModelSession(instructions:)` com o prompt do sistema do agente. O framework é ligado fraco
  e protegido por `#if canImport` e `#available(iOS 26)`: o app abre em iPhones sem ele.
- `ios/src/data/apple-ai.ts`: provedor "Modelo do iPhone" no roteador, antes das chaves. Acima de 9 mil
  caracteres (a janela do modelo é curta) ou se o aparelho falhar, o roteador passa para a primeira
  chave; sem chave, a interpretação local. Mesmas travas: nenhum número vem do modelo, nenhuma escrita
  sem sim.
- Perfil › Intelligence mostra o estado ("Pronto", "Ligue a Apple Intelligence", "baixando") e deixa
  desligar o modelo do aparelho.
- **Não validado:** nenhum iPhone com Apple Intelligence; modo avião.

### Fase 13 · Ecossistema Apple — G · arquitetura · desejáveis

Em ordem de valor e de risco:
1. **Siri, Atalhos e App Intents:** "quanto posso gastar até o salário?", "lançar gasto",
   "R$ 500 para a Reserva", "posso comprar?" (interpreta, mostra e pede o sim).
2. **Automação da Carteira:** ao pagar com a Carteira do iPhone, o Atalhos abre a prévia do
   lançamento com loja e valor preenchidos (o substituto da leitura de notificação).
3. **Widgets** (WidgetKit): pequeno (livre), médio (livre, próximas contas e "+ Gasto" por App
   Intent), objetivo, grande (resumo do mês e orçamento); tela bloqueada (próximo compromisso,
   dias até o salário, livre); "ocultar valores nos widgets" até o Face ID. Precisa de App Group:
   **confirmar instalando**.
4. **Live Activity e Dynamic Island:** "Até o salário" nos 5 dias antes do salário quando o livre
   fica abaixo de R$ 400 por dia, fatura que vence hoje, confirmação de gravação. Atualiza só com
   o app aberto.
5. **Apple Watch:** livre até o salário, lançar em 3 toques (valor, categoria, confirmar),
   complicação com os dias até o salário. **Incerto** com conta grátis + Sideloadly; se não
   instalar, fica registrado como dependente da conta paga e o app segue sem ele.
**Pronto quando:** cada item instalado e funcionando no iPhone, ou registrado aqui como não
suportado, com o motivo.

Implementação (02/12):
- **Como os dados saem do app:** `ios/src/state/glance.ts` monta o resumo (livre, até quando, dias até o
  salário, por dia, próximas contas, meta, mês e orçamento) pelo motor, já formatado; com bloqueio ou
  valores ocultos sai com "••••". O módulo grava no App Group `group.com.finai.app.ios`
  (`setSharedState`) e recarrega os widgets; o app faz isso ao abrir, ao sair e depois de gravar
  (`src/state/lifecycle.ts`). Nenhuma conta no Swift.
- **1. Siri, Atalhos e App Intents** (`ios/native/intents/FinaiIntents.swift`, posto no alvo do app pelo
  plugin `ios/plugins/with-finai-intents.js`): "Quanto posso gastar" e "Próximas contas" respondem pelo
  resumo; "Lançar gasto", "Guardar para uma meta" e "Posso comprar?" abrem `finai://lancar`,
  `finai://guardar` e `finai://simular` preenchidos (o sim é o Salvar). Frases em português, idioma de
  desenvolvimento `pt-BR`.
- **2. Automação da Carteira:** o "Lançar gasto" recebe Valor, Descrição e Cartão do gatilho
  "Transação"; o Lançar acha o cartão pelo nome ("Nubank Ultravioleta" → "Nubank"). Passo a passo em
  Perfil › Widgets, Siri e relógio.
- **3. Widgets** (`ios/targets/widget`, `@bacons/apple-targets`): Livre até o salário (pequeno; médio com
  as próximas contas e "+ Gasto" por link, não por App Intent), Objetivo, Resumo do mês (grande) e os da
  tela bloqueada (livre, dias até o salário, próximo compromisso). Dias até o salário contados no widget
  pela data, para não envelhecer de um dia para o outro.
- **4. Live Activity e Dynamic Island** (no mesmo alvo): "Até o salário" nos 5 dias antes dele quando o
  livre por dia fica abaixo de R$ 400 (ou falta dinheiro), e a fatura que vence hoje (`livePlan`). Sem
  push: só o app aberto cria, atualiza e encerra. A "confirmação de gravação" não virou Live Activity: o
  aviso com Desfazer dentro do app já faz isso, e fora do app nada é gravado.
- **5. Apple Watch** (`ios/targets/relogio` e `relogio-complicacao`): livre e dias até o salário, lançar
  em 3 toques (valor em centavos primeiro, categoria, Lançar), complicação com os dias. O lançamento vai
  por `transferUserInfo`; o iPhone guarda até o app abrir e grava num comando só, com Desfazer
  (`ecosystem.ts`). **Só entra com `FINAI_RELOGIO=1`** (opção "relogio" do workflow): a instalação com o
  Apple ID grátis é incerta e cada alvo gasta um App ID.
- **App Group e conta grátis:** se o Sideloadly não assinar o App Group, os widgets pedem para abrir o app
  (Perfil mostra "Sem App Group"); o workflow tem a opção "extensoes" desligada para gerar o app sem eles.
- **Conferido:** prebuild com os quatro alvos no Linux e o build no Mac do GitHub nas duas variantes (padrão
  com o widget, 23 MB; completo com o relógio, 25 MB), sem aviso do compilador. **Não validado:** nada no
  iPhone nem no relógio; as frases da Siri em português; a complicação embutida no app do relógio.

### Fase 14 · Finalização (versão 1.0) — M

- Paridade: checklist tela a tela contra o Android (cada controle do inventário do
  `web/README.md` mais os do Android que o web não tem) e contra o design, cada item conferido ou
  listado como fora de escopo.
- **P5 · Acabamento visual.** Na revisão final, reduzir o peso de texto onde ícones ajudarem
  a reconhecer ações e dar retorno visual a interações importantes com animações discretas.
  Manter rótulos quando necessários para entender a ação, VoiceOver e Reduzir Movimento.
- Desempenho: abertura com 2 anos de dados, rolagem das listas, tamanho do `.ipa`.
- Segurança e privacidade: `PRIVACY.md` com a seção do iOS, nada de dado financeiro em log,
  chaves só no Keychain.
- Robustez: app sem dados, backup corrompido, renovação do Sideloadly perdida (o app volta a
  abrir ao reassinar, sem perder dados), troca de iPhone (backup → novo aparelho).
- Docs: `ios/README.md` final, `CLAUDE.md` e `docs/HISTORICO.md`.
- Tag `ios-v1.0` gera o `.ipa` final anexado à release.
**Pronto quando:** você usa só o iPhone por uma semana sem precisar do Android para nada do que
o app promete.

Implementação (02/12), no que não depende do iPhone:
- **Paridade:** `docs/PARIDADE-IOS.md`, controle a controle, com a coluna "No iPhone" para a semana de uso.
- **Desempenho e robustez:** `ios/src/data/__tests__/release.test.ts` (2 anos, mais de 3.600 lançamentos:
  abrir 10 ms e as telas em menos de 50 ms cada no Node; app vazio; backup cortado; troca de iPhone).
- **Privacidade:** seção do iPhone no `PRIVACY.md`; nenhum `console.log` em `ios/src`; chaves só no Keychain.
- **P5 · Acabamento visual:** a folha Importar e a página de Widgets, Siri e relógio usam ícone por fonte
  e por seção; o resto do app não mudou nesta entrega.
- **Não feito:** a semana de uso só com o iPhone e a tag `ios-v1.0` (criar a tag gera a release; fica
  para quando o aceite no iPhone passar).

## 8. Fora do escopo (decidido)

- App Store, TestFlight, push remoto, sincronização em tempo real Android ↔ iOS (a ponte é o
  arquivo de backup, nos dois sentidos).
- Leitura de notificação ou SMS de banco; conexão com banco (Open Finance).
- Backend próprio para IA.

## 9. Riscos

| Risco | Plano |
|---|---|
| Expo Go da loja muda de SDK antes do projeto | Atualizar o projeto (`npx expo install expo@latest --fix`) logo que o Expo Go pedir; nas fases com build próprio, o Expo Go deixa de importar. |
| Apple muda os limites da conta grátis ou o Sideloadly para de funcionar | Alternativas no mesmo fluxo: AltStore/SideStore. Último recurso: Apple Developer Program. |
| Renovação perdida (app expira) | O app só não abre; os dados ficam. Reassinar com o mesmo Apple ID e bundle id resolve. Backup automático cobre o pior caso. |
| Paridade com o Android se perder | Toda porta nova entra com cenário golden; mudou regra no Kotlin, regenera e roda `npm test`. As regras novas do design (fechamento, dia útil, comprometimento) entram com teste próprio no motor. |
| Contas e cartões (Fase 4) mudam o formato do backup | Campos novos guardados à parte e devolvidos na exportação; teste de ida e volta com os seis backups do Kotlin antes de fechar a fase. |
| Vidro abaixo do iOS 26 ou no Expo Go | Fallback desfocado ou sólido (a mesma variante de "Reduzir transparência"); conferir no `.ipa` na Fase 3. |
| Módulo Swift sem Mac para depurar | Mantê-los pequenos e com entrada/saída simples; log do build no Actions; testar pelo `.ipa`. |
| iPhone sem Apple Intelligence | A Fase 12 é desejável; o app nunca depende dela. |
