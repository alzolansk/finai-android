/**
 * Fase 13: põe os App Intents (Siri e Atalhos) no alvo principal do app. Eles precisam estar no
 * app, e não numa extensão, para abrir as telas do FinAI e para o iOS achar os atalhos prontos
 * (AppShortcutsProvider). Os arquivos ficam em `native/intents/` e são copiados a cada prebuild.
 */
const fs = require('fs')
const path = require('path')
const { IOSConfig, withDangerousMod, withXcodeProject } = require('expo/config-plugins')

const SOURCE = path.join('native', 'intents')

const swiftFiles = (projectRoot) =>
  fs.readdirSync(path.join(projectRoot, SOURCE)).filter((f) => f.endsWith('.swift')).sort()

module.exports = function withFinaiIntents(config) {
  config = withDangerousMod(config, ['ios', async (c) => {
    const { projectRoot, platformProjectRoot, projectName } = c.modRequest
    const dest = path.join(platformProjectRoot, projectName)
    for (const f of swiftFiles(projectRoot)) fs.copyFileSync(path.join(projectRoot, SOURCE, f), path.join(dest, f))
    return c
  }])
  config = withXcodeProject(config, (c) => {
    const { projectRoot, projectName } = c.modRequest
    const project = c.modResults
    for (const f of swiftFiles(projectRoot)) {
      const filepath = `${projectName}/${f}`
      if (!project.hasFile(filepath)) IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath, groupName: projectName, project })
    }
    // As frases da Siri estão em português: o idioma de desenvolvimento do projeto também.
    const root = project.getFirstProject().firstProject
    root.developmentRegion = 'pt-BR'
    if (!project.hasKnownRegion('pt-BR')) project.addKnownRegion('pt-BR')
    return c
  })
  return config
}
