// The ONLY place that picks the engine implementation: the C core compiled to WASM.

import { DEMOS } from './demos.ts';
import { WasmCpu } from './wasmCpu.ts';
import createSim from './wasm/sim.js';
import type { CpuEngine } from './types.ts';

/** Each call instantiates a fresh WASM module (C state is static per instance), so engines
 *  never share registers or memory. Rejects if the wasm file cannot be fetched/compiled. */
export async function createEngine(): Promise<CpuEngine> {
  const mod = await createSim();
  return new WasmCpu(mod, DEMOS);
}

export * from './types.ts';
export { computeDiff, emptyDiff, isEmptyDiff } from './diff.ts';
