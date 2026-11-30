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

Conferir as telas no navegador do Windows: `npm run web` (porta 8081). Serve para layout e
textos; o que é nativo (Face ID, notificação, SQLite) só vale no iPhone.

## Gerar e instalar o app de verdade (.ipa)

1. GitHub › aba **Actions** › **FinAI iOS (.ipa)** › **Run workflow** (ou crie uma tag `ios-v0.1.0`,
   que também anexa o arquivo à release). Leva uns 15–25 minutos num Mac da nuvem.
   Pelo terminal:

   ```powershell
   gh workflow run ios-ipa.yml --ref main
   ```

2. Baixe o artefato **FinAI-ipa** da execução (é um zip com o `FinAI.ipa` dentro).
3. iPhone no cabo, **Sideloadly** aberto: arraste o `FinAI.ipa`, escolha o seu Apple ID e Start.
   Na primeira vez: Ajustes › Geral › VPN e Gerenciamento de Dispositivos › confiar no seu Apple ID,
   e Ajustes › Privacidade e Segurança › **Modo de Desenvolvedor** ligado (o iPhone reinicia).
4. Deixe a **renovação automática** do Sideloadly ligada: com o Apple ID grátis o app expira em
   7 dias. Expirar não apaga os dados; reassinar com o mesmo Apple ID devolve tudo.

Limites da conta grátis: até 3 apps instalados assim e 10 App IDs por semana.
**Nunca troque o `bundleIdentifier` (`com.finai.app.ios`)**: com outro id o iPhone instala outro
app, e os dados ficam no antigo.

## Verificações

```powershell
npm run typecheck
npm run lint
npm run export:ios
```

`export:ios` gera o bundle JavaScript do iPhone no Windows: prova que o Metro acha o motor
compartilhado antes de gastar um build na nuvem.

## Como está organizado

| Pasta | O que tem |
|---|---|
| `src/app/` | Rotas (Expo Router). `(tabs)/`: Hoje · Agenda · Gastos · Planos (o "+" do meio abre `lancar`). `caixa`, `assistente`, `configuracoes`. |
| `src/theme/` | Tokens claro/escuro do Android (`colors.ts`), escala Inter e raios (`type.ts`), tema escolhido só em Configurações (`theme.tsx`). |
| `src/components/` | `base.tsx` (painel, botão, linha de dinheiro, selo, barra de progresso, ícone), `chrome.tsx` (cabeçalho, telas internas, barra de abas). |
| `src/state/finance.ts` | Os números das telas, calculados pelo motor compartilhado. |
| `src/fixtures/demo.ts` | Dados fictícios da Fundação. Saem na Fase 2 (SQLite + backup do Android). |
| `../web/src/domain/` | **Motor compartilhado com o FinAI Web** (`@domain/*`): saldo, projeção, livre, séries, backup, importador. Não copie: importe. O `metro.config.js` observa essa pasta e resolve o `fflate` pelo `node_modules` daqui. |

## O que a Fundação ainda não tem

Dados de verdade (Fase 2), qualquer gravação, Face ID, notificações, assistente e importação.
As telas mostram números reais do motor sobre dados fictícios.
