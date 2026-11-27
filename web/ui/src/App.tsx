import Header from './components/Header'
import Panel from './components/Panel'
import { StepIcon, PlayIcon, PauseIcon, ResetIcon } from './components/icons'

const Soon = () => <p className="placeholder">Bước 3/4 sẽ điền</p>

export default function App() {
  return (
    <div className="app">
      <Header />
      <main className="app-main">
        <Panel gridArea="controls" title="Điều khiển (Controls)">
          <div className="controls">
            <button className="btn" disabled><StepIcon />Step</button>
            <button className="btn btn--primary" disabled><PlayIcon />Run</button>
            <button className="btn" disabled><PauseIcon />Pause</button>
            <button className="btn" disabled><ResetIcon />Reset</button>
          </div>
        </Panel>
        <Panel gridArea="asm" title="Chương trình (ASM)"><Soon /></Panel>
        <Panel gridArea="regs" title="Thanh ghi (Registers)"><Soon /></Panel>
        <Panel gridArea="flags" title="Cờ (Flags)"><Soon /></Panel>
        <Panel gridArea="memory" title="Bộ nhớ (Memory)"><Soon /></Panel>
        <Panel gridArea="stack" title="Ngăn xếp (Stack)"><Soon /></Panel>
      </main>
    </div>
  )
}
