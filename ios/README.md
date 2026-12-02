# FinAI iOS

O FinAI para iPhone, de uso pessoal. Expo (SDK 58) + React Native + TypeScript + Expo Router.
O plano completo, da Fundação à versão 1.0, está em [`../planning-ios.md`](../planning-ios.md).

**Sem Mac e sem pagar:** o dia a dia roda no **Expo Go**; o app instalável é um `.ipa` sem
assinatura compilado no GitHub Actions e assinado pelo **Sideloadly** com o seu Apple ID grátis.
Não usamos EAS Build (para instalar no aparelho, ele exige o Apple Developer Program pago).

## Rodar no iPhone pelo Expo Go (dia a dia)

Precisa: Node 22, o Expo Go no iPhone (SDK 58) e login na mesma conta Expo nos dois lados.

```powershell
cd C:\Users\joaov\AndroidStudioProjects\finai-android\ios
npm install
npx expo login
npm run tunnel
```

Leia o QR com a câmera do iPhone. Cada arquivo salvo recarrega o app na hora. Na mesma rede
Wi-Fi, `npm start` também serve (mais rápido que o túnel; se o iPhone não achar o PC, use o túnel).

Conferir as telas no navegador do Windows: `npm run web` (porta 8081). O `npm run web` copia antes o `canvaskit.wasm` do Skia para `public/` (fora do git), que a bolha do "Escrever ou ditar" usa no navegador. Serve para layout e
textos; o que é nativo (Face ID, notificação, SQLite) só vale no iPhone.

## Gerar e instalar o app de verdade (.ipa)

1. GitHub › aba **Actions** › **FinAI iOS (.ipa)** › **Run workflow** (ou crie uma tag `ios-v0.1.0`,
   que também anexa o arquivo à release). Leva uns 15–25 minutos num Mac da nuvem.
   Pelo terminal:

   ```powershell
   gh workflow run ios-ipa.yml --ref main
   gh workflow run ios-ipa.yml --ref main -f relogio=true      # com o app do Apple Watch
   gh workflow run ios-ipa.yml --ref main -f extensoes=false   # sem widgets e App Group
   ```

   Opções (Fase 13): **extensoes** (ligada) põe os widgets, a Live Activity e o App Group;
   **relogio** (desligada) põe o app do Apple Watch e a complicação. Desligue "extensoes" só se o
   Sideloadly recusar o App Group: o app instala sem os widgets.

2. Baixe o artefato **FinAI-ipa** da execução (é um zip com o `FinAI.ipa` dentro; com as opções, o
   nome diz `-com-relogio` ou `-sem-extensoes`).
3. iPhone no cabo, **Sideloadly** aberto: arraste o `FinAI.ipa`, escolha o seu Apple ID e Start.
   Na primeira vez: Ajustes › Geral › VPN e Gerenciamento de Dispositivos › confiar no seu Apple ID,
   e Ajustes › Privacidade e Segurança › **Modo de Desenvolvedor** ligado (o iPhone reinicia).
4. Deixe a **renovação automática** do Sideloadly ligada: com o Apple ID grátis o app expira em
   7 dias. Expirar não apaga os dados; reassinar com o mesmo Apple ID devolve tudo.

Limites da conta grátis: até 3 apps instalados assim e 10 App IDs por semana. Cada extensão gasta um
App ID na primeira instalação: o app com widgets usa 2; com o relógio, 4.
## Perfil, segurança e notificações (Fase 10)

- **Perfil** (`src/app/perfil.tsx`): nome (só no aparelho, `src/state/device.ts`, nunca entra em prompt),
  renda (`src/app/renda.tsx`: dia fixo ou Nº dia útil, divisão em adiantamento e saldo, comando
  `saveIncome`), margem − / + de R$ 50, categorias e orçamentos (`src/app/categorias.tsx`), aparência.
- **Bloqueio** (`src/components/app-lock.tsx`, `src/data/auth.ts`): Face ID ou código pelo
  `expo-local-authentication`; volta a pedir depois de 60 s fora; capa sobre a tela fora do primeiro
  plano. Nunca fecha o app: sem senha no aparelho ou com erro do sistema, abre. Só liga depois de um
  desbloqueio que funcionou.
- **Notificações locais** (`src/data/notifications.ts`, plano em `../web/src/domain/notify.ts`): o app
  agenda os próximos 7 dias ao abrir, ao sair e depois de gravar (`src/state/lifecycle.ts`). O plugin
  do `expo-notifications` vai com `enableRemoteNotifications: false`: sem o `aps-environment`, que a
  conta grátis não assina. Na demonstração nada é agendado.
