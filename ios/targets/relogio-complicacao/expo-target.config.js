/**
 * Fase 13: a complicação do Apple Watch com os dias até o salário. Lê o resumo que o app do
 * relógio guarda no App Group. Só entra no build com FINAI_RELOGIO=1.
 * @type {import('@bacons/apple-targets/app.plugin').ConfigFunction}
 */
module.exports = (config) => ({
  type: 'watch-widget',
  name: 'FinAIComplicacao',
  displayName: 'FinAI',
  bundleIdentifier: '.watchkitapp.complicacao',
  deploymentTarget: '10.0',
  colors: { iris: { color: '#A59DFF', darkColor: '#A59DFF' } },
  entitlements: {
    'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'],
  },
})
