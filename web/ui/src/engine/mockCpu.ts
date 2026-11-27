// Mock CPU viết bằng TS, mô phỏng ĐÚNG ngữ nghĩa lõi C:
//   src/cpu.c (reg_read/reg_write), src/mem.c, src/alu.c, src/exec.c, src/run.c
//   và lớp bridge web/api.c (steps, last_fault, api_step/api_run).
// Khi có WASM chỉ cần viết một class khác implements CpuEngine và đổi createEngine().

import { parseAsm, type Bits, type Inst, type MemRef, type Operand } from './asm.ts';
import type { DemoProgram } from './demos.ts';
import {
  EMPTY_ACCESS, MEM_SIZE, REG_NAMES, type CpuEngine, type CpuState, type FaultName,
  type LoadSourceResult, type MemAccess, type ProgramInfo, type ProgramSummary,
} from './types.ts';

const M64 = (1n << 64n) - 1n;
const mask = (bits: Bits): bigint => (bits === 64 ? M64 : (1n << BigInt(bits)) - 1n);
const signBit = (bits: Bits): bigint => 1n << BigInt(bits - 1);

class Fault extends Error {
  readonly fault: FaultName;
  constructor(fault: FaultName) { super(fault); this.fault = fault; }
}

interface Loaded { info: ProgramInfo; code: Inst[] }

export const CUSTOM_PROGRAM_ID = -1;

export class MockCpu implements CpuEngine {
  private reg = new Array<bigint>(REG_NAMES.length).fill(0n);
  private rip = 0n;                 // uint64 như C; getState() trả Number giống api_rip (uint32)
  private zf = false; private sf = false; private cf = false; private of = false;
  private halted = false;
  private mem = new Uint8Array(MEM_SIZE);
  private lastFault: FaultName = 'NONE';
  private steps = 0;
  private prog: Loaded | null = null;
  // Access của lệnh vừa thực thi. Mỗi lệnh bắt đầu bằng EMPTY_ACCESS (không cấp phát); chỉ tạo
  // object mới khi có truy cập đầu tiên -> object đã trả qua getState() không bao giờ bị mutate sau đó.
  private access: MemAccess = EMPTY_ACCESS;

  // Snapshot mem chỉ copy lại khi mem thực sự đổi -> Run nhanh không copy 64 KiB mỗi tick
  // và diff có thể bỏ qua so sánh mem bằng ===.
  private memVersion = 0;
  private snapVersion = -1;
  private memSnap = new Uint8Array(MEM_SIZE);

  private readonly demos: DemoProgram[];
  private readonly compiled = new Map<number, Loaded>();

  constructor(demos: DemoProgram[]) {
    this.demos = demos;
  }

  listPrograms(): ProgramSummary[] {
    // stepLimit chỉ thêm khi có, để object giữ gọn (không có key undefined).
    return this.demos.map(({ id, title, description, stepLimit }) =>
      (stepLimit === undefined ? { id, title, description } : { id, title, description, stepLimit }));
  }

  load(id: number): ProgramInfo {
    let l = this.compiled.get(id);
    if (!l) {
      const d = this.demos.find((x) => x.id === id);
      if (!d) throw new Error(`Không có chương trình id=${id}`);
      const r = parseAsm(d.source);
      if (!r.ok) throw new Error(`Demo ${id} lỗi cú pháp: ${r.errors.map((e) => `dòng ${e.line}: ${e.message}`).join('; ')}`);
      l = {
        code: r.program.code,
        info: {
          id, title: d.title, description: d.description, source: d.source,
          lines: r.program.lines, srcLine: r.program.srcLine, labels: r.program.labels,
          ...(d.stepLimit === undefined ? {} : { stepLimit: d.stepLimit }),
        },
      };
      this.compiled.set(id, l);
    }
    this.prog = l;
    this.reset();
    return l.info;
  }

  loadSource(source: string): LoadSourceResult {
    const r = parseAsm(source);
    if (!r.ok) return r;   // chương trình cũ giữ nguyên (giống api_load_demo khi lỗi)
    const info: ProgramInfo = {
      id: CUSTOM_PROGRAM_ID, title: 'Chương trình của bạn', source,
      lines: r.program.lines, srcLine: r.program.srcLine, labels: r.program.labels,
    };
    this.prog = { info, code: r.program.code };
    this.reset();
    return { ok: true, program: info };
  }

  /** = api_reset: cpu_init (mọi thứ = 0, kể cả rsp), last_fault = NONE, steps = 0. */
  reset(): void {
    this.reg.fill(0n);
    this.rip = 0n;
    this.zf = this.sf = this.cf = this.of = false;
    this.halted = false;
    this.mem.fill(0);
    this.memVersion++;
    this.lastFault = 'NONE';
    this.steps = 0;
    this.access = EMPTY_ACCESS;
  }

