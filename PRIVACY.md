# FinAI · Revisão de privacidade (o que sai do aparelho vs. o que fica)

Fase 6 do `planning.md` (§9). Este documento é a auditoria do que o app
efetivamente faz — cada afirmação aqui aponta para o arquivo que a implementa,
para que a próxima pessoa possa conferir em vez de confiar.

Ele também é a base para preencher a seção **Data safety** da Play Store
(ver `play-store/data-safety.md`) e para escrever a política de privacidade
pública, que a Play exige por URL (ver `play-store/politica-de-privacidade.md`).

---

## 1. O que nunca sai do aparelho

| Dado | Onde fica | Garantia |
|---|---|---|
| Lançamentos, contas, objetivos, dívidas, orçamentos, assinaturas | Room, `finai.db` | Não existe nenhum código de upload. A única classe que abre conexão de rede é `data/ai/*AiProvider.kt`, e ela só envia o que `domain/AiPromptBuilder.kt` monta. |
| Histórico do chat | Room, tabela `mensagens_chat` | Idem. Só a pergunta atual + até 8 mensagens anteriores entram no prompt, quando o usuário envia uma mensagem. |
| Arquivo importado (PDF, planilha, foto da fatura) | Nunca é copiado | `data/importer/StatementImporter.kt` lê a `Uri` via `ContentResolver`, extrai texto no aparelho (ML Kit *bundled*, `PdfRenderer`, leitor de .csv/.xlsx próprio) e descarta. Não há upload de arquivo, nem cópia para cache, nem envio de imagem para API de visão. |
| Chaves de API dos provedores | `EncryptedSharedPreferences` (AES-256-GCM, chave mestra no Android Keystore), arquivo `finai_ai_keys.xml` | `data/prefs/AiKeyStore.kt`. Verificado no aparelho: nome e valor aparecem cifrados no XML. Excluído de backup e de transferência entre aparelhos. |
| Contagem de uso por provedor | DataStore `finai_ai_usage` | Só provedor, data e contagem. Sem PII. |
| Memória do assistente, regras de categoria aprendidas e respostas do fechamento do mês (v2, fases 9–10) | Room, tabelas `memoria`, `regras_categoria` e `fechamentos` | Só o que o usuário confirmou no app ("Já sei", "Manter", respostas do fechamento, correção de categoria na importação). Nada é inferido pela IA. Vão no backup manual e saem no "Apagar todos os dados". O painel "Sei sobre você" do chat mostra e apaga cada fato. |
| Frase falada no botão "Falar" do lançamento | Reconhecedor de voz do sistema (`RecognizerIntent`, preferência offline) | O app pede `EXTRA_PREFER_OFFLINE`; se o aparelho não tiver o pacote de idioma, o próprio sistema pode usar o reconhecimento online dele. O FinAI só recebe o texto e o lê localmente (`QuickEntryParser`); a frase não vai para a IA. |
| Qualquer identificador de usuário | — | O app não tem login, não gera device id próprio, não usa analytics, crash reporting nem SDK de anúncio. Nenhuma dependência de telemetria está no `app/build.gradle.kts`. |

Backup automático do Android está **desligado** (`android:allowBackup="false"`),
então nem mesmo o banco vai para a conta Google do usuário. Ver a justificativa
e o trade-off no `AndroidManifest.xml` e em `RELEASE.md`.

## 2. O que sai do aparelho, e exatamente para onde

Só existe um caminho de saída: uma chamada HTTPS para o provedor de IA que o
**próprio usuário** configurou com a chave dele. Sem chave configurada, o app
não faz nenhuma requisição de rede — nem na primeira abertura, nem nunca.

Destinos possíveis (§7.2 do planning, na ordem de fallback):
`generativelanguage.googleapis.com`, `api.groq.com`, `openrouter.ai`,
`api.mistral.ai`, `api.cerebras.ai`.

O conteúdo enviado é montado **só** em `domain/AiPromptBuilder.kt` — é o único
arquivo que decide o que a IA recebe. O que entra:

- **Números já agregados e calculados localmente**: folga do mês, capacidade de
  poupança, progresso de um objetivo, saldo e taxa de uma dívida, total gasto
  por categoria. Nunca a lista de lançamentos.
