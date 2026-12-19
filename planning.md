# FinAI Android · Planning

Documento de levantamento de requisitos e planejamento para transformar o protótipo `FinAI Mobile.dc.html` (Claude Design) em um app Android nativo. Baseado no protótipo navegável, no transcript de design em `chats/chat1.md` e nas decisões abaixo, confirmadas antes de escrever este documento:

- **Stack:** Kotlin + Jetpack Compose (nativo, só Android, sem plano de iOS).
- **Chamadas de IA:** feitas diretamente do app às APIs dos provedores, sem backend intermediário.
- **Escopo deste documento:** requisitos funcionais e não funcionais, estratégia de IA gratuita e roadmap por fases.

---

## 1. Contexto

O app existe hoje como um site rodando localmente, usando a API do Gemini para gerar os insights financeiros. O uso ao longo do tempo levantou uma dúvida real: o limite diário gratuito do Gemini pode não sustentar o volume de chamadas que o app faz (chat, leitura de objetivos, veredito do simulador, decisões sugeridas, coach comportamental, importação de fatura). A migração para Android nativo é a oportunidade de resolver isso de forma estrutural, não só trocar de plataforma.

O princípio de privacidade que já aparece no protótipo ("Extrai os lançamentos sem enviar o PDF para fora do aparelho", tela de Importar) deve virar um requisito geral do produto: dados financeiros ficam no aparelho por padrão, e só o mínimo necessário é enviado para IAs externas.

## 2. Escopo

**Dentro do escopo:**
Todas as telas e fluxos do protótipo: Início, Agenda, Objetivos, Dívidas, Orçamentos/Limites, Importar fatura, Assistente (chat), Simulador "Posso comprar?", notificações da IA, menu de ação rápida (FAB).

**Fora do escopo (por enquanto):**
- iOS.
- Sincronização em nuvem / múltiplos aparelhos / login.
- Conexão automática com bancos (open finance). A entrada de dados é manual ou por importação de fatura (PDF, planilha, foto).
- Backend próprio. Todas as chamadas de IA partem do app.

## 3. Levantamento de requisitos funcionais

Requisitos extraídos tela a tela do protótipo, com a lógica de cada `onClick`/estado do `support.js` traduzida em comportamento esperado.

### 3.1 Início (Home)
- Saudação e resumo do que está pendente no mês.
- Cartões de **Objetivos** (2 principais + atalho para "ver todos"): nome, prazo, valor guardado vs meta, barra de progresso, nota contextual.
- Cartão **"Pode gastar hoje"**: saldo seguro diário calculado a partir de renda, contas fixas e metas already comprometidas; anel indicando dias restantes até o fim do mês; atalhos para o simulador de compra e para ajustar limites.
- **Decisões para você**: lista de sugestões (negociar dívida, cancelar assinatura, destinar 13º/bônus etc.), cada uma com motivo, impacto estimado, e ações de aceitar/adiar. Alternável entre três formatos de apresentação (Cartões, Feed, Chat) sem mudar o conteúdo.
- **Linha do tempo do ano**: entradas extras previstas (13º, bônus, restituição) e o que ainda não tem destino definido.
- **Próximos 7 dias**: lista curta de contas a vencer/receber, com atalho para a Agenda completa.
- **Coach de comportamento** (opcional, configurável): padrão identificado no gasto (ex.: delivery em dias de trabalho tarde), com atalho para aprofundar no chat.

### 3.2 Agenda
- Navegação por mês.
- Totais do mês: a pagar vs a receber, com contagem de itens.
- Dica contextual da IA sobre ordem de pagamento (ex.: evitar rotativo do cartão).
- Lista de contas com status (pago, pendente, atrasado, vence hoje, previsto).
- Duas visões (10/10/2026): **Mensal** (o mês-calendário, pelo vencimento) e **Sequencial**
  (os ciclos entre salários em ordem, com o saldo depois de cada movimento, sem recomeçar no
  dia 1º). A sequencial é desenhada a partir dos mesmos `PayCycle` do "Livre até o salário"
  (`domain/CashFlowTimeline.kt`); o menor saldo do ciclo atual é o livre.

### 3.3 Objetivos (Metas)
- Capacidade de poupança mensal calculada (renda menos gastos fixos e parcelas).
- Lista completa de objetivos (viagem, compra, reserva) com progresso, badge de status (no ritmo / reavaliar / prioridade), leitura da IA sobre o objetivo (conflito com outra meta, efeito de direcionar um bônus, etc.), ação principal (ex. "direcionar bônus", "adiar 3 meses") e atalho para simular no chat.

### 3.4 Dívidas
- Total em aberto, juros por mês, previsão de "livre de dívida".
- Ordem de ataque sugerida por custo do juro (não por valor da dívida), com barra de progresso e taxa de cada dívida.
- Roteiro de negociação passo a passo para uma ligação real (o que dizer, o que pedir, alternativa de proposta).
- Atalho para "ensaiar a ligação" no chat.

### 3.5 Orçamentos / Limites
- Barra de progresso por categoria (alimentação, transporte, lazer, assinaturas, saúde) com nota de projeção (ex.: "no ritmo atual fecha X acima").
- Lista de assinaturas que a IA identificou como pouco usadas, com ação de cancelar/manter.

### 3.6 Importar fatura
- Upload de PDF, planilha ou foto.
- Etapas visíveis do processamento: extração, classificação por categoria, detecção de assinatura/parcela, separação de duplicados para confirmação manual.
- Resultado: lançamentos prontos para revisar antes de entrar na Agenda.

### 3.7 Simulador "Posso comprar?"
- Valor da compra (presets + valor livre).
- Veredito (cabe / cabe mas custa tempo / não cabe) com explicação.
- Efeito da compra na folga do mês, na data do próximo objetivo e na cobertura da reserva de emergência.
- Atalho para perguntar mais no chat.

