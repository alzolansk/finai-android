/**
 * A gota do "Escrever ou ditar", em Skia: um shader de refração (SkSL) que desenha a cena de baixo
 * (a grade fina de pontos, manchas de cor e o texto do pedido) e, dentro da gota, lê essa cena por
 * uma lente de água: amplia no meio, comprime e separa as cores na borda, com o brilho da luz no
 * alto e a borda clara embaixo. O contorno muda num ritmo assimétrico (modos 1, 2, 3 e 5 em
 * velocidades que não se repetem, e um pulso que acelera e freia), e as letras entortam junto
 * porque estão embaixo da lente. Pensando, ela se deforma mais e um arco azul corre pela borda.
 *
 * O texto vira uma imagem (desenhada uma vez por mudança) que o shader lê como `text`. É um
 * shader de pintura comum, e não um filtro de imagem, porque o Skia do navegador não tem filtro de
 * shader. Exportada como padrão: no navegador só carrega depois do CanvasKit.
 */
import { Canvas, ImageShader, Rect, Shader, Skia, TextAlign, useFonts, type SkImage } from '@shopify/react-native-skia'
import { useEffect, useMemo } from 'react'
import { PixelRatio } from 'react-native'
import { Easing, useDerivedValue, useFrameCallback, useSharedValue, withTiming } from 'react-native-reanimated'

import type { BubbleMode, DropProps } from '@/components/bubble-types'
import { useTheme } from '@/theme/theme'

