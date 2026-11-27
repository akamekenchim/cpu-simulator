// Parser assembly cú pháp Intel -> Inst[] (mô phỏng struct Inst trong include/inst.h).
// Cú pháp theo GNU as (gcc) `.intel_syntax noprefix`: comment bằng `#`, label `loop:`,
// không phân biệt hoa thường. Directive .intel_syntax/.text/.globl được bỏ qua.
// Hai lượt: (1) tách lệnh + thu label, (2) parse toán hạng và resolve label -> chỉ số lệnh.

import type { ParseError } from './types.ts';

export type Bits = 8 | 16 | 32 | 64;
export type Op = 'mov' | 'movzx' | 'lea' | 'add' | 'sub' | 'cmp' | 'imul' | 'jmp' | 'jcc' | 'hlt';
export type Cond = 'e' | 'ne' | 'b' | 'ae' | 'be' | 'a' | 'l' | 'ge' | 'le' | 'g';

export interface MemRef {
  base?: number;      // index thanh ghi (undefined = không có)
  index?: number;
  scale: number;      // 1/2/4/8
  disp: bigint;       // có dấu
}

export type Operand =
  | { kind: 'reg'; reg: number; bits: Bits }
  | { kind: 'imm'; imm: bigint; text?: string } // jmp/jcc: imm = chỉ số lệnh đích; text = cách viết gốc
  | { kind: 'mem'; bits: Bits; mem: MemRef };

export interface Inst {
  op: Op;
  cond?: Cond;
  dst?: Operand;
  src?: Operand;
}

export interface ParsedProgram {
  code: Inst[];
  lines: string[];                 // text lệnh đã chuẩn hoá, index = rip
  srcLine: number[];               // dòng 1-based của từng lệnh
  labels: Record<string, number>;
}

export type ParseResult =
  | { ok: true; program: ParsedProgram }
  | { ok: false; errors: ParseError[] };

// ---------------- bảng thanh ghi ----------------
const REG64 = ['rax', 'rcx', 'rdx', 'rbx', 'rsp', 'rbp', 'rsi', 'rdi'];
const REG32 = ['eax', 'ecx', 'edx', 'ebx', 'esp', 'ebp', 'esi', 'edi'];
const REG16 = ['ax', 'cx', 'dx', 'bx', 'sp', 'bp', 'si', 'di'];
const REG8 = ['al', 'cl', 'dl', 'bl', 'spl', 'bpl', 'sil', 'dil'];

const REG_TABLE: Map<string, { reg: number; bits: Bits }> = (() => {
  const m = new Map<string, { reg: number; bits: Bits }>();
  for (let i = 0; i < 8; i++) {
    m.set(REG64[i], { reg: i, bits: 64 });
    m.set(REG32[i], { reg: i, bits: 32 });
    m.set(REG16[i], { reg: i, bits: 16 });
    m.set(REG8[i], { reg: i, bits: 8 });
  }
  for (let i = 8; i < 16; i++) {
    m.set(`r${i}`, { reg: i, bits: 64 });
    m.set(`r${i}d`, { reg: i, bits: 32 });
    m.set(`r${i}w`, { reg: i, bits: 16 });
    m.set(`r${i}b`, { reg: i, bits: 8 });
  }
  return m;
})();

const JCC: Record<string, Cond> = {
  je: 'e', jz: 'e', jne: 'ne', jnz: 'ne',
  jb: 'b', jc: 'b', jnae: 'b', jae: 'ae', jnb: 'ae', jnc: 'ae',
  jbe: 'be', jna: 'be', ja: 'a', jnbe: 'a',
  jl: 'l', jnge: 'l', jge: 'ge', jnl: 'ge',
  jle: 'le', jng: 'le', jg: 'g', jnle: 'g',
};

const SIZE_KW: Record<string, Bits> = { byte: 8, word: 16, dword: 32, qword: 64 };

const LABEL_RE = /^([a-z_.$][\w.$]*)\s*:/;
const IDENT_RE = /^[a-z_.$][\w.$]*$/;

class AsmError extends Error {}