### 3.8 Assistente (Chat)
- Conversa livre sobre as finanças do usuário, com sugestões de pergunta prontas.
- Respostas devem citar números reais do usuário (extrato, metas, dívidas), não genéricos.
- Indicador de "pensando" enquanto a resposta é gerada.

- **Perguntas de compra e parcelamento** (29/09/2026): "posso comprar uma cadeira de R$ 1.000
  em 4x?" não vai direto para a IA. O app extrai a intenção (valor, parcelas, valor da parcela,
  forma de pagamento, data da 1ª parcela), pergunta o que faltar quando muda a conta (data da
  1ª parcela/fatura, forma de pagamento), insere a compra só em memória no fluxo central e
  recalcula por ciclo; a IA só redige a partir desse resultado, e a resposta é descartada se
  citar valor ou data fora dele. Registrar a compra é uma ação separada, com confirmação.

### 3.9 Notificações
- Lista de avisos proativos (fatura vencendo, categoria perto do limite, entrada extra confirmada).

### 3.10 Ação rápida (FAB)
- Lançar gasto manual (texto ou voz).
- Importar fatura.
- Abrir o simulador.
- Criar novo objetivo.

## 4. Requisitos não funcionais

- **Idioma e formato:** pt-BR, valores em R$ com formatação brasileira (igual ao protótipo).
- **Privacidade em primeiro lugar:** dados financeiros do usuário (lançamentos, saldos, dívidas, nome) permanecem no aparelho por padrão (armazenamento local). Documentos importados (PDF/foto de fatura) são processados no aparelho sempre que possível; nada de upload de documento inteiro para terceiros.
- **Minimização de dados enviados à IA:** ao chamar qualquer provedor de IA externo, enviar o mínimo necessário (números agregados e texto da pergunta), nunca o documento original, nome completo, CPF ou números de conta.
- **Funcionamento offline parcial:** todas as telas com dados já carregados (Início, Agenda, Objetivos, Dívidas, Orçamentos) devem funcionar sem internet; só as funções que dependem de IA (chat, importação, insights novos) exigem conexão.
- **Resiliência a indisponibilidade de IA:** se todos os provedores de IA estiverem sem cota ou fora do ar, o app continua funcional (números e regras locais seguem calculados), só o texto explicativo da IA fica indisponível com uma mensagem clara.
- **Custo zero de operação:** nenhuma dependência paga obrigatória; tudo com camada gratuita.
- **Acessibilidade básica:** contraste adequado, áreas de toque grandes o suficiente (já refletido no protótipo), suporte a fonte do sistema.
- **Zero-cost hard limit:** o aplicativo não deve depender de nenhum recurso pago nem realizar fallback automático para tiers pagos. Todas as integrações devem operar exclusivamente em planos/modelos gratuitos. Ao esgotar todas as cotas gratuitas, funcionalidades determinísticas continuam disponíveis e recursos de IA entram em degradação graciosa até a renovação das cotas.
## 5. Arquitetura técnica proposta

- **UI:** Jetpack Compose, Material 3, seguindo a linguagem visual do protótipo (fundo `#fafafa`, cartões brancos, cartão escuro `#18181b`, verde `#10b981`, ilha de navegação escura flutuante).
- **Padrão de app:** MVVM (`ViewModel` + `StateFlow`) por tela, espelhando o `state`/`renderVals()` do `support.js` do protótipo.
- **Persistência local:** Room (SQLite) para lançamentos, contas, objetivos, dívidas, orçamentos e histórico de chat. É a fonte de verdade dos números do app.
- **Preferências e chaves de API:** `DataStore` (chaves de API dos provedores de IA guardadas com `EncryptedSharedPreferences`/Android Keystore, nunca em texto puro).
- **Rede:** Retrofit ou Ktor Client para chamar as APIs de IA.
- **Trabalho em segundo plano:** `WorkManager` para a rotina diária que recalcula saldo seguro, verifica orçamentos e decide se vale gerar uma notificação nova.
- **OCR de fatura:** ML Kit Text Recognition (on-device, gratuito, sem limite de uso) para extrair texto de foto/PDF antes de qualquer chamada de IA.

## 6. Princípio central: IA para linguagem, cálculo é local e determinístico

Este é o ponto que mais ajuda a resolver o problema de limite gratuito: hoje, se toda a "inteligência" do app depende de uma chamada de IA, cada tela vira uma chamada de API. A recomendação é inverter isso.

- **Sempre calculado localmente em Kotlin, sem IA:** saldo seguro do dia, progresso de metas, capacidade de poupança, juros e ordem de ataque das dívidas, progresso de orçamento, detecção de assinatura pouco usada, status de conta (atrasada/pendente/paga). São operações determinísticas sobre os dados do usuário; usar IA para isso custaria cota gratuita à toa e ainda arriscaria erro de conta feito por um modelo de linguagem.
- **Só passa pela IA:**
  - Redigir a explicação em linguagem natural de um resultado já calculado (ex.: o texto do veredito do simulador, a "leitura da IA" de um objetivo, o texto de uma notificação).
  - Conversa livre no chat.
  - Classificar categoria de um lançamento importado quando a regra local não reconhece o estabelecimento.
  - Gerar o roteiro de negociação de dívida.

Isso reduz drasticamente o número de chamadas por sessão de uso e torna viável caber no free tier de qualquer provedor.

## 7. Estratégia de IA: múltiplos provedores gratuitos

### 7.1 Por que não depender só do Gemini
O Gemini gratuito (AI Studio) segue sendo uma opção válida e de boa qualidade, mas um único provedor grátis é um ponto único de falha: se o limite diário estourar, todo o app perde a camada de linguagem/insight no mesmo instante. A solução é um roteador de provedores com fallback automático dentro do próprio app.

