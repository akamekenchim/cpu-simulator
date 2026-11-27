// Tests for the WASM engine (C core via web/api.c) + display helpers. Run: `npm test` in web/ui
// (node --test, type stripping; no extra dependency). Needs src/engine/wasm/sim.js + sim.wasm.
// This file is NOT part of tsconfig.app.json (include: ["src"]), so `tsc -b` in `npm run build`
// does not type-check it.
//
// These expectations were written against the former TS mock, which mirrored src/alu.c,
// src/exec.c and src/mem.c; they now prove the C core behaves exactly the same.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { createEngine, computeDiff, EMPTY_ACCESS } from '../src/engine/index.ts';
import type { CpuEngine, CpuState, MemAccess, Flags, ParseError, ProgramInfo } from '../src/engine/index.ts';
import { DEMOS } from '../src/engine/demos.ts';
import { splitComment } from '../src/utils/asmText.ts';
import {
  regName, hexW, toSignedDec, toUnsignedDec, truncate, hex64Grouped, hex, byteHex,
} from '../src/utils/format.ts';

// Register indices, enum Reg order in include/cpu.h
const RAX = 0, RCX = 1, RDX = 2, RBX = 3, RSP = 4, RBP = 5, RSI = 6, R8 = 8;
const M64 = (1n << 64n) - 1n;

/** Error message of the C parser for ';' (was SEMICOLON_MSG in the TS parser). */
const SEMICOLON_MSG =
  "Dùng # để viết chú thích (GNU as). Trong GAS, ';' dùng để ngăn cách lệnh, công cụ này chưa hỗ trợ";

// ---------------- helpers ----------------

/** A fresh engine = a fresh WASM module instance, so tests never share C state. */
async function newCpu(): Promise<CpuEngine> {
  return createEngine();
}

/** Loads source, runs n instructions with step(), returns cpu + state. Parse error -> throw. */
async function runSrc(src: string, n: number): Promise<{ cpu: CpuEngine; st: CpuState }> {
  const cpu = await newCpu();
  const r = cpu.loadSource(src);
  if (!r.ok) throw new Error('parse: ' + JSON.stringify(r.errors));
  for (let i = 0; i < n; i++) cpu.step();
  return { cpu, st: cpu.getState() };
}

/** Loads source then runs until hlt/fault. */
async function runAll(src: string, limit = 10_000): Promise<{ cpu: CpuEngine; st: CpuState; fault: string }> {
  const cpu = await newCpu();
  const r = cpu.loadSource(src);
  if (!r.ok) throw new Error('parse: ' + JSON.stringify(r.errors));
  const fault = cpu.run(limit);
  return { cpu, st: cpu.getState(), fault };
}

async function runDemo(id: number, limit?: number): Promise<{ cpu: CpuEngine; st: CpuState; fault: string }> {
  const cpu = await newCpu();
  cpu.load(id);
  const fault = cpu.run(limit ?? DEMOS.find((d) => d.id === id)?.stepLimit ?? 10_000);
  return { cpu, st: cpu.getState(), fault };
}

function flags(zf: boolean, sf: boolean, cf: boolean, of: boolean): Flags {
  return { zf, sf, cf, of };
}

function acc(reads: [number, number][], writes: [number, number][]): MemAccess {
  return {
    reads: reads.map(([addr, size]) => ({ addr, size })),
    writes: writes.map(([addr, size]) => ({ addr, size })),
  };
}

/** Reads `n` little-endian bytes from a mem snapshot. */
function memLE(mem: Uint8Array, addr: number, n: number): bigint {
  let v = 0n;
  for (let i = n - 1; i >= 0; i--) v = (v << 8n) | BigInt(mem[addr + i]);
  return v;
}

/** Parses via loadSource on a fresh engine and expects errors. */
async function parseErrors(src: string): Promise<ParseError[]> {
  const r = (await newCpu()).loadSource(src);
  assert.equal(r.ok, false, 'mong đợi lỗi parse');
  return r.ok ? [] : r.errors;
}

/** Parses via loadSource on a fresh engine and expects success. */
async function parseOk(src: string): Promise<ProgramInfo> {
  const r = (await newCpu()).loadSource(src);
  if (!r.ok) assert.fail('parse lỗi: ' + JSON.stringify(r.errors));
  return r.program;
}

