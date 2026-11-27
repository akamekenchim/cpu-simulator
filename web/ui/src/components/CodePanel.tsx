import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import Panel from './Panel'
import { splitComment } from '../utils/asmText'
import type { FaultName, ParseError, ProgramInfo } from '../engine/types'
import './CodePanel.css'

const FAULT_MSG: Record<string, string> = {
  MEM_OOB: 'Truy cập ngoài bộ nhớ',
  BAD_RIP: 'rip trỏ ra ngoài chương trình',
  STEP_LIMIT: 'Quá số bước cho phép (vòng lặp vô hạn?)',
}

type Row =
  | { kind: 'blank'; ln: number }
  | { kind: 'note'; ln: number; comment: string }
  | { kind: 'label'; ln: number; text: string }
  | { kind: 'ins'; ln: number; idx: number; text: string; comment: string }

function buildRows(program: ProgramInfo): Row[] {
  const sl = program.srcLine
  if (!sl || !program.source) return program.lines.map((text, idx) => ({ kind: 'ins', ln: idx + 1, idx, text, comment: '' }))
  const byLine = new Map<number, number>()
  sl.forEach((ln, i) => byLine.set(ln, i))
  const rows = program.source.split('\n').map((raw, n): Row => {
    const ln = n + 1
    const { code: rawCode, comment: cm } = splitComment(raw.replace(/\r$/, ''))
    const code = rawCode.trim()
    const comment = cm ?? ''
    const idx = byLine.get(ln)
    if (idx !== undefined) return { kind: 'ins', ln, idx, text: code || program.lines[idx], comment }
    if (/^[\w.$@]+:$/.test(code)) return { kind: 'label', ln, text: code }
    if (code) return { kind: 'ins', ln, idx: -1, text: code, comment }
    if (cm !== null) return { kind: 'note', ln, comment }
    return { kind: 'blank', ln }
  })
  while (rows.length && rows[rows.length - 1].kind === 'blank') rows.pop()
  return rows
}

interface Props { gridArea?: string; program: ProgramInfo; running: boolean; onLoadSource: (src: string) => ParseError[]; rip: number; halted: boolean; fault: FaultName; actions?: ReactNode }

export default function CodePanel({ gridArea, program, running, onLoadSource, rip, halted, fault, actions }: Props) {
  const cur = useRef<HTMLLIElement>(null)
  useEffect(() => { cur.current?.scrollIntoView({ block: 'nearest' }) }, [rip, program])
  const [editing, setEditing] = useState(false)
  const [src, setSrc] = useState('')
  const [errors, setErrors] = useState<ParseError[]>([])
  const rows = useMemo<Row[]>(() => buildRows(program), [program])

  const curRow = rows.find((r) => r.kind === 'ins' && r.idx === rip) as Extract<Row, { kind: 'ins' }> | undefined

  const startEdit = () => { setSrc(program.source); setErrors([]); setEditing(true) }
  const submit = () => {
    const errs = onLoadSource(src)
    setErrors(errs)
    if (errs.length === 0) setEditing(false)
  }
  const editBtn = editing ? null : (
    <button className="btn btn--sm" onClick={startEdit} disabled={running} title={running ? 'Hãy Pause trước khi sửa' : 'Sửa code'}>✎ Sửa code</button>
  )

  if (editing) {
    return (
      <Panel gridArea={gridArea} title="Soạn chương trình" subtitle="Assembly" className="code-panel">
        <textarea className="field code-edit" value={src} onChange={(e) => setSrc(e.target.value)}
          spellCheck={false} aria-label="Mã assembly" />
        {errors.length > 0 && (
          <ul className="code-errors" role="alert">
            {errors.map((er, i) => <li key={i}>Dòng {er.line}: {er.message}</li>)}
          </ul>
        )}
        <div className="code-edit__bar">
          <button className="btn btn--primary btn--sm" onClick={submit}>Nạp chương trình</button>
          <button className="btn btn--sm" onClick={() => setEditing(false)}>Huỷ</button>
        </div>
      </Panel>
    )
  }
  return (
    <Panel gridArea={gridArea} title="Chương trình (ASM)" subtitle={program.title} actions={<>{editBtn}{actions}</>} className="code-panel">
      {fault !== 'NONE' && (
        <div className="code-banner code-banner--fault" role="alert">
          <strong>{fault}</strong> — {FAULT_MSG[fault] ?? fault}
        </div>
      )}
      {halted && fault === 'NONE' && (
        <div className="code-banner code-banner--halt" role="status">HLT — đã dừng</div>
      )}
      <ol className="code-list">
        {rows.map((r, k) => {
          if (r.kind === 'blank') return (
            <li key={k} className="code-line code-line--blank" aria-hidden="true"><span className="code-gutter num">{r.ln}</span></li>
          )
          if (r.kind === 'note') return (
            <li key={k} className="code-line code-line--note"><span className="code-gutter num">{r.ln}</span><span className="code-cmt" title={r.comment}># {r.comment}</span></li>
          )
          if (r.kind === 'label') return (
            <li key={k} className="code-line code-line--label"><span className="code-gutter num">{r.ln}</span><code className="code-label">{r.text}</code></li>
          )
          const on = r.idx === rip
          return (
            <li key={k} ref={on ? cur : undefined} className="code-line" data-current={on} aria-current={on ? 'step' : undefined}>
              <span className="code-gutter num">{on ? '▶' : ''}{r.ln}</span>
              <code className="code-text">{r.text}</code>
              {r.comment && <span className="code-cmt" title={r.comment}># {r.comment}</span>}
            </li>
          )
        })}
      </ol>
      <div className="code-now" aria-live="polite">
        <div className="code-now__t">Dòng đang chạy{!halted && curRow ? ` · Dòng ${curRow.ln} · lệnh #${curRow.idx}` : ''}</div>
        {halted || !curRow ? (
          <div className="code-now__cmt">Đã dừng</div>
        ) : (
          <>
            <code className="code-now__ins">{curRow.text}</code>
            <div className={curRow.comment ? 'code-now__cmt' : 'code-now__cmt code-now__cmt--none'}>
              {curRow.comment || '(không có chú thích)'}
            </div>
          </>
        )}
      </div>
    </Panel>
  )
}
