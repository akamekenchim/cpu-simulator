// CpuEngine backed by the real C core (src/*.c) compiled to WebAssembly through web/api.c.
// This class only marshals data: every semantic decision (parsing, execution, faults, memory
// access tracking) lives in C. All C state is static per module instance, so one WasmCpu must
// own exactly one module instance (createEngine() calls createSim() each time).

import type { DemoProgram } from './demos.ts';
import {
  CUSTOM_PROGRAM_ID, EMPTY_ACCESS, FAULT_NAMES, REG_NAMES,
  type CpuEngine, type CpuState, type FaultName, type LoadSourceResult, type MemAccess,
  type MemRange, type ParseError, type ProgramInfo, type ProgramSummary,
} from './types.ts';
import type { SimModule } from './wasm/sim.js';

type NumFn = (...args: number[]) => number;
type StrFn = (...args: number[]) => string;

/** Typed views over the `api_*` exports. uint32 returns come back signed: callers use `>>> 0`. */
interface Api {
  loadSource: (src: string) => number;
  errorCount: NumFn; errorLine: NumFn; errorMsg: StrFn;
  instCount: NumFn; instText: StrFn; instSrcLine: NumFn;
  labelCount: NumFn; labelName: StrFn; labelTarget: NumFn;
  reset: () => void; step: NumFn; run: NumFn;
  regCount: NumFn; regLo: NumFn; regHi: NumFn;
  rip: NumFn; flags: NumFn; halted: NumFn; fault: NumFn; steps: NumFn;
  faultName: StrFn;
  memSize: NumFn; memPtr: NumFn; memVersion: NumFn;
  accessCount: NumFn; accessAddr: NumFn; accessSize: NumFn; accessIsWrite: NumFn;
}

function bind(m: SimModule): Api {
  const num = (name: string, nargs: number): NumFn =>
    m.cwrap(name, 'number', Array(nargs).fill('number')) as NumFn;
  const str = (name: string, nargs: number): StrFn =>
    m.cwrap(name, 'string', Array(nargs).fill('number')) as StrFn;
  return {
    loadSource: m.cwrap('api_load_source', 'number', ['string']) as (src: string) => number,
    errorCount: num('api_error_count', 0), errorLine: num('api_error_line', 1), errorMsg: str('api_error_msg', 1),
    instCount: num('api_inst_count', 0), instText: str('api_inst_text', 1), instSrcLine: num('api_inst_src_line', 1),
    labelCount: num('api_label_count', 0), labelName: str('api_label_name', 1), labelTarget: num('api_label_target', 1),
    reset: m.cwrap('api_reset', null, []) as () => void,
    step: num('api_step', 0), run: num('api_run', 1),
    regCount: num('api_reg_count', 0), regLo: num('api_reg_lo', 1), regHi: num('api_reg_hi', 1),
    rip: num('api_rip', 0), flags: num('api_flags', 0), halted: num('api_halted', 0),
    fault: num('api_fault', 0), steps: num('api_steps', 0),
    faultName: str('api_fault_name', 1),
    memSize: num('api_mem_size', 0), memPtr: num('api_mem_ptr', 0), memVersion: num('api_mem_version', 0),
    accessCount: num('api_access_count', 0), accessAddr: num('api_access_addr', 1),
    accessSize: num('api_access_size', 1), accessIsWrite: num('api_access_is_write', 1),
  };
}

/** cwrap('string') copies the argument onto the emscripten stack (64 KiB by default); a source
 *  near that size would overflow it and corrupt the module, so reject it up front. */
const MAX_SOURCE_BYTES = 32 * 1024;
const utf8 = new TextEncoder();

/** Parse result of the C assembler, independent of id/title (shared by load and loadSource). */
interface Parsed { lines: string[]; srcLine: number[]; labels: Record<string, number> }

export class WasmCpu implements CpuEngine {
  private readonly mod: SimModule;
  private readonly api: Api;
  private readonly demos: DemoProgram[];
  // ProgramInfo of demos is immutable, so it is built once; the source is still re-loaded into C
  // on every load() because C only holds one program at a time.
  private readonly infoCache = new Map<number, ProgramInfo>();
  // Memory snapshot is re-copied only when api_mem_version() moves -> fast Run does not copy
  // 64 KiB per tick, and diff can skip the byte compare when `prev.mem === next.mem`.
  // -1 never equals a uint32 version, so the first getState() always snapshots.
  private snapVersion = -1;
  private memSnap: Uint8Array = new Uint8Array(0);

  constructor(mod: SimModule, demos: DemoProgram[]) {
    this.mod = mod;
    this.api = bind(mod);
    this.demos = demos;
    // Fail loudly on an ABI mismatch instead of showing wrong registers/fault names.
    const n = this.api.regCount();
    if (n !== REG_NAMES.length) throw new Error(`WASM api_reg_count()=${n}, expected ${REG_NAMES.length}`);
    FAULT_NAMES.forEach((name, i) => {
      const got = this.api.faultName(i);
      if (got !== name) throw new Error(`WASM api_fault_name(${i})='${got}', expected '${name}'`);
    });
  }

