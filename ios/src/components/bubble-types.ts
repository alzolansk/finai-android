export type BubbleMode = 'idle' | 'typing' | 'thinking' | 'done'

export interface DropProps {
  size: number
  mode: BubbleMode
  text: string
  placeholder: string
}