const EFFECT = Skia.RuntimeEffect.Make(`
uniform shader text;
uniform float2 size;
uniform float2 center;
uniform float radius;
uniform float time;
uniform float amp;
uniform float think;
uniform float dark;
uniform float3 bg;
uniform float3 dotColor;
uniform float3 orbA;
uniform float3 orbB;
uniform float3 orbC;
uniform float3 accent;

// Raio da gota em cada ângulo: modos 1, 2, 3 e 5 em velocidades que não se repetem.
float blobR(float a, float R) {
  float w = 0.50 * sin(2.0 * a + time * 1.000)
          + 0.32 * sin(3.0 * a - time * 1.618 + 1.3)
          + 0.16 * sin(5.0 * a + time * 2.414 + 0.7)
          + 0.22 * sin(1.0 * a - time * 0.730 + 2.1);
  return R * (1.0 + amp * w);
}

float field(float2 p, float2 c, float R) {
  float2 d = p - c;
  return length(d) / blobR(atan(d.y, d.x), R);
}

float orb(float2 p, float2 o, float r) {
  float2 d = p - o;
  return exp(-dot(d, d) / (r * r));
}

// A cena de baixo: fundo, manchas de cor que vagam, grade de pontos e o texto.
half3 scene(float2 p) {
  float2 c = size * 0.5;
  float R = radius;
  half3 col = half3(bg);
  float k = dark > 0.5 ? 0.55 : 0.42;
  col = mix(col, half3(orbA), k * orb(p, c + float2(cos(time * 0.43), sin(time * 0.59)) * R * 0.70, R * 0.62));
  col = mix(col, half3(orbB), k * orb(p, c + float2(cos(time * 0.31 + 2.4), sin(time * 0.47 + 1.7)) * R * 0.80, R * 0.55));
  col = mix(col, half3(orbC), k * 0.8 * orb(p, c + float2(cos(time * 0.67 + 4.1), sin(time * 0.38 + 3.3)) * R * 0.60, R * 0.45));
  float s = R * 0.18;
  float2 cell = mod(p, s) - s * 0.5;
  float fade = 1.0 - smoothstep(0.55, 0.98, length(p - c) / (size.x * 0.5));
  col = mix(col, half3(dotColor), smoothstep(1.5, 0.7, length(cell)) * fade * (dark > 0.5 ? 0.22 : 0.16));
  // O texto anda um pouco embaixo da lente; a refração faz o resto.
  float2 drift = float2(cos(time * 0.53) * 4.0 + sin(time * 1.31) * 2.0, sin(time * 0.71) * 5.0);
  half4 t = text.eval(p - drift);
  return col * (1.0 - t.a) + t.rgb;
}

half4 main(float2 xy) {
  float R = radius;
  float2 c = center + float2(sin(time * 0.91), cos(time * 0.67)) * R * 0.035;
  float d = field(xy, c, R);
  half3 base = scene(xy);

  // Sombra de contato embaixo (no claro) ou um halo leve (no escuro).
  float ds = field(xy, c + float2(0.0, R * 0.10), R * 1.02);
  float shade = exp(-max(ds - 1.0, 0.0) * 7.0);
  half3 outside = dark > 0.5 ? base + half3(0.035) * shade : base * (1.0 - 0.07 * shade);
  // Pensando: um arco azul que corre pela borda e acende um pouco do lado de fora.
  float ang = atan(xy.y - c.y, xy.x - c.x);
  float sweep = smoothstep(0.45, 1.0, cos(ang - time * 2.6));
  outside = mix(outside, half3(accent), think * sweep * 0.45 * exp(-max(d - 1.0, 0.0) * R / 7.0));
  float inside = smoothstep(1.0, -1.0, (d - 1.0) * R);
  if (inside <= 0.0) return half4(outside, 1.0);

  // Normal da superfície pelo gradiente do campo; altura de calota esférica.
  float gx = field(xy + float2(1.0, 0.0), c, R) - field(xy - float2(1.0, 0.0), c, R);
  float gy = field(xy + float2(0.0, 1.0), c, R) - field(xy - float2(0.0, 1.0), c, R);
  float2 n = normalize(float2(gx, gy) + 1e-5);
  float dd = clamp(d, 0.0, 1.0);
  float h = sqrt(1.0 - dd * dd);

  // Refração: amplia no centro e puxa a borda para dentro, com as cores separadas na borda.
  float bend = pow(1.0 - h, 1.6) * R * 0.30;
  float2 mag = (xy - c) * 0.86;
  half3 col = half3(
    scene(c + mag * 0.996 - n * bend * 1.05).r,
    scene(c + mag - n * bend).g,
    scene(c + mag * 1.004 - n * bend * 0.95).b);

  // Corpo de vidro levemente tingido, um pouco mais escuro embaixo.
  half3 body = dark > 0.5 ? half3(0.20, 0.20, 0.23) : half3(0.97, 0.97, 1.0);
  col = mix(col, body, dark > 0.5 ? 0.10 + 0.08 * (1.0 - h) : 0.05 + 0.05 * (1.0 - h));
  // No claro, uma linha fina e escura define a borda da gota contra o fundo.
  if (dark < 0.5) col *= 1.0 - 0.14 * smoothstep(0.94, 1.0, dd);
  col *= 1.0 - 0.10 * smoothstep(0.2, 1.0, n.y * dd) * (dark > 0.5 ? 1.0 : 0.6);

  // Brilho da luz (alto à esquerda), borda de Fresnel e a borda clara embaixo à direita.
  float3 N = normalize(float3(n * dd, h + 0.001));
  float3 L = normalize(float3(-0.45, -0.75, 0.55));
  float spec = pow(max(dot(reflect(-L, N), float3(0.0, 0.0, 1.0)), 0.0), 22.0);
  float fres = pow(1.0 - h, 3.0);
  float rimLow = smoothstep(0.80, 1.0, dd) * max(dot(n, normalize(float2(0.55, 0.85))), 0.0);
  col += half3(1.0) * (spec * 0.55 + fres * (dark > 0.5 ? 0.22 : 0.20) + rimLow * 0.55);

  float arc = sweep * smoothstep(0.78, 1.0, dd);
  col = mix(col, half3(accent), arc * think);

  return half4(mix(outside, col, inside), 1.0);
}
`)!

const MOTION: Record<BubbleMode, { speed: number; amp: number; think: number }> = {
  idle: { speed: 0.5, amp: 0.045, think: 0 },
  typing: { speed: 0.95, amp: 0.075, think: 0 },
  thinking: { speed: 2.1, amp: 0.12, think: 1 },
  done: { speed: 0.4, amp: 0.035, think: 0 },
}

