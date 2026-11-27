// Data types shared between the engine (C core via WASM) and the UI.
// Shapes follow `Cpu` in include/cpu.h and the getters in web/api.c.

/** Same order as enum Reg in include/cpu.h (index = enum value). */
export const REG_NAMES = [
  'rax', 'rcx', 'rdx', 'rbx', 'rsp', 'rbp', 'rsi', 'rdi',
  'r8', 'r9', 'r10', 'r11', 'r12', 'r13', 'r14', 'r15',
] as const;
export type RegName = (typeof REG_NAMES)[number];

export const REG_INDEX: Record<RegName, number> = Object.fromEntries(
  REG_NAMES.map((n, i) => [n, i]),
) as Record<RegName, number>;

export interface Flags { zf: boolean; sf: boolean; cf: boolean; of: boolean }

/** Same order as enum Fault in include/cpu.h (and api_fault_name). */
export const FAULT_NAMES = [
  'NONE', 'MEM_OOB', 'BAD_WIDTH', 'BAD_OPERAND', 'BAD_OPCODE', 'BAD_RIP', 'STEP_LIMIT',
] as const;
export type FaultName = (typeof FAULT_NAMES)[number];

export const MEM_SIZE = 65536;

/** Id of a program loaded through loadSource (not one of the demos). */
export const CUSTOM_PROGRAM_ID = -1;

/** One contiguous memory access: [addr, addr+size). size = 1/2/4/8 bytes. */
export interface MemRange { addr: number; size: number }
/** Memory accesses of ONE instruction, in the order they happened (recorded in mem_read/mem_write,
 *  mem.c). `lea` only computes an address (AGU) -> never appears here. */
export interface MemAccess { reads: MemRange[]; writes: MemRange[] }
/** Shared (frozen) empty access: the UI must NOT mutate it. */
export const EMPTY_ACCESS: MemAccess = Object.freeze({
  reads: Object.freeze([]) as unknown as MemRange[],
  writes: Object.freeze([]) as unknown as MemRange[],
}) as MemAccess;

export interface CpuState {
  reg: readonly bigint[];   // length 16, REG_NAMES order, uint64 values
  rip: number;              // instruction index (as api_rip)
  flags: Flags;
  halted: boolean;
  fault: FaultName;         // fault of the most recent step/run
  steps: number;            // instructions executed successfully since reset
  /** 64 KiB snapshot. The UI must NOT mutate it. If memory did not change between two
   *  getState() calls the engine returns the SAME object (=== lets diff skip the byte compare). */
  mem: Uint8Array;
  /** Memory accesses of the LAST EXECUTED instruction. Empty after reset/load and after an
   *  instruction that does not touch memory. A faulting instruction only lists the accesses
   *  that passed validation before the fault. */
  access: MemAccess;
}

export interface ProgramSummary {
  id: number;
  title: string;
  description?: string;
  /** Step budget for Run (animated) / Run to end of this program. Unset -> RUN_STEP_LIMIT. */
  stepLimit?: number;
}

export interface ProgramInfo {
  id: number;
  title: string;
  source: string;
  lines: string[];          // lines[i] = text of instruction i (index = rip), formatted by C fmt_inst
  description?: string;
  /** srcLine[i] = 1-based source line of instruction i. ALWAYS present (demos and loadSource). */
  srcLine: number[];
  /** label -> instruction index, to show "loop:" in the code view. ALWAYS present (may be empty). */
  labels: Record<string, number>;
  /** Same as ProgramSummary.stepLimit. */
  stepLimit?: number;
}

export interface ParseError { line: number; message: string }   // line: 1-based source line

export type LoadSourceResult =
  | { ok: true; program: ProgramInfo }
  | { ok: false; errors: ParseError[] };

export interface CpuEngine {
  listPrograms(): ProgramSummary[];
  /** Loads a demo and resets the cpu. Throws on an unknown id. */
  load(id: number): ProgramInfo;
  /** Parses and loads user source. On error the previous program AND cpu state are untouched. */
  loadSource(source: string): LoadSourceResult;
  reset(): void;
  step(): FaultName;
  run(maxSteps: number): FaultName;
  getState(): CpuState;
}

export interface StateDiff {
  regs: Set<number>;
  rip: boolean;
  flags: Set<keyof Flags>;
  mem: Set<number>;
}
