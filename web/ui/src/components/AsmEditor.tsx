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
  const sel = useRef<[number, number] | null>(null)
  const lines = value.split('\n')
  const errLines = new Set(errors.map((e) => e.line))
  const empty = value === ''

  useEffect(() => { curRow.current?.scrollIntoView({ block: 'nearest' }) }, [currentLine])
  // Restore the selection after a programmatic edit (Tab / Shift+Tab / Enter).
  useLayoutEffect(() => {
    if (sel.current && ta.current) {
      ta.current.setSelectionRange(sel.current[0], sel.current[1])
      sel.current = null
    }
  }, [value])

  /** Replace [from,to) via execCommand so the edit lands on the browser's native undo stack
   *  (Ctrl+Z / Ctrl+Y keep working). Falls back to a plain controlled update. */
  const replace = (t: HTMLTextAreaElement, from: number, to: number, text: string, selA: number, selB: number) => {
    t.setSelectionRange(from, to)
    const ok = document.execCommand('insertText', false, text)
    if (!ok) onChange(value.slice(0, from) + text + value.slice(to))
    sel.current = [selA, selB]
    t.setSelectionRange(selA, selB)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (readOnly || e.ctrlKey || e.metaKey || e.altKey) return
    const t = e.currentTarget
    const a = t.selectionStart, b = t.selectionEnd
    const IND = '    '

    if (e.key === 'Enter' && !e.shiftKey) {
      // Keep the current line's indentation (VS Code style).
      const ls = value.lastIndexOf('\n', a - 1) + 1
      const ind = /^[ \t]*/.exec(value.slice(ls, a))![0]
      if (!ind) return
      e.preventDefault()
      const p = a + 1 + ind.length
      replace(t, a, b, '\n' + ind, p, p)
      return
    }
    if (e.key !== 'Tab') return
    e.preventDefault()

    const multi = value.slice(a, b).includes('\n')
    if (!e.shiftKey && !multi) {
      // Plain Tab: insert spaces up to the next 4-column stop.
      const col = a - (value.lastIndexOf('\n', a - 1) + 1)
      const s = ' '.repeat(4 - (col % 4))
      replace(t, a, b, s, a + s.length, a + s.length)
      return
    }
    // Block indent / outdent of every line touched by the selection.
    const start = value.lastIndexOf('\n', a - 1) + 1
    const endAdj = b > a && value[b - 1] === '\n' ? b - 1 : b
    let end = value.indexOf('\n', endAdj)
    if (end < 0) end = value.length
    const block = value.slice(start, end).split('\n')
    let dA = 0, dB = 0
    const out = block.map((ln, i) => {
      let d: number
      let r: string
      if (e.shiftKey) {
        const m = /^( {1,4}|\t)/.exec(ln)
        d = m ? -m[0].length : 0
        r = ln.slice(-d)
      } else {
        d = IND.length
        r = IND + ln
      }
      if (i === 0) dA = d
      dB += d
      return r
    })
    const text = out.join('\n')
    if (text === value.slice(start, end)) return
    const nA = Math.max(start, a + dA)
    const nB = multi ? b + dB : Math.max(start, b + dA)
    replace(t, start, end, text, nA, nB)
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
