import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import Panel from './Panel'
import type { FaultName, ParseError, ProgramInfo } from '../engine/types'
import './CodePanel.css'

const FAULT_MSG: Record<string, string> = {
  MEM_OOB: 'Truy cập ngoài bộ nhớ',
  BAD_RIP: 'rip trỏ ra ngoài chương trình',
  STEP_LIMIT: 'Quá số bước cho phép (vòng lặp vô hạn?)',
}

interface Props { gridArea?: string; program: ProgramInfo; running: boolean; onLoadSource: (src: string) => ParseError[]; rip: number; halted: boolean; fault: FaultName; actions?: ReactNode }

export default function CodePanel({ gridArea, program, running, onLoadSource, rip, halted, fault, actions }: Props) {
  const cur = useRef<HTMLLIElement>(null)
  useEffect(() => { cur.current?.scrollIntoView({ block: 'nearest' }) }, [rip, program])
  const [editing, setEditing] = useState(false)
  const [src, setSrc] = useState('')
  const [errors, setErrors] = useState<ParseError[]>([])
  // Label -> các tên label đứng trước lệnh i.
  const labelsAt = useMemo(() => {
    const m = new Map<number, string[]>()
    for (const [name, idx] of Object.entries(program.labels ?? {})) m.set(idx, [...(m.get(idx) ?? []), name])
    return m
  }, [program.labels])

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
        {program.lines.map((line, i) => {
          const on = i === rip
          return (
            <li key={i} ref={on ? cur : undefined} className="code-line" data-current={on} aria-current={on ? 'step' : undefined}>
              <span className="code-gutter num">{on ? '▶' : ''}{i}</span>
              <code className="code-text">
                {labelsAt.get(i)?.map((l) => <span key={l} className="code-label">{l}:{'\n'}</span>)}
                {line}
              </code>
            </li>
          )
        })}
      </ol>
    </Panel>
  )
}
