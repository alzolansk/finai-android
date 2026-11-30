import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './styles.css'
import { App } from './ui/app'

// A versão nova do app assume assim que é baixada; a página recarrega para os recursos
// acompanharem o esquema dos dados.
registerSW({ immediate: true })

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
