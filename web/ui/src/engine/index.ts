// Điểm DUY NHẤT chọn engine. Khi có WASM: viết WasmCpu implements CpuEngine
// (map 1-1 sang api_load_demo/api_step/api_run/api_reg_lo/hi/api_flags/...) và đổi ở đây.

import { DEMOS } from './demos.ts';
import { MockCpu } from './mockCpu.ts';
import type { CpuEngine } from './types.ts';

export function createEngine(): CpuEngine {
  return new MockCpu(DEMOS);
}

export * from './types.ts';
export { computeDiff, emptyDiff, isEmptyDiff } from './diff.ts';
export { splitComment } from './asm.ts';