### 7.2 Provedores gratuitos sugeridos (para chamada direta do app)

| Provedor | Uso sugerido no app | Por que entra | Cuidado |
|---|---|---|---|
| **Google Gemini API (AI Studio)** | Provedor principal para tudo, incluindo leitura de imagem/PDF na importação de fatura | Já em uso, suporta texto e visão, boa qualidade em português | Limite diário e por minuto existe e pode mudar sem aviso; confirmar valores atuais antes de codar o roteador |
| **Groq** | Chat e textos curtos (veredito do simulador, decisões, notificações) | Inferência muito rápida, modelos abertos (Llama, Gemma) com cota diária gratuita generosa | Não é bom para o passo de leitura de imagem/PDF; usar só para texto |
| **OpenRouter** (modelos marcados `:free`) | Camada extra de fallback, cobre vários modelos abertos com uma única chave | Se um modelo/provedor específico esgota a cota do dia, dá para trocar de modelo sem trocar de integração | Cada modelo `:free` tem limite próprio, geralmente mais apertado que Gemini/Groq |
| **Mistral (La Plateforme)** | Fallback secundário para texto | Modelos pequenos de boa qualidade, tem camada gratuita | Cota mais modesta, tratar como reserva |
| **Cerebras Cloud** | Fallback para texto quando os anteriores estourarem | Inferência rápida, modelos Llama com cota diária gratuita | Catálogo de modelos mais limitado |

Deixar de fora: provedores cuja "camada gratuita" é na prática um trial de cartão de crédito com validade curta (ex.: créditos iniciais que expiram), porque isso não resolve o problema de sustentar o uso no longo prazo, só adia.

**Importante:** limites de free tier mudam com frequência e sem aviso prévio dos provedores. Antes de implementar o roteador (Fase 3 do roadmap), confirmar os limites atuais direto na documentação de cada provedor, não confiar em número fixo neste documento.

### 7.3 Estratégia de roteamento
- Cada provedor tem um adaptador com a mesma interface (`enviarPrompt(tarefa, contexto): Resposta`).
- Um controller local mantém, por provedor, quantas chamadas já foram feitas hoje (`DataStore`/Room), reiniciando à meia-noite.
- Ordem de tentativa: Gemini (texto e visão) → Groq (texto) → OpenRouter (texto) → Mistral (texto) → Cerebras (texto). Se todos estourarem a cota, o app mostra o número calculado localmente sem o texto explicativo, com uma mensagem tipo "explicação da IA indisponível hoje".
- Cache simples de respostas para perguntas/textos repetidos no mesmo dia (ex.: mesma pergunta do simulador com o mesmo valor), evitando gastar cota com a mesma chamada duas vezes.
- Tarefas de visão (leitura de fatura) ficam restritas ao Gemini, já que os demais provedores da lista não têm um modelo de visão gratuito confiável; o OCR local (ML Kit) já reduz bastante essa dependência ao extrair o texto antes de qualquer chamada de IA.

### 7.4 Riscos de chamar a IA direto do app (sem backend)
Esta foi a opção escolhida, então os riscos abaixo entram como itens de hardening, não como bloqueio:
- **Chave de API exposta:** qualquer chave embutida no APK pode ser extraída por engenharia reversa. Mitigar com: chave nunca em texto puro no código-fonte (usar Android Keystore/`EncryptedSharedPreferences`), ofuscação com R8/ProGuard, e monitorar uso de cada chave no painel do provedor para detectar abuso.
- **Abuso de cota por terceiros** (se a chave vazar, alguém pode consumir a cota gratuita do usuário): considerar, se isso se tornar um problema real após o lançamento, migrar para um backend leve (ex.: uma função serverless gratuita) só para intermediar as chamadas de IA, sem mudar o resto da arquitetura.
- **Dados enviados a terceiros:** reforça o requisito da seção 4 de minimizar o que é mandado no prompt.

## 8. Modelo de dados (entidades principais, Room)

- `Transacao` (id, data/hora original, descrição, valor, categoria, conta/cartão de origem, recorrente: bool, origem: manual/importado, faturaId opcional). A data/hora original não é substituída pelo vencimento da fatura, para sustentar análises de comportamento futuras.
- `FaturaCartao` (id, contaId, referência de banco/cartão, fechamento opcional, vencimento). Cada fatura cria uma única `Conta` a pagar na Agenda, cujo valor é a soma dos itens válidos vinculados.
- `Conta` (id, nome, valor, vencimento, status, tipo: a pagar/a receber, recorrente: bool)
- `Objetivo` (id, tipo, nome, valorAlvo, valorGuardado, prazo, prioridade)
- `Divida` (id, nome, valorAberto, taxaJurosMensal, parcelasRestantes, valorParcela)
- `OrcamentoCategoria` (categoria, limiteMensal, mêsReferência)
- `Assinatura` (nome, valor, últimoUso, status: ativa/cancelada)
- `MensagemChat` (id, papel: usuário/IA, texto, timestamp)
- `UsoProvedorIA` (provedor, data, quantidadeChamadasHoje)

## 9. Roadmap por fases

**Fase 0 · Fundamentos — ✅ concluída** (ver CLAUDE.md → Status atual para detalhes)
Projeto Android configurado (Compose, Navigation, Room, DataStore), design system com os tokens de cor/tipografia extraídos do protótipo, todas as telas navegáveis com dados fixos de exemplo (iguais ao protótipo), sem lógica real ainda.

**Fase 1 · MVP sem IA — ✅ concluída** (ver CLAUDE.md → Status atual para detalhes)
Entrada manual de lançamentos, contas, objetivos e dívidas. Todos os cálculos determinísticos funcionando de verdade: saldo seguro do dia, progresso de metas, capacidade de poupança, juros e ordem de dívidas, progresso de orçamento. O app já entrega valor sem depender de nenhuma cota de IA.

