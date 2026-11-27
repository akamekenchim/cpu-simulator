import Header from './components/Header'
import Panel from './components/Panel'
import CodePanel from './components/CodePanel'
import RegistersPanel from './components/RegistersPanel'
import FlagsPanel from './components/FlagsPanel'
import MemoryPanel from './components/MemoryPanel'
import StackPanel from './components/StackPanel'
import ControlBar from './components/ControlBar'
import { useCpu } from './hooks/useCpu'
import { useEditor } from './hooks/useEditor'
import { REG_INDEX } from './engine/types'
import type { CpuEngine } from './engine/types'

export default function App({ engine }: { engine: CpuEngine }) {
  const cpu = useCpu(engine)
  const editor = useEditor(cpu)
  const { state, diff, program } = cpu
  const rsp = Number(state.reg[REG_INDEX.rsp])
  const rbp = Number(state.reg[REG_INDEX.rbp])
  return (
    <div className="app">
      <Header />
      <main className="app-main">
        <Panel gridArea="controls" className="panel--controls">
          <ControlBar cpu={cpu} editor={editor} />
        </Panel>
        <CodePanel gridArea="asm" program={program} running={cpu.running} editor={editor} programs={cpu.programs} rip={state.rip} halted={state.halted} fault={state.fault} />
        <div className="app-col app-col--2">
          <RegistersPanel gridArea="regs" state={state} diff={diff} program={program} />
          <FlagsPanel gridArea="flags" flags={state.flags} diff={diff} />
        </div>
        <div className="app-col app-col--3">
          <MemoryPanel gridArea="memory" mem={state.mem} diff={diff} rsp={rsp} rbp={rbp} access={cpu.access} steps={state.steps} focusAddr={cpu.lastMemAccess} />
          <StackPanel gridArea="stack" mem={state.mem} rsp={rsp} rbp={rbp} diff={diff} access={cpu.access} steps={state.steps} />
        </div>
      </main>
    </div>
  )
}
