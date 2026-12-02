# Módulo nativo próprio do FinAI (Fases 11 a 13): leitura de PDF e foto (PDFKit e Vision), o modelo
# da Apple no aparelho (Foundation Models), os dados que widgets, Siri e relógio leem (App Group),
# Live Activity e a ponte com o Apple Watch. Nada aqui usa rede.
Pod::Spec.new do |s|
  s.name           = 'FinaiNative'
  s.version        = '1.0.0'
  s.summary        = 'FinAI: leitura local de arquivos, IA no aparelho, widgets e relógio'
  s.description    = 'Módulo Expo local do FinAI.'
  s.author         = 'FinAI'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.license        = { :type => 'Private' }
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.frameworks = 'PDFKit', 'Vision', 'WidgetKit', 'ActivityKit', 'WatchConnectivity'
  # Foundation Models só existe do iOS 26 em diante: ligado fraco, o app abre nos anteriores.
  s.weak_frameworks = 'FoundationModels'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule',
    'OTHER_SWIFT_FLAGS' => '$(inherited) -Xfrontend -disable-autolink-framework -Xfrontend FoundationModels'
  }
end