/** "0x1F", "-5", "0b101", "10" -> bigint. Ném AsmError nếu không phải số. */
export function parseNumber(text: string): bigint {
  let t = text.trim();
  let neg = false;
  if (t.startsWith('-')) { neg = true; t = t.slice(1).trim(); }
  else if (t.startsWith('+')) { t = t.slice(1).trim(); }
  let v: bigint;
  if (/^0x[0-9a-f_]+$/.test(t)) v = BigInt('0x' + t.slice(2).replace(/_/g, ''));
  else if (/^0b[01_]+$/.test(t)) v = BigInt('0b' + t.slice(2).replace(/_/g, ''));
  else if (/^[0-9][0-9_]*$/.test(t)) v = BigInt(t.replace(/_/g, ''));
  else throw new AsmError(`'${text.trim()}' không phải số hợp lệ`);
  return neg ? -v : v;
}

function isNumber(text: string): boolean {
  try { parseNumber(text); return true; } catch { return false; }
}

// Toán hạng thô trước khi biết kích thước mem (có thể suy từ toán hạng kia).
type RawOperand =
  | { kind: 'reg'; reg: number; bits: Bits }
  | { kind: 'imm'; imm: bigint; text?: string }
  | { kind: 'mem'; bits?: Bits; mem: MemRef }
  | { kind: 'label'; name: string };

function parseMem(inner: string): MemRef {
  // Tách thành các term có dấu: "rbp - 8 + rcx*4" -> [+rbp][-8][+rcx*4]
  const s = inner.replace(/\s+/g, '');
  if (s === '') throw new AsmError('Địa chỉ bộ nhớ rỗng []');
  const terms = s.match(/[+-]?[^+-]+/g);
  if (!terms || terms.join('') !== s) throw new AsmError(`Địa chỉ không hợp lệ [${inner}]`);
  const m: MemRef = { scale: 1, disp: 0n };
  for (const raw of terms) {
    const neg = raw.startsWith('-');
    const t = raw.replace(/^[+-]/, '');
    if (isNumber(t)) { const n = parseNumber(t); m.disp += neg ? -n : n; continue; }
    // reg, reg*scale, scale*reg
    const parts = t.split('*');
    let regName: string; let scale = 1; let explicitScale = false;
    if (parts.length === 1) regName = parts[0];
    else if (parts.length === 2) {
      explicitScale = true;
      if (isNumber(parts[1])) { regName = parts[0]; scale = Number(parseNumber(parts[1])); }
      else if (isNumber(parts[0])) { regName = parts[1]; scale = Number(parseNumber(parts[0])); }
      else throw new AsmError(`'${t}' không hợp lệ (dạng đúng: reg*scale)`);
    } else throw new AsmError(`'${t}' không hợp lệ`);
    const r = REG_TABLE.get(regName);
    if (!r) throw new AsmError(`'${regName}' không phải thanh ghi`);
    if (r.bits !== 64) throw new AsmError(`Thanh ghi trong địa chỉ phải 64-bit (dùng ${REG64[r.reg] ?? 'r' + r.reg}, không dùng ${regName})`);
    if (neg) throw new AsmError(`Không được trừ thanh ghi trong địa chỉ ('-${t}')`);
    if (![1, 2, 4, 8].includes(scale)) throw new AsmError(`scale phải là 1, 2, 4 hoặc 8 (đang là ${scale})`);
    if (!explicitScale && m.base === undefined) { m.base = r.reg; continue; }
    if (m.index !== undefined) throw new AsmError('Địa chỉ chỉ có tối đa 1 base + 1 index');
    if (r.reg === 4) throw new AsmError('rsp không được làm index');
    m.index = r.reg; m.scale = scale;
  }
  if (m.disp < -(1n << 63n) || m.disp >= (1n << 63n)) throw new AsmError('Độ dời (disp) vượt 64-bit');
  return m;
}

