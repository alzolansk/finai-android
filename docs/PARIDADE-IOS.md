# FinAI iOS · paridade com o Android (Fase 14)

Checklist tela a tela do que o FinAI Android faz e onde está no iPhone. Feito em 02/12/2026, junto
com a Fase 14 do `planning-ios.md`. "Teste" é o teste automático que cobre a regra (Jest no iOS,
Vitest no motor); "navegador" é a prévia do Expo a 390 px; **nada desta lista foi conferido no
iPhone ainda**: a coluna "No iPhone" fica para você marcar na semana de uso.

| Android | iPhone | Regra / teste | Situação | No iPhone |
|---|---|---|---|---|
| Hoje › Livre até…, por dia, dias até a renda | Início | `freeToSpend`, golden do Kotlin (`home.test.ts`) | feito | ☐ |
| Hoje › saldo hoje · menor saldo · depois do salário | Início | `homeBalances` | feito | ☐ |
| Hoje › margem − / + | Perfil › Margem | `meta.margemCentavos` | feito | ☐ |
| Hoje › Conferir com o banco (conciliação, por conta) | Carteira › conta › Conferir saldo | `reconcile`, `AccountBalance.byAccount` | feito | ☐ |
| Hoje › visão do ano | Início › gráfico › Ano | `yearOverview` | feito (golden a regerar no PC) | ☐ |
| Agenda › mês, dia, atrasado, Pago | Planejar › Fluxo (calendário) | `plan.ts`, `monthMovements` | feito | ☐ |
| Agenda › fatura com itens, Pagar / Reabrir | Carteira › cartão › Pagar fatura | `payBill`, `reopenBill` (`pagoCom`) | feito | ☐ |
| Agenda › conta/parcela atrasada, pagar no dia certo | Início e Fluxo › Em atraso › Pagar (no vencimento, hoje ou outra data) | `overdueCommitments`, `pay-goals.test.ts` | feito (02/12, pedido no iPhone) | ☐ |
| Planos › editar meta › Saldo atual | Editar meta › Quanto está guardado hoje | `saveGoal` com `guardadoCentavos` | feito (02/12, pedido no iPhone) | ☐ |
| Agenda › Posso comprar? | Simular (círculo da barra) | `PurchaseSimulatorV2`, `resolveInvoice` | feito | ☐ |
| + Lançar (gasto, entrada, transferência, cartão, parcelas, repetir) | círculo › Lançar | `addEntry`, `addCardPurchase` (`entry.test.ts`) | feito | ☐ |
| + frase ("mercado 35,90 ontem") | Lançar › Escrever ou ditar | intérprete do agente | feito | ☐ |
| Gastos › período, categoria, busca | Transações (filtros) | `listTransactions` | feito | ☐ |
| Gastos › limites por categoria, sugestão | Planejar › Orçamento, Perfil › Categorias | `budget.ts` | feito | ☐ |
| Planos › metas, guardar, conflito, ritmo | Planejar › Metas | `goals.ts`, `GoalRhythm` | feito | ☐ |
| Planos › dívidas, pagar parcela, antecipar | Planejar › Metas › Dívidas | `DebtCalculator`, `DebtPrepayment` | feito | ☐ |
| Caixa › avisos, conta fixa sugerida, acompanhamentos | Início › Para você saber | `inboxItems`, `fixedSuggestions` | feito | ☐ |
| Assistente (consultas, ações com sim, memória, desfazer) | Intelligence | `agent.ts`, `tools.ts` | feito | ☐ |
| Assistente › comprar no cartão pelo chat | Intelligence (cartão "Compra parcelada") | `simulatePurchase` + Lançar preenchido | feito | ☐ |
| Assistente › roteiro de negociação, "Ensaiar a ligação" | — | — | fora de escopo (Fase 9) | — |
| Provedores de IA (5, gratuitos, Keychain) | Perfil › Intelligence | `routedProvider` | feito | ☐ |
| — (novo) Modelo da Apple no aparelho | Perfil › Intelligence | `apple-ai.ts` (Fase 12) | feito | ☐ |
| Importar fatura CSV/XLSX/PDF/foto, revisão, duplicata | Importar | `import.test.ts` (iOS e web) | feito | ☐ |
| — (novo) OFX e extrato de conta | Importar | `ofx.test.ts` | feito | ☐ |
| Minha renda (divisão, adiantamento) | Perfil › Renda | `income.ts` | feito | ☐ |
| — (novo) Renda no Nº dia útil | Perfil › Renda | `workdays.ts` | feito | ☐ |
| Notificações proativas (Worker) | notificações locais agendadas | `notify.ts` | feito (sem rotina em segundo plano) | ☐ |
| Ações na notificação ("Já paguei") | — | — | fora de escopo (Fase 10) | — |
| Leitura de notificação/SMS de banco | Atalhos › Transação da Carteira | App Intent "Lançar gasto" | substituto (Fase 13) | ☐ |
| Backup exportar/importar, ponte com o Android | Perfil › Seus dados | `BackupCodec` (golden) | feito | ☐ |
| Backup automático (7 cópias) | Perfil › Backup automático (Arquivos) | `auto-backup-rules.test.ts` | feito | ☐ |
| Bloqueio (biometria, 60 s, nunca fecha) | Perfil › Segurança (Face ID) | `lock.test.ts` | feito | ☐ |
| Widget "Livre até o salário" | Widgets pequeno, médio, objetivo, grande, tela bloqueada | `glance.test.ts` (dados) | feito (Swift sem teste local) | ☐ |
| — (novo) Live Activity / Dynamic Island | Atividades ao Vivo | `livePlan` | feito | ☐ |
| — (novo) Siri e Atalhos | App Intents | — | feito (Swift sem teste local) | ☐ |
| — (novo) Apple Watch e complicação | `.ipa` com a opção relogio | `ecosystem.test.ts` (entrada) | feito, instalação incerta | ☐ |
| Tema claro/escuro só nas Configurações | Perfil › Aparência | — | feito | ☐ |
| Ocultar valores | olho do Início, "abrir com valores ocultos" | `speak.test.ts` | feito | ☐ |
| VoiceOver com valores por extenso, contraste AA | todo o app | `speak.test.ts`, `contrast.test.ts` | feito | ☐ |
| Conectar Android (sincronização) | — | — | fora de escopo (planning-ios.md §8) | — |
| Reembolsos, reserva para contas grandes, fechamento em 5 passos | — | — | fora de escopo (também não estão no web) | — |

## Desempenho (Fase 14)

`ios/src/data/__tests__/release.test.ts` monta dois anos de uso (mais de 3.600 lançamentos), grava
no SQLite, fecha, reabre e calcula as telas. No Node do PC (02/12): abrir 10 ms, finanças 40 ms,
Início 46 ms, metas 6 ms, Transações 5 ms, resumo dos widgets 23 ms. O Hermes do iPhone é mais lento
que o Node; o teste falha se passar de 4 s, para pegar uma regressão de ordem de grandeza. A rolagem
das listas e o tamanho do `.ipa` só se medem no aparelho.

## Robustez (Fase 14)

No mesmo teste: app sem dados (nenhuma tela quebra), backup cortado ou que não é do FinAI (erro
claro, a base fica como estava) e troca de iPhone (backup do aparelho velho no novo dá o mesmo
livre). Renovação do Sideloadly perdida: o app só não abre; reassinar com o mesmo Apple ID e o
mesmo bundle id devolve tudo (o SQLite fica no contêiner do app), e o backup automático cobre o
pior caso.