const rgb = (hex: string): [number, number, number] => {
  const v = parseInt(hex.replace('#', ''), 16)
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]
}

export default function LiquidDrop({ size, mode, text, placeholder }: DropProps) {
  const { colors, scheme, reducedMotion } = useTheme()
  const dark = scheme === 'dark'
  const box = Math.round(size * 1.5)
  const radius = size * 0.42
  const fonts = useFonts({ Inter: [require('../../assets/fonts/Inter-600.ttf')] })

  const phase = useSharedValue(0)
  const speed = useSharedValue(MOTION.idle.speed)
  const amp = useSharedValue(MOTION.idle.amp)
  const think = useSharedValue(0)

  useFrameCallback((frame) => {
    const dt = Math.min(0.05, (frame.timeSincePreviousFrame ?? 16) / 1000)
    // Pulso irregular: acelera e freia em ciclos que não coincidem.
    const pulse = 1 + 0.45 * Math.sin(phase.value * 0.37) * Math.sin(phase.value * 0.61 + 1.1)
    phase.value += dt * speed.value * pulse
  }, !reducedMotion)

  useEffect(() => {
    const m = MOTION[mode]
    const t = { duration: 700, easing: Easing.inOut(Easing.quad) }
    speed.set(withTiming(m.speed, t))
    amp.set(withTiming(reducedMotion ? 0.02 : m.amp, t))
    think.set(withTiming(m.think, { duration: 400 }))
  }, [amp, mode, reducedMotion, speed, think])

  const shown = text.trim() || placeholder
  const textImage = useMemo((): SkImage | null => {
    const scale = PixelRatio.get()
    const surface = Skia.Surface.MakeOffscreen(box * scale, box * scale)
    if (!surface) return null
    const canvas = surface.getCanvas()
    canvas.scale(scale, scale)
    if (fonts && shown) {
      const width = size * 0.56
      const make = (fontSize: number) => {
        const p = Skia.ParagraphBuilder.Make({ textAlign: TextAlign.Center }, fonts)
          .pushStyle({ color: Skia.Color(text.trim() ? colors.textPrimary : colors.textSecondary), fontFamilies: ['Inter'], fontSize })
          .addText(shown)
          .build()
        p.layout(width)
        return p
      }
      let fs = text.trim() ? 18 : 15
      let p = make(fs)
      while (p.getHeight() > size * 0.34 && fs > 12) { fs -= 1; p = make(fs) }
      p.paint(canvas, box / 2 - width / 2, box / 2 - p.getHeight() / 2)
    }
    surface.flush()
    return surface.makeImageSnapshot().makeNonTextureImage()
  }, [box, colors.textPrimary, colors.textSecondary, fonts, shown, size, text])

  const palette = useMemo(() => ({
    bg: rgb(colors.background),
    dotColor: rgb(dark ? '#FFFFFF' : '#2A2550'),
    orbA: rgb(dark ? '#5A50E6' : '#B4ADFF'),
    orbB: rgb(dark ? '#1F6FD6' : '#9CCBFF'),
    orbC: rgb(dark ? '#A63F8C' : '#F7B4D6'),
    accent: rgb(dark ? '#5B9BFF' : '#2F6BFF'),
  }), [colors.background, dark])
  const uniforms = useDerivedValue(() => ({
    size: [box, box], center: [box / 2, box / 2], radius, time: phase.value, amp: amp.value, think: think.value,
    dark: dark ? 1 : 0, ...palette,
  }))

  return (
    <Canvas style={{ width: box, height: box }} pointerEvents="none">
      <Rect x={0} y={0} width={box} height={box}>
        <Shader source={EFFECT} uniforms={uniforms}>
          <ImageShader image={textImage} fit="fill" rect={{ x: 0, y: 0, width: box, height: box }} tx="decal" ty="decal" />
        </Shader>
      </Rect>
    </Canvas>
  )
}
