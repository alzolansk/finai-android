/**
 * A forma da bolha do "Escrever ou ditar": um contorno fechado e suave cujo raio oscila por
 * pontos (soma de senos com fases diferentes), ligado por curvas de Catmull-Rom. `phase` anda
 * com o tempo; `amp` é o quanto ela se deforma (parada ≈ 0,04, pensando ≈ 0,1).
 */
const POINTS = 9

export function blobRadius(i: number, phase: number, amp: number): number {
  'worklet'
  const w = Math.sin(phase * 1.0 + i * 1.7) * 0.55 + Math.sin(phase * 1.63 + i * 2.9) * 0.3 + Math.sin(phase * 2.31 + i * 0.77) * 0.15
  return 1 + amp * w
}

export function blobPath(cx: number, cy: number, r: number, phase: number, amp: number): string {
  'worklet'
  const xs: number[] = []
  const ys: number[] = []
  for (let i = 0; i < POINTS; i++) {
    const a = (Math.PI * 2 * i) / POINTS + phase * 0.12
    const rr = r * blobRadius(i, phase, amp)
    xs.push(cx + Math.cos(a) * rr)
    ys.push(cy + Math.sin(a) * rr)
  }
  const at = (i: number) => (i + POINTS) % POINTS
  let d = `M${xs[0].toFixed(2)} ${ys[0].toFixed(2)}`
  for (let i = 0; i < POINTS; i++) {
    const p0 = at(i - 1), p1 = i, p2 = at(i + 1), p3 = at(i + 2)
    const c1x = xs[p1] + (xs[p2] - xs[p0]) / 6
    const c1y = ys[p1] + (ys[p2] - ys[p0]) / 6
    const c2x = xs[p2] - (xs[p3] - xs[p1]) / 6
    const c2y = ys[p2] - (ys[p3] - ys[p1]) / 6
    d += ` C${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${xs[p2].toFixed(2)} ${ys[p2].toFixed(2)}`
  }
  return d + ' Z'
}
