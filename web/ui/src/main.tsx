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
import { createEngine } from './engine/index.ts'
import './styles/compact.css' // phải import SAU App (CSS component) để thắng thứ tự cascade
import './styles/workspace.css' // kéo giãn, chế độ Mở rộng, cỡ chữ code — sau compact.css

const root = createRoot(document.getElementById('root')!)

// The C core must be instantiated (fetch + compile sim.wasm) before the first render, because
// useCpu loads the first program synchronously. If that fails, show a message instead of a blank page.
createEngine().then(
  (engine) => root.render(
    <StrictMode>
      <App engine={engine} />
    </StrictMode>,
  ),
  (err: unknown) => {
    console.error(err)
    root.render(
      <div role="alert" style={{ padding: '2rem', fontSize: '1.25rem', lineHeight: 1.5 }}>
        <h1 style={{ fontSize: '1.5rem' }}>Không tải được lõi mô phỏng CPU (WebAssembly)</h1>
        <p>Hãy tải lại trang. Nếu vẫn lỗi, hãy dùng trình duyệt mới hơn (Chrome, Edge, Firefox).</p>
        <pre style={{ whiteSpace: 'pre-wrap', opacity: 0.7 }}>{String(err)}</pre>
      </div>,
    )
  },
)
