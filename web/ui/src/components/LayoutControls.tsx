import type { UseLayout } from '../hooks/useLayout'
import { ZOOM_MAX, ZOOM_MIN, ZOOM_STEP } from '../hooks/useLayout'
import './LayoutControls.css'

/** Nút ở header: bật/tắt chế độ Mở rộng Bộ nhớ / Stack, và đưa bố cục về mặc định. */
export function LayoutButtons({ layout }: { layout: UseLayout }) {
  return (
    <>
      <button className="app-header__btn" aria-pressed={layout.big} onClick={layout.toggleBig}
        title={layout.big ? 'Thu nhỏ về bố cục thường (phím M)' : 'Mở rộng Bộ nhớ và Stack; thanh ghi thu thành dải "Thanh ghi liên quan" (phím M)'}>
        <span aria-hidden="true">{layout.big ? '⤡' : '⤢'}</span>{layout.big ? 'Thu nhỏ' : 'Bộ nhớ / Stack'}<kbd>M</kbd>
      </button>
      <button className="app-header__btn" onClick={layout.reset}
        title="Đưa bố cục về ban đầu: bỏ mọi kéo giãn, cỡ chữ code 100%, thoát chế độ mở rộng">
        <span aria-hidden="true">⟲</span>Bố cục
      </button>
    </>
  )
}

/** A− 100% A+ ở góc panel Chương trình: đổi cỡ chữ code (biến CSS --code-zoom). */
export function ZoomControl({ layout }: { layout: UseLayout }) {
  const { zoom, setZoom } = layout
  return (
    <div className="zoom" role="group" aria-label="Cỡ chữ code">
      <button onClick={() => setZoom(zoom - ZOOM_STEP)} disabled={zoom <= ZOOM_MIN} aria-label="Chữ code nhỏ hơn" title="Chữ code nhỏ hơn">A−</button>
      <button className="zoom__v num" onClick={() => setZoom(1)} title="Cỡ chữ code — bấm để về 100%">{Math.round(zoom * 100)}%</button>
      <button onClick={() => setZoom(zoom + ZOOM_STEP)} disabled={zoom >= ZOOM_MAX} aria-label="Chữ code lớn hơn" title="Chữ code lớn hơn">A+</button>
    </div>
  )
}
