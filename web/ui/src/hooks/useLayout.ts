// Bố cục người dùng chỉnh được: kéo giãn cột/hàng, chế độ "Mở rộng Bộ nhớ / Stack", cỡ chữ code.
// Mọi thứ lưu trong localStorage['layout-v1']; reset() đưa tất cả về mặc định của CSS.
//
// Cách kéo giãn: lưới .app-main có các "tay nắm" (.rz) nằm trong khe giữa panel. Khi bắt đầu kéo,
// đọc kích thước px THẬT của các track (getComputedStyle), rồi ghi lại thành `minmax(0, <px>fr)` để
// tỉ lệ được giữ khi cửa sổ đổi cỡ. Trong lúc kéo chỉ sửa style DOM trực tiếp (không re-render
// cả App mỗi pointermove), thả chuột mới commit vào state.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'

const KEY = 'layout-v1'
const WIDE_QUERY = '(min-width: 1100px)'
export const ZOOM_MIN = 0.7
export const ZOOM_MAX = 2
export const ZOOM_STEP = 0.1

export type LayoutMode = 'normal' | 'big'
export type Axis = 'col' | 'row'
interface Sizes { cols?: number[]; rows?: number[] }
interface Saved { big: boolean; zoom: number; normal: Sizes; big2: Sizes }
const DEFAULT: Saved = { big: false, zoom: 1, normal: {}, big2: {} }

/** Track nào kéo được (chỉ số trong danh sách track của grid) và cách dựng lại template. */
const fr = (v: number) => `minmax(0, ${v.toFixed(1)}fr)`
const SPEC: Record<LayoutMode, Partial<Record<Axis, { tracks: number[]; tpl: (s: number[]) => string }>>> = {
  // Thường: cột Chương trình | Thanh ghi+Cờ+Stack | Bộ nhớ. Hàng: điều khiển | thanh ghi | cờ | stack.
  normal: {
    col: { tracks: [0, 1, 2], tpl: (s) => s.map(fr).join(' ') },
    row: { tracks: [1, 3], tpl: (s) => `auto ${fr(s[0])} auto ${fr(s[1])}` },
  },
  // Mở rộng: cột Chương trình | Bộ nhớ | Stack (hàng: điều khiển | thanh ghi liên quan | panel).
  big: {
    col: { tracks: [0, 1, 2], tpl: (s) => s.map(fr).join(' ') },
  },
}
const MIN_PX: Record<Axis, number> = { col: 220, row: 90 }

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (s && typeof s === 'object') return { ...DEFAULT, ...s, zoom: clampZoom(Number(s.zoom) || 1) }
  } catch { /* localStorage hỏng hoặc bị chặn: dùng mặc định */ }
  return DEFAULT
}
function clampZoom(z: number) { return Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)) * 10) / 10 }

function subscribeWide(cb: () => void) {
  const mq = window.matchMedia(WIDE_QUERY)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}
const getWide = () => window.matchMedia(WIDE_QUERY).matches

export interface UseLayout {
  big: boolean
  toggleBig(): void
  zoom: number
  setZoom(z: number): void
  /** Đưa bố cục (cả 2 chế độ), cỡ chữ code và chế độ mở rộng về mặc định. */
  reset(): void
  /** Ref gắn vào phần tử grid .app-main. */
  gridRef: React.RefObject<HTMLElement | null>
  /** Style inline cho grid (chỉ khi rộng >= 1100px và người dùng đã kéo). */
  gridStyle?: CSSProperties
  /** true khi đang >= 1100px: chỉ lúc đó mới hiện tay nắm. */
  wide: boolean
  /** Props cho một tay nắm: kéo để giãn, nháy đúp để về mặc định của chế độ hiện tại. */
  handle(axis: Axis, boundary: number): {
    onPointerDown(e: ReactPointerEvent<HTMLElement>): void
    onDoubleClick(): void
  }
}

export function useLayout(): UseLayout {
  const [saved, setSaved] = useState<Saved>(load)
  const wide = useSyncExternalStore(subscribeWide, getWide, () => true)
  const gridRef = useRef<HTMLElement | null>(null)
  const mode: LayoutMode = saved.big ? 'big' : 'normal'
  const modeKey = saved.big ? 'big2' : 'normal'

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(saved)) } catch { /* bỏ qua */ }
  }, [saved])

  const toggleBig = useCallback(() => setSaved((s) => ({ ...s, big: !s.big })), [])
  const setZoom = useCallback((z: number) => setSaved((s) => ({ ...s, zoom: clampZoom(z) })), [])
  const reset = useCallback(() => setSaved(DEFAULT), [])

  const sizes = saved[modeKey]
  let gridStyle: CSSProperties | undefined
  if (wide) {
    const spec = SPEC[mode]
    gridStyle = {}
    if (sizes.cols && spec.col && sizes.cols.length === spec.col.tracks.length) gridStyle.gridTemplateColumns = spec.col.tpl(sizes.cols)
    if (sizes.rows && spec.row && sizes.rows.length === spec.row.tracks.length) gridStyle.gridTemplateRows = spec.row.tpl(sizes.rows)
  }

  const handle = (axis: Axis, boundary: number) => ({
    onPointerDown(e: ReactPointerEvent<HTMLElement>) {
      const grid = gridRef.current
      const spec = SPEC[mode][axis]
      if (!grid || !spec || e.button !== 0) return
      const prop = axis === 'col' ? 'gridTemplateColumns' : 'gridTemplateRows'
      // "120px 300.5px ..." (bỏ tên line nếu trình duyệt có trả về)
      const px = getComputedStyle(grid)[prop].split(/\s+/).filter((t) => t.endsWith('px')).map(parseFloat)
      const start = spec.tracks.map((t) => px[t])
      if (start.some((v) => !Number.isFinite(v))) return
      const a0 = start[boundary], b0 = start[boundary + 1]
      const min = MIN_PX[axis]
      const pos0 = axis === 'col' ? e.clientX : e.clientY
      const el = e.currentTarget
      e.preventDefault()
      el.setPointerCapture(e.pointerId)
      el.dataset.drag = 'true'
      document.body.classList.add(axis === 'col' ? 'is-resizing-col' : 'is-resizing-row')
      let last: number[] | null = null
      const move = (ev: PointerEvent) => {
        let d = (axis === 'col' ? ev.clientX : ev.clientY) - pos0
        d = Math.max(Math.min(0, min - a0), Math.min(Math.max(0, b0 - min), d))
        const s = start.slice()
        s[boundary] = a0 + d
        s[boundary + 1] = b0 - d
        grid.style[prop] = spec.tpl(s)
        last = s
      }
      const up = () => {
        el.removeEventListener('pointermove', move)
        el.removeEventListener('pointerup', up)
        el.removeEventListener('pointercancel', up)
        delete el.dataset.drag
        document.body.classList.remove('is-resizing-col', 'is-resizing-row')
        const s = last
        if (s) setSaved((prev) => ({ ...prev, [modeKey]: { ...prev[modeKey], [axis === 'col' ? 'cols' : 'rows']: s.map((v) => Math.round(v * 10) / 10) } }))
      }
      el.addEventListener('pointermove', move)
      el.addEventListener('pointerup', up)
      el.addEventListener('pointercancel', up)
    },
    onDoubleClick() {
      setSaved((prev) => ({ ...prev, [modeKey]: {} }))
    },
  })

  return { big: saved.big, toggleBig, zoom: saved.zoom, setZoom, reset, gridRef, gridStyle, wide, handle }
}