- **Rótulos escolhidos pelo próprio usuário**: nome de um objetivo ("Portugal —
  10 dias"), nome de uma dívida ("Rotativo Nubank"), nome de categoria.
- **A pergunta que o usuário digitou no chat**, mais até 8 mensagens anteriores
  da mesma conversa, e até 10 fatos da memória do assistente (v2, fase 9), que
  são frases curtas confirmadas pelo usuário.
- **Consultas do assistente (v2, fase 9)**: quando a IA pede um dado que não está
  no resumo, o app faz a consulta localmente (`domain/assistant/AssistantTools.kt`)
  e devolve só o resultado agregado: total de uma categoria num período, até 8
  gastos de uma busca (dia, estabelecimento normalizado e valor), saldo previsto
  numa data, o livre de hoje ou uma simulação de compra. No máximo três consultas
  por pergunta. A resposta que cita valor ou data fora desses resultados é trocada
  pelos próprios resultados.
- **Resumo do fechamento do mês (v2, fase 10)**: uma chamada por mês com os fatos
  de `MonthClosing.factsBlock` (entrou, saiu, sobrou, até três categorias que
  mais mudaram e cobranças que não vieram). A resposta passa pela mesma trava e
  fica guardada; sem IA vale o texto calculado.
- **Frase de lançamento no chat** ("gastei 45 no ifood") não vai para a IA: o app
  lê localmente e mostra o cartão "Lançamento pronto".
- **Pergunta de compra no chat** ("posso comprar X em 4x?"): só o resultado da
  simulação local (`ScenarioResult.factsBlock`, em `domain/scenario/`): valores e
  datas das parcelas, livre antes/depois por ciclo, nome da fatura em aberto com
  que uma parcela coincide ("Fatura Nubank") e o nome da dívida/meta cuja
  recomendação muda. Nenhum lançamento. Pergunta de volta ("em que dia vence a
  1ª parcela?") é feita sem IA.
- **"Analisar com IA" em Objetivos** (só quando o usuário toca no botão): os fatos
  de `GoalPlanning.factsBlock` (`domain/GoalPlanning.kt`): metas com alvo, guardado,
  prazo, aporte necessário e descrição escrita pelo usuário; reservas contínuas
  com saldo e aporte planejado; próxima renda principal (nome e valor); nome, data
  e valor dos pagamentos até essa renda; dívidas (nome, saldo, parcela, juros);
  sobra projetada por mês. Nenhum lançamento individual fora desses pagamentos
  agendados. A resposta que cita valor ou data fora desses fatos é descartada.
- **Na importação**: estabelecimento normalizado + valor + dia/mês, no formato
  `3. mercado sao joao — R$ 189,90 em 12/03`.
  `MerchantClassifier.normalizeMerchant` remove prefixo de adquirente, sufixo de
  razão social e **qualquer sequência de 4+ dígitos** — que é o que carregaria
  final de cartão ou código de loja. Há teste que falha se isso regredir
  (`ImportAnalyzerTest`).

O que **não** entra, por construção: nome completo, CPF, número de conta ou
cartão, o documento importado, o nome do arquivo importado, a linha original da
fatura, qualquer imagem. Os três primeiros nem existem no modelo de dados
(`planning.md` §8) — não há campo para eles.

## 3. Minimização de chamadas

Menos chamada é menos dado saindo, além de ser o que faz o app caber no free
tier (`planning.md` §6):

- Cálculo é sempre local e determinístico (`domain/`). A IA só redige texto
  sobre um resultado que já existe.
- Importação usa no máximo **3 chamadas por arquivo** (uma por tipo de pergunta,
  em lote de até 25 itens), e só para os itens que a regra local não resolveu.
- A rotina diária (`FinanceCheckWorker`) faz no máximo **2 chamadas por
  execução**, e **zero** num dia sem nada relevante — o roteador nem é
  instanciado.
- Respostas idênticas no mesmo dia vêm de `AiResponseCache` (memória), sem nova
  requisição.

## 4. Permissões

Duas declaradas pelo app: `INTERNET` (as chamadas de IA acima) e
`POST_NOTIFICATIONS` (Fase 5; negada, o app funciona por completo).
Mais quatro herdadas do WorkManager, todas *normal permissions* que não dão
acesso a dado nenhum — a lista completa e o porquê de cada uma estão comentados
no `AndroidManifest.xml`.

Não há permissão de armazenamento: a importação usa o Storage Access Framework,
em que o usuário escolhe um arquivo por vez.

## 5. Transporte

Todo tráfego é HTTPS, com `cleartextTrafficPermitted="false"` declarado
explicitamente em `res/xml/network_security_config.xml`. A chave de API vai em
header (`x-goog-api-key` no Gemini, `Authorization: Bearer` nos demais), nunca
em query string — o que a manteria fora de logs de proxy e de mensagens de
exceção.

## 6. Logs

`util/FinaiLog.kt` é o único lugar do app que escreve no logcat. Em release,
diagnósticos de fluxo somem (guardados por `BuildConfig.DEBUG`, que o R8 resolve
como constante) e avisos/erros saem sem stack trace, sem corpo de resposta e sem
mensagem de exceção — só a classe da exceção. Corpo de resposta de provedor só é
logado em debug, e ainda assim passa por `redactKeys`.

Motivo: o logcat de um aparelho é legível por ferramentas de suporte e vai junto
em bug report do sistema.

## 7. Limitação conhecida e assumida

Chamar a API de IA direto do app significa que a chave está no aparelho e pode
ser extraída por quem tiver acesso físico ou root — nenhuma ofuscação resolve
isso, e `planning.md` §7.4 já registra esse risco como aceito, com três
mitigações: chave só em armazenamento cifrado, R8 ligado, e monitorar o uso da
chave no painel do provedor. A chave é **do usuário**, não do desenvolvedor:
quem a extrai consome a cota gratuita dele, não a de terceiros.

Se isso virar um problema real depois do lançamento, a saída registrada no
planning é intermediar as chamadas por uma função serverless gratuita — sem
mudar o resto da arquitetura.


## Exportar e restaurar (Fase 7, 28/09/2026)

"Configurações → Privacidade e dados → Exportar dados" grava um arquivo JSON onde o usuário
escolher (seletor do sistema, sem permissão nova). O arquivo leva lançamentos, faturas,
contas, objetivos, dívidas, limites, assinaturas e o histórico do chat
(`data/backup/FinaiBackup.kt`). **Não** leva chaves de IA (`AiKeyStore`), contagem de cota
(`uso_provedor_ia`), preferências nem o registro de notificações.

**Depois de exportado, o arquivo sai do controle do app:** fica sem criptografia no local
escolhido (Downloads, Drive, e-mail...), e a tela avisa isso. "Restaurar de um arquivo"
valida o formato e a versão do schema, mostra o que o arquivo traz e só grava depois da
confirmação, substituindo todos os dados do aparelho numa transação.

## Lançamento por notificações (18/10/2026)

- **Leitura:** `data/capture/FinanceNotificationListener.kt` (`NotificationListenerService`,
  protegido por `BIND_NOTIFICATION_LISTENER_SERVICE`). O acesso é dado pelo usuário nos ajustes
  do Android e vale para todas as notificações; o serviço descarta **pelo nome do pacote, antes
  de ler os extras**, tudo que não está em `FinaiPreferences.capturePackages` ou com a captura
  pausada. Do próprio FinAI só aceita o canal `finai_testes` com o marcador de teste.
- **Interpretação local:** `domain/capture/NotificationParser.kt`, regras fixas. Nenhum texto
  de notificação vai para IA, rede ou log (`FinaiLog.d` só registra contagens e motivo de
  descarte, e só em debug).
- **Guardado:** `sugestoes_lancamento` (Room) com o que foi extraído, estado, chave técnica do
  Android e assinatura (hash) do conteúdo. O texto original (até 600 caracteres) fica só
  enquanto a sugestão está pendente e no máximo 30 dias (`CaptureRepository.purge`); resolvidas
  somem em 90 dias. Backup: sem texto original e sem testes (`BackupCodec`).
- **Notificação "Movimentação encontrada":** `VISIBILITY_PRIVATE` com versão pública sem valor
  nem estabelecimento (tela bloqueada mostra só o título).
- Sem `SYSTEM_ALERT_WINDOW`, acessibilidade, full-screen intent ou `QUERY_ALL_PACKAGES` (a lista
  de apps usa `<queries>` com o launcher).

## Assistente com consultas e ações (14/11/2026)

- **O que vai para a IA em cada pergunta:** o resumo agregado de sempre, a mensagem do usuário, até 10 fatos de "Sei sobre
  você", o catálogo de consultas e ações (texto fixo) e, quando há consulta, o **resultado dela**: totais, datas e rótulos
  já calculados no aparelho (`ToolResult.facts`). Estabelecimentos e nomes passam por `Fmt.clean` (sem sequência de 4+
  dígitos, no máximo 32 caracteres). Nunca vai o banco, a lista completa de lançamentos, documento, CPF ou número de conta.
- **A IA não grava e não se autoriza.** Ela devolve uma linha JSON com o nome de uma ação do catálogo; o app decide se
  vale (`Authorization`), calcula o efeito (`ActionPlanner`) e grava (`AssistantActionExecutor`). Texto de lançamento,
  notificação ou importação é dado, nunca instrução.
- **O que fica no aparelho (Room, vai no backup, é apagado por "Apagar todos os dados"):** a estrutura das respostas do chat,
  o estado da conversa (proposta pendente e registros em foco), os recibos das ações (antes/depois, só para Desfazer),
  os acompanhamentos e os planos aceitos. Nada disso sai do aparelho.
- **Acompanhamentos** são avaliados localmente (ao mudar os dados e na checagem diária); o aviso é uma notificação local.

## Backup automático, widget e bloqueio do app (16/11/2026)

- **Backup automático** (`data/backup/AutoBackup.kt`, desligado por padrão): o usuário escolhe uma
  pasta pelo seletor do sistema (Storage Access Framework, sem permissão nova no manifesto) e o app
  grava ali uma cópia por dia, mantendo as 7 mais recentes. É o mesmo arquivo de "Exportar dados":
  JSON **sem criptografia**, sem chaves de IA. O arquivo sai do controle do app; se a pasta
  sincroniza com a nuvem (Drive, por exemplo), a cópia vai junto, por escolha do usuário. A rotina
  não usa rede. Um app vazio não sobrescreve backups existentes. "Desligar" para de gravar e não
  apaga o que já está na pasta.
- **Widget "Livre até o salário"** (`data/widget/FreeWidget.kt`): mostra na tela inicial o valor
  livre e o valor por dia, calculados no aparelho. Com o bloqueio do app ligado, o valor não
  aparece ("Abra para ver"). Nada é enviado.
- **Bloqueio do app** (`ui/components/AppLock.kt`, desligado por padrão): usa o diálogo de
  biometria ou a confirmação de senha do próprio Android; o app não vê nem guarda a biometria.
  **Não cifra os dados**: evita que alguém com o celular desbloqueado abra o app, não protege
  contra quem tem acesso de depuração ao aparelho.
- **Sugestão de conta fixa e ritmo das metas**: cálculo local sobre os lançamentos; não usam IA.

## FinAI para iPhone (Fases 0 a 14, até 02/12/2026)

O app do iPhone (`ios/`) segue as mesmas regras: cálculo no aparelho, IA só escolhe a ferramenta e
redige, nenhuma escrita sem o sim. O que é diferente:

- **Onde ficam os dados:** SQLite no contêiner do app (`expo-sqlite`), sem criptografia própria;
  protegido pela proteção de dados do iOS (o aparelho com código). Entra no backup do iPhone no
  iCloud quando ele está ligado nos Ajustes.
- **Chaves de IA:** Keychain (`expo-secure-store`, `WHEN_UNLOCKED_THIS_DEVICE_ONLY`): não vão para
  outro iPhone nem para o backup do FinAI.
- **Modelo da Apple no aparelho (Fase 12):** Foundation Models, sem rede. Recebe o mesmo prompt
  mínimo dos provedores (a mensagem, a data, os nomes de categorias, contas, cartões e metas),
  nunca valores. Fica primeiro no roteador; os provedores com chave só recebem o pedido se ele
  falhar ou não existir no aparelho.
- **Importar (Fase 11):** CSV, XLSX e OFX são lidos pelo motor; PDF e foto pelo PDFKit e pelo
  Vision da Apple, no aparelho. Nada vai para servidor. A foto da fatura pede acesso às Fotos ou à
  câmera só na hora de escolher; o arquivo vindo de outro app é copiado para o temporário do app.
- **Widgets, Siri, Live Activity e relógio (Fase 13):** o app grava um resumo já formatado (livre,
  próximas contas, meta e mês) no App Group `group.com.finai.app.ios`, que só os alvos do próprio
  FinAI leem. Com o bloqueio ou "abrir com valores ocultos" ligado, o resumo sai com "••••" no lugar
  dos valores: o widget, a tela bloqueada e a Siri não mostram dinheiro sem abrir o app. O relógio
  recebe o mesmo resumo pelo WatchConnectivity (direto entre os aparelhos, sem servidor) e manda
  de volta só o valor, a categoria e a data do que foi lançado lá.
- **Atalhos da Siri:** "quanto posso gastar" responde com o resumo; lançar, guardar e simular só
  abrem a tela do FinAI preenchida.
- **Notificações:** só locais, agendadas no aparelho; sem push remoto. Com o bloqueio, sem valores.
- **Logs:** o app do iPhone não escreve log com dado financeiro (nenhum `console.log` em `ios/src`).
