# FinAI iOS — plano completo (da Fundação ao app pronto)

Criado em 29/11/2026. Este arquivo é para o iOS o que `planning.md` e `planning-v2.md` são para o
Android: o que construir, em que ordem, e quando cada fase está pronta. Atualize o **Status** ao
fechar cada fase.

## Status

| Fase | Situação |
|---|---|
| 0 · Fundação | feita (29/11); falta conferir no iPhone |
| 1 · Primeiro app instalado | não começada (depende de você instalar o `.ipa`) |
| 2 · Dados locais e migração do Android | feita (29/11); conferida no Node e no navegador, falta no iPhone |
| 3 – 14 | não começadas |

## 1. Decisões (não reabra sem pedir)

- **Uso pessoal, sem Mac, sem pagar.** Nada de App Store, TestFlight, EAS Build nem Apple Developer
  Program. O app é compilado num Mac da nuvem (GitHub Actions, grátis porque o repositório é
  público) como `.ipa` **sem assinatura**, e o **Sideloadly** assina com o Apple ID grátis na
  instalação, com renovação automática a cada 7 dias.
- **Dia a dia no Expo Go** (SDK 58 no iPhone): o código roda direto do PC, com recarga ao salvar.
  Não há cota no Expo Go. O `.ipa` serve para conferir o app "de verdade" e, a partir da Fase 10,
  para os módulos nativos que o Expo Go não tem.
- **Mesmo repositório, pasta `ios/`.** Expo + React Native + TypeScript + Expo Router.
- **Uma regra, um lugar:** o motor (`web/src/domain/`) é **compartilhado** entre web e iOS, não
  copiado. Tudo o que for portado do Kotlin daqui para a frente entra em `web/src/domain/` com
  cenário de paridade (`WebGoldenScenariosTest` → `web/tests/golden/`), e o web ganha de graça.
- **Mesmas regras do Android** (`CLAUDE.md` › "Regras que continuam valendo"): cálculo local, IA só
  escolhe ferramenta e explica, nenhuma escrita sem sim, saldo contínuo, livre = menor saldo até a
  véspera da renda − margem, recomendação não desconta do livre, avisos dispensados não voltam,
  formulário do "+" inteiro, tema só em Configurações, nunca modelo pago.
- **Chave de IA no Keychain** (`expo-secure-store`), digitada pelo usuário. Sem backend.
- **Visual:** até o design com Liquid Glass chegar, o iOS copia o Android (tokens de
  `app/.../ui/theme/`, fonte Inter, mesmas telas e textos). O redesenho é a Fase 12 e pode ser
  adiantado no momento em que o design chegar.
- **Bundle id `com.finai.app.ios` fixo para sempre.** Trocar faz o reassinar instalar outro app e
  os dados ficam no antigo.

## 2. O que o iOS não permite (e o que fazemos no lugar)

| Android | iOS |
|---|---|
| Ler notificação/SMS do banco | Impossível. Fase 13: automação do app **Atalhos** (gatilho "Transação" da Carteira, ou mensagem recebida) que chama um App Intent do FinAI. |
| Rotina periódica (`FinanceCheckWorker`) | Sem garantia de execução em segundo plano. Notificações **locais** agendadas sempre que o app abre ou vai para segundo plano. |
| Push remoto | Exige conta paga. Não usamos. |
| Backup automático numa pasta (SAF) | Cópia diária na pasta do app, visível em Arquivos › No meu iPhone › FinAI, mais "Compartilhar" para iCloud Drive. |
| Widget, Atalhos, Watch | Código Swift compilado na nuvem (Fase 13). Cada extensão gasta um dos 10 App IDs por semana da conta grátis. Watch é incerto com conta grátis. |

Limites da conta grátis: app expira em 7 dias (renovação automática do Sideloadly), no máximo
3 apps instalados assim, 10 App IDs por semana. O iPhone precisa do **Modo de Desenvolvedor**
(Ajustes › Privacidade e Segurança).

## 3. Arquitetura

```
ios/                      app Expo (SDK 58)
  src/app/                rotas (Expo Router): (tabs)/ Hoje · Agenda · Gastos · Planos,
                          caixa, assistente, configuracoes, lancar (folha), telas internas
  src/theme/              tokens claro/escuro do Android, tipografia Inter, raios
  src/components/         componentes base (painel, botão, linha de dinheiro, cabeçalho, barra)
  src/data/               SQLite (expo-sqlite): tabelas, migrações, leitura do snapshot,
                          gravação das ações numa transação (Fase 2)
  src/state/              estado da interface (Zustand): snapshot em memória + derivados
  src/native/             módulos Swift próprios (Fase 10 em diante)
web/src/domain/           motor compartilhado (saldo, projeção, livre, séries, dívidas,
                          backup, importador, consultas) — e as portas novas do Kotlin
web/src/data/commands.ts  comandos que mudam dados; passam a ser compartilhados na Fase 2
.github/workflows/ios-ipa.yml   build do .ipa sem assinatura no Mac da nuvem
```

