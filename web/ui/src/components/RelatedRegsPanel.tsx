import Panel from './Panel'
import type { CpuState, Flags, ProgramInfo, StateDiff } from '../engine/types'
import { REG_INDEX } from '../engine/types'
import { hexW, regName, toSignedDec } from '../utils/format'
import type { RegWidth } from '../utils/format'
import './RelatedRegsPanel.css'

// Dải "Thanh ghi liên quan" — chỉ hiện ở chế độ Mở rộng Bộ nhớ / Stack (thay cho bảng Thanh ghi + Cờ).
// Cho thấy: lệnh SẮP chạy (tại rip) dùng thanh ghi nào, vai trò (đích / nguồn / tính địa chỉ),
// giá trị hiện tại; thanh ghi nào VỪA bị lệnh trước ghi; rsp/rbp; và 4 cờ.
// Chỉ đọc text lệnh (program.lines[rip], do C định dạng) để tìm tên thanh ghi — không tự mô phỏng gì.

type Role = 'dst' | 'src' | 'addr'
interface Use { idx: number; bits: RegWidth; name: string; role: Role }

const WIDTHS: RegWidth[] = [64, 32, 16, 8]
/** tên con (eax, r8d, al...) -> chỉ số thanh ghi + độ rộng */
const ALIAS = new Map<string, { idx: number; bits: RegWidth }>()
for (let i = 0; i < 16; i++) for (const w of WIDTHS) ALIAS.set(regName(i, w), { idx: i, bits: w })

/** Lệnh không ghi toán hạng đầu: cmp chỉ so sánh, nhảy chỉ đọc. */
const noDest = (mn: string) => mn === 'cmp' || mn === 'test' || mn.startsWith('j') || mn === 'hlt'

const ROLE: Record<Role, { label: string; tip: string }> = {
  dst: { label: 'đích', tip: 'Lệnh sẽ GHI kết quả vào thanh ghi này' },
  src: { label: 'nguồn', tip: 'Lệnh sẽ ĐỌC giá trị thanh ghi này' },
  addr: { label: 'địa chỉ', tip: 'Dùng để tính địa chỉ ô nhớ trong [ ... ]' },
}

/** "mov qword [rbp-8], rax" -> [{rbp, addr}, {rax, src}] (giữ thứ tự xuất hiện, bỏ trùng). */
function analyze(text: string): Use[] {
  const t = text.trim().toLowerCase()
  const sp = t.search(/\s/)
  const mn = sp < 0 ? t : t.slice(0, sp)
  const rest = sp < 0 ? '' : t.slice(sp + 1)
  // Tách toán hạng theo dấu phẩy ngoài [ ].
  const ops: string[] = []
  let depth = 0, cur = ''
  for (const ch of rest) {
    if (ch === '[') depth++
    else if (ch === ']') depth--
    if (ch === ',' && depth === 0) { ops.push(cur); cur = '' } else cur += ch
  }
  if (cur.trim()) ops.push(cur)
  const out: Use[] = []
  ops.forEach((op, k) => {
    const inMem = op.includes('[')
    // Trong [ ] chỉ lấy phần trong ngoặc; ngoài ngoặc lấy cả toán hạng.
    const scope = inMem ? op.slice(op.indexOf('[') + 1, op.lastIndexOf(']') >= 0 ? op.lastIndexOf(']') : undefined) : op
    for (const tok of scope.match(/[a-z][a-z0-9]*/g) ?? []) {
      const a = ALIAS.get(tok)
      if (!a) continue
      const role: Role = inMem ? 'addr' : k === 0 && !noDest(mn) ? 'dst' : 'src'
      if (!out.some((u) => u.name === tok && u.role === role)) out.push({ ...a, name: tok, role })
    }
  })
  return out
}

function HexV({ v, bits }: { v: bigint; bits: RegWidth }) {
  const s = hexW(v, bits)
  const nz = s.search(/[1-9A-F]/)
  const cut = nz < 0 ? s.length - 1 : nz
  return <><span className="dim">0x{s.slice(0, cut)}</span>{s.slice(cut)}</>
}

