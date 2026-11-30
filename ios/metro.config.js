// O app iOS usa o motor do FinAI Web (web/src/domain) e os comandos que mudam dados
// (web/src/data: draft, commands, demo) e o intérprete local de frases (web/src/agent/interpret.ts) sem cópia: o Metro passa a observar essas pastas, e os
// pacotes que elas importam (fflate) são resolvidos pelo node_modules daqui, porque no build da
// nuvem o web/node_modules não existe. O web/src/data/store.ts (IndexedDB) nunca é importado aqui.
const path = require('path')
const { getDefaultConfig } = require('expo/metro-config')

const projectRoot = __dirname
const shared = ['../web/src/domain', '../web/src/data', '../web/src/agent'].map((p) => path.resolve(projectRoot, p))

const config = getDefaultConfig(projectRoot)
config.watchFolders = [...(config.watchFolders ?? []), ...shared]

// O expo-sqlite no navegador (só para conferir telas no Windows) roda em WebAssembly e precisa
// de SharedArrayBuffer, que o navegador só libera com estes dois cabeçalhos.
config.resolver.assetExts = [...config.resolver.assetExts, 'wasm']
const enhance = config.server?.enhanceMiddleware
config.server = {
  ...config.server,
  enhanceMiddleware: (middleware, server) => {
    const base = enhance ? enhance(middleware, server) : middleware
    return (req, res, next) => {
      res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless')
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
      return base(req, res, next)
    }
  },
}

const sharedDeps = new Set(['fflate'])
const defaultResolve = config.resolver.resolveRequest
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const ctx = sharedDeps.has(moduleName)
    ? { ...context, originModulePath: path.join(projectRoot, 'package.json') }
    : context
  return (defaultResolve ?? context.resolveRequest)(ctx, moduleName, platform)
}

module.exports = config
