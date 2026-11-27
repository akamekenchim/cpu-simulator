import Header from './components/Header'
import Panel from './components/Panel'
import CodePanel from './components/CodePanel'
import RegistersPanel from './components/RegistersPanel'
import FlagsPanel from './components/FlagsPanel'
import MemoryPanel from './components/MemoryPanel'
import StackPanel from './components/StackPanel'
import { StepIcon, PlayIcon, PauseIcon, ResetIcon } from './components/icons'
import { useCpu } from './hooks/useCpu'
import { REG_INDEX } from './engine/types'

export default function App() {
  const cpu = useCpu()
  const { state, diff, program, programs } = cpu
  const rsp = Number(state.reg[REG_INDEX.rsp])
  const rbp = Number(state.reg[REG_INDEX.rbp])
  const desc = programs.find((p) => p.id === program.id)?.description ?? program.description
  return (
    <div className="app">
      <Header />
      <main className="app-main">
        <Panel gridArea="controls" title="Điều khiển (Controls)">
          <div className="controls">
            <label className="controls__pick">Chương trình:{' '}
              <select className="field" value={program.id} onChange={(e) => cpu.load(Number(e.target.value))}>
                {programs.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            </label>
            {/* Tạm: Step đã nối step() để xem dữ liệu thật; Run/Pause/Reset nối ở Bước 5 */}
            <button className="btn" onClick={() => cpu.step()} disabled={state.halted || state.fault !== 'NONE'}><StepIcon />Step</button>
            <button className="btn btn--primary" disabled><PlayIcon />Run</button>
            <button className="btn" disabled><PauseIcon />Pause</button>
            <button className="btn" disabled><ResetIcon />Reset</button>
          </div>
          {desc && <p className="controls__desc">{desc}</p>}
        </Panel>
        <CodePanel gridArea="asm" program={program} rip={state.rip} halted={state.halted} fault={state.fault} />
        <RegistersPanel gridArea="regs" state={state} diff={diff} />
        <FlagsPanel gridArea="flags" flags={state.flags} diff={diff} />
        <MemoryPanel gridArea="memory" mem={state.mem} diff={diff} rsp={rsp} rbp={rbp} focusAddr={cpu.lastMemWrite} />
        <StackPanel gridArea="stack" mem={state.mem} rsp={rsp} rbp={rbp} diff={diff} />
      </main>
    </div>
  )
}
