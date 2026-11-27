// So sánh hai CpuState để UI highlight thanh ghi / cờ / byte vừa đổi.

import type { CpuState, Flags, StateDiff } from './types.ts';

const FLAG_KEYS: (keyof Flags)[] = ['zf', 'sf', 'cf', 'of'];

export function emptyDiff(): StateDiff {
  return { regs: new Set(), rip: false, flags: new Set(), mem: new Set() };
}

export function isEmptyDiff(d: StateDiff): boolean {
  return d.regs.size === 0 && !d.rip && d.flags.size === 0 && d.mem.size === 0;
}

export function computeDiff(prev: CpuState, next: CpuState): StateDiff {
  const d = emptyDiff();
  for (let i = 0; i < next.reg.length; i++) if (prev.reg[i] !== next.reg[i]) d.regs.add(i);
  d.rip = prev.rip !== next.rip;
  for (const k of FLAG_KEYS) if (prev.flags[k] !== next.flags[k]) d.flags.add(k);
  // Engine trả cùng object mem khi không có lệnh ghi -> bỏ qua vòng 64 KiB.
  if (prev.mem !== next.mem) {
    const a = prev.mem, b = next.mem;
    for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) d.mem.add(i);
  }
  return d;
}

/** Gộp nhiều diff (dùng khi một tick Run chạy nhiều lệnh). */
export function mergeDiff(a: StateDiff, b: StateDiff): StateDiff {
  return {
    regs: new Set([...a.regs, ...b.regs]),
    rip: a.rip || b.rip,
    flags: new Set([...a.flags, ...b.flags]),
    mem: new Set([...a.mem, ...b.mem]),
  };
}
