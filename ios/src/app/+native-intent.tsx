/**
 * Endereços que chegam de fora do app. Um arquivo aberto em outro app (Compartilhar › FinAI,
 * "Abrir com") chega como `file://`: vai para a folha Importar, que copia e lê no aparelho.
 * Os atalhos de Siri e dos widgets usam `finai://lancar`, `finai://simular` e outros, que já são
 * rotas do app.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    if (path.startsWith('file:') || path.startsWith('/private/') || path.startsWith('/var/')) {
      return `/importar?arquivo=${encodeURIComponent(path)}`
    }
    return path
  } catch {
    return '/'
  }
}