- **Fluxo dos dados (igual ao web):** o snapshot inteiro fica em memória; cada ação do usuário,
  da importação ou do assistente vira um comando que edita um rascunho (`Draft`), e o rascunho é
  gravado no SQLite numa transação, com recibo antes/depois para desfazer e `rev` para invalidar
  proposta velha.
- **Testes:** o motor segue testado por `npm test` em `web/` (Vitest, golden do Kotlin). O iOS
  ganha Jest (`jest-expo`) para a camada SQLite, os comandos e os componentes com lógica.
- **Build:** `workflow_dispatch` ou tag `ios-v*` → `npm ci` → `expo prebuild -p ios` →
  `pod install` → `xcodebuild` Release, `CODE_SIGNING_ALLOWED=NO` → `Payload/FinAI.app` →
  `FinAI.ipa` (artefato do Actions e anexo da release da tag).

## 4. Fases

Cada fase termina com commit, Expo Go conferido no iPhone e, quando a fase mexe em algo nativo,
um `.ipa` instalado pelo Sideloadly. "Pronto quando" é o critério de aceite.
Tamanho: P (1–2 sessões), M (3–4), G (5+).

### Fase 0 · Fundação — M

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

### Fase 2 · Dados locais e migração do Android — G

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

### Fase 3 · Hoje completa — M

Cartão do livre (vai sair / margem / livre, falta prevista com data e causa), "De onde vem o
livre" com a conta aberta, gráfico do saldo projetado (`react-native-svg`), saldo por conta,
**conciliação** com o campo de centavos mascarado (sem reescrever o texto a cada tecla, a lição
do Android de 08/11), margem − / +, próximos 7 dias (pagar/reabrir), resumo das metas,
"O que mudou no meu dinheiro?".
**Pronto quando:** os números batem com o Android no mesmo backup e a conciliação lança o ajuste
certo, com desfazer.

### Fase 4 · Agenda e "Posso comprar?" — M

Mês e "entre recebimentos", detalhe do dia, atrasado saindo hoje, selo "Pago", pagar/reabrir
conta, fatura do cartão (itens, pagar, reabrir), "Posso comprar?" (`paymentWindow` em cadeia,
lista de desejos, estimativa do dia a dia ao lado do veredito sem mudá-lo).
**Pronto quando:** os cenários de virada de mês, renda atrasada e fatura paga aparecem iguais aos
do Android.

### Fase 5 · Lançar (+) — G

Formulário inteiro: gasto, receita, transferência, compra no cartão à vista e parcelada,
recorrente e série, conta a pagar, teclado de valor, escolha de conta e categoria; edição e
exclusão ("só esta" / "esta e as próximas"); lançamento por frase (intérprete local do web);
desfazer em toda gravação; háptico leve ao salvar (`expo-haptics`).
**Pronto quando:** cada tipo aparece certo na Hoje, na Agenda e em Gastos, e o desfazer volta
as três.

### Fase 6 · Gastos — M

Período, busca, categorias (cartão pela data da compra), limites por categoria e o aviso de
estouro, **visão do ano** (porta de `domain/closing/YearOverview.kt` para `web/src/domain/`, com
cenário golden).
**Pronto quando:** totais por categoria e a visão do ano batem com o Android.

### Fase 7 · Planos — M

Metas (criar, editar, guardar, concluir), **ritmo dos aportes** (porta de `GoalRhythm`: "Em dia",
"Abaixo do ritmo", "Sem aporte recente"), reserva contínua, dívidas e parcelamentos (registrar
parcela, `DebtSchedule`), divisão do salário.
**Pronto quando:** selos e saldos das metas e próximas parcelas iguais aos do Android.

### Fase 8 · Caixa — M

Avisos com estado (porta de `AlertCalculator`, dispensado não volta a menos que piore),
acompanhamentos, "para confirmar", **sugestão de conta fixa** (porta de `RecurringSuggestions`:
"Tornar fixo" / "Não é fixo"), coach de gastos (`BehaviorCoach`).
**Pronto quando:** os avisos de um backup real são os mesmos do Android e somem para sempre ao
dispensar.

### Fase 9 · Assistente — G

Porta do agente do web (`web/src/agent/`: autorização, intérprete local, ferramentas validadas,
propostas com versão) compartilhada como o motor. Cinco provedores com o modelo gratuito fixado
no Android, 50 s por provedor, nunca troca para pago; chave no Keychain; prompt mínimo (sem
valores, lançamentos ou documentos). Consultas com fonte que abre a linha, lançar/editar com sim,
compra no cartão pelo chat, "Sei sobre você", novo chat, "Ver a conta".
**Pronto quando:** sem chave ele entende pedidos diretos; com uma chave real responde, propõe e
grava só depois do sim; desfazer funciona pelo chat.

### Fase 10 · Importar fatura — G

- CSV/TXT e XLSX (`fflate`, já compartilhado) no Expo Go.
- PDF com texto e foto/print por OCR: **módulo Swift próprio** (PDFKit e Vision da Apple, sem
  biblioteca de terceiros, sem rede). A partir daqui o desenvolvimento usa um **build de
  desenvolvimento** (`expo-dev-client`, bundle `com.finai.app.ios.dev`, segundo dos 3 apps)
  instalado pelo Sideloadly, ainda com recarga do PC.