**Fase 2 · Camada de IA com um provedor — ✅ concluída** (ver CLAUDE.md → Status atual para detalhes)
Integração com Gemini para: chat do assistente, "leitura da IA" dos objetivos, veredito do simulador, texto das decisões sugeridas, roteiro de negociação de dívida. Adaptador de IA já desenhado por trás de uma interface única, mesmo usando só um provedor por enquanto.

**Fase 3 · Multi-provedor e resiliência — ✅ concluída** (ver CLAUDE.md → Status atual para detalhes)
Roteador com fallback entre os provedores da seção 7.2, controle local de cota diária por provedor, cache de respostas repetidas, e o comportamento de degradação graciosa quando todos os provedores estourarem a cota do dia.

**Fase 4 · Importação de fatura — ✅ concluída** (ver CLAUDE.md → Status atual para detalhes)
OCR on-device (ML Kit) + parsing determinístico de valores/datas + chamada de IA só para classificar categoria de itens ambíguos e detectar duplicados/assinaturas recorrentes.

**Fase 5 · Notificações proativas e coach comportamental — ✅ concluída** (ver CLAUDE.md → Status atual para detalhes)
Rotina diária via `WorkManager`: recalcula tudo localmente e só aciona a IA para redigir o texto da notificação quando o cálculo local indicar algo relevante (evita gerar notificação, e gastar cota, todo dia à toa).

**Fase 6 · Endurecimento — ✅ concluída no escopo decidido (uso pessoal, sem
publicação na Play Store)** (ver CLAUDE.md → Status atual)
Ofuscação e proteção das chaves de API, revisão de privacidade (o que sai do
aparelho vs o que fica), validação em aparelho físico.

**Decisão (26/09/2026): o app não vai ser publicado na Play Store** — é para
uso pessoal, instalado direto no aparelho. Isso reduz o escopo da Fase 6: tudo
que só existe por exigência da loja (keystore de assinatura de produção,
`targetSdk` mínimo da Play, ficha/imagens/formulário de segurança de dados,
política de privacidade publicada em URL pública) **não é necessário** e não
será feito. `RELEASE.md` e `play-store/` continuam no repo como referência,
caso essa decisão mude no futuro, mas não fazem parte do caminho atual.

O que ficou pronto e é o que importa para uso pessoal: R8/ProGuard ligados e
validados em release rodando, chave de API fora da query string e fora do
logcat, migrações de Room reais (o `fallbackToDestructiveMigration` saiu),
permissões revisadas e documentadas, `cleartextTrafficPermitted=false`, backup
automático desligado, escritas de banco e chamadas de IA sem caminho de
crash, e a validação em aparelho físico (feita pelo usuário em 26/09/2026 —
feedback detalhado ainda pendente de registro aqui).

Instalar para uso pessoal não precisa de keystore de produção nem de
`targetSdk` além do atual: `./gradlew assembleDebug` já gera um APK
instalável via `adb install`; `./gradlew assembleRelease` também funciona sem
`keystore.properties` (gera APK não assinado, dá para assinar com qualquer
keystore local via `apksigner` se quiser o benefício do R8 no dia a dia).

**Fase 7 · Clareza e confiança (branch `v2-clareza`, iniciada em 27/09/2026) — ✅ implementada em 28/09/2026, aguardando teste do usuário no aparelho**

Origem: crítica de produto/UX recebida em 27/09/2026 (análise do código e de capturas
antigas, sem sessão de uso no aparelho). Tese: o app comunica mais complexidade do que
precisa; a próxima evolução é **Home, legibilidade e confiança no valor disponível**,
não funcionalidade nova. Posicionamento: *planejador do dinheiro até a próxima entrada*.

Preservar: "Pode gastar hoje" e "Até o próximo salário"; Agenda + faturas + objetivos
conectados; revisão de importação com duplicatas; IA contextual (discutir decisão,
ensaiar negociação); identidade sóbria (branco, grafite, verde).

Itens, em ordem de prioridade:

1. ✅ **[Crítica] Um único veredito de disponibilidade.** Hoje "Pode gastar hoje" usa a sobra
   total do ciclo (`SafeToSpendCalculator.fromCycle`) enquanto `PayCycle.shortfall` pode
   apontar falta numa data intermediária — o usuário vê "pode gastar" e "vai faltar" ao
   mesmo tempo. A disponibilidade por data passa a comandar o resumo: com falta prevista,
   o valor gastável é zero e a falta (quanto, quando, qual compromisso causa) aparece antes
   de qualquer sugestão. Valor gastável = menor saldo corrido projetado até o salário, não
   a sobra final.
2. ✅ **[Alta] "Entenda este valor".** Decomposição simples do "Pode gastar hoje": período
   considerado, o que já entrou, o que está previsto, compromissos descontados, reserva de
   metas, o que falta cadastrar, e o aviso explícito de que não é saldo bancário e que a
   sobra do ciclo anterior não é carregada.
3. ✅ **[Alta] Home por urgência:** situação atual (uma frase + um valor com período
   explícito + uma ação pertinente) → próximos vencimentos → planejamento (balanço do mês,
   objetivos, decisões, linha do tempo do ano) com peso visual menor.
4. ✅ **[Alta] Legibilidade e contraste.** Corpo 14–16 sp, navegação 12–13 sp, poucos tamanhos
   (valor principal, título, corpo, legenda); Inter no app inteiro (hoje só no lançamento).
   `TextMuted #A1A1AA` (2,56:1 sobre branco) e texto branco sobre `Emerald #10B981`
   (2,54:1) sobem para ≥ 4,5:1. Alvos de toque ≥ 48 dp.
