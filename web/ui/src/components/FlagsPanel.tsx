import Panel from './Panel'
import type { Flags, StateDiff } from '../engine/types'
import './FlagsPanel.css'

const INFO: { k: keyof Flags; name: string; label: string; tip: string }[] = [
  { k: 'zf', name: 'ZF', label: 'Kết quả = 0', tip: 'Zero Flag: bật khi kết quả phép tính bằng 0' },
  { k: 'sf', name: 'SF', label: 'Kết quả âm', tip: 'Sign Flag: bật khi kết quả là số âm (bit cao nhất = 1)' },
  { k: 'cf', name: 'CF', label: 'Nhớ/mượn (không dấu)', tip: 'Carry Flag: có nhớ/mượn khi tính số không dấu' },
  { k: 'of', name: 'OF', label: 'Tràn (có dấu)', tip: 'Overflow Flag: kết quả tràn khi tính số có dấu' },
]

export default function FlagsPanel({ flags, diff, gridArea }: { flags: Flags; diff: StateDiff; gridArea?: string }) {
  return (
    <Panel gridArea={gridArea} title="Cờ (Flags)">
      <div className="flags-grid">
        {INFO.map(({ k, name, label, tip }) => {
          const on = flags[k]
          return (
            <div key={`${k}:${on}`} className="flag" role="status" aria-pressed={on}
              aria-label={`${name} ${on ? 'bật' : 'tắt'}: ${label}`}
              data-on={on} data-changed={diff.flags.has(k)} title={`${name}: ${label}. ${tip}`}>
              <span className="flag__name">{name}</span>
              <span className="flag__bit num">{on ? '1' : '0'}</span>
              <span className="flag__label">{label}</span>
            </div>
          )
        })}
      </div>
    </Panel>
  )
}