- **Backup automático** (`src/data/auto-backup.ts`): `Documents/Backups`, visível em Arquivos › No meu
  iPhone › FinAI (`UIFileSharingEnabled` no `app.json`); só a base pessoal, app vazio não grava, 7 cópias.
  No Expo Go a pasta é a do Expo Go; a pasta do FinAI só aparece no `.ipa`.
- **CSV** em Perfil › Seus dados (`../web/src/domain/csv.ts`).
- **Acessibilidade:** `Txt financial` lê os valores por extenso (`src/speak.ts`), os gráficos têm resumo,
  os − / + são controles ajustáveis e o contraste AA dos textos é conferido em teste (`contrast.test.ts`).

**Nunca troque o `bundleIdentifier` (`com.finai.app.ios`)**: com outro id o iPhone instala outro
app, e os dados ficam no antigo.

O ícone instalado é o novo monograma em íris. O iOS seleciona a variante escura ou tingida de
acordo com a aparência da Tela de Início. A cor da variante tingida, inclusive bordô, vem do iOS.

## Importar fatura e extrato (Fase 11)

- **Folha Importar** (`src/app/importar.tsx`, Perfil › No iPhone ou a ação de importar): Arquivo do banco
  (CSV, XLSX, OFX, PDF), Foto da fatura, Fotografar agora e Backup do Android. Revisão com "6 novos" ou
  "0 novos, 6 já estavam no app", fatura de cartão ou extrato de conta, efeito no livre e desfazer.
- **Leitura:** o motor compartilhado (`../web/src/domain/importer/read.ts`) decide o formato; PDF e foto
  passam pelo módulo Swift (`modules/finai-native`: PDFKit e Vision, no aparelho). No Expo Go e no
  navegador, PDF e foto avisam que precisam do `.ipa`; CSV, XLSX e OFX funcionam em todo lugar.
- **De outro app:** Compartilhar › FinAI (ou "Abrir com") manda o arquivo para a folha
  (`src/app/+native-intent.tsx`).
- Teste: `src/state/__tests__/import.test.ts` (as faturas de `../samples/` e o extrato OFX no SQLite).

## Modelo do iPhone (Fase 12)

Num iPhone com iOS 26 e Apple Intelligence ligada, o Intelligence entende as perguntas pelo modelo da
Apple, no aparelho e sem internet (`src/data/apple-ai.ts`, `modules/finai-native/ios/AppleIntelligence.swift`).
Ele vem antes das chaves no roteador; pedido longo ou falha vão para a primeira chave. Perfil ›
Intelligence mostra o estado e deixa desligar. Só no `.ipa`.

## Widgets, Siri, Live Activity e relógio (Fase 13)

- **O resumo** (`src/state/glance.ts`): o app calcula e formata o livre, as próximas contas, a meta e o mês
  e grava no App Group `group.com.finai.app.ios` ao abrir, ao sair e depois de gravar
  (`src/data/ecosystem.ts`, `src/state/lifecycle.ts`). O Swift só desenha. Com bloqueio ou valores ocultos,
  sai "••••".
- **Siri e Atalhos** (`native/intents/FinaiIntents.swift`, posto no alvo do app pelo
  `plugins/with-finai-intents.js`): "Quanto posso gastar no FinAI", "Lançar gasto no FinAI", "Posso
  comprar no FinAI", "Guardar dinheiro no FinAI", "Próximas contas no FinAI". Os que gravam só abrem a tela
  preenchida (`finai://lancar?valor=…`).
- **Widgets e Live Activity** (`targets/widget/`, pelo `@bacons/apple-targets`): pequeno, médio, objetivo,
  grande e tela bloqueada; "Até o salário" e a fatura do dia na Dynamic Island.
- **Apple Watch** (`targets/relogio/`, `targets/relogio-complicacao/`): só com `FINAI_RELOGIO=1`.
- O passo a passo para a pessoa está em Perfil › Widgets, Siri e relógio (`src/app/ecossistema.tsx`).
- Conferir o projeto Xcode no PC sem Mac: `npx expo prebuild --platform ios --clean --no-install` (gera
  `ios/ios`, fora do git) e procure os alvos `FinAIWidgets`, `FinAIRelogio` no `project.pbxproj`.

## Versão 1.0 (Fase 14)

Paridade com o Android em `../docs/PARIDADE-IOS.md` (com a coluna para marcar no iPhone), desempenho com
2 anos de dados e robustez em `src/data/__tests__/release.test.ts`, privacidade no `../PRIVACY.md`. Quando
a semana de uso só com o iPhone passar: `git tag ios-v1.0 && git push origin ios-v1.0` gera o `.ipa` e a
release.

## Verificações

```powershell
npm run typecheck
npm run lint
npm test
npm run export:ios
```

