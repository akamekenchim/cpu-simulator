import { useState } from 'react'
import Panel from './Panel'
import type { CpuState, StateDiff } from '../engine/types'
import { REG_NAMES } from '../engine/types'
import { hex, toSignedDec, toUnsignedDec } from '../utils/format'
import './RegistersPanel.css'

type Mode = 'hex' | 'signed' | 'unsigned'
const ORDER = ['rax', 'rbx', 'rcx', 'rdx', 'rsi', 'rdi', 'rsp', 'rbp', 'r8', 'r9', 'r10', 'r11', 'r12', 'r13', 'r14', 'r15']
const BADGE: Record<string, string> = { rsp: 'đỉnh stack', rbp: 'đáy khung' }

function HexValue({ v }: { v: bigint }) {
  const s = hex(v, 16)
  const nz = s.search(/[^0]/)
  const lead = nz === -1 ? 16 : nz
  const groups = [0, 4, 8, 12].map((i) => {
    const g = s.slice(i, i + 4)
    const z = Math.max(0, Math.min(4, lead - i))
    return (
      <span key={i}>
        {i > 0 && '_'}
        <span className="dim">{g.slice(0, z)}</span>{g.slice(z)}
      </span>
    )
  })
  return <>{groups}</>
}

export default function RegistersPanel({ state, diff, gridArea }: { state: CpuState; diff: StateDiff; gridArea?: string }) {
  const [mode, setMode] = useState<Mode>('hex')
  const modes: [Mode, string][] = [['hex', 'Hex'], ['signed', 'Dec có dấu'], ['unsigned', 'Dec không dấu']]
  const actions = (
    <div className="seg" role="group" aria-label="Kiểu hiển thị giá trị">
      {modes.map(([m, l]) => (
        <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>{l}</button>
      ))}
    </div>
  )
  const show = (v: bigint) => {
    if (mode === 'hex') return <HexValue v={v} />
    return mode === 'signed' ? toSignedDec(v) : toUnsignedDec(v)
  }
  return (
    <Panel gridArea={gridArea} title="Thanh ghi (Registers)" actions={actions}>
      <div className="regs-rip" title="rip = thanh ghi con trỏ lệnh: số thứ tự lệnh sắp chạy"
        key={`rip${state.rip}`} data-changed={diff.rip}>
        <span className="regs-name">rip</span>
        <span className="regs-rip__v num">lệnh #{state.rip}</span>
        <span className="regs-hint">lệnh kế tiếp</span>
      </div>
      <ul className="regs-list">
        {ORDER.map((n) => {
          const idx = REG_NAMES.indexOf(n as (typeof REG_NAMES)[number])
          const v = state.reg[idx]
          const ch = diff.regs.has(idx)
          return (
            <li key={`${n}:${v}`} className="regs-row" data-changed={ch} title={`Thanh ghi ${n} (64-bit)`}>
              <span className="regs-name">{n}</span>
              <span className="regs-badge">{BADGE[n] ?? ''}</span>
              <span className="regs-val num">{show(v)}</span>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}