  /** = api_step. Đã halted (hoặc chưa nạp): no-op, không đổi last_fault. */
  step(): FaultName {
    if (!this.prog || this.halted) return 'NONE';
    this.access = EMPTY_ACCESS;   // chỉ xoá khi thật sự thực thi một lệnh
    const f = this.cpuStep(this.prog.code);
    if (f === 'NONE') this.steps++;
    this.lastFault = f;
    return f;
  }

  /** = api_run. */
  run(maxSteps: number): FaultName {
    if (!this.prog) return 'NONE';
    for (let i = 0; i < maxSteps; i++) {
      if (this.halted) return 'NONE';
      const f = this.step();
      if (f !== 'NONE') return f;
    }
    if (this.halted) return 'NONE';
    this.lastFault = 'STEP_LIMIT';
    return 'STEP_LIMIT';
  }

  getState(): CpuState {
    if (this.snapVersion !== this.memVersion) {
      this.memSnap = this.mem.slice();
      this.snapVersion = this.memVersion;
    }
    return {
      reg: this.reg.slice(),
      rip: Number(this.rip & 0xffffffffn),
      flags: { zf: this.zf, sf: this.sf, cf: this.cf, of: this.of },
      halted: this.halted,
      fault: this.lastFault,
      steps: this.steps,
      mem: this.memSnap,
      access: this.access,
    };
  }

  // ---------------- run.c: cpu_step ----------------
  private cpuStep(code: Inst[]): FaultName {
    if (this.halted) return 'NONE';
    if (this.rip >= BigInt(code.length)) return 'BAD_RIP';
    const inst = code[Number(this.rip)];
    const oldRip = this.rip;
    this.rip = this.rip + 1n;
    try {
      this.exec(inst);
      return 'NONE';
    } catch (e) {
      if (!(e instanceof Fault)) throw e;
      this.rip = oldRip;   // fault -> rip không tiến (cờ/reg đã đổi trước đó KHÔNG hoàn tác, giống C)
      return e.fault;
    }
  }

  // ---------------- cpu.c ----------------
  private regRead(r: number, bits: Bits): bigint {
    return this.reg[r] & mask(bits);
  }
  private regWrite(r: number, bits: Bits, v: bigint): void {
    if (bits === 64) this.reg[r] = v & M64;
    else if (bits === 32) this.reg[r] = v & mask(32);          // zero-extend
    else this.reg[r] = (this.reg[r] & ~mask(bits) & M64) | (v & mask(bits)); // giữ phần trên
  }

  // ---------------- mem.c ----------------
  private inRange(addr: bigint, bytes: number): boolean {
    return addr < BigInt(MEM_SIZE) && addr + BigInt(bytes) <= BigInt(MEM_SIZE);
  }
  private record(kind: 'reads' | 'writes', addr: number, size: number): void {
    if (this.access === EMPTY_ACCESS) this.access = { reads: [], writes: [] };
    this.access[kind].push({ addr, size });
  }
  private memRead(addr: bigint, bytes: number): bigint {
    if (![1, 2, 4, 8].includes(bytes)) throw new Fault('BAD_WIDTH');
    if (!this.inRange(addr, bytes)) throw new Fault('MEM_OOB');
    const a = Number(addr);
    this.record('reads', a, bytes);   // sau kiểm tra -> truy cập OOB không được ghi nhận
    let v = 0n;
    for (let i = 0; i < bytes; i++) v |= BigInt(this.mem[a + i]) << BigInt(i * 8);
    return v;
  }
  private memWrite(addr: bigint, bytes: number, value: bigint): void {
    if (![1, 2, 4, 8].includes(bytes)) throw new Fault('BAD_WIDTH');
    if (!this.inRange(addr, bytes)) throw new Fault('MEM_OOB');
    const a = Number(addr);
    this.record('writes', a, bytes);  // ghi trùng giá trị cũ vẫn được ghi nhận
    let v = value & M64;
    for (let i = 0; i < bytes; i++) { this.mem[a + i] = Number(v & 0xffn); v >>= 8n; }
    this.memVersion++;
  }
  private ea(m: MemRef): bigint {
    let addr = m.disp;   // có dấu; asUintN cuối cùng = quấn 64-bit như C
    if (m.base !== undefined) addr += this.reg[m.base];
    if (m.index !== undefined) addr += this.reg[m.index] * BigInt(m.scale);
    return BigInt.asUintN(64, addr);
  }