`export:ios` gera o bundle JavaScript do iPhone no Windows: prova que o Metro acha o motor
compartilhado antes de gastar um build na nuvem.

## Como está organizado

| Pasta | O que tem |
|---|---|
| `src/app/` | Rotas do Expo Router. Abas Início, Transações, Planejar, Intelligence e Perfil. Carteira e folhas abertas sobre a aba atual. |
| `src/theme/` | Tokens Liquid Glass, tipografia do sistema, categorias do Android, aparência e privacidade. |
| `src/components/` | Painéis, valores, navegação, vidro, folhas, teclado de valor e aviso Desfazer. |
| `src/data/` | SQLite: `schema.ts` (tabelas e migrações, nunca destrutivas, versão em `PRAGMA user_version`), `store.ts` (`SqliteStore`: ler, gravar uma ação numa transação, desfazer, substituir tudo), `sqlite.ts` (o `expo-sqlite`, um arquivo por espaço), `backup-files.ts` (escolher o backup em Arquivos e exportar pela folha de compartilhar). |
| `src/state/app.ts` | Estado (Zustand): espaço aberto (base pessoal ou demonstração), snapshot em memória relido depois de cada gravação, `commit`, `undo`, última ação para o "Desfazer". |
| `src/state/finance.ts` | Os números das telas, calculados pelo motor compartilhado sobre o snapshot (o livre sempre pela visão `engine(s)`, sem vale e investimento). |
| `src/native/finai.ts` | O módulo Swift próprio visto do JavaScript; `null` no Expo Go e no navegador. |
| `modules/finai-native/` | Módulo Swift (Expo Modules): PDF e foto, modelo da Apple, App Group, Live Activity, ponte com o relógio. |
| `targets/` | Alvos nativos extras (`@bacons/apple-targets`): `widget/` (widgets e Live Activity), `relogio/` e `relogio-complicacao/`. |
| `native/intents/` + `plugins/` | App Intents da Siri e o plugin que os põe no alvo do app no prebuild. |
| `app.config.js` | Liga e desliga as extensões e o relógio no build (`FINAI_EXTENSOES`, `FINAI_RELOGIO`). |
| `../web/src/domain/` | **Motor compartilhado com o FinAI Web** (`@domain/*`): saldo, projeção, livre, séries, backup, importador. Não copie: importe. |
| `../web/src/data/` | **Comandos compartilhados** (`@data/*`): `draft.ts` (rascunho, gravar e desfazer), `commands.ts` (as únicas funções que mudam dados), `demo.ts`. Nunca importe o `store.ts` de lá (é IndexedDB). O `metro.config.js` observa as duas pastas e resolve o `fflate` pelo `node_modules` daqui. |

## Dados (Fase 2)

- **Primeiro uso:** importar o backup do Android (arquivo `.json` em Arquivos ou iCloud Drive, com
  prévia), começar do zero (conta, saldo, renda principal e o dia em que cai, margem) ou ver a
  demonstração, num banco separado (`finai-demo.db`). A escolha do espaço fica no AsyncStorage.
- **Ponte com o Android:** Perfil › Seus dados › Exportar (folha de compartilhar) e Importar
  (substitui a base pessoal; com dados nela, pede confirmação). É o mesmo formato do Android e do web.
- **Desfazer:** aviso por 8 s depois de cada gravação e histórico em Perfil › Seus dados.
- **Esquema:** uma tabela por entidade, `id` e `rev` em coluna e o registro em JSON. Campo novo no
  tipo não pede migração; passo novo entra no fim de `MIGRATIONS` em `src/data/schema.ts`.
- **Testes:** `npm test` (Jest) roda a camada SQLite sobre o `node:sqlite` do Node 22 (o mesmo SQLite
  do iPhone): migração, gravação atômica e idempotente, desfazer, e os seis backups do Kotlin em
  `web/tests/golden/` gravados, reabertos e reexportados com o mesmo livre.
- **No navegador** o `expo-sqlite` roda em WebAssembly (só para conferir telas; um pouco mais lento).

## Liquid Glass (Fase 3)

O olho do Início oculta os valores nas telas. Em Perfil › Privacidade é possível ligar essa
proteção ao abrir o app. O app segue as opções Reduzir Movimento e Reduzir Transparência do iOS.
As folhas de lançamento e simulação são prévias, e a conversa do Intelligence usa exemplos.
Carteira, compromissos, orçamento, metas e os lançamentos já existentes leem a base aberta.

## Carteira (Fase 4)

- **Onde:** ícone da carteira no Início e Perfil › Contas e cartões. Páginas `carteira`, `conta` e
  `cartao`; folhas `transferir`, `pagar-fatura`, `conferir-saldo`, `editar-conta`, `editar-cartao`.
  Peças comuns (gravar e fechar a folha, efeito no livre, valor pelo teclado) em
  `src/components/wallet.tsx`.