5. ✅ **[Alta] Renda principal explícita** em vez da palavra "salário" na descrição
   (`PayCycle.isSalary`) — é a pendência (a) já combinada, que agora vira a migração Room 9→10 (7→8 e 8→9 já foram usadas pelas conversas do chat e pelas
   metas concluídas), marcando como renda principal o que já casa
   com `isSalary`.
6. ✅ **[Alta] Onboarding mínimo.** Tour + assistente inicial de sete estados pedem trabalho
   antes do benefício. Pedir só o necessário para a primeira resposta útil (renda
   principal e data, compromissos próximos) e completar o resto progressivamente.
7. ✅ **[Média] Menos caixas, mais hierarquia; cor com significado estável** (vermelho =
   problema, âmbar = atenção, roxo só como auxiliar; IA sem superfície chamativa);
   movimentações em lista simples, cartões só para resumos e decisões.
8. ✅ **[Média] Ações reconhecíveis.** "Editar", "Ver todos", "Paguei a parcela" com área de
   toque real; destrutivas ("Excluir") num menu secundário.
9. ✅ **[Média] Estados vazios que orientam** (ação concreta: lançar conta, importar fatura) e
   distinção visual entre zero real, dado não cadastrado e estimativa.
10. ✅ **[Média] Navegação previsível:** ações frequentes explícitas em vez de tudo no "+".
    Limites **não** ganha acesso mais fácil (decisão do usuário, 28/09/2026 — ver §11).
11. ✅ **[Média] Importação:** total selecionado + confirmar fixos no rodapé; filtro
    "Precisa revisar".
12. ✅ **[Expansão] Exportação/restauração de dados** (arquivo controlado pelo usuário —
    responde a pergunta do §11 sobre backup). A "ativação de IA mais simples" ficou para
    depois: sem backend não há como evitar a chave.

Depois da fase (não agora): previsão por data com "e se eu adiar/antecipar", simulação
ligada ao prazo das metas, renda variável/múltiplos recebimentos, sincronização.
Adiado explicitamente: investimentos, marketplace, telas novas.

Critério de validação: sem ajuda, a pessoa responde rápido e certo **"Quanto posso
gastar?"**, **"O que vence primeiro?"** e **"Por que o app chegou a esse valor?"**.

**Fase 8 · FinAI v2 (planejada em 08/11/2026, plano e estado em `planning-v2.md`)** — fases 0–4
implementadas e validadas no emulador em 08/11; fases 5–11 implementadas em 14/11/2026 (navegação
Hoje · Agenda · + · Gastos · Planos, jeitos novos de lançar, Gastos, Planos, Posso comprar?,
assistente que consulta/lança/lembra, fechamento do mês, notificações com botões). Checagem de
tipos do app inteiro e 565 testes JVM verdes fora do Gradle; `assembleDebug`, o APK `pessoal` e os
testes instrumentados ainda precisam de uma máquina em que o Gradle baixe as dependências.

## 10. Critérios de aceite por fase (resumo)

- **Fase 1 pronta quando:** os números de saldo seguro, orçamento e dívidas batem com uma planilha de conferência manual para os mesmos dados de entrada, sem nenhuma chamada de IA envolvida.
- **Fase 2 pronta quando:** todas as interações de IA do protótipo (chat, leitura de objetivo, veredito do simulador, decisões, roteiro de negociação) funcionam com o Gemini e citam números reais do usuário, não texto genérico.
- **Fase 3 pronta quando:** ao simular esgotamento de cota do provedor principal (bloqueando a chave em teste), o app troca automaticamente para o próximo provedor sem o usuário perceber erro, e mostra a mensagem de degradação graciosa apenas quando todos estiverem esgotados.
- **Fase 4 pronta quando:** uma fatura real (PDF ou foto) é importada, categorizada e as duplicatas ficam sinalizadas para revisão, sem o arquivo original sair do aparelho.
- **Fase 5 pronta quando:** o app roda um dia inteiro sem estar aberto e gera no máximo as notificações relevantes daquele dia, não uma por hora.
- **Fase 7 pronta quando:** "Pode gastar hoje" nunca aparece positivo junto de uma falta prevista no mesmo ciclo; o valor tem decomposição acessível em um toque; nenhum texto útil fica abaixo de 4,5:1 de contraste; e as três perguntas de validação da Fase 7 se respondem na primeira tela.

## 11. Perguntas em aberto

- **Refinamento do planejamento por ciclo (19/12/2026, pedido do usuário depois de validar a
  primeira versão).** Respondido pelo usuário:
  - **Comprometido não é separado.** "Provisionado para compromissos" virou **"Comprometido com
    contas"** (contas, faturas, parcelas e gastos que ainda vão sair: o dinheiro está na conta, só tem
    destino). **"Separado nas metas"** é o que foi para metas e reservas (saiu do saldo no aporte, não
    é descontado de novo).
  - **Nomes:** o Início continua "Livre até dd/mm" (menor saldo até a véspera da renda − margem). O
    Planejar usa "Livre até dd/mm" para o mesmo número (no ciclo de hoje é igual ao do Início, e a tela
    diz isso) e **"Livre depois das metas"** para o livre − o que as metas ainda pedem no período
    (antes "Disponível de verdade").
  - **Aportes por recebimento**, escolha do usuário em Planejar › Metas: automática, um recebimento
    ou personalizada. A soma das partes de um mês é o valor mensal; o ciclo que atravessa o mês leva a
    parte do mês do recebimento que o abre.
  - **Gráfico do simulador** em duas perspectivas, pelo lançado e realista (dia a dia + metas), as
    duas com e sem a compra.
  - **Capacidade de poupança antes dos gastos variáveis** (Planejar › Metas) sem a estimativa do dia a
    dia (a média aparece ao lado, sem descontar). O conflito de metas passa a usar esse número.
  - **Sem as tolerâncias de 20% e 25%.**
  - Menos texto fixo: explicações em ⓘ e em áreas que expandem.
