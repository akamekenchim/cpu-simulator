import { useEffect, useRef } from 'react'
import { useFitFont } from '../hooks/useFitFont'
import Panel from './Panel'
import type { MemAccess, StateDiff } from '../engine/types'
import { hex, hex64Grouped } from '../utils/format'
import './StackPanel.css'

interface Props { gridArea?: string; mem: Uint8Array; rsp: number; rbp: number; diff: StateDiff; access: MemAccess; steps: number }

export default function StackPanel({ gridArea, mem, rsp, rbp, diff, access, steps }: Props) {
  const listRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    listRef.current?.querySelector('[data-rsp="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [rsp, mem])
  useFitFont(listRef, 19, [rsp === 0])
  const note = <span className="stack-note">stack lớn dần xuống ↓</span>
  if (rsp === 0) {
    return (
      <Panel gridArea={gridArea} title="Ngăn xếp (Stack)" actions={note} className="stack-panel stack-panel--empty">
        <p className="stack-empty">Chưa có stack: rsp = 0. Chọn demo 'Stack frame' để xem.</p>
      </Panel>
    )
  }
  // Phủ từ max(rsp,rbp)+8 xuống min(rsp,rbp)-8 (1 ô đệm dưới); giới hạn 16 ô, ưu tiên giữ phần đỉnh (gần rbp).
  const top = Math.min(65528, Math.floor(Math.max(rsp, rbp) / 8) * 8 + 8)
  const lo = Math.max(0, Math.floor(Math.min(rsp, rbp) / 8) * 8 - 8, top - 15 * 8)
  const hi = top + 8
  const cells = []
  for (let a = lo; a + 8 <= hi; a += 8) {
    let v = 0n
    let ch = false
    let rd = false
    for (let i = 7; i >= 0; i--) { v = (v << 8n) | BigInt(mem[a + i] ?? 0); if (diff.mem.has(a + i) || access.writes.some((r) => a + i >= r.addr && a + i < r.addr + r.size)) ch = true; if (access.reads.some((r) => a + i >= r.addr && a + i < r.addr + r.size)) rd = true }
    cells.push({ a, v, ch, rd })
  }
  cells.reverse()
  const rel = (a: number) => {
    const d = a - rbp
    return d === 0 ? 'rbp' : d > 0 ? `rbp+${d}` : `rbp-${-d}`
  }
  return (
    <Panel gridArea={gridArea} title="Ngăn xếp (Stack)" actions={note} className="stack-panel">
      <ul className="stack-list" ref={listRef}>
        {cells.map(({ a, v, ch, rd }) => (
          <li key={`${a}:${v}${ch || rd ? ':' + steps : ''}`} className="stack-cell" data-changed={ch} data-read={rd} data-rsp={a === rsp} data-rbp={a === rbp}
            title={`Ô 8 byte tại 0x${hex(a, 4)}, ${rel(a)}`}>
            <span className="stack-ptrs">
              {a === rsp && a === rbp ? <b className="stack-ptr stack-ptr--both">rsp=rbp ▶</b>
                : a === rsp ? <b className="stack-ptr stack-ptr--rsp">rsp ▶</b>
                : a === rbp ? <b className="stack-ptr stack-ptr--rbp">rbp ▶</b> : null}
            </span>
            <span className="stack-addr num">0x{hex(a, 4)}</span>
            <span className="stack-val num">{hex64Grouped(v)}</span>
            {rbp !== 0 && <span className="stack-off">{rel(a)}</span>}
          </li>
        ))}
      </ul>
    </Panel>
  )
}
