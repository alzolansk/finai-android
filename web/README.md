# FinAI Web

Versão web do FinAI, de uso pessoal. React + TypeScript + Vite, dados no IndexedDB deste
navegador, PWA que abre offline depois da primeira visita. Segue o protótipo aprovado
(`FinAI Web · Main.dc.html`): mesmo CSS, mesma navegação e os mesmos textos, sem a moldura do
editor, sem a data fictícia e sem dados de exemplo no caminho de uso real.

## Rodar no Windows

Precisa do Node.js 22 ou mais novo. No PowerShell:

```powershell
cd C:\Users\joaov\AndroidStudioProjects\finai-android\web
npm install
npm run dev
```

Abra <http://localhost:5173>. Para usar a versão de produção (com o modo offline):

```powershell
npm run build
npm run preview
```

e abra <http://localhost:4173>. Atenção: cada endereço (porta, e também `localhost` contra `127.0.0.1`) tem a sua própria base de dados
no navegador. Escolha um e fique nele; para levar os dados de um para o outro, use Exportar e
restaurar.

Verificações:

```powershell
npm run typecheck
npm test
```

## Roteiro curto de teste com a fatura

1. Abra o site → **Importar meu backup Android** → escolha o JSON exportado no celular
   (Configurações › Privacidade e dados) → confira a prévia → **Aplicar esta cópia**.
2. **Arquivos** → arraste `samples\fatura-exemplo.csv` → informe o cartão, confira o vencimento,
   corrija uma categoria → **Confirmar 6 linhas** (total líquido R$ 383,55) → **Ver na Agenda**.
3. **Perguntar ao agente** → "quanto gastei em transporte nessa fatura?" → R$ 23,45 → clique na
   fonte "16/03 · UBER…": a fatura abre com a linha destacada.
4. No agente: "gastei 35,90 na farmácia" → confira em **Hoje** e na **Agenda** → **Desfazer**
   (ou escreva "desfaz") → as duas telas voltam ao valor de antes.
5. Arraste `fatura-exemplo.xlsx`, `.pdf` ou `.png`: as 6 linhas vêm desmarcadas como já importadas.

## Provedor de IA (opcional)

Configurações › Provedor de IA do agente. Sem provedor, o agente entende pedidos diretos, sem
rede. Com provedor (Gemini, Groq, OpenRouter, Mistral, Cerebras ou um servidor local compatível
com OpenAI), o modelo **só escolhe a ferramenta**: recebe a mensagem, a data, a tela aberta e os
nomes de categorias, contas, cartões, metas e do que está em "Sei sobre você". Nunca valores,
lançamentos, arquivos ou backup. O modelo de cada provedor é o gratuito fixado no Android
(`data/ai/*AiProvider.kt`); se a chamada falha, o agente usa a interpretação local e nunca troca
para um modelo pago. A chave fica num banco separado deste navegador (`finai-web:config`), fora
de exportação e backup; quem usa o seu perfil do navegador tem acesso a ela.

## Como está organizado

| Pasta | O que tem |
|---|---|
| `src/domain/` | Regras puras, sem navegador: datas civis, dinheiro em centavos, séries recorrentes, saldo contínuo, projeção e livre (`cashflow.ts`), consultas (`queries.ts`), backup do Android (`backup.ts`), importador (`importer/`). Porta do Kotlin de `app/.../domain/`. `wallet.ts` (Carteira do iOS, regra nova): contas com tipo, cartões com fechamento, fatura de cada compra e a visão do livre sem vale e investimento (`engine(s)`). |
| `src/data/` | `draft.ts`: o rascunho de uma ação e as regras de gravar e desfazer (`runAction`, `planUndo`), sem armazenamento; **compartilhado com o iOS**, que grava no SQLite. `store.ts`: IndexedDB com migrações versionadas, uma transação por ação, recibo com antes/depois e desfazer (as regras vêm do `draft.ts`). `commands.ts`: os únicos comandos que mudam dados (tela, importação e agente usam os mesmos). `demo.ts`: dados fictícios da demonstração. |
| `src/agent/` | `interpret.ts` (autorização do Android e intérprete local), `provider.ts` (provedor, roteador e prompt mínimo), `tools.ts` (ferramentas validadas, propostas, fontes e cartões), `agent.ts` (orquestração). **Compartilhado com o iOS** (Fase 9): não importa nada do navegador; fala com um `AgentStore`. A chave do web fica em `src/ui/provider-config.ts`. |
| `src/files/` | Leitura local de CSV/TXT, XLSX, PDF com texto e OCR (Tesseract em WebAssembly, copiado para `public/ocr` por `npm run ocr`). |
| `src/ui/` | Telas e modais. `styles.css` é o CSS do protótipo aprovado. |
| `tests/` | `golden/` vem do Android (ver abaixo). |

### Paridade com o Android

