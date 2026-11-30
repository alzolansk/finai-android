import { router } from 'expo-router'

import { Button, Panel, Txt } from '@/components/base'
import { Sheet } from '@/components/sheet'

export default function Importar() {
  return (
    <Sheet title="Importar" size="medium">
      <Panel style={{ gap: 8 }}>
        <Txt t="titleSmall">Backup do Android</Txt>
        <Txt t="support" color="textSecondary">Abra seus dados no Perfil para importar uma cópia em JSON.</Txt>
        <Button primary label="Abrir Perfil" onPress={() => router.dismissTo('/perfil')} />
      </Panel>
      <Txt t="small" color="textSecondary">Importação de extratos e faturas disponível na Fase 11.</Txt>
    </Sheet>
  )
}
