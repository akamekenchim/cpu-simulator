import { useEffect } from 'react'
import type { CSSProperties } from 'react'
import Header from './components/Header'
import Panel from './components/Panel'
import CodePanel from './components/CodePanel'
import RegistersPanel from './components/RegistersPanel'
import FlagsPanel from './components/FlagsPanel'
import MemoryPanel from './components/MemoryPanel'
import StackPanel from './components/StackPanel'
import ControlBar from './components/ControlBar'
import RelatedRegsPanel from './components/RelatedRegsPanel'
import { LayoutButtons, ZoomControl } from './components/LayoutControls'
import { useCpu } from './hooks/useCpu'
import { useEditor } from './hooks/useEditor'
import { useLayout } from './hooks/useLayout'
import type { Axis } from './hooks/useLayout'
import { REG_INDEX } from './engine/types'
import type { CpuEngine } from './engine/types'

/** Vị trí tay nắm kéo giãn trên lưới (số line của grid, khớp grid-template-areas trong layout.css / workspace.css). */
const HANDLES: Record<'normal' | 'big', { axis: Axis; b: number; col: string; row: string }[]> = {
  normal: [
    { axis: 'col', b: 0, col: '1', row: '2 / -1' }, // Chương trình | cột giữa
    { axis: 'col', b: 1, col: '2', row: '2 / -1' }, // cột giữa | Bộ nhớ
    { axis: 'row', b: 0, col: '2', row: '2' },      // Thanh ghi | Stack (dưới Thanh ghi)
    { axis: 'row', b: 0, col: '2', row: '3' },      // cùng ranh giới, dưới Cờ
  ],
  big: [
    { axis: 'col', b: 0, col: '1', row: '2 / -1' }, // Chương trình | Bộ nhớ
    { axis: 'col', b: 1, col: '2', row: '3' },      // Bộ nhớ | Stack
  ],
}

function isTyping(t: EventTarget | null) {
  const el = t as HTMLElement | null
  return !!el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)
}

export default function App({ engine }: { engine: CpuEngine }) {
  const cpu = useCpu(engine)
  const editor = useEditor(cpu)
  const layout = useLayout()
  const { state, diff, program } = cpu
  const rsp = Number(state.reg[REG_INDEX.rsp])
  const rbp = Number(state.reg[REG_INDEX.rbp])
  const { big, toggleBig } = layout
  const live = !editor.custom || editor.clean

  // Phím M: bật/tắt chế độ Mở rộng Bộ nhớ / Stack (không bắt khi đang gõ).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target)) {
        e.preventDefault()
        toggleBig()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleBig])

  const style = { ...layout.gridStyle, '--code-zoom': layout.zoom } as CSSProperties
  return (
    <div className="app">
      <Header><LayoutButtons layout={layout} /></Header>
      <main className="app-main" ref={layout.gridRef} data-big={big} style={style}>
        <Panel gridArea="controls" className="panel--controls">
          <ControlBar cpu={cpu} editor={editor} />
        </Panel>
        <CodePanel gridArea="asm" program={program} running={cpu.running} editor={editor} programs={cpu.programs} rip={state.rip} halted={state.halted} fault={state.fault}
          actions={<ZoomControl layout={layout} />} />
        {big ? (
          <RelatedRegsPanel gridArea="strip" state={state} diff={diff} program={program} live={live} />
        ) : (
          <div className="app-col app-col--2">
            <RegistersPanel gridArea="regs" state={state} diff={diff} program={program} live={live} />
            <FlagsPanel gridArea="flags" flags={state.flags} diff={diff} />
          </div>
        )}
        <div className="app-col app-col--3">
          <MemoryPanel gridArea="memory" win={big ? 512 : 256} mem={state.mem} diff={diff} rsp={rsp} rbp={rbp} access={cpu.access} steps={state.steps} focusAddr={cpu.lastMemAccess} />
          <StackPanel gridArea="stack" mem={state.mem} rsp={rsp} rbp={rbp} diff={diff} access={cpu.access} steps={state.steps} />
        </div>
        {layout.wide && HANDLES[big ? 'big' : 'normal'].map((h, i) => (
          <div key={`${big}-${i}`} className={`rz rz--${h.axis}`} style={{ gridColumn: h.col, gridRow: h.row }}
            role="separator" aria-orientation={h.axis === 'col' ? 'vertical' : 'horizontal'}
            title="Kéo để giãn · nháy đúp để về mặc định" {...layout.handle(h.axis, h.b)} />
        ))}
      </main>
    </div>
  )
}
