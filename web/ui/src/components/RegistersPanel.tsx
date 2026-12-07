import { useEffect, useRef, useState } from 'react'
import Panel from './Panel'
import type { CpuState, StateDiff, ProgramInfo } from '../engine/types'
import { REG_NAMES } from '../engine/types'
import { hex, hexW, regName, toSignedDec, toUnsignedDec } from '../utils/format'
import type { RegWidth } from '../utils/format'
import './RegistersPanel.css'

type Mode = 'hex' | 'signed' | 'unsigned'
const COL1 = ['rax', 'rbx', 'rcx', 'rdx', 'rsi', 'rdi', 'rsp', 'rbp']
const COL2 = ['r8', 'r9', 'r10', 'r11', 'r12', 'r13', 'r14', 'r15']
const WIDTHS: RegWidth[] = [64, 32, 16, 8]
const WIDTH_TIP = 'Chọn độ rộng: 64 = rax, 32 = eax, 16 = ax, 8 = al. Chỉ đổi cách xem phần bit thấp, không đổi giá trị thật.'
const BADGE: Record<string, string> = { rsp: 'rsp = đỉnh stack (nơi push/pop)', rbp: 'rbp = đáy khung stack (stack frame)' }

function HexValue({ v, plain }: { v: bigint; plain?: boolean }) {
  const s = hex(v, 16)
  if (plain) return <>{s}</>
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

export default function RegistersPanel({ state, diff, gridArea, program, live = true }: { state: CpuState; diff: StateDiff; gridArea?: string; program?: ProgramInfo; live?: boolean }) {
  const [mode, setMode] = useState<Mode>('hex')
  const [bits, setBits] = useState<RegWidth>(64)
  const modes: [Mode, string, string][] = [
    ['hex', 'Hex', 'Số thập lục phân (hex)'],
    ['signed', 'Có dấu', 'Số thập phân có dấu (bù 2): bit cao nhất = 1 thì là số âm'],
    ['unsigned', 'Không dấu', 'Số thập phân không dấu: luôn ≥ 0'],
  ]
  const wrapRef = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(false)
  const [fit, setFit] = useState<{ fs: number; plain: boolean } | null>(null)
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => {
      const w = el.clientWidth
      const name = el.querySelector('.regs-name') as HTMLElement | null
      const base = name ? parseFloat(getComputedStyle(name).fontSize) : 16
      const cols = el.querySelector('.regs-cols') as HTMLElement | null
      const gap = cols ? parseFloat(getComputedStyle(cols).columnGap) || 16 : 16
      const cw = mode === 'hex' ? 0.64 : 0.6
      const col = (w - gap) / 2
      const avail = col - 8 - 2 - 4 - 10 - base * 0.85 * 2
      let chars = 1
      for (const n of [...COL1, ...COL2]) {
        const v = state.reg[REG_NAMES.indexOf(n as (typeof REG_NAMES)[number])]
        let len: number
        if (mode === 'hex') len = 19
        else {
          len = (mode === 'signed' ? toSignedDec(v, 64) : toUnsignedDec(v, 64)).length
          if (mode === 'signed' && (v >> 32n) === 0n && ((v >> 31n) & 1n) === 1n) len += `eax = ${toSignedDec(v, 32)}`.length * 0.8 + 1
        }
        chars = Math.max(chars, len)
      }
      const isWide = w >= 300
      setWide(isWide)
      if (!isWide || bits !== 64) { setFit(null); return }
      let fs = Math.min(base, avail / (chars * cw))
      let plain = false
      const minFs = parseFloat(getComputedStyle(el).getPropertyValue('--regs-min')) || 12.8
      if (fs < minFs && mode === 'hex') { plain = true; fs = Math.min(base, avail / (16 * cw)) }
      setFit({ fs: Math.max(11, fs), plain })
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [bits, mode, state.reg])
  const toolbar = (
    <div className="regs-tools">
      <div className="seg" role="group" aria-label="Độ rộng thanh ghi" title={WIDTH_TIP}>
        {WIDTHS.map((w) => (
          <button key={w} aria-pressed={bits === w} onClick={() => setBits(w)} title={`${w}-bit. ${WIDTH_TIP}`}>{w}</button>
        ))}
      </div>
      <div className="seg" role="group" aria-label="Kiểu hiển thị giá trị">
        {modes.map(([m, l, t]) => (
          <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)} title={t}>{l}</button>
        ))}
      </div>
    </div>
  )
  const show = (v: bigint) => {
    if (mode === 'hex') return bits === 64 ? <HexValue v={v} plain={fit?.plain} /> : hexW(v, bits)
    return mode === 'signed' ? toSignedDec(v, bits) : toUnsignedDec(v, bits)
  }
  const row = (n: string) => {
    const idx = REG_NAMES.indexOf(n as (typeof REG_NAMES)[number])
    const v = state.reg[idx]
    const ch = diff.regs.has(idx)
    const name = regName(idx, bits)
    const low32neg = mode === 'signed' && bits === 64 && (v >> 32n) === 0n && ((v >> 31n) & 1n) === 1n
    return (
      <li key={`${n}:${v}`} className="regs-row" data-changed={ch} title={`Thanh ghi ${name} (${bits}-bit)`}>
        <span className="regs-name">{name}</span>
        {BADGE[n] && <span className="regs-badge" title={BADGE[n]}>{n === 'rsp' ? '▲' : '■'}</span>}
        {low32neg && (
          <span className="regs-sub" title="Phần 32 bit thấp hiểu là số có dấu">{regName(idx, 32)} = {toSignedDec(v, 32)}</span>
        )}
        <span className="regs-val num">{show(v)}</span>
      </li>
    )
  }
  return (
    <Panel gridArea={gridArea} title="Thanh ghi (Registers)">
      {toolbar}
      <div className="regs-wrap" ref={wrapRef} data-wide={wide} style={fit ? ({ '--regs-fs': `${fit.fs}px` } as React.CSSProperties) : undefined}>
        {live ? (
          <div className="regs-rip" title="rip là chỉ số lệnh (lệnh thứ mấy), còn số dòng là vị trí trong mã nguồn"
            key={`rip${state.rip}`} data-changed={diff.rip}>
            <span className="regs-name">rip</span>
            <span className="regs-rip__v num">lệnh #{state.rip}{program?.srcLine?.[state.rip] != null ? ` · dòng ${program.srcLine[state.rip]}` : ''}</span>
            <span className="regs-hint">lệnh kế tiếp</span>
          </div>
        ) : (
          <div className="regs-rip regs-rip--idle" data-changed={false}
            title="Code đang soạn chưa được nạp vào engine nên chưa có rip tương ứng. Bấm Step hoặc Run để nạp code mới.">
            <span className="regs-name">rip</span>
            <span className="regs-rip__v num">— · chưa nạp code đang soạn</span>
            <span className="regs-hint">bấm Step / Run</span>
          </div>
        )}
        <div className="regs-cols">
          <ul className="regs-list">{COL1.map(row)}</ul>
          <ul className="regs-list">{COL2.map(row)}</ul>
        </div>
      </div>
    </Panel>
  )
}
