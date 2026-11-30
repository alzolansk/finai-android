// O app iOS usa o motor do FinAI Web (web/src/domain) sem cópia: o Metro passa a observar
// essa pasta, e os pacotes que ela importa (fflate) são resolvidos pelo node_modules daqui,
// porque no build da nuvem o web/node_modules não existe.
const path = require('path')
const { getDefaultConfig } = require('expo/metro-config')

const projectRoot = __dirname
const domainRoot = path.resolve(projectRoot, '../web/src/domain')

const config = getDefaultConfig(projectRoot)
config.watchFolders = [...(config.watchFolders ?? []), domainRoot]

const sharedDeps = new Set(['fflate'])
const defaultResolve = config.resolver.resolveRequest
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const ctx = sharedDeps.has(moduleName)
    ? { ...context, originModulePath: path.join(projectRoot, 'package.json') }
    : context
  return (defaultResolve ?? context.resolveRequest)(ctx, moduleName, platform)
}

module.exports = config
