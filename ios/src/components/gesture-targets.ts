export function tabAtPoint(x: number, y: number, width: number, height: number, count: number): number {
  'worklet'
  return x >= 0 && x < width && y >= 0 && y <= height ? Math.floor(x / (width / count)) : -1
}

export function sheetDragResult(distance: number, velocity: number, medium: boolean, canceled: boolean) {
  'worklet'
  if (canceled) return 'settle'
  if (distance > 82 || (distance > 24 && velocity > 650)) return 'dismiss'
  if (medium && distance < -36) return 'expand'
  return 'settle'
}
