/** Nome limpo: só o primeiro nome entra na saudação, no máximo 40 letras. */
export function cleanName(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, 40)
}

export const firstName = (nome: string) => cleanName(nome).split(' ')[0] ?? ''