// =====================================================================
// Demos 0..5: the sample programs (opened by default in the UI) must give the right final
// result and the right flags at the steps students are asked to observe.
// =====================================================================
describe('demo', () => {
  test('mọi demo: load -> access rỗng, rip=0, steps=0, fault NONE', async () => {
    for (const d of DEMOS) {
      const cpu = await newCpu();
      cpu.load(d.id);
      const st = cpu.getState();
      assert.deepEqual(st.access, acc([], []), `demo ${d.id}`);
      assert.equal(st.rip, 0);
      assert.equal(st.steps, 0);
      assert.equal(st.fault, 'NONE');
    }
  });

  test('demo 0: tổng 1..10 -> rax=55, halted, 43 lệnh', async () => {
    const { st, fault } = await runDemo(0);
    assert.equal(fault, 'NONE');
    assert.equal(st.halted, true);
    assert.equal(st.reg[RAX], 55n);
    assert.equal(st.reg[RCX], 11n);
    assert.equal(st.steps, 2 + 10 * 4 + 1);
    // final cmp 11, 10: not equal, not negative, no borrow
    assert.deepEqual(st.flags, flags(false, false, false, false));
  });

  test('demo 0: cmp ecx,10 khi ecx=10 -> ZF=1 nên jle vẫn lặp', async () => {
    const cpu = await newCpu();
    cpu.load(0);
    // run up to the cmp of iteration 9 (ecx already = 10): 2 + 8*4 + 3
    for (let i = 0; i < 2 + 8 * 4 + 3; i++) cpu.step();
    const st = cpu.getState();
    assert.equal(st.reg[RCX], 10n);
    assert.equal(st.flags.zf, true);
    cpu.step(); // jle
    assert.equal(cpu.getState().rip, 2, 'jle nhảy về loop (lệnh 2)');
  });

  test('demo 1: little-endian -> eax=0x44, ecx=0x11, bytes 44 33 22 11', async () => {
    const { st } = await runDemo(1);
    assert.equal(st.halted, true);
    assert.equal(st.reg[RAX], 0x44n);
    assert.equal(st.reg[RCX], 0x11n);
    assert.deepEqual([...st.mem.subarray(0x1000, 0x1004)], [0x44, 0x33, 0x22, 0x11]);
  });

  test('demo 2: add eax,1 (0xFFFFFFFF) -> ZF=1 CF=1 OF=0 SF=0', async () => {
    const cpu = await newCpu();
    cpu.load(2);
    cpu.step(); cpu.step();
    const st = cpu.getState();
    assert.equal(st.reg[RAX], 0n);
    assert.deepEqual(st.flags, flags(true, false, true, false));
  });

  test('demo 2: mov ecx không đổi cờ; add ecx,1 (0x7FFFFFFF) -> OF=1 SF=1 CF=0 ZF=0', async () => {
    const cpu = await newCpu();
    cpu.load(2);
    cpu.step(); cpu.step(); cpu.step();
    assert.deepEqual(cpu.getState().flags, flags(true, false, true, false), 'mov giữ cờ');
    cpu.step();
    const st = cpu.getState();
    assert.equal(st.reg[RCX], 0x80000000n);
    assert.deepEqual(st.flags, flags(false, true, false, true));
  });

  test('demo 3: MEM_OOB tại rip=1, eax vẫn = 7, không halted', async () => {
    const { st, fault } = await runDemo(3);
    assert.equal(fault, 'MEM_OOB');
    assert.equal(st.fault, 'MEM_OOB');
    assert.equal(st.rip, 1);
    assert.equal(st.reg[RAX], 7n);
    assert.equal(st.halted, false);
    assert.equal(st.steps, 1);
  });

  test('demo 4: vòng vô hạn, stepLimit 200 -> STEP_LIMIT', async () => {
    assert.equal(DEMOS.find((d) => d.id === 4)?.stepLimit, 200);
    const { st, fault } = await runDemo(4);
    assert.equal(fault, 'STEP_LIMIT');
    assert.equal(st.fault, 'STEP_LIMIT');
    assert.equal(st.steps, 200);
    assert.equal(st.rip, 0);
    assert.equal(st.halted, false);
  });

  test('demo 5: stack frame -> rax=123, rsp=rbp=0x8000, rdx=0x7FE8, biến cục bộ đúng', async () => {
    const { st } = await runDemo(5);
    assert.equal(st.halted, true);
    assert.equal(st.reg[RAX], 123n);
    assert.equal(st.reg[RSP], 0x8000n);
    assert.equal(st.reg[RBP], 0x8000n);
    assert.equal(st.reg[RDX], 0x8000n - 24n);
    assert.equal(memLE(st.mem, 0x8000 - 8, 8), 100n);
    assert.equal(memLE(st.mem, 0x8000 - 16, 8), 23n);
    assert.equal(memLE(st.mem, 0x8000 - 24, 8), 123n);
    assert.equal(memLE(st.mem, 0x8000 - 32, 8), 0x1122334455667788n);
  });

  test('demo 5: sub rsp,32 -> rsp=0x7FE0', async () => {
    const cpu = await newCpu();
    cpu.load(5);
    cpu.step(); cpu.step(); cpu.step();
    assert.equal(cpu.getState().reg[RSP], 0x7fe0n);
  });
});

