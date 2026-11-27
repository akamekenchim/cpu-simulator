import { useEffect, useRef } from 'react'
import { StepIcon, PlayIcon, PauseIcon, ResetIcon } from './icons'
import type { UseCpu } from '../hooks/useCpu'
import './ControlBar.css'

const MIN_MS = 50
const MAX_MS = 1500

function isTyping(t: EventTarget | null) {
  const el = t as HTMLElement | null
  return !!el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}

export default function ControlBar({ cpu }: { cpu: UseCpu }) {
  const { state, running, program, programs, speedMs } = cpu
  const faulted = state.fault !== 'NONE'
  const done = state.halted || faulted

  // Giữ cpu mới nhất cho handler phím tắt (tránh đăng ký lại listener mỗi render).
  const ref = useRef(cpu)
  useEffect(() => { ref.current = cpu })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      const c = ref.current
      const over = c.state.halted || c.state.fault !== 'NONE'
      const k = e.key
      if (k === 'F10' || k === 's' || k === 'S') {
        e.preventDefault()
        if (!c.running && !over) c.step()
      } else if (k === 'F5' || k === 'r' || k === 'R') {
        e.preventDefault()
        if (c.running) c.pause()
        else if (!over) c.run()
      } else if (k === 'Escape') {
        if (c.running) c.pause()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  let chip: { cls: string; text: string }
  if (faulted) chip = { cls: 'err', text: `Lỗi: ${state.fault}` }
  else if (state.halted) chip = { cls: 'ok', text: 'Đã dừng (HLT)' }
  else if (running) chip = { cls: 'run', text: 'Đang chạy…' }
  else if (state.steps > 0) chip = { cls: 'pause', text: 'Tạm dừng' }
  else chip = { cls: 'idle', text: 'Sẵn sàng' }

  const desc = programs.find((p) => p.id === program.id)?.description ?? program.description
  // Kéo phải = nhanh hơn = ms nhỏ hơn.
  const sliderVal = MAX_MS + MIN_MS - Math.min(MAX_MS, Math.max(MIN_MS, speedMs))

  return (
    <div className="ctl">
      <div className="ctl__row">
        <label className="ctl__pick"><span className="ctl__lbl">Chương trình:</span>
          <select className="field" aria-label="Chương trình" title={desc || undefined} value={program.id} onChange={(e) => { cpu.load(Number(e.target.value)); e.currentTarget.blur() }}>
            {!programs.some((p) => p.id === program.id) && <option value={program.id}>{program.title}</option>}
            {programs.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </label>
        {desc && <span className="ctl__info" tabIndex={0} role="img" aria-label={desc} title={desc}>ⓘ</span>}
        <button className="btn" onClick={cpu.step} disabled={running || done} title="Chạy 1 lệnh (F10 / S)">
          <StepIcon />Step
        </button>
        <button className="btn btn--primary" onClick={cpu.run} disabled={running || done} title="Chạy liên tục (F5 / R)">
          <PlayIcon />Run
        </button>
        <button className="btn" onClick={cpu.pause} disabled={!running} title="Tạm dừng (Esc / F5 / R)">
          <PauseIcon />Pause
        </button>
        <button className="btn" onClick={cpu.runToEnd} disabled={done} title="Chạy ngay tới HLT/lỗi, bỏ hoạt ảnh">
          ⏭ Chạy tới cuối
        </button>
        <button className="btn" onClick={cpu.reset} title="Đặt lại chương trình">
          <ResetIcon />Reset
        </button>
        <label className="ctl__speed">
          <span>Chậm</span>
          <input type="range" min={MIN_MS} max={MAX_MS} step={10} value={sliderVal}
            aria-label="Tốc độ chạy (kéo phải = nhanh hơn)"
            onChange={(e) => cpu.setSpeed(MAX_MS + MIN_MS - Number(e.target.value))}
            onPointerUp={(e) => e.currentTarget.blur()} />
          <span>Nhanh</span>
        </label>
        <span className={`ctl__chip ctl__chip--${chip.cls}`} aria-live="polite">
          <i className="ctl__dot" aria-hidden="true" />{chip.text}
        </span>
        <span className="ctl__steps">Số lệnh đã chạy: <b className="num">{state.steps}</b>
          {running && <small className="ctl__limit"> · Giới hạn: {cpu.stepLimit} lệnh</small>}
        </span>
      </div>
      {desc && <p className="ctl__desc">{desc}</p>}
      <p className="ctl__keys">Phím tắt: F10 / S = Step · F5 / R = Run / Pause · Esc = Pause</p>
    </div>
  )
}