- **Regras** em `../web/src/domain/wallet.ts` e nos comandos compartilhados: tipo de conta (corrente,
  dinheiro, vale-refeição, investimento), cartão com fechamento e vencimento (sem limite), a fatura
  de cada compra pelo fechamento, faturas paga/fechada/aberta/prevista, parceladas, e o que fica
  fora do livre. Conta ou cartão vindo do Android sem registro aparece derivado.
- **Dados:** SQLite versão 2 (`contasBancarias`, `cartoes`). No backup, a chave `web.carteira`
  (o Android ignora; ao voltar de lá, os tipos e os dias informados se perdem).

## Início (Fase 5)

- **O que mostra:** saudação, o livre (tocar abre a conta, com a estimativa do dia a dia à parte),
  saldo hoje · menor saldo · depois do salário, "Para você saber", entradas e saídas por Semana,
  Mês, 3 meses e Ano, próximos compromissos (Pagar, Recebi, Reabrir), cartões e objetivos com ritmo.
- **Regras** em `../web/src/domain/home.ts`; números da tela em `src/state/home-model.ts` (sem React,
  testado no Node); hook e dispensa em `src/state/home.ts`; peças em `src/components/home.tsx`.
- **Dispensa:** `meta.preservado.avisos`, no formato do Android. Dispensado só volta se piorar;
  "Não é fixo", coach e fechamento não voltam. "Mostrar os dispensados" desfaz as dispensas.

## Lançar e Transações (Fase 6)

- **"+" (`src/app/lancar.tsx`):** saída, entrada, transferência; frase ("35,90 de farmácia hoje no pix"),
  que só preenche os campos; cartão de à vista a 24×; Repetir; "vou pagar" vira conta a pagar; efeito
  no livre antes de salvar. Abre também com `editar`, `duplicar` (+ `mes`) e `conta`.
- **Transações:** a lista sai de `../web/src/domain/transactions.ts`; filtros em `src/state/transactions.ts`
  (Zustand), folha `filtros.tsx`, detalhe `lancamento.tsx`.
- **Intérprete de frase:** `../web/src/agent/interpret.ts`, importado como `@agent/interpret` (só ele:
  o resto de `web/src/agent` fala com provedores de IA e não entra no app ainda).

## Planejar › Fluxo e simulador (Fase 7)

- **Regras** em `../web/src/domain/plan.ts`: calendário, projeção em degraus, comprometimento da
  renda (aviso acima de 60%), simulador e lista de desejos. Peças em `src/components/plan.tsx`.
- **Simulador (`src/app/simular.tsx`):** nada grava. "Fiz a compra: lançar" abre `lancar.tsx` com
  `valor`, `descricao`, `conta`, `parcelas` e `data`; o sim é o botão de salvar dele.
- **Lista de desejos:** `src/state/plan.ts`, chave `desejos` no `kv` do espaço (a mesma do web).

## Intelligence (Fase 9)

- **O agente é o do web** (`../web/src/agent/`, `@agent/*`): intérprete local, ferramentas, propostas e
  roteador de provedores. `src/state/intelligence.ts` liga o `Agent` ao `commit` do app (`AgentStore`)
  com `confirmarLancamentos`: todo lançamento pelo chat chega como cartão e só grava no Confirmar.
  A conversa fica no `kv` do espaço (fora do backup).
- **Cartões** em `src/components/intelligence.tsx` (livre, registro, compra, metas, gastos que
  subiram); os números vêm de `reply.card`, calculados pelo motor. As fontes abrem as telas por
  `openTarget`.
- **Chaves** em `src/data/ai-keys.ts`: Keychain (`expo-secure-store`, que o Expo Go já traz); no
  navegador da prévia, o armazenamento da página. Perfil › Intelligence (`src/app/ia.tsx`) salva,
  testa e remove. "Sei sobre você": `src/app/memoria.tsx`.
- **Avisos de categoria** ("Avisar aos 80%"): regra em `../web/src/domain/watches.ts`, aparecem no
  Início ("Para você saber") e em Planejar › Orçamento, com "Desligar".

## Barra de abas (D8)

- **iPhone:** `NativeTabs` em `src/app/(tabs)/_layout.tsx`, a barra do sistema com o Liquid Glass do
  iOS 26. O círculo de Lançar/Simular é a aba `acao` (`role="search"`), que volta para a aba de
  origem e abre a folha. As telas reservam o espaço da barra elas mesmas (`disableAutomaticContentInsets`).
- **Navegador e Android:** a barra desenhada (`src/components/navigation.tsx`). As abas e a ação de
  cada uma ficam em `src/state/tabs.ts`, iguais nos dois.

