import { useEffect, useLayoutEffect, useRef } from 'react'
import type { KeyboardEvent } from 'react'
import type { ParseError } from '../engine/types'
import './AsmEditor.css'

const PLACEHOLDER = [
  '# Viết code ASM (cú pháp Intel, GNU as), mỗi lệnh một dòng.',
  '# Ví dụ:',
  '#   mov eax, 5',
  '#   add eax, 3',
  '#   hlt',
  '# Hoặc chọn "Chép từ bài mẫu…" ở góc trên để bắt đầu.',
]

interface Props {
  value: string
  onChange: (v: string) => void
  readOnly: boolean
  errors: ParseError[]
  /** 1-based source line of the instruction at rip, or null (hidden while the text is dirty). */
  currentLine: number | null
}

/** Display-only split. Unlike splitComment it keeps the raw text (no trim) so every glyph stays
 *  aligned with the transparent textarea on top. */
function renderLine(line: string) {
  const i = line.indexOf('#')
  const code = i < 0 ? line : line.slice(0, i)
  const cmt = i < 0 ? '' : line.slice(i)
  const m = /^(\s*)([\w.$@]+:)(.*)$/.exec(code)
  return (
    <>
      {m ? <>{m[1]}<span className="code-label">{m[2]}</span><span className="code-text">{m[3]}</span></>
        : <span className="code-text">{code}</span>}
      {cmt && <span className="code-cmt">{cmt}</span>}
    </>
  )
}

export default function AsmEditor({ value, onChange, readOnly, errors, currentLine }: Props) {
  const ta = useRef<HTMLTextAreaElement>(null)
  const curRow = useRef<HTMLDivElement>(null)
  const caret = useRef<number | null>(null)
  const lines = value.split('\n')
  const errLines = new Set(errors.map((e) => e.line))
  const empty = value === ''

  useEffect(() => { curRow.current?.scrollIntoView({ block: 'nearest' }) }, [currentLine])
  // Restore the caret after a programmatic edit (Tab).
  useLayoutEffect(() => {
    if (caret.current !== null && ta.current) {
      ta.current.selectionStart = ta.current.selectionEnd = caret.current
      caret.current = null
    }
  }, [value])

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || readOnly) return
    e.preventDefault()
    const t = e.currentTarget
    const a = t.selectionStart
    caret.current = a + 4
    onChange(value.slice(0, a) + '    ' + value.slice(t.selectionEnd))
  }

  return (
    <div className="asm-ed">
      <div className="asm-ed__gutter" aria-hidden="true">
        {lines.map((_, k) => {
          const ln = k + 1
          const on = ln === currentLine
          const bad = errLines.has(ln)
          return (
            <div key={k} ref={on ? curRow : undefined} className="asm-ed__gl code-gutter num"
              data-current={on} data-error={bad}>{bad ? '✖ ' : on ? '▶' : ''}{ln}</div>
          )
        })}
      </div>
      <div className="asm-ed__body">
        <div className="asm-ed__pre" aria-hidden="true">
          {empty
            ? PLACEHOLDER.map((p, k) => <div key={k} className="asm-ed__row asm-ed__ph">{p}</div>)
            : lines.map((l, k) => (
              <div key={k} className="asm-ed__row" data-current={k + 1 === currentLine} data-error={errLines.has(k + 1)}>
                {renderLine(l)}
              </div>
            ))}
        </div>
        <textarea ref={ta} className="asm-ed__ta" value={value} readOnly={readOnly} wrap="off"
          spellCheck={false} autoCapitalize="off" autoCorrect="off" aria-label="Mã assembly"
          onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} />
      </div>
    </div>
  )
}
