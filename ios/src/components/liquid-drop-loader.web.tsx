/**
 * No navegador o Skia precisa do CanvasKit (`public/canvaskit.wasm`, copiado pelo `npm run web`)
 * antes de importar a gota. Enquanto carrega, ou se faltar, aparece a bolha em SVG.
 */
import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web'
import { Component, type ReactNode } from 'react'

import type { DropProps } from '@/components/bubble-types'
import { SvgDrop } from '@/components/bubble-svg'

class Fallback extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

export function Drop(props: DropProps) {
  const fallback = <SvgDrop {...props} />
  return (
    <Fallback fallback={fallback}>
      <WithSkiaWeb opts={{ locateFile: (file: string) => `/${file}` }} fallback={fallback}
        getComponent={() => import('@/components/liquid-drop')} componentProps={props} />
    </Fallback>
  )
}