- Revisão com categoria corrigida, duplicatas pela impressão digital, fatura na Agenda, desfazer.
  Abrir arquivo vindo de outro app ("Compartilhar › FinAI").
**Pronto quando:** as faturas de `samples/` (CSV, XLSX, PDF, PNG) importam as mesmas 6 linhas
(R$ 383,55) e reimportar marca tudo como já importado.

### Fase 11 · Experiência Apple — M

- **Bloqueio** por Face ID ou código do iPhone (`expo-local-authentication`), volta a pedir depois
  de 60 s fora; nunca fecha o app se o pedido falhar (a lição de 16/11 do Android).
- **Notificações locais** (`expo-notifications`): conta vencendo, falta prevista, fatura;
  texto de `NotificationContentBuilder` portado; um aviso por evento por dia.
- **Backup automático** diário na pasta do app (7 mais recentes; app vazio não sobrescreve).
- **Fechamento do mês** (porta de `domain/closing/`).
- Acessibilidade: VoiceOver em todos os controles, Dynamic Type, contraste AA dos tokens.
**Pronto quando:** testado no iPhone com Face ID, notificação chegando com o app fechado, backup
aparecendo em Arquivos.

### Fase 12 · Redesenho Liquid Glass — G (quando o design chegar)

Barra de abas nativa do iOS 26 (`expo-router` NativeTabs), `expo-glass-effect` (GlassView) nos
cartões e folhas, componentes SwiftUI do `@expo/ui` onde fizer sentido, ícones SF Symbols,
animações com `react-native-reanimated`. Os tokens da Fase 0 viram os do design novo; a lógica
não muda.
**Pronto quando:** as telas batem com o design enviado, nos temas claro e escuro.

### Fase 13 · Recursos nativos (desejáveis) — G

Em ordem de valor e de risco:
1. **Atalhos / App Intents:** "Registrar 35 reais de Uber no FinAI" (interpreta, mostra e pede
   o sim), "Quanto posso gastar?".
2. **Automação da Carteira:** o gatilho "Transação" do Atalhos manda o gasto para o FinAI como
   sugestão "para confirmar" (o substituto da leitura de notificação).
3. **Widgets** (WidgetKit): "Livre até o salário", próximas contas, atalho de lançar; valor
   escondido com o bloqueio ligado. Precisa de App Group, que a tabela da Apple lista para conta
   grátis: **confirmar instalando**.
4. **Live Activity** da fatura ou do dia mais apertado (atualização local).
5. **Apple Watch:** consultar o livre e lançar um gasto. **Incerto** com conta grátis + Sideloadly;
   se não instalar, fica registrado como dependente da conta paga e o app segue sem ele.
**Pronto quando:** cada item instalado e funcionando no iPhone, ou registrado aqui como não
suportado, com o motivo.

### Fase 14 · Finalização (versão 1.0) — M

- Paridade: checklist tela a tela contra o Android (cada controle do inventário do
  `web/README.md` mais os do Android que o web não tem), cada item conferido ou listado como
  fora de escopo.
- Desempenho: abertura com 2 anos de dados, rolagem das listas, tamanho do `.ipa`.
- Segurança e privacidade: `PRIVACY.md` com a seção do iOS, nada de dado financeiro em log,
  chaves só no Keychain.
- Robustez: app sem dados, backup corrompido, renovação do Sideloadly perdida (o app volta a
  abrir ao reassinar, sem perder dados), troca de iPhone (backup → novo aparelho).
- Docs: `ios/README.md` final, `CLAUDE.md` e `docs/HISTORICO.md`.
- Tag `ios-v1.0` gera o `.ipa` final anexado à release.
**Pronto quando:** você usa só o iPhone por uma semana sem precisar do Android para nada do que
o app promete.

## 5. Fora do escopo (decidido)

- App Store, TestFlight, push remoto, sincronização em tempo real Android ↔ iOS (a ponte é o
  arquivo de backup, nos dois sentidos).
- Leitura de notificação ou SMS de banco.
- Backend próprio para IA.

## 6. Riscos

| Risco | Plano |
|---|---|
| Expo Go da loja muda de SDK antes do projeto | Atualizar o projeto (`npx expo install expo@latest --fix`) logo que o Expo Go pedir; nas fases com build próprio, o Expo Go deixa de importar. |
| Apple muda os limites da conta grátis ou o Sideloadly para de funcionar | Alternativas no mesmo fluxo: AltStore/SideStore. Último recurso: Apple Developer Program. |
| Renovação perdida (app expira) | O app só não abre; os dados ficam. Reassinar com o mesmo Apple ID e bundle id resolve. Backup automático cobre o pior caso. |
| Paridade com o Android se perder | Toda porta nova entra com cenário golden; mudou regra no Kotlin, regenera e roda `npm test`. |
| Módulo Swift sem Mac para depurar | Mantê-los pequenos e com entrada/saída simples; log do build no Actions; testar pelo `.ipa`. |