// =====================================================================
// Per-instruction semantics (checked against alu.c / exec.c / cpu.c). Students compare this
// with a real CPU, so a single wrong bit is an educational bug.
// =====================================================================
describe('ngữ nghĩa lệnh', () => {
  test('ghi 32-bit zero-extend 32 bit trên', async () => {
    const { st } = await runSrc('mov rax, -1\nmov eax, 5\nhlt', 2);
    assert.equal(st.reg[RAX], 5n);
  });

  test('ghi 16-bit giữ 48 bit trên', async () => {
    const { st } = await runSrc('mov rax, -1\nmov ax, 5\nhlt', 2);
    assert.equal(st.reg[RAX], 0xffffffffffff0005n);
  });

  test('ghi 8-bit giữ 56 bit trên (al, r8b)', async () => {
    const { st } = await runSrc('mov rax, -1\nmov al, 0\nmov r8, -1\nmov r8b, 0x12\nhlt', 4);
    assert.equal(st.reg[RAX], 0xffffffffffffff00n);
    assert.equal(st.reg[R8], 0xffffffffffffff12n);
  });

  test('add 32-bit cũng zero-extend', async () => {
    const { st } = await runSrc('mov rax, -1\nadd eax, 1\nhlt', 2);
    assert.equal(st.reg[RAX], 0n);
  });

  test('mov không đổi cờ', async () => {
    const { st } = await runSrc('mov eax, 0\ncmp eax, 1\nmov eax, 0\nhlt', 3);
    assert.deepEqual(st.flags, flags(false, true, true, false));
  });

  test('sub 1-2 -> 0xFFFFFFFF, CF=1 (mượn), SF=1, ZF=0, OF=0', async () => {
    const { st } = await runSrc('mov eax, 1\nsub eax, 2\nhlt', 2);
    assert.equal(st.reg[RAX], 0xffffffffn);
    assert.deepEqual(st.flags, flags(false, true, true, false));
  });

  test('sub bằng nhau -> ZF=1, CF=0', async () => {
    const { st } = await runSrc('mov eax, 9\nsub eax, 9\nhlt', 2);
    assert.deepEqual(st.flags, flags(true, false, false, false));
  });

  test('cmp không ghi đích nhưng đặt cờ như sub', async () => {
    const { st } = await runSrc('mov eax, 1\ncmp eax, 2\nhlt', 2);
    assert.equal(st.reg[RAX], 1n);
    assert.deepEqual(st.flags, flags(false, true, true, false));
  });

  test('OF add: khác dấu không tràn (0x7FFFFFFF + -1) -> OF=0, CF=1', async () => {
    const { st } = await runSrc('mov eax, 0x7FFFFFFF\nadd eax, -1\nhlt', 2);
    assert.equal(st.reg[RAX], 0x7ffffffen);
    assert.deepEqual(st.flags, flags(false, false, true, false));
  });

  test('OF add 8-bit: al=0x7F + 1 -> 0x80, OF=1 SF=1', async () => {
    const { st } = await runSrc('mov eax, 0\nmov al, 0x7F\nadd al, 1\nhlt', 3);
    assert.equal(st.reg[RAX], 0x80n);
    assert.deepEqual(st.flags, flags(false, true, false, true));
  });

  test('OF add 64-bit: 0x7FFF_FFFF_FFFF_FFFF + 1', async () => {
    const { st } = await runSrc('mov rax, 0x7FFFFFFFFFFFFFFF\nadd rax, 1\nhlt', 2);
    assert.equal(st.reg[RAX], 0x8000000000000000n);
    assert.deepEqual(st.flags, flags(false, true, false, true));
  });

  test('OF sub: 0x80000000 - 1 -> 0x7FFFFFFF, OF=1, SF=0, CF=0', async () => {
    const { st } = await runSrc('mov eax, 0x80000000\nsub eax, 1\nhlt', 2);
    assert.equal(st.reg[RAX], 0x7fffffffn);
    assert.deepEqual(st.flags, flags(false, false, false, true));
  });

  test('OF sub: cùng dấu không tràn (5 - 3)', async () => {
    const { st } = await runSrc('mov eax, 5\nsub eax, 3\nhlt', 2);
    assert.deepEqual(st.flags, flags(false, false, false, false));
  });

  test('imul tràn 32-bit -> CF=OF=1, kết quả cắt; ZF/SF giữ nguyên (alu_imul)', async () => {
    // cmp sets ZF=1 first; imul does NOT touch ZF/SF
    const { st } = await runSrc('mov ecx, 1\ncmp ecx, 1\nmov eax, 0x10000\nimul eax, 0x10000\nhlt', 4);
    assert.equal(st.reg[RAX], 0n);
    assert.deepEqual(st.flags, flags(true, false, true, true));
  });

  test('imul âm: -5 * 3 = -15 (32-bit, zero-extend) không tràn', async () => {
    const { st } = await runSrc('mov eax, -5\nimul eax, 3\nhlt', 2);
    assert.equal(st.reg[RAX], 4294967281n);
    assert.equal(toSignedDec(st.reg[RAX], 32), '-15');
    assert.equal(st.flags.cf, false);
    assert.equal(st.flags.of, false);
  });

  test('imul âm 64-bit và -1 * -1', async () => {
    let { st } = await runSrc('mov rax, -5\nimul rax, 3\nhlt', 2);
    assert.equal(st.reg[RAX], BigInt.asUintN(64, -15n));
    ({ st } = await runSrc('mov eax, -1\nimul eax, -1\nhlt', 2));
    assert.equal(st.reg[RAX], 1n);
    assert.equal(st.flags.of, false);
  });

  test('imul tràn sau khi đổi dấu: 0x40000000 * 2 (32-bit) -> CF=OF=1', async () => {
    const { st } = await runSrc('mov eax, 0x40000000\nimul eax, 2\nhlt', 2);
    assert.equal(st.reg[RAX], 0x80000000n);
    assert.equal(st.flags.cf, true);
    assert.equal(st.flags.of, true);
  });

  test('lea: tính địa chỉ, không đụng cờ, không đọc/ghi bộ nhớ', async () => {
    const { cpu } = await runSrc('mov eax, 1\ncmp eax, 1\nmov rbx, 0x10\nlea rax, [rbx + rbx*2 + 4]\nhlt', 3);
    const before = cpu.getState();
    cpu.step();
    const st = cpu.getState();
    assert.equal(st.reg[RAX], 0x34n);
    assert.deepEqual(st.flags, before.flags);
    assert.equal(st.mem, before.mem, 'mem snapshot giữ nguyên object');
    assert.deepEqual(st.access, acc([], []));
  });

  test('lea với disp âm và ngoài 64 KiB không fault', async () => {
    const { st } = await runSrc('mov rbp, 0x8000\nlea rdx, [rbp - 24]\nlea rcx, [0x123456]\nhlt', 3);
    assert.equal(st.reg[RDX], 0x7fe8n);
    assert.equal(st.reg[RCX], 0x123456n);
    assert.equal(st.fault, 'NONE');
  });

  test('jcc: có dấu vs không dấu với eax=-1, cmp eax,1', async () => {
    const src = `mov eax, -1
cmp eax, 1
jb notb        # 0xFFFFFFFF < 1 không dấu? không
mov ebx, 1
notb:
jl less        # -1 < 1 có dấu? có
mov ecx, 1
less:
ja above       # không dấu lớn hơn? có
mov edx, 1
above:
jg gt          # có dấu lớn hơn? không
mov esi, 1
gt:
hlt`;
    const { st } = await runAll(src);
    assert.equal(st.halted, true);
    assert.equal(st.reg[RBX], 1n, 'jb không nhảy');
    assert.equal(st.reg[RCX], 0n, 'jl nhảy');
    assert.equal(st.reg[RDX], 0n, 'ja nhảy');
    assert.equal(st.reg[RSI], 1n, 'jg không nhảy');
  });

  test('jcc: bảng đầy đủ 10 điều kiện x 7 cặp so với tham chiếu', async () => {
    const pairs: [bigint, bigint][] = [
      [1n, 1n], [1n, 2n], [2n, 1n], [-1n, 1n], [1n, -1n], [0x80000000n, 1n], [0x7fffffffn, -1n],
    ];
    const ref: Record<string, (sa: bigint, sb: bigint, ua: bigint, ub: bigint) => boolean> = {
      je: (_sa, _sb, ua, ub) => ua === ub,
      jne: (_sa, _sb, ua, ub) => ua !== ub,
      jb: (_sa, _sb, ua, ub) => ua < ub,
      jae: (_sa, _sb, ua, ub) => ua >= ub,
      jbe: (_sa, _sb, ua, ub) => ua <= ub,
      ja: (_sa, _sb, ua, ub) => ua > ub,
      jl: (sa, sb) => sa < sb,
      jge: (sa, sb) => sa >= sb,
      jle: (sa, sb) => sa <= sb,
      jg: (sa, sb) => sa > sb,
    };
    for (const [a, b] of pairs) {
      const sa = BigInt.asIntN(32, a), sb = BigInt.asIntN(32, b);
      const ua = BigInt.asUintN(32, a), ub = BigInt.asUintN(32, b);
      for (const [j, f] of Object.entries(ref)) {
        const { st } = await runAll(`mov eax, ${a}\ncmp eax, ${b}\n${j} t\nmov ebx, 1\nt:\nhlt`);
        const taken = st.reg[RBX] === 0n;
        assert.equal(taken, f(sa, sb, ua, ub), `${j} với a=${a}, b=${b}`);
      }
    }
  });

  test('movzx byte từ bộ nhớ xoá toàn bộ phần trên', async () => {
    const { st } = await runSrc('mov rax, -1\nmov byte [0x10], 0xF0\nmovzx eax, byte [0x10]\nhlt', 3);
    assert.equal(st.reg[RAX], 0xf0n);
  });

  test('movzx word -> 64-bit, reg -> reg', async () => {
    const { st } = await runSrc('mov word [0x20], 0xBEEF\nmov rcx, -1\nmovzx rcx, word [0x20]\nmov ebx, 0x1234ABCD\nmovzx edx, bl\nhlt', 5);
    assert.equal(st.reg[RCX], 0xbeefn);
    assert.equal(st.reg[RDX], 0xcdn);
  });

  test('movzx đích 16-bit giữ 48 bit trên', async () => {
    const { st } = await runSrc('mov ebx, 0xCD\nmov rcx, -1\nmovzx cx, bl\nhlt', 3);
    assert.equal(st.reg[RCX], 0xffffffffffff00cdn);
  });

  test('ghi bộ nhớ little-endian với qword và word', async () => {
    const { st } = await runSrc('mov rax, 0x0102030405060708\nmov qword [0x100], rax\nmov word [0x200], 0x1234\nhlt', 3);
    assert.deepEqual([...st.mem.subarray(0x100, 0x108)], [8, 7, 6, 5, 4, 3, 2, 1]);
    assert.deepEqual([...st.mem.subarray(0x200, 0x202)], [0x34, 0x12]);
  });

  test('jmp tới chỉ số ngoài chương trình -> BAD_RIP', async () => {
    const { st, fault } = await runAll('jmp 99\nhlt');
    assert.equal(fault, 'BAD_RIP');
    assert.equal(st.rip, 99);
  });
});

