/**
 * Fase 13: widgets da Tela de Início e da tela bloqueada, e a Live Activity (Dynamic Island).
 * Leem o resumo que o app grava no App Group; nenhuma conta é feita aqui.
 * @type {import('@bacons/apple-targets/app.plugin').ConfigFunction}
 */
module.exports = (config) => ({
  type: 'widget',
  name: 'FinAIWidgets',
  displayName: 'FinAI',
  bundleIdentifier: '.widgets',
  deploymentTarget: '17.0',
  frameworks: ['SwiftUI', 'WidgetKit', 'ActivityKit'],
  colors: {
    $accent: { color: '#4A3FDB', darkColor: '#A59DFF' },
    $widgetBackground: { color: '#FFFFFF', darkColor: '#141519' },
    iris: { color: '#4A3FDB', darkColor: '#A59DFF' },
    irisSoft: { color: '#EAE7FF', darkColor: '#28234B' },
    income: { color: '#097564', darkColor: '#4CD3B4' },
    alerta: { color: '#BA3D0A', darkColor: '#FF9266' },
    secundario: { color: '#575A65', darkColor: '#A3A6B1' },
    trilho: { color: '#ECECF1', darkColor: '#1F2027' },
    fundo: { color: '#FFFFFF', darkColor: '#141519' },
  },
  entitlements: {
    'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'],
  },
})
