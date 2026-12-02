/**
 * Fase 13: o app do Apple Watch. Mostra o livre até o salário e lança um gasto em 3 toques
 * (valor, categoria, confirmar). O lançamento confirmado vai para o iPhone, que grava ao abrir.
 * Só entra no build com FINAI_RELOGIO=1 (incerto com a conta grátis: ver planning-ios.md).
 * @type {import('@bacons/apple-targets/app.plugin').ConfigFunction}
 */
module.exports = (config) => ({
  type: 'watch',
  name: 'FinAIRelogio',
  displayName: 'FinAI',
  bundleIdentifier: '.watchkitapp',
  deploymentTarget: '10.0',
  icon: '../../assets/images/finai-icon-default.png',
  colors: {
    $accent: { color: '#A59DFF', darkColor: '#A59DFF' },
    iris: { color: '#A59DFF', darkColor: '#A59DFF' },
    income: { color: '#4CD3B4', darkColor: '#4CD3B4' },
    alerta: { color: '#FF9266', darkColor: '#FF9266' },
  },
  entitlements: {
    'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'],
  },
})