  // ---------------- exec.c ----------------
  private read(o: Operand | undefined): bigint {
    if (!o) throw new Fault('BAD_OPERAND');
    switch (o.kind) {
      case 'reg': return this.regRead(o.reg, o.bits);
      case 'imm': return BigInt.asUintN(64, o.imm);
      case 'mem': return this.memRead(this.ea(o.mem), o.bits / 8);
    }
  }
  private write(o: Operand | undefined, v: bigint): void {
    if (!o) throw new Fault('BAD_OPERAND');
    if (o.kind === 'reg') this.regWrite(o.reg, o.bits, v);
    else if (o.kind === 'mem') this.memWrite(this.ea(o.mem), o.bits / 8, v);
    else throw new Fault('BAD_OPERAND');
  }
  private dstBits(o: Operand | undefined): Bits {
    if (!o || o.kind === 'imm') throw new Fault('BAD_OPERAND');
    return o.bits;
  }

  private exec(inst: Inst): void {
    const d = inst.dst, s = inst.src;
    if (d?.kind === 'mem' && s?.kind === 'mem') throw new Fault('BAD_OPERAND');
    switch (inst.op) {
      case 'mov':
      case 'movzx':
        this.write(d, this.read(s));
        return;
      case 'lea':
        if (s?.kind !== 'mem') throw new Fault('BAD_OPERAND');
        this.write(d, this.ea(s.mem));
        return;
      case 'add':
      case 'sub':
      case 'cmp': {
        const a = this.read(d), b = this.read(s), bits = this.dstBits(d);
        if (inst.op === 'add') this.write(d, this.aluAdd(a, b, bits));
        else if (inst.op === 'sub') this.write(d, this.aluSub(a, b, bits));
        else this.aluSub(a, b, bits);
        return;
      }
      case 'imul': {
        if (d?.kind !== 'reg') throw new Fault('BAD_OPERAND');
        const a = this.read(d), b = this.read(s);
        this.write(d, this.aluImul(a, b, d.bits));
        return;
      }
      case 'jmp':
        this.rip = this.read(d);
        return;
      case 'jcc': {
        const a = this.read(d);
        if (this.cond(inst.cond)) this.rip = a;
        return;
      }
      case 'hlt':
        this.halted = true;
        return;
      default:
        throw new Fault('BAD_OPCODE');
    }
  }

  private cond(cc: Inst['cond']): boolean {
    switch (cc) {
      case 'e': return this.zf;
      case 'ne': return !this.zf;
      case 'b': return this.cf;
      case 'ae': return !this.cf;
      case 'be': return this.cf || this.zf;
      case 'a': return !this.cf && !this.zf;
      case 'l': return this.of !== this.sf;
      case 'ge': return this.of === this.sf;
      case 'le': return this.of !== this.sf || this.zf;
      case 'g': return this.of === this.sf && !this.zf;
      default: return false;
    }
  }

  // ---------------- alu.c ----------------
  private setZfSf(r: bigint, bits: Bits): void {
    const v = r & mask(bits);
    this.zf = v === 0n;
    this.sf = (v & signBit(bits)) !== 0n;
  }
  private aluAdd(a: bigint, b: bigint, bits: Bits): bigint {
    const m = mask(bits), s = signBit(bits);
    a &= m; b &= m;
    const r = (a + b) & m;
    this.setZfSf(r, bits);
    this.cf = r < a;
    // OF chỉ có thể bật khi hai toán hạng cùng dấu và dấu kết quả khác
    this.of = (a & s) === (b & s) ? ((r ^ a) & s) !== 0n : false;
    return r;
  }
  private aluSub(a: bigint, b: bigint, bits: Bits): bigint {
    const m = mask(bits), s = signBit(bits);
    a &= m; b &= m;
    const r = (a - b) & m;   // bigint & mask cho số âm = bù hai, đúng như uint64 C
    this.setZfSf(r, bits);
    this.cf = r > a;
    this.of = (a & s) !== (b & s) ? ((r ^ a) & s) !== 0n : false;
    return r;
  }
  private aluImul(a: bigint, b: bigint, bits: Bits): bigint {
    // imul chỉ đổi CF/OF (ZF/SF giữ nguyên) — giống alu_imul
    const m = mask(bits);
    const p = BigInt.asIntN(bits, a & m) * BigInt.asIntN(bits, b & m); // tích chính xác
    const r = p & m;
    const overflow = BigInt.asIntN(bits, p) !== p;   // = ovf64 || sext(r) != p
    this.cf = overflow;
    this.of = overflow;
    return r;
  }
}