`app/src/test/java/com/finai/app/web/WebGoldenScenariosTest.kt` monta seis cenários (múltiplas
contas, virada de mês, renda atrasada, fatura já paga, margem com falta, aporte/ajuste/salário
dividido), grava o backup pelo `BackupCodec` real e os números que o motor Kotlin calcula.
`tests/golden.test.ts` importa esse backup pelo caminho normal e exige igualdade até o centavo em
saldo, saldo por conta, próxima renda, livre, série diária, projeção de 120 dias, estimativa do dia
a dia e primeira data viável de uma compra. Para regenerar depois de mudar uma regra no Android:

```powershell
cd C:\Users\joaov\AndroidStudioProjects\finai-android
.\gradlew testDebugUnitTest --tests "*WebGoldenScenariosTest*"
```

### Espaços e identidade

- **Base pessoal** e **demonstração** são bancos IndexedDB diferentes (`finai-web:pessoal`,
  `finai-web:demo`). A **prévia de importação** só existe na memória até a confirmação.
- Cada registro tem `rev`; cada ação tem um id que é a chave de idempotência (duplo clique e
  reenvio gravam uma vez). A ação e todas as suas consequências entram na mesma transação.
- Proposta do agente guarda o registro e a versão que o usuário viu: se o registro mudou, o "sim"
  não aplica. Outra aba aberta recebe o aviso de mudança e relê os dados.
- Linha importada guarda a impressão digital do conteúdo (data, valor, estabelecimento, parcela e
  ordinal dentro do arquivo), independente do formato.

## Inventário dos controles do protótipo

| Controle | Regra financeira | Armazenamento | Teste |
|---|---|---|---|
| Hoje › Livre até…, De onde vem o livre, dia mais apertado, projeção | `freeToSpend` (menor saldo até a véspera da renda − margem, piso zero; falta com data) | derivado | `golden.test.ts` |
| Hoje › Saldo em conta por conta | `balanceByAccount` | derivado | `golden.test.ts` |
| Hoje › Margem − / + | margem em centavos | `meta` | navegador |
| Hoje › Conferir com o banco | `reconcile` (ajuste com sinal) | `transacoes` + ação | navegador |
| Hoje › O que mudou no meu dinheiro? | `explainChange` entre referências do mesmo ciclo | `kv/referencias` | pendente (só lógica; precisa de um segundo dia) |
| Agenda › Mês, Entre recebimentos, detalhe do dia | `agenda` (data efetiva, atrasado sai hoje) | derivado | `golden.test.ts` + navegador |
| Agenda › Posso comprar? (lista, ↑ ↓) | `paymentWindow` em cadeia, só em memória | `kv/desejos` | `golden.test.ts` (janela) |
| + Lançar (gasto, receita, transferência, cartão, frase) | `addEntry`, `addCardPurchase` | `transacoes`, `faturas`, `contas` | `store.test.ts`, `agent.test.ts` |
| Fatura › Pagar hoje / Reabrir | `payBill`, `reopenBill` (entra no dia do pagamento) | `contas` | `store.test.ts`, `golden` |
| Lançamento › Salvar / Excluir (só esta, esta e as próximas) | `editEntry`, `deleteEntry` | `transacoes` | `agent.test.ts` |
| Arquivos › soltar fatura, revisão, confirmar, desfazer | `analyzeImport`, `importInvoice` | `transacoes`, `faturas`, `contas`, `importacoes`, `regras` | `import.test.ts` + navegador |
| Arquivos › backup (prévia, aplicar), Exportar | `decodeBackup`, `encodeBackup` | substitui o espaço inteiro | `store.test.ts`, `golden` |
| Agente › pergunta, fontes, Confirmar, Desfazer, Novo chat, Sei sobre você | `tools.ts` | ações + `kv/chat` + `memoria` | `agent.test.ts` + navegador |
| Planos › Guardar, Nova meta, Registrar parcela | `contribute`, `saveGoal`, `payDebtInstallment` | `objetivos`, `dividas`, `transacoes` | `store.test.ts` (aporte) |
| Gastos › período, busca, categoria, limites | `consumption` (cartão pela data da compra) | `orcamentos` | `agent.test.ts` (categoria) |
| Caixa › avisos, acompanhamentos | derivados do estado de hoje | `acompanhamentos` | `agent.test.ts` (criar) |

## O que não está nesta entrega

- **Conectar Android** (pareamento por QR, canal autenticado, alterações cifradas de ponta a ponta):
  não implementado. A ponte é o arquivo de backup, nos dois sentidos.
- Do protótipo: "Paguei por alguém" (reembolsos), "Reserva para contas grandes", fechamento do
  mês em cinco passos, "Decisões sugeridas", tour, assinaturas com histórico de reajuste, edição
  da divisão do salário (adiantamento/saldo) e sugestões de lançamento da Caixa.
- "Quanto posso guardar por mês" é uma aproximação da regra do Android (`SavingsCapacity` usa a
  projeção de salário estimado, que não foi portada); o "agora" é o livre, que é exato.
- Captura de notificações, widget e bloqueio continuam só no Android.
