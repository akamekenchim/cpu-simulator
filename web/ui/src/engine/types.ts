// Kiểu dữ liệu dùng chung giữa engine (mock JS hoặc WASM) và UI.
// Hình dạng bám sát `Cpu` trong include/cpu.h và các getter trong web/api.c.

/** Đúng thứ tự enum Reg trong include/cpu.h (index = giá trị enum). */
export const REG_NAMES = [
  'rax', 'rcx', 'rdx', 'rbx', 'rsp', 'rbp', 'rsi', 'rdi',
  'r8', 'r9', 'r10', 'r11', 'r12', 'r13', 'r14', 'r15',
] as const;
export type RegName = (typeof REG_NAMES)[number];

export const REG_INDEX: Record<RegName, number> = Object.fromEntries(
  REG_NAMES.map((n, i) => [n, i]),
) as Record<RegName, number>;

export interface Flags { zf: boolean; sf: boolean; cf: boolean; of: boolean }

/** Đúng thứ tự enum Fault trong include/cpu.h. */
export const FAULT_NAMES = [
  'NONE', 'MEM_OOB', 'BAD_WIDTH', 'BAD_OPERAND', 'BAD_OPCODE', 'BAD_RIP', 'STEP_LIMIT',
] as const;
export type FaultName = (typeof FAULT_NAMES)[number];

export const MEM_SIZE = 65536;

/** Một lần truy cập bộ nhớ liên tục: [addr, addr+size). size = 1/2/4/8 byte. */
export interface MemRange { addr: number; size: number }
/** Truy cập bộ nhớ của MỘT lệnh, theo thứ tự xảy ra (ghi nhận tại mem_read/mem_write như mem.c).
 *  `lea` chỉ tính địa chỉ (AGU) -> không có ở đây. */
export interface MemAccess { reads: MemRange[]; writes: MemRange[] }
/** Access rỗng dùng chung (đóng băng): UI KHÔNG được mutate. */
export const EMPTY_ACCESS: MemAccess = Object.freeze({
  reads: Object.freeze([]) as unknown as MemRange[],
  writes: Object.freeze([]) as unknown as MemRange[],
}) as MemAccess;

export interface CpuState {
  reg: readonly bigint[];   // length 16, thứ tự REG_NAMES, giá trị uint64
  rip: number;              // chỉ số lệnh (như api_rip)
  flags: Flags;
  halted: boolean;
  fault: FaultName;         // fault của lần step/run gần nhất
  steps: number;            // số lệnh đã thực thi OK từ reset
  /** 64 KiB, snapshot. UI KHÔNG được mutate. Nếu mem không đổi giữa hai
   *  getState() thì engine trả lại CÙNG object (so sánh === để bỏ qua diff). */
  mem: Uint8Array;
  /** Truy cập bộ nhớ của LỆNH VỪA THỰC THI. Rỗng sau reset/load và sau lệnh không đụng bộ nhớ.
   *  Lệnh fault: chỉ gồm các truy cập đã qua kiểm tra hợp lệ trước khi fault. */
  access: MemAccess;
}

export interface ProgramSummary {
  id: number;
  title: string;
  description?: string;
  /** Giới hạn bước cho Run (hoạt ảnh) / Chạy tới cuối của bài này. Không đặt -> RUN_STEP_LIMIT. */
  stepLimit?: number;
}

export interface ProgramInfo {
  id: number;
  title: string;
  source: string;
  lines: string[];          // lines[i] = text lệnh thứ i (index = rip)
  description?: string;
  /** srcLine[i] = dòng (1-based) trong source của lệnh i. LUÔN có (demo lẫn loadSource):
   *  engine WASM sau này cũng phải parse source demo bằng asm.ts để lấp trường này. */
  srcLine: number[];
  /** label -> chỉ số lệnh, để hiển thị "loop:" trong code view. LUÔN có (có thể rỗng). */
  labels: Record<string, number>;
  /** Như ProgramSummary.stepLimit. */
  stepLimit?: number;
}

export interface ParseError { line: number; message: string }   // line: dòng 1-based trong source

export type LoadSourceResult =
  | { ok: true; program: ProgramInfo }
  | { ok: false; errors: ParseError[] };

export interface CpuEngine {
  listPrograms(): ProgramSummary[];
  load(id: number): ProgramInfo;
  loadSource?(source: string): LoadSourceResult; // optional: WASM bản hiện tại chưa có parser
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
