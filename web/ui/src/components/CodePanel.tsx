import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import Panel from './Panel'
import type { FaultName, ProgramInfo } from '../engine/types'
import './CodePanel.css'

const FAULT_MSG: Record<string, string> = {
  MEM_OOB: 'Truy cập ngoài bộ nhớ',
  BAD_RIP: 'rip trỏ ra ngoài chương trình',
  STEP_LIMIT: 'Quá số bước cho phép (vòng lặp vô hạn?)',
}

interface Props { gridArea?: string; program: ProgramInfo; rip: number; halted: boolean; fault: FaultName; actions?: ReactNode }

export default function CodePanel({ gridArea, program, rip, halted, fault, actions }: Props) {
  const cur = useRef<HTMLLIElement>(null)
  useEffect(() => { cur.current?.scrollIntoView({ block: 'nearest' }) }, [rip, program])
  return (
    <Panel gridArea={gridArea} title="Chương trình (ASM)" subtitle={program.title} actions={actions} className="code-panel">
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
              <code className="code-text">{line}</code>
            </li>
          )
        })}
      </ol>
    </Panel>
  )
}