function parseOperand(text: string): RawOperand {
  const t = text.trim();
  if (t === '') throw new AsmError('Thiếu toán hạng');
  const br = t.indexOf('[');
  if (br >= 0) {
    if (!t.endsWith(']')) throw new AsmError(`Thiếu ']' trong '${t}'`);
    const prefix = t.slice(0, br).trim().split(/\s+/).filter(Boolean);
    let bits: Bits | undefined;
    if (prefix.length > 0) {
      bits = SIZE_KW[prefix[0]];
      if (bits === undefined) throw new AsmError(`'${prefix[0]}' không phải kích thước (byte/word/dword/qword)`);
      if (prefix.length > 2 || (prefix.length === 2 && prefix[1] !== 'ptr')) throw new AsmError(`Tiền tố không hợp lệ '${t.slice(0, br).trim()}'`);
    }
    return { kind: 'mem', bits, mem: parseMem(t.slice(br + 1, -1)) };
  }
  const r = REG_TABLE.get(t);
  if (r) return { kind: 'reg', ...r };
  if (isNumber(t)) return { kind: 'imm', imm: parseNumber(t), text: t.replace(/\s+/g, '') };
  if (IDENT_RE.test(t)) return { kind: 'label', name: t };
  throw new AsmError(`Không hiểu toán hạng '${t}'`);
}

function fitsImm(v: bigint, bits: Bits): boolean {
  // chấp nhận cả cách viết có dấu và không dấu: -1 hoặc 0xFFFFFFFF cho 32-bit
  return v >= -(1n << BigInt(bits - 1)) && v < (1n << BigInt(bits));
}

function bitsOf(o: RawOperand): Bits | undefined {
  return o.kind === 'reg' || o.kind === 'mem' ? o.bits : undefined;
}

function finalize(o: RawOperand, bits: Bits | undefined): Operand {
  if (o.kind === 'label') throw new AsmError(`Label '${o.name}' chỉ dùng được cho jmp/jcc`);
  if (o.kind === 'mem') {
    const b = o.bits ?? bits;
    if (b === undefined) throw new AsmError('Không rõ kích thước bộ nhớ: thêm byte/word/dword/qword trước [...]');
    return { kind: 'mem', bits: b, mem: o.mem };
  }
  return o;
}

/** Kiểm tra + chuẩn hoá cặp toán hạng dst, src cho mov/add/sub/cmp/imul. */
function twoOps(op: Op, dRaw: RawOperand, sRaw: RawOperand): { dst: Operand; src: Operand } {
  if (dRaw.kind === 'imm' || dRaw.kind === 'label') throw new AsmError(`Toán hạng đích của ${op} phải là thanh ghi hoặc bộ nhớ`);
  if (dRaw.kind === 'mem' && sRaw.kind === 'mem') throw new AsmError(`${op} không cho phép cả hai toán hạng đều là bộ nhớ`);
  if (op === 'imul' && dRaw.kind !== 'reg') throw new AsmError('imul (2 toán hạng): đích phải là thanh ghi');
  const db = bitsOf(dRaw), sb = bitsOf(sRaw);
  if (db !== undefined && sb !== undefined && db !== sb) throw new AsmError(`Kích thước không khớp: ${db}-bit và ${sb}-bit`);
  const bits = db ?? sb;
  const dst = finalize(dRaw, bits);
  const src = finalize(sRaw, bits);
  if (src.kind === 'imm') {
    const b = (dst as { bits: Bits }).bits;
    if (!fitsImm(src.imm, b)) throw new AsmError(`Hằng số ${src.imm} không vừa ${b}-bit`);
  }
  return { dst, src };
}

function splitOperands(rest: string): string[] {
  if (rest.trim() === '') return [];
  // dấu phẩy không xuất hiện trong [...] ở cú pháp này -> tách thẳng
  return rest.split(',').map((x) => x.trim());
}

function fmtMem(m: MemRef, bits: Bits): string {
  const parts: string[] = [];
  if (m.base !== undefined) parts.push(regText(m.base, 64));
  if (m.index !== undefined) parts.push(m.scale !== 1 ? `${regText(m.index, 64)}*${m.scale}` : regText(m.index, 64));
  let s = parts.join(' + ');
  if (parts.length === 0) s = m.disp < 0n ? `-0x${(-m.disp).toString(16)}` : `0x${m.disp.toString(16)}`;
  else if (m.disp > 0n) s += ` + ${m.disp}`;
  else if (m.disp < 0n) s += ` - ${-m.disp}`;
  const kw = bits === 8 ? 'byte' : bits === 16 ? 'word' : bits === 32 ? 'dword' : 'qword';
  return `${kw} [${s}]`;
}

