/**
 * O `app.json` é a configuração; este arquivo só decide, na hora do build, o que entra além do app:
 *  - FINAI_EXTENSOES=0 tira os widgets, a Live Activity e o App Group (para a conta grátis que não
 *    assinar o App Group: o app instala sem eles).
 *  - FINAI_RELOGIO=1 põe o app do Apple Watch e a complicação (incerto com a conta grátis).
 */
module.exports = ({ config }) => {
  const extensoes = process.env.FINAI_EXTENSOES !== '0'
  const relogio = extensoes && process.env.FINAI_RELOGIO === '1'
  const plugins = (config.plugins ?? []).filter((p) => (Array.isArray(p) ? p[0] : p) !== '@bacons/apple-targets')
  if (extensoes) plugins.push(['@bacons/apple-targets', { match: relogio ? '*' : 'widget' }])
  const ios = { ...config.ios }
  if (!extensoes) {
    ios.entitlements = { ...ios.entitlements }
    delete ios.entitlements['com.apple.security.application-groups']
    ios.infoPlist = { ...ios.infoPlist, NSSupportsLiveActivities: false }
  }
  return { ...config, ios, plugins }
}
