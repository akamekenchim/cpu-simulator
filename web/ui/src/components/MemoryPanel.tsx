import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import Panel from './Panel'
import type { MemAccess, MemRange, StateDiff } from '../engine/types'
import { byteHex, hex } from '../utils/format'
import './MemoryPanel.css'

const WIN = 256 // mặc định; chế độ Mở rộng truyền win lớn hơn
const SIZE = 65536
interface Props { win?: number; gridArea?: string; mem: Uint8Array; diff: StateDiff; rsp: number; rbp: number; access: MemAccess; steps: number; focusAddr?: number | null }

const inR = (a: number, rs: readonly MemRange[]) => rs.some((r) => a >= r.addr && a < r.addr + r.size)
const clampBase = (a: number, win: number) => Math.max(0, Math.min(SIZE - win, Math.floor(a / 16) * 16))

export default function MemoryPanel({ win = WIN, gridArea, mem, diff, rsp, access, steps, focusAddr }: Props) {
  const [base, setBase] = useState(0x1000)
  const [text, setText] = useState('1000')
  const go = (a: number) => { const b = clampBase(a, win); setBase(b); setText(hex(b)) }
  // Nhảy tới địa chỉ mới ghi: cập nhật ngay khi render (không dùng effect)
  const [prevFocus, setPrevFocus] = useState(focusAddr)
  if (focusAddr !== prevFocus) {
    setPrevFocus(focusAddr)
    if (focusAddr != null && (focusAddr < base || focusAddr >= base + win)) go(focusAddr - 32)
  }

  // level 0: 16 byte/hàng + ASCII; 1: 8 byte/hàng + ASCII; 2: 8 byte/hàng, ẩn ASCII
  const [level, setLevel] = useState(0)
  const wrapRef = useRef<HTMLDivElement>(null)
  const dumpRef = useRef<HTMLDivElement>(null)
  const need = useRef<number[]>([0, 0, 0]) // bề rộng cần của mỗi level, tính theo em (đo khi tràn) để còn đúng khi đổi cỡ chữ
  const measure = useCallback(() => {
    const w = wrapRef.current, d = dumpRef.current
    if (!w || !d) return
    const fs = parseFloat(getComputedStyle(d).fontSize) || 16
    setLevel((lv) => {
      if (d.offsetWidth > w.clientWidth + 1 && lv < 2) { need.current[lv] = d.offsetWidth / fs; return lv + 1 }
      if (lv > 0 && need.current[lv - 1] > 0 && w.clientWidth >= need.current[lv - 1] * fs) return lv - 1
      return lv
    })
  }, [])
  useLayoutEffect(() => {
    measure()
    const w = wrapRef.current
    if (!w) return
    const ro = new ResizeObserver(measure)
    ro.observe(w)
    return () => ro.disconnect()
  }, [measure, level])
  // Mỗi bước có truy cập: cuộn (chỉ trong body panel) để byte truy cập đầu tiên nằm giữa khung nhìn.
  useLayoutEffect(() => {
    const w = wrapRef.current
    const body = w?.closest<HTMLElement>('.panel__body')
    const el = w?.querySelector<HTMLElement>('.mem-b[data-read="true"], .mem-b[data-changed="true"]')
    if (!body || !el) return
    const b = body.getBoundingClientRect(), r = el.getBoundingClientRect()
    body.scrollTop += (r.top + r.height / 2) - (b.top + b.height / 2)
    // chỉ chạy khi sang bước mới / access mới
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps, access])
  const perRow = level === 0 ? 16 : 8
  const showAscii = level < 2

  const submit = () => { const n = parseInt(text.replace(/^0x/i, ''), 16); if (!Number.isNaN(n)) go(n) }
  const actions = (
    <div className="mem-ctl">
      <button className="chip" onClick={() => go(base - win)} aria-label={`Lùi ${win} byte`} title={`Lùi ${win} byte`}>◀</button>
      <label className="mem-addr" title="Nhập địa chỉ hex rồi Enter">0x
        <input className="field" value={text} size={5} aria-label="Địa chỉ bắt đầu (hex)"
          onChange={(e) => setText(e.target.value)} onBlur={submit}
          onKeyDown={(e) => e.key === 'Enter' && submit()} />
      </label>
      <button className="chip" onClick={() => go(base + win)} aria-label={`Tiến ${win} byte`} title={`Tiến ${win} byte`}>▶</button>
      <button className="chip" onClick={() => go(0)}>0x0000</button>
      <button className="chip" onClick={() => go(0x1000)}>0x1000</button>
      <button className="chip" onClick={() => go(rsp - 64)} title="Nhảy tới vùng quanh rsp">Stack (rsp)</button>
    </div>
  )
  const rows = []
  for (let r = 0; r < win / perRow; r++) {
    const a0 = base + r * perRow
    if (a0 >= SIZE) break
    const cells = []
    let ascii = ''
    for (let c = 0; c < perRow; c++) {
      const a = a0 + c
      const b = mem[a] ?? 0
      ascii += b >= 32 && b < 127 ? String.fromCharCode(b) : '·'
      const wr = diff.mem.has(a) || inR(a, access.writes)
      const rd = inR(a, access.reads)
      cells.push(
        <span key={`${c}:${b}${wr || rd ? ':' + steps : ''}`} className={`mem-b${b === 0 ? ' dim' : ''}${a === rsp ? ' mem-b--rsp' : ''}${c === 8 && perRow === 16 ? ' mem-gap' : ''}`}
          data-changed={wr} data-read={rd} title={`0x${hex(a, 4)} = ${b} (${byteHex(b)})${a === rsp ? ' ← rsp' : ''}`}>{byteHex(b)}</span>,
      )
    }
    rows.push(
      <div key={a0} className="mem-row">
        <span className="mem-a">0x{hex(a0, 4)}</span>
        <span className="mem-bytes">{cells}</span>
        {showAscii && <span className="mem-ascii">{ascii}</span>}
      </div>,
    )
  }
  return (
    <Panel gridArea={gridArea} title="Bộ nhớ (Memory)" subtitle={`0x${hex(base, 4)} – 0x${hex(base + win - 1, 4)}`} actions={actions} className="mem-panel">
      <p className="mem-legend"><i className="mem-sw mem-sw--read" /> vừa đọc <i className="mem-sw mem-sw--write" /> vừa ghi</p>
      <div ref={wrapRef} className="mem-wrap"><div ref={dumpRef} className="mem-dump num">{rows}</div></div>
    </Panel>
  )
}