// =====================================================================
// Parser (C, via loadSource): GNU as `.intel_syntax noprefix` syntax. Error messages must point
// at the right line so the editor can highlight it.
// =====================================================================
describe('parser', () => {
  test('demo 0: srcLine = [2,3,5,6,7,8,9], labels {loop: 2}', async () => {
    const info = (await newCpu()).load(0);
    assert.deepEqual(info.srcLine, [2, 3, 5, 6, 7, 8, 9]);
    assert.deepEqual(info.labels, { loop: 2 });
    assert.equal(info.lines.length, 7);
    assert.equal(info.lines[0], 'mov eax, 0');
    assert.equal(info.lines[5], 'jle loop');
  });

  test('mọi demo parse được và srcLine/lines cùng độ dài', async () => {
    for (const d of DEMOS) {
      const p = await parseOk(d.source);
      assert.equal(p.srcLine.length, p.lines.length, `demo ${d.id}`);
      assert.ok(p.lines.length > 0, `demo ${d.id}`);
    }
  });

  test('comment # cả dòng và cuối dòng', async () => {
    const p = await parseOk('# đầu\n   # thụt lề\nmov eax, 1   # cuối dòng\nhlt#dính liền');
    assert.deepEqual(p.lines, ['mov eax, 1', 'hlt']);
    assert.deepEqual(p.srcLine, [3, 4]);
  });

  test("';' trong code -> lỗi đúng dòng, thông điệp gợi ý '#'", async () => {
    const errs = await parseErrors('mov eax, 1\nmov ebx, 2 ; chú thích kiểu NASM\nhlt');
    assert.equal(errs.length, 1);
    assert.equal(errs[0].line, 2);
    assert.equal(errs[0].message, SEMICOLON_MSG);
    assert.match(errs[0].message, /#/);
  });

  test("';' nằm trong comment '#' thì hợp lệ", async () => {
    const p = await parseOk('mov eax, 1 # a; b\nhlt');
    assert.deepEqual(p.lines, ['mov eax, 1', 'hlt']);
  });

  test('directive .intel_syntax noprefix / .text / .globl bị bỏ qua', async () => {
    const p = await parseOk('.intel_syntax noprefix\n.text\n.globl main\nmain:\n  mov eax, 1\n  hlt');
    assert.deepEqual(p.lines, ['mov eax, 1', 'hlt']);
    assert.deepEqual(p.srcLine, [5, 6]);
    assert.deepEqual(p.labels, { main: 0 });
  });

  test('directive lạ hoặc sai tham số -> lỗi đúng dòng', async () => {
    let errs = await parseErrors('mov eax, 1\n.data\nhlt');
    assert.equal(errs[0].line, 2);
    assert.match(errs[0].message, /\.data/);
    errs = await parseErrors('.intel_syntax prefix\nhlt');
    assert.equal(errs[0].line, 1);
    assert.match(errs[0].message, /noprefix/);
  });

  test('label nhảy tới (forward)', async () => {
    const { st } = await runAll('jmp end\nmov eax, 1\nend:\nhlt');
    assert.equal(st.halted, true);
    assert.equal(st.reg[RAX], 0n);
  });

  test('label nhảy lui (backward) và label cùng dòng với lệnh', async () => {
    const { st } = await runAll('mov ecx, 3\nlp: sub ecx, 1\njne lp\nhlt');
    assert.equal(st.reg[RCX], 0n);
    assert.equal(st.halted, true);
    assert.deepEqual((await parseOk('mov ecx, 3\nlp: sub ecx, 1\njne lp\nhlt')).labels, { lp: 1 });
  });

  test('label không phân biệt hoa thường', async () => {
    const { st } = await runAll('jmp Done\nmov eax, 1\nDONE:\nhlt');
    assert.equal(st.reg[RAX], 0n);
  });

  test('label trùng -> lỗi ở dòng định nghĩa lại', async () => {
    const errs = await parseErrors('a:\nmov eax, 1\na:\nhlt');
    assert.equal(errs[0].line, 3);
    assert.match(errs[0].message, /định nghĩa lại/);
  });

  test('label không tồn tại -> lỗi, nêu tên label', async () => {
    const errs = await parseErrors('mov eax, 1\njmp nowhere\nhlt');
    assert.equal(errs[0].line, 2);
    assert.match(errs[0].message, /nowhere/);
  });

  test('tên thanh ghi không dùng làm label', async () => {
    const errs = await parseErrors('rax:\nhlt');
    assert.equal(errs[0].line, 1);
  });

  test('sai số toán hạng', async () => {
    let errs = await parseErrors('mov eax\nhlt');
    assert.equal(errs[0].line, 1);
    assert.match(errs[0].message, /cần 2 toán hạng/);
    errs = await parseErrors('mov eax, 1\nhlt eax');
    assert.equal(errs[0].line, 2);
    assert.match(errs[0].message, /cần 0 toán hạng/);
    errs = await parseErrors('jmp\nhlt');
    assert.match(errs[0].message, /cần 1 toán hạng/);
  });

  test('mem-mem bị từ chối', async () => {
    const errs = await parseErrors('mov qword [0x10], qword [0x20]\nhlt');
    assert.equal(errs[0].line, 1);
    assert.match(errs[0].message, /bộ nhớ/);
  });

  test('thiếu kích thước bộ nhớ khi không suy được -> lỗi; suy từ thanh ghi -> OK', async () => {
    const errs = await parseErrors('mov [0x10], 5\nhlt');
    assert.match(errs[0].message, /kích thước/);
    const p = await parseOk('mov [0x10], eax\nhlt');
    assert.equal(p.lines[0], 'mov dword ptr [16], eax');   // C fmt_inst format
  });

  test('kích thước không khớp, hằng số quá lớn, lệnh chưa hỗ trợ', async () => {
    assert.match((await parseErrors('mov eax, bx\nhlt'))[0].message, /không khớp/);
    assert.match((await parseErrors('mov al, 256\nhlt'))[0].message, /không vừa/);
    assert.match((await parseErrors('push rax\nhlt'))[0].message, /chưa được hỗ trợ/);
  });

  test('chương trình rỗng -> lỗi', async () => {
    assert.equal((await parseErrors('# chỉ có comment\n\n')).length, 1);
  });

  test('nhiều lỗi được sắp theo dòng', async () => {
    const errs = await parseErrors('mov eax\nmov ebx, 1 ; x\njmp nope\nhlt');
    assert.deepEqual(errs.map((e) => e.line), [1, 2, 3]);
  });

  test('loadSource lỗi giữ nguyên chương trình và state cũ', async () => {
    const cpu = await newCpu();
    cpu.load(0);
    cpu.step(); cpu.step();
    const r = cpu.loadSource('mov eax\n');
    assert.equal(r.ok, false);
    const st = cpu.getState();
    assert.equal(st.steps, 2);
    assert.equal(st.rip, 2);
  });

  test('số: hex, nhị phân, âm, gạch dưới', async () => {
    // The C number parser is not exported: check it through the registers it loads.
    const { st } = await runSrc('mov eax, 0x1f\nmov ebx, 0b101\nmov rcx, -5\nmov edx, 1_000\nmov esi, 0X1F\nhlt', 5);
    assert.equal(st.reg[RAX], 31n);
    assert.equal(st.reg[RBX], 5n);
    assert.equal(st.reg[RCX], BigInt.asUintN(64, -5n));
    assert.equal(st.reg[RDX], 1000n);
    assert.equal(st.reg[RSI], 31n, 'chữ hoa');
    assert.equal((await parseErrors('mov eax, 0xZZ\nhlt'))[0].line, 1);
  });
});

// =====================================================================
// splitComment: used by the code view to colour comments and keep indentation.
// =====================================================================
describe('splitComment', () => {
  test('có comment cuối dòng: code giữ nguyên (không trim), comment đã trim', async () => {
    assert.deepEqual(splitComment('    add eax, ecx    # tổng += i'),
      { code: '    add eax, ecx    ', comment: 'tổng += i' });
  });
  test('không có # -> comment null', async () => {
    assert.deepEqual(splitComment('mov eax, 1'), { code: 'mov eax, 1', comment: null });
  });
  test('cả dòng là comment', async () => {
    assert.deepEqual(splitComment('# chỉ comment'), { code: '', comment: 'chỉ comment' });
  });
  test('# rỗng -> comment chuỗi rỗng (khác null)', async () => {
    assert.deepEqual(splitComment('hlt #'), { code: 'hlt ', comment: '' });
  });
  test('# đầu tiên mở comment, # sau thuộc comment', async () => {
    assert.deepEqual(splitComment('a # b # c'), { code: 'a ', comment: 'b # c' });
  });
});

// =====================================================================
// format: register display by width and number base in RegistersPanel.
// =====================================================================
describe('format', () => {
  test('regName theo độ rộng', async () => {
    assert.equal(regName(6, 8), 'sil');
    assert.equal(regName(8, 32), 'r8d');
    assert.equal(regName(4, 8), 'spl');
    assert.equal(regName(15, 16), 'r15w');
    assert.equal(regName(0, 32), 'eax');
    assert.equal(regName(0, 64), 'rax');
    assert.equal(regName(8, 8), 'r8b');
    assert.equal(regName(99, 64), 'r?99');
  });

  test('hexW: đủ chữ số và nhóm 4', async () => {
    assert.equal(hexW(0x1234567n, 32), '0123_4567');
    assert.equal(hexW(0xabn, 8), 'AB');
    assert.equal(hexW(-1n, 16), 'FFFF');
    assert.equal(hexW(0x1122334455667788n, 64), '1122_3344_5566_7788');
    assert.equal(hexW(0x1122334455667788n, 16), '7788');
  });

  test('toSignedDec / toUnsignedDec', async () => {
    assert.equal(toSignedDec(4294967281n, 32), '-15');
    assert.equal(toSignedDec(0xffn, 8), '-1');
    assert.equal(toSignedDec(0x7fn, 8), '127');
    assert.equal(toSignedDec(M64), '-1');
    assert.equal(toUnsignedDec(-1n), '18446744073709551615');
    assert.equal(toUnsignedDec(0x1ffn, 8), '255');
  });

  test('truncate giữ bits thấp, kết quả không âm', async () => {
    assert.equal(truncate(0x1ffn, 8), 0xffn);
    assert.equal(truncate(-1n, 32), 0xffffffffn);
    assert.equal(truncate(0x123456789n, 16), 0x6789n);
    assert.equal(truncate(-1n, 64), M64);
  });

  test('hex64Grouped / hex / byteHex', async () => {
    assert.equal(hex64Grouped(0x37n), '0000_0000_0000_0037');
    assert.equal(hex64Grouped(-1n), 'FFFF_FFFF_FFFF_FFFF');
    assert.equal(hex(255, 4), '00FF');
    assert.equal(hex(-1n), 'FFFFFFFFFFFFFFFF');
    assert.equal(byteHex(10), '0A');
  });
});

// =====================================================================
// Memory access: MemoryPanel highlights reads/writes of the instruction just executed.
// Follows mem_read/mem_write in mem.c: recorded only after validation.
// =====================================================================
describe('access', () => {
  test('mov qword [0x1000], 5 -> writes [{0x1000,8}]', async () => {
    assert.deepEqual((await runSrc('mov qword [0x1000], 5\nhlt', 1)).st.access, acc([], [[0x1000, 8]]));
  });
  test('mov rax, qword [0x1000] -> reads [{0x1000,8}]', async () => {
    assert.deepEqual((await runSrc('mov rax, qword [0x1000]\nhlt', 1)).st.access, acc([[0x1000, 8]], []));
  });
  test('add dword [0x1000], 1 -> đọc rồi ghi 4 byte', async () => {
    assert.deepEqual((await runSrc('add dword [0x1000], 1\nhlt', 1)).st.access, acc([[0x1000, 4]], [[0x1000, 4]]));
  });
  test('cmp dword [0x1000], 5 -> chỉ đọc', async () => {
    assert.deepEqual((await runSrc('cmp dword [0x1000], 5\nhlt', 1)).st.access, acc([[0x1000, 4]], []));
  });
  test('lea -> access rỗng', async () => {
    const { st } = await runSrc('mov rbx, 0x1000\nlea rax, [rbx+8]\nhlt', 2);
    assert.deepEqual(st.access, acc([], []));
    assert.equal(st.reg[RAX], 0x1008n);
  });
  test('movzx eax, byte [0x1003] -> reads [{0x1003,1}]', async () => {
    assert.deepEqual((await runSrc('movzx eax, byte [0x1003]\nhlt', 1)).st.access, acc([[0x1003, 1]], []));
  });
  test('ghi trùng giá trị cũ vẫn có trong writes', async () => {
    assert.deepEqual((await runSrc('mov qword [0x1000], 0\nhlt', 1)).st.access, acc([], [[0x1000, 8]]));
  });
  test('lệnh sau không đụng bộ nhớ -> rỗng; hlt -> rỗng', async () => {
    const { cpu, st } = await runSrc('mov qword [0x1000], 5\nmov rax, 1\nhlt', 2);
    assert.deepEqual(st.access, acc([], []));
    cpu.step();
    assert.deepEqual(cpu.getState().access, acc([], []));
  });
  test('reset -> rỗng', async () => {
    const { cpu } = await runSrc('mov qword [0x1000], 5\nhlt', 1);
    cpu.reset();
    assert.deepEqual(cpu.getState().access, acc([], []));
  });
  test('fault MEM_OOB -> access rỗng', async () => {
    const { st } = await runSrc('add qword [0xFFFC], 1\nhlt', 1);
    assert.equal(st.fault, 'MEM_OOB');
    assert.deepEqual(st.access, acc([], []));
  });
  test('access đã trả ra không bị mutate bởi lệnh sau', async () => {
    const { cpu, st } = await runSrc('mov qword [0x1000], 5\nmov rax, qword [0x2000]\nhlt', 1);
    const snap = JSON.stringify(st.access);
    cpu.step();
    assert.equal(JSON.stringify(st.access), snap);
    assert.deepEqual(cpu.getState().access, acc([[0x2000, 8]], []));
  });
  test('run(2) -> access của lệnh cuối', async () => {
    const cpu = await newCpu();
    const r = cpu.loadSource('mov qword [0x1000], 5\nmov rax, qword [0x1000]\nhlt');
    assert.equal(r.ok, true);
    cpu.run(2);
    assert.deepEqual(cpu.getState().access, acc([[0x1000, 8]], []));
  });
  test('access rỗng là EMPTY_ACCESS đóng băng', async () => {
    const { st } = await runSrc('mov eax, 1\nhlt', 1);
    assert.equal(st.access, EMPTY_ACCESS);
    assert.equal(Object.isFrozen(st.access.reads), true);
  });
});

// =====================================================================
// Engine (CpuEngine interface via createEngine): the contract useCpu relies on.
// =====================================================================
describe('engine', () => {
  test('listPrograms: 6 demo, chỉ demo 4 có stepLimit', async () => {
    const e = await createEngine();
    const list = e.listPrograms();
    assert.deepEqual(list.map((p) => p.id), [0, 1, 2, 3, 4, 5]);
    assert.equal(list[4].stepLimit, 200);
    assert.equal('stepLimit' in list[0], false);
  });

  test('load id không tồn tại -> throw', async () => {
    const e = await createEngine();
    assert.throws(() => e.load(42));
  });

  test('step khi halted là no-op', async () => {
    const e = await createEngine();
    e.load(0);
    e.run(10_000);
    const a = e.getState();
    assert.equal(a.halted, true);
    assert.equal(e.step(), 'NONE');
    const b = e.getState();
    assert.equal(b.steps, a.steps);
    assert.equal(b.rip, a.rip);
    assert.deepEqual(b.reg, a.reg);
    assert.equal(b.mem, a.mem);
    assert.equal(e.run(5), 'NONE');
    assert.equal(e.getState().steps, a.steps);
  });

  test('step sau fault lặp lại fault, rip không tiến', async () => {
    const e = await createEngine();
    e.load(3);
    e.run(100);
    assert.equal(e.step(), 'MEM_OOB');
    assert.equal(e.getState().rip, 1);
    assert.equal(e.getState().steps, 1);
  });

  test('snapshot mem: dùng lại object khi không ghi, object mới khi ghi, cũ bất biến', async () => {
    const e = await createEngine();
    e.load(1);
    const s0 = e.getState();
    assert.equal(e.getState().mem, s0.mem, 'hai getState liên tiếp');
    e.step(); // mov dword [0x1000], ...
    const s1 = e.getState();
    assert.notEqual(s1.mem, s0.mem);
    assert.equal(s0.mem[0x1000], 0, 'snapshot cũ không bị sửa');
    assert.equal(s1.mem[0x1000], 0x44);
    e.step(); // movzx: read only
    assert.equal(e.getState().mem, s1.mem);
  });

  test('run(n): chạy đúng n lệnh, chưa halted -> STEP_LIMIT', async () => {
    const e = await createEngine();
    e.load(0);
    assert.equal(e.run(3), 'STEP_LIMIT');
    const st = e.getState();
    assert.equal(st.steps, 3);
    assert.equal(st.fault, 'STEP_LIMIT');
    assert.equal(st.rip, 3);
    assert.equal(e.run(10_000), 'NONE');
    assert.equal(e.getState().halted, true);
  });

  test('run(n) đúng khi hlt là lệnh thứ n -> NONE', async () => {
    const e = await createEngine();
    const r = e.loadSource('mov eax, 1\nhlt');
    assert.equal(r.ok, true);
    assert.equal(e.run(2), 'NONE');
    assert.equal(e.getState().halted, true);
  });

  test('reset: về 0 hết, giữ chương trình', async () => {
    const e = await createEngine();
    e.load(5);
    e.run(10_000);
    e.reset();
    const st = e.getState();
    assert.ok(st.reg.every((v) => v === 0n));
    assert.equal(st.rip, 0);
    assert.equal(st.steps, 0);
    assert.equal(st.fault, 'NONE');
    assert.equal(st.halted, false);
    assert.equal(st.mem.every((b) => b === 0), true);
    assert.equal(e.run(10_000), 'NONE');
    assert.equal(e.getState().reg[RAX], 123n);
  });

  test('getState trả bản sao reg (mutate không ảnh hưởng engine)', async () => {
    const e = await createEngine();
    e.load(0);
    const st = e.getState();
    (st.reg as bigint[])[0] = 999n;
    assert.equal(e.getState().reg[0], 0n);
  });

  test('computeDiff: lệnh ghi bộ nhớ -> đúng 4 byte + rip', async () => {
    const e = await createEngine();
    e.load(1);
    const a = e.getState();
    e.step();
    const d = computeDiff(a, e.getState());
    assert.deepEqual([...d.mem].sort((x, y) => x - y), [0x1000, 0x1001, 0x1002, 0x1003]);
    assert.equal(d.rip, true);
    assert.equal(d.regs.size, 0);
  });
});