- **Segundo refinamento (19/12/2026), respondido pelo usuário:** o Início destaca o **livre depois
  das metas** como valor principal ("mostrar o livre inteiro pode incentivar gastos indevidos"); o
  livre antes das metas fica logo abaixo. O gráfico do simulador ganhou escala vertical e valores ao
  tocar no mês. "Aportes por recebimento" mostra data, nome e valor de cada salário sem cortar texto.
  **Em aberto:** widget, Siri, notificações e o Intelligence continuam falando do livre antes das
  metas; trocar para o livre depois das metas pede a decisão do usuário.
- **Decisões tomadas na implementação do refinamento (aguardando confirmação do usuário):**
  - **Automática = proporcional ao valor de cada recebimento** (adiantamento de 40% leva 40% dos
    aportes), não partes iguais. Sem valor conhecido (data estimada), partes iguais.
  - **Valor mensal fixo no mês:** calculado com o que faltava no começo do mês (ou do ciclo de hoje,
    quando ele começou no mês anterior); lançar um aporte não muda o pedido, só o que falta.
  - **Aporte parcial:** o que faltou num ciclo encerrado passa para o próximo ciclo do mesmo mês; o que
    foi guardado a mais abate do próximo. O que faltar no último ciclo do mês não é carregado: entra
    no valor do mês seguinte, que é recalculado pelo que falta.
  - **"Um recebimento" e "Personalizada" contam pela ordem no mês** (1º, 2º), não pela data: se o dia
    do salário muda, a regra segue. Mês com menos recebimentos: a parte que sobra vai para o último.
    Mês sem recebimento: a parte do mês fica com o ciclo que contém o último dia dele.
  - **Critérios do veredito, pela ordem das prioridades:** faltar para o lançado ou usar a margem =
    Não recomendado; com o dia a dia, faltar = Não recomendado e encostar na margem = Apertado; tirar
    das metas = Não recomendado por padrão ("Não recomendar") ou Apertado ("Só avisar", escolha em
    Planejar › Metas), dizendo de qual meta sai (a de prioridade mais baixa primeiro); passar do
    limite da categoria = Apertado se o excesso cabe na sobra dos outros limites do mês, senão Não
    recomendado. O "perto da margem" do fluxo lançado (R$ 300 do Android) saiu do conselho; continua só
    no `simulatePurchase` (paridade).
  - **A compra simulada não é absorvida pela estimativa do dia a dia** (soma por cima), como antes.
  - **Em aberto (pede decisão):** dinheiro separado numa reserva não paga conta. Quem guarda para o
    IPVA numa reserva e paga o IPVA da Agenda vê o valor sair da conta e a reserva continuar cheia.
    Falta um "Pagar com o que separei" (resgate da reserva). O Android não recebeu nada do
    planejamento por ciclo.

- **FinAI v2, respondidas em 08/11/2026** (plano em `planning-v2.md`):
  - Reorganizar a navegação inteira; app só para uso pessoal; dados continuam no aparelho.
  - **A sobra não zera no salário.** Revoga a decisão de 10/10 ("o saldo recomeça a cada salário"):
    o saldo em conta conciliado vira a base, e o livre vai até a próxima entrada.
  - Categorias: uma lista só. Cartão: só vencimento, sem limite. Dívidas, parcelamentos e faturas num
    lugar só. Compra simulada só grava com pedido explícito e entra na fatura.
  - Avisos: dispensado não volta (só se piorar) e o "visto" persiste.
  - **O formulário de lançamento continua inteiro**; voz, frase, notificação e importar entram ao lado.
  - **Agenda sem caixinha de seleção**; tocar paga e tocar de novo reabre, com selo "Pago"/"Recebido".
  - Início: sai "Decisões para você" e a linha do tempo do ano; coach só com novidade.
  - "+" continua abrindo o menu atual; aportes planejados não entram na projeção (como hoje);
    aba Dívidas sai (vira Planos › Compromissos); fechamento do mês com IA.
  - Margem de segurança: R$ 300 fixos por padrão, ajustável; o livre = menor saldo previsto − margem.

- **Lançamento por notificações, decisões tomadas em 18/10/2026 na implementação (aguardando
  confirmação do usuário):** guia de uso em `LANCAMENTO-POR-NOTIFICACAO.md`.
  - **Pix enviado = gasto no débito/Pix** (pede conta e categoria). Se foi para uma conta
    própria, o caminho é Editar → Transferência. **Pix recebido = receita avulsa**, "de onde
    veio" = pagador da mensagem.
  - **"Compra aprovada" sem dizer crédito/débito pergunta a forma**; no Editar o formulário abre
    em Débito (a faixa avisa "confira a forma de pagamento"), porque ele sempre tem uma forma
    marcada.
  - **Estorno, cancelamento, pagamento de fatura e TED/DOC** ficam "Precisa revisar": o quadro
    não deixa salvar; Editar ou Ignorar.
  - **Retenção:** texto original só enquanto pendente, no máximo 30 dias; sugestões resolvidas
    guardadas 90 dias (sem texto), só para uma atualização da mesma notificação não reabri-las.
  - **Backup:** sugestões reais sem texto original e a lista de apps escolhidos; a captura não
    liga sozinha depois de restaurar. Testes nunca vão.
  - **Apagar todos os dados:** apaga sugestões e testes e pausa a captura; a lista de apps
    escolhidos fica (é configuração, não dado financeiro).
  - **Confirmar sugestão de teste não grava nada** (nem em dados de demonstração).
  - **O quadro não abre sozinho** sobre formulário, confirmação, outra camada, Configurações ou
    Importação; nesses casos, aviso passageiro no topo e fila. Aberto pelo toque na notificação,
    abre sempre. Uma sugestão abre sozinha só uma vez (`avisadaEm`); depois fica na lista.
  - **Mesmo texto em outra notificação em até 10 min** vira sugestão nova marcada "pode ser
    repetida" (nunca é descartada: duas compras iguais existem).