  listPrograms(): ProgramSummary[] {
    // stepLimit only present when set, so objects carry no `undefined` keys.
    return this.demos.map(({ id, title, description, stepLimit }) =>
      (stepLimit === undefined ? { id, title, description } : { id, title, description, stepLimit }));
  }

  load(id: number): ProgramInfo {
    const d = this.demos.find((x) => x.id === id);
    if (!d) throw new Error(`Không có chương trình id=${id}`);
    const r = this.parse(d.source);
    if (!r.ok) {
      throw new Error(`Demo ${id} lỗi cú pháp: ${r.errors.map((e) => `dòng ${e.line}: ${e.message}`).join('; ')}`);
    }
    let info = this.infoCache.get(id);
    if (!info) {
      info = {
        id, title: d.title, description: d.description, source: d.source, ...r.parsed,
        ...(d.stepLimit === undefined ? {} : { stepLimit: d.stepLimit }),
      };
      this.infoCache.set(id, info);
    }
    return info;
  }

  loadSource(source: string): LoadSourceResult {
    const r = this.parse(source);
    if (!r.ok) return r;   // C dropped the old program and reset the cpu
    const program: ProgramInfo = { id: CUSTOM_PROGRAM_ID, title: 'Chương trình của bạn', source, ...r.parsed };
    return { ok: true, program };
  }

  reset(): void {
    this.api.reset();
  }

  step(): FaultName {
    return this.faultOf(this.api.step());
  }

  run(maxSteps: number): FaultName {
    return this.faultOf(this.api.run(maxSteps));
  }

  getState(): CpuState {
    const a = this.api;
    const reg = new Array<bigint>(REG_NAMES.length);
    for (let i = 0; i < reg.length; i++) {
      reg[i] = (BigInt(a.regHi(i) >>> 0) << 32n) | BigInt(a.regLo(i) >>> 0);
    }
    const f = a.flags();
    const version = a.memVersion() >>> 0;
    if (version !== this.snapVersion) {
      const ptr = a.memPtr() >>> 0;
      // Read HEAPU8 fresh: the view is replaced if the wasm memory ever grows.
      this.memSnap = this.mod.HEAPU8.slice(ptr, ptr + (a.memSize() >>> 0));
      this.snapVersion = version;
    }
    return {
      reg,
      rip: a.rip() >>> 0,
      flags: { zf: (f & 1) !== 0, sf: (f & 2) !== 0, cf: (f & 4) !== 0, of: (f & 8) !== 0 },
      halted: a.halted() !== 0,
      fault: this.faultOf(a.fault()),
      steps: a.steps() >>> 0,
      mem: this.memSnap,
      access: this.readAccess(),
    };
  }

  // A fresh object per call (or the shared frozen EMPTY_ACCESS), so objects already handed out
  // are never mutated by later instructions.
  private readAccess(): MemAccess {
    const a = this.api;
    const n = a.accessCount();
    if (n <= 0) return EMPTY_ACCESS;
    const reads: MemRange[] = [];
    const writes: MemRange[] = [];
    for (let i = 0; i < n; i++) {
      const r: MemRange = { addr: a.accessAddr(i) >>> 0, size: a.accessSize(i) };
      (a.accessIsWrite(i) ? writes : reads).push(r);
    }
    return { reads, writes };
  }

  private faultOf(n: number): FaultName {
    const name = FAULT_NAMES[n];
    if (name === undefined) throw new Error(`WASM trả về fault không rõ: ${n}`);
    return name;
  }

  /** Loads `source` into C. On success C has replaced the program and reset the cpu. */
  private parse(source: string): { ok: true; parsed: Parsed } | { ok: false; errors: ParseError[] } {
    if (utf8.encode(source).length > MAX_SOURCE_BYTES) {
      return { ok: false, errors: [{ line: 1, message: `Chương trình quá dài (tối đa ${MAX_SOURCE_BYTES / 1024} KB)` }] };
    }
    const a = this.api;
    if (a.loadSource(source) > 0) {
      const errors: ParseError[] = [];
      const n = a.errorCount();
      for (let i = 0; i < n; i++) errors.push({ line: a.errorLine(i), message: a.errorMsg(i) });
      return { ok: false, errors };
    }
    const n = a.instCount();
    const lines: string[] = [];
    const srcLine: number[] = [];
    for (let i = 0; i < n; i++) { lines.push(a.instText(i)); srcLine.push(a.instSrcLine(i)); }
    const labels: Record<string, number> = {};
    const nl = a.labelCount();
    for (let i = 0; i < nl; i++) labels[a.labelName(i)] = a.labelTarget(i);
    return { ok: true, parsed: { lines, srcLine, labels } };
  }
}