function regText(reg: number, bits: Bits): string {
  for (const [name, r] of REG_TABLE) if (r.reg === reg && r.bits === bits) return name;
  return `?r${reg}`;
}

function fmtOperand(o: Operand): string {
  if (o.kind === 'reg') return regText(o.reg, o.bits);
  if (o.kind === 'mem') return fmtMem(o.mem, o.bits);
  if (o.text !== undefined) return o.text;   // giữ cách viết của học sinh (10 vs 0xA)
  const v = o.imm;
  return v >= -9n && v <= 9n ? v.toString() : v < 0n ? `-0x${(-v).toString(16).toUpperCase()}` : `0x${v.toString(16).toUpperCase()}`;
}

/**
 * Tách phần code và chú thích `#` của một dòng (GNU as).
 * `comment` là phần sau `#` đầu tiên (không gồm `#`, đã trim); null nếu không có `#`.
 * `code` giữ nguyên (không trim) để UI có thể giữ thụt lề; parser tự trim.
 * Không có string literal trong tập lệnh hỗ trợ nên `#` đầu tiên luôn mở comment.
 */
export function splitComment(line: string): { code: string; comment: string | null } {
  const i = line.indexOf('#');
  if (i < 0) return { code: line, comment: null };
  return { code: line.slice(0, i), comment: line.slice(i + 1).trim() };
}

export const SEMICOLON_MSG =
  "Dùng # để viết chú thích (GNU as). Trong GAS, ';' dùng để ngăn cách lệnh, công cụ này chưa hỗ trợ";

// Directive được bỏ qua để dán code gcc vào được. Giá trị: tham số bắt buộc (null = tuỳ ý).
const IGNORED_DIRECTIVES: Record<string, string | null> = {
  '.intel_syntax': 'noprefix',
  '.text': null,
  '.globl': null,
  '.global': null,
};

/** Trả về null nếu directive hợp lệ (bỏ qua), hoặc thông báo lỗi. s đã lowercase + trim. */
function checkDirective(s: string): string | null {
  const sp = s.search(/\s/);
  const name = sp < 0 ? s : s.slice(0, sp);
  const arg = sp < 0 ? '' : s.slice(sp + 1).trim();
  if (!(name in IGNORED_DIRECTIVES)) {
    return `Directive '${name}' chưa được hỗ trợ (chỉ bỏ qua .intel_syntax noprefix, .text, .globl)`;
  }
  const need = IGNORED_DIRECTIVES[name];
  if (need !== null && arg !== need) return `Chỉ hỗ trợ '${name} ${need}'`;
  return null;
}

