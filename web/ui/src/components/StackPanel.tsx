import { useEffect, useRef } from 'react'
import Panel from './Panel'
import type { StateDiff } from '../engine/types'
import { hex, hex64Grouped } from '../utils/format'
import './StackPanel.css'

interface Props { gridArea?: string; mem: Uint8Array; rsp: number; rbp: number; diff: StateDiff }

export default function StackPanel({ gridArea, mem, rsp, rbp, diff }: Props) {
  const listRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    listRef.current?.querySelector('[data-rsp="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [rsp, mem])
  const note = <span className="stack-note">stack lớn dần xuống ↓</span>
  if (rsp === 0) {
    return (
      <Panel gridArea={gridArea} title="Ngăn xếp (Stack)" actions={note} className="stack-panel">
        <p className="stack-empty">Chưa có stack: rsp = 0. Chọn demo 'Stack frame' để xem.</p>
      </Panel>
    )
  }
  const lo = Math.max(0, Math.floor((rsp - 16) / 8) * 8)
  const hiRaw = Math.min(65536, Math.max(rbp, rsp) + 24)
  const hi = Math.min(hiRaw, lo + 16 * 8)
  const cells = []
  for (let a = lo; a + 8 <= hi; a += 8) {
    let v = 0n
    let ch = false
    for (let i = 7; i >= 0; i--) { v = (v << 8n) | BigInt(mem[a + i] ?? 0); if (diff.mem.has(a + i)) ch = true }
    cells.push({ a, v, ch })
  }
  cells.reverse()
  const rel = (a: number) => {
    const d = a - rbp
    return d === 0 ? 'rbp' : d > 0 ? `rbp+${d}` : `rbp-${-d}`
  }
  return (
    <Panel gridArea={gridArea} title="Ngăn xếp (Stack)" actions={note} className="stack-panel">
      <ul className="stack-list" ref={listRef}>
        {cells.map(({ a, v, ch }) => (
          <li key={`${a}:${v}`} className="stack-cell" data-changed={ch} data-rsp={a === rsp}
            title={`Ô 8 byte tại 0x${hex(a, 4)}, ${rel(a)}`}>
            <span className="stack-ptrs">
              {a === rsp && <b className="stack-ptr stack-ptr--rsp">rsp ▶</b>}
              {a === rbp && <b className="stack-ptr stack-ptr--rbp">rbp ▶</b>}
            </span>
            <span className="stack-addr num">0x{hex(a, 4)}</span>
            <span className="stack-val num">{hex64Grouped(v).replace(/_/g, "")}</span>
            <span className="stack-off">{rel(a)}</span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
