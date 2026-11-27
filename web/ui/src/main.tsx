import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/nunito/latin-400.css'
import '@fontsource/nunito/vietnamese-400.css'
import '@fontsource/nunito/latin-600.css'
import '@fontsource/nunito/vietnamese-600.css'
import '@fontsource/nunito/latin-700.css'
import '@fontsource/nunito/vietnamese-700.css'
import '@fontsource/nunito/latin-800.css'
import '@fontsource/nunito/vietnamese-800.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/vietnamese-400.css'
import '@fontsource/jetbrains-mono/latin-600.css'
import '@fontsource/jetbrains-mono/vietnamese-600.css'
import '@fontsource/jetbrains-mono/latin-700.css'
import '@fontsource/jetbrains-mono/vietnamese-700.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/layout.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