export function parseAsm(source: string): ParseResult {
  const errors: ParseError[] = [];
  const labels: Record<string, number> = {};
  const pending: { line: number; mnem: string; rest: string }[] = [];

  // ---- lượt 1: label + tách mnemonic ----
  source.split(/\r?\n/).forEach((rawLine, i) => {
    const lineNo = i + 1;
    const code = splitComment(rawLine).code;
    // `;` trong comment thì không sao; trong phần code là dấu ngăn lệnh của GAS -> báo lỗi.
    if (code.includes(';')) { errors.push({ line: lineNo, message: SEMICOLON_MSG }); return; }
    let s = code.trim().toLowerCase();
    let lm: RegExpMatchArray | null;
    while ((lm = s.match(LABEL_RE))) {
      const name = lm[1];
      if (REG_TABLE.has(name)) errors.push({ line: lineNo, message: `'${name}' là tên thanh ghi, không dùng làm label` });
      else if (name in labels) errors.push({ line: lineNo, message: `Label '${name}' bị định nghĩa lại` });
      else labels[name] = pending.length;
      s = s.slice(lm[0].length).trim();
    }
    if (s === '') return;
    if (s.startsWith('.')) {  // directive: không phải lệnh, không vào `lines`
      const err = checkDirective(s);
      if (err) errors.push({ line: lineNo, message: err });
      return;
    }
    const sp = s.search(/\s/);
    const mnem = sp < 0 ? s : s.slice(0, sp);
    const rest = sp < 0 ? '' : s.slice(sp + 1).trim();
    pending.push({ line: lineNo, mnem, rest });
  });

  // ---- lượt 2: toán hạng ----
  const code: Inst[] = [];
  const lines: string[] = [];
  const srcLine: number[] = [];
  for (const p of pending) {
    try {
      const ops = splitOperands(p.rest);
      const need = (n: number) => {
        if (ops.length !== n) throw new AsmError(`${p.mnem} cần ${n} toán hạng (đang có ${ops.length})`);
      };
      let inst: Inst;
      let text: string;
      const cond = JCC[p.mnem];
      if (p.mnem === 'hlt') {
        need(0); inst = { op: 'hlt' }; text = 'hlt';
      } else if (p.mnem === 'jmp' || cond !== undefined) {
        need(1);
        const t = parseOperand(ops[0]);
        let target: bigint;
        if (t.kind === 'label') {
          if (!(t.name in labels)) throw new AsmError(`Không tìm thấy label '${t.name}'`);
          target = BigInt(labels[t.name]);
        } else if (t.kind === 'imm') {
          target = t.imm;  // số = chỉ số lệnh (giống helpers jmp(n) trong C)
        } else throw new AsmError(`${p.mnem} chỉ nhận label hoặc chỉ số lệnh`);
        inst = cond !== undefined
          ? { op: 'jcc', cond, dst: { kind: 'imm', imm: target } }
          : { op: 'jmp', dst: { kind: 'imm', imm: target } };
        text = `${p.mnem} ${ops[0]}`;
      } else if (p.mnem === 'mov' || p.mnem === 'add' || p.mnem === 'sub' || p.mnem === 'cmp' || p.mnem === 'imul') {
        need(2);
        const { dst, src } = twoOps(p.mnem, parseOperand(ops[0]), parseOperand(ops[1]));
        inst = { op: p.mnem, dst, src };
        text = `${p.mnem} ${fmtOperand(dst)}, ${fmtOperand(src)}`;
      } else if (p.mnem === 'movzx') {
        need(2);
        const d = parseOperand(ops[0]), s = parseOperand(ops[1]);
        if (d.kind !== 'reg') throw new AsmError('movzx: đích phải là thanh ghi');
        if (s.kind !== 'reg' && s.kind !== 'mem') throw new AsmError('movzx: nguồn phải là thanh ghi hoặc bộ nhớ');
        if (s.kind === 'mem' && s.bits === undefined) throw new AsmError('movzx: cần ghi rõ byte/word trước [...]');
        const src = finalize(s, undefined) as Extract<Operand, { bits: Bits }>;
        if (src.bits >= d.bits) throw new AsmError(`movzx: nguồn (${src.bits}-bit) phải nhỏ hơn đích (${d.bits}-bit)`);
        const dst: Operand = { kind: 'reg', reg: d.reg, bits: d.bits };
        inst = { op: 'movzx', dst, src };
        text = `movzx ${fmtOperand(dst)}, ${fmtOperand(src)}`;
      } else if (p.mnem === 'lea') {
        need(2);
        const d = parseOperand(ops[0]), s = parseOperand(ops[1]);
        if (d.kind !== 'reg' || d.bits === 8) throw new AsmError('lea: đích phải là thanh ghi 16/32/64-bit');
        if (s.kind !== 'mem') throw new AsmError('lea: nguồn phải là địa chỉ [...]');
        const dst: Operand = { kind: 'reg', reg: d.reg, bits: d.bits };
        const src: Operand = { kind: 'mem', bits: d.bits, mem: s.mem };
        inst = { op: 'lea', dst, src };
        text = `lea ${fmtOperand(dst)}, ${fmtOperand(src).replace(/^\w+ /, '')}`;
      } else {
        throw new AsmError(`Lệnh '${p.mnem}' chưa được hỗ trợ (có: mov, movzx, lea, add, sub, cmp, imul, jmp, jcc, hlt)`);
      }
      code.push(inst);
      lines.push(text);
      srcLine.push(p.line);
    } catch (e) {
      if (e instanceof AsmError) errors.push({ line: p.line, message: e.message });
      else throw e;
    }
  }

  if (errors.length === 0 && code.length === 0) errors.push({ line: 1, message: 'Chương trình rỗng' });
  if (errors.length > 0) return { ok: false, errors: errors.sort((a, b) => a.line - b.line) };
  return { ok: true, program: { code, lines, srcLine, labels } };
}