- **Lançamento de transações, decisões confirmadas em 10/10/2026:** seguir
  `uploads/design-gasto/finai-gasto-playbook.pdf`. A reserva contínua mantém a regra
  atual, sem valor-alvo: mostrar saldo antes/depois e cobertura em dias, sem inventar
  percentual ou valor faltante. Preservar o modelo de contas e cartões baseado em
  nomes de origem e faturas; reutilizar cartões conhecidos e pedir confirmação do
  vencimento quando os dados não permitirem determinar a fatura com segurança.
  Essas decisões não significam que a refatoração já foi implementada.

- **Lançamento de transações, decisões tomadas em 11/10/2026 na implementação (aguardando
  confirmação do usuário):**
  - **Aporte tira do livre, uma vez.** Toda transferência para objetivo/reserva grava a
    transferência e soma no objetivo juntas; o livre (ciclo, balanço do mês, Agenda) desconta o
    valor, e nada lê o valor guardado como livre. Vale também para "Registrar aporte" em Objetivos
    (pedido de 29/09), com a origem = conta usada por último. O balanço do mês da Início passa a
    descontar aportes do mês. Transferência entre contas continua neutra.
  - **Destino "Reserva"** lista objetivos do tipo Reserva (com ou sem alvo) e reservas contínuas;
    **"Objetivo"** lista as demais metas em andamento. O playbook fala só de reserva contínua, mas o
    exemplo dele tem alvo e percentual.
  - **Receita não tem faixa de categoria:** o tipo (Salário, Recorrente, Avulsa, Extra) é a escolha,
    e é ele que vai na categoria gravada. As nove categorias são de gasto.
  - **"Todo mês" só no gasto no débito/Pix.** Transferência não repete; receita repete pelo tipo.
  - **Fatura "segura"** só quando o cartão tem fatura em aberto com fechamento informado e a compra
    cai entre o fechamento anterior (projetado, com 3 dias de folga) e o dela. Fora disso o app
    sugere pelo dia da última fatura e pede confirmação; primeira compra no cartão pede a data.

- **Plano financeiro central, respondida em 28/09/2026:** o plano **não aloca** a sobra
  automaticamente. Ele decide qual destino é recomendado (dívida cara, depois metas por
  prioridade) e impede recomendações contraditórias entre telas, mas recomendação não é
  dinheiro gasto nem reservado: o "Livre até o salário" só diminui quando o pagamento ou o
  aporte é registrado. Reserva só existe quando, sem ela, o saldo previsto de algum dia antes
  do salário ficaria menor (simulação por data, com todas as entradas lançadas no intervalo).

- **Simulação de compra no chat, decidida em 29/09/2026:** a simulação é descartável (nada é
  gravado); o app pergunta a data da 1ª parcela e a forma de pagamento quando elas mudam a conta,
  em vez de supor. Exceção assumida: "à vista" sem forma dita vale como Pix/débito hoje (a saída
  mais cedo possível) e a resposta diz que considerou isso. "Apertado" = livre do período abaixo
  de 10% das entradas dele (mínimo R$ 100). Compra registrada vira um gasto por saída, na data de
  cada uma; cartão não cria fatura (a parcela aparece no vencimento informado).

- **Fase 7, respondidas em 28/09/2026:**
  - O número principal da Início é o **livre até o salário**; o valor por dia é apoio.
  - O tour vira **dicas dentro de cada tela, com destaque no componente** explicado.
  - **Limites não ganha acesso mais fácil**: fica só por "Ajustar limites" e pelos avisos.
  - O usuário **só testa no aparelho quando a fase inteira estiver pronta**.
  - Dia fixo da dívida: feito **junto com a renda principal**, na mesma migração 9→10
    (`dividas.diaVencimento`), pelo padrão combinado ("juntar, se ele não se opuser") —
    o usuário pediu para implementar todos os itens pendentes em 28/09/2026.
  - Backup: resolvido por exportar/restaurar manual (Configurações → Privacidade e dados);
    `allowBackup` continua `false`.

- **Agenda sequencial, decisões tomadas em 10/10/2026 (aguardando confirmação do usuário):**
  - O saldo da sequencial atravessa a virada do mês, mas **recomeça a cada salário**, como o
    `PayCycle` (a sobra de um ciclo não é carregada). Cada ciclo mostra a própria sobra no fim.
    Carregar a sobra deixaria a sequencial diferente do "Livre até o salário", que é o que o
    pedido proibiu. Se o usuário quiser saldo contínuo entre salários, a mudança é no
    `PayCycle` (vale para a Início, Objetivos e IA juntos), não só na Agenda.
  - **Conta paga antes do vencimento sai hoje** no fluxo do ciclo (o app não guarda o dia do
    pagamento, mas sabe que foi até hoje). A Agenda mensal continua pelo vencimento. Efeito:
    pagar adiantado pode baixar o livre se um dia apertado vinha antes do vencimento.
  - "Gastar R$ X hoje" sem forma de pagamento é simulado como Pix/débito hoje (a resposta diz
    isso); "comprar" sem forma continua perguntando.