function RegCard({ name, v, bits, role, changed, tag, tip }: { name: string; v: bigint; bits: RegWidth; role?: Role; changed?: boolean; tag?: string; tip?: string }) {
  return (
    <div className={`rr-card${role ? ` rr-card--${role}` : ''}`} data-changed={changed}
      title={tip ?? (role ? `${name}: ${ROLE[role].tip}` : name)}>
      <div className="rr-card__top">
        <b className="rr-card__name">{name}</b>
        {role && <span className="rr-tag">{ROLE[role].label}</span>}
        {changed && <span className="rr-tag rr-tag--w">vừa ghi</span>}
        {tag && <span className="rr-tag rr-tag--plain">{tag}</span>}
      </div>
      <div className="rr-card__v num"><HexV v={v} bits={bits} /></div>
      <div className="rr-card__d num">= {toSignedDec(v, bits)}</div>
    </div>
  )
}

const FLAGS: { k: keyof Flags; name: string; tip: string }[] = [
  { k: 'zf', name: 'ZF', tip: 'Zero Flag: kết quả = 0' },
  { k: 'sf', name: 'SF', tip: 'Sign Flag: kết quả âm' },
  { k: 'cf', name: 'CF', tip: 'Carry Flag: nhớ/mượn (không dấu)' },
  { k: 'of', name: 'OF', tip: 'Overflow Flag: tràn (có dấu)' },
]

interface Props { gridArea?: string; state: CpuState; diff: StateDiff; program: ProgramInfo; live: boolean }

export default function RelatedRegsPanel({ gridArea, state, diff, program, live }: Props) {
  const ins = live && !state.halted ? program.lines[state.rip] : undefined
  const uses = ins ? analyze(ins) : []
  const usedIdx = new Set(uses.map((u) => u.idx))
  // Thanh ghi vừa đổi ở lệnh trước nhưng lệnh sắp chạy không dùng.
  const justChanged = [...diff.regs].filter((i) => !usedIdx.has(i)).sort((a, b) => a - b)
  const rsp = REG_INDEX.rsp, rbp = REG_INDEX.rbp
  const ptrs = [rsp, rbp].filter((i) => !usedIdx.has(i) && !diff.regs.has(i))
  const line = program.srcLine?.[state.rip]

  return (
    <Panel gridArea={gridArea} title="Thanh ghi liên quan" className="rr-panel"
      subtitle="xanh = sẽ đọc · vàng = sẽ ghi / vừa ghi"
      actions={<span className="rr-hint">M: thu nhỏ</span>}>
      <div className="rr">
        <div className="rr-ins">
          <span className="rr-ins__lbl">Lệnh sắp chạy{ins ? ` · lệnh #${state.rip}${line != null ? ` · dòng ${line}` : ''}` : ''}</span>
          <code className="rr-ins__code">{ins ?? (live ? (state.halted ? 'Đã dừng (HLT)' : '—') : 'Chưa nạp code đang soạn')}</code>
        </div>
        <div className="rr-cards">
          {uses.map((u) => (
            <RegCard key={`${u.name}-${u.role}:${state.reg[u.idx]}`} name={u.name} v={state.reg[u.idx]} bits={u.bits} role={u.role} changed={diff.regs.has(u.idx)} />
          ))}
          {ins && uses.length === 0 && <p className="rr-none">Lệnh này không dùng thanh ghi nào.</p>}
          {justChanged.length > 0 && <span className="rr-sep" aria-hidden="true" />}
          {justChanged.map((i) => (
            <RegCard key={`ch-${i}:${state.reg[i]}:${state.steps}`} name={regName(i, 64)} v={state.reg[i]} bits={64} changed tip={`${regName(i, 64)} vừa bị lệnh trước ghi`} />
          ))}
          <span className="rr-sep" aria-hidden="true" />
          {ptrs.map((i) => (
            <RegCard key={`p-${i}`} name={regName(i, 64)} v={state.reg[i]} bits={64} tag={i === rsp ? 'đỉnh stack' : 'khung stack'}
              tip={i === rsp ? 'rsp = đỉnh stack' : 'rbp = đáy khung stack (stack frame)'} />
          ))}
          <div className="rr-flags" role="group" aria-label="Cờ">
            {FLAGS.map(({ k, name, tip }) => (
              <span key={`${k}:${state.flags[k]}`} className="rr-flag" data-on={state.flags[k]} data-changed={diff.flags.has(k)}
                title={`${tip} — đang ${state.flags[k] ? 'bật (1)' : 'tắt (0)'}`}>
                {name} <b className="num">{state.flags[k] ? 1 : 0}</b>
              </span>
            ))}
          </div>
        </div>
      </div>
    </Panel>
  )
}