- **Edição na Agenda, decisões tomadas em 11/10/2026 (aguardando confirmação do usuário):**
  - **Tocar na parcela de dívida abre a folha dela**, com "Paguei a parcela" em primeiro. Antes
    (28/09) o toque pagava direto; o pedido de 11/10 ("ao tocar, informações e ações") e as ações
    novas (editar a parcela, mudar o dia) não cabiam sem botões fixos. É um toque a mais para pagar.
    O ⋮ continua com "Marcar parcela como paga". Contas e faturas (tocar alterna paga) não mudaram.
  - **A data de uma ocorrência editada fica no próprio mês** (recorrente e parcela). Mudar a
    parcela de 30/04 para 01/05 juntaria duas cobranças em maio e nenhuma em abril; o calendário
    só oferece os dias do mês. Avulso pode ir para qualquer data.
  - **Excluir um recorrente pergunta o alcance** ("Somente este mês" / "Este mês e os próximos").
    Antes excluía a série inteira, histórico incluído. Excluir a partir do primeiro mês ainda
    apaga tudo.
  - "Este mês e os próximos" também substitui os trechos criados por mudanças anteriores (a
    internet que passou a R$ 135 em novembro passa a R$ 140 a partir de agosto, novembro
    incluído). Exceções de um mês só ("Somente este mês") continuam valendo.
  - Não editáveis pela Agenda: aporte em objetivo (o objetivo ficaria com outro valor) e pagamento
    de parcela (a dívida ficaria com outro saldo). Os dois continuam com "Excluir"/"Desfazer".
    Item de fatura edita valor (o total da fatura acompanha; fatura paga bloqueia), mas não troca
    de cartão. O tipo do lançamento (gasto/receita/transferência) não muda na edição.

- O usuário final é só você (single-user, sem conta/login) ou o app deve prever múltiplos perfis no mesmo aparelho?
- Existe hoje algum dado real (lançamentos, dívidas, faturas) do site atual que precisa ser migrado para o app, ou o app Android começa do zero?
- Backup dos dados locais (export/import manual de um arquivo, por exemplo) é necessário já no MVP, ou pode ficar para uma fase posterior?
  - **Decisão provisória tomada na Fase 6, aguardando sua confirmação:** o backup
    automático do Android ficou **desligado** (`android:allowBackup="false"`),
    porque com ele ligado o `finai.db` inteiro — todo o histórico financeiro —
    seria copiado para a conta Google do usuário, contrariando o §4 ("dados
    permanecem no aparelho por padrão"). O preço é real e está assumido: **trocar
    de aparelho hoje perde todos os dados**, já que não existe export manual.
    Os arquivos `backup_rules.xml`/`data_extraction_rules.xml` já estão escritos
    e completos, então religar é trocar um atributo. Se a resposta for "quero
    backup", o caminho recomendado é implementar export/import de um arquivo
    (controlado pelo usuário) antes de reabilitar o backup automático.

- **v2, fases 5–11 (14/11/2026), decisões de implementação:** (a) ferramentas do assistente só pelo
  protocolo de linha JSON em todos os provedores (sem tool calling nativo), no máximo três consultas por
  pergunta e trava de números sobre os resultados; (b) busca de Gastos em memória, sem `TransacaoDao.search`;
  (c) "Quero o aviso" do fechamento grava o limite da categoria na média (o aviso de limite já existe na
  Caixa e na rotina), em vez de um tipo novo de regra; (d) regras de categoria aprendidas valem na
  importação depois da análise (a IA da importação ainda pode ser chamada para o item; a regra
  aprendida prevalece) e no "+"/chat; a captura por notificação ainda não as usa; (e) o texto das
  notificações vem de modelos fixos, sem IA; (f) o chat de compra continua no `ScenarioSimulator`
  antigo, com o cartão "Registrar compra" (`PurchaseScenario.toRecords` não saiu).
- **v2, Fase 1 (08/11/2026): a decisao de 10/10 "o saldo recomeca a cada salario" esta revogada** (A4 do planning-v2). O saldo em conta e continuo (soma tudo o que foi efetivado desde o primeiro lancamento, ate 24 meses) e o livre e o menor saldo previsto ate a vespera da proxima renda menos a margem de seguranca (padrao R$ 300). Falta so com saldo previsto negativo. Detalhes e ressalvas em `planning-v2.md`.
- **FinAI iOS, respondidas em 29/11/2026** (plano completo em `planning-ios.md`):
  - Código em `ios/` neste repositório (público), usando o motor de `web/src/domain` sem cópia.
  - Sem Mac e sem pagar: Expo Go (SDK 58) no dia a dia; `.ipa` sem assinatura compilado no
    GitHub Actions e assinado pelo Sideloadly com o Apple ID grátis, renovação automática a cada
    7 dias. **Sem EAS** (build de aparelho exige o Apple Developer Program) e **sem Apple Developer
    Program** para o app principal.
  - IA igual ao Android: chave do usuário no aparelho (Keychain), sem backend.
  - Visual: o design Liquid Glass (recebido em 29/11) é a base a partir da Fase 3 do iOS.
  - Aceito: o iOS não lê notificação/SMS de banco (alternativa: automação do Atalhos), não tem
    push remoto (só notificação local) e não garante rotina em segundo plano. Widgets, Atalhos e
    Apple Watch ficam como desejáveis (Fase 13), o Watch com risco de exigir conta paga.
- **Design Liquid Glass do iOS, respondidas em 29/11/2026** (detalhe em `planning-ios.md` §4–5):
  - D1: cartão continua **sem limite**, como no Android (a decisão de 08/11 vale também no iOS).
  - D2: **a lista de categorias do Android**, não as 15 do design; do design fica só cor e ícone.
  - D3: a Caixa vira o bloco "Para você saber" do Início (avisos, coach, conta fixa, para confirmar).
  - D4: o provedor de IA na nuvem continua sem receber nenhum valor (os "totais" do design não vão).
  - D5: conta de investimento fica fora do saldo em conta e do livre; aporte e resgate são
    transferências; rendimento só informativo.
  - D6: as funções novas do design (contas com tipo, fechamento do cartão, renda por dia útil)
    ficam só no iOS e no web por agora; o backup as carrega sem o Android perder nada.
