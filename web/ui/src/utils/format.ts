// Hàm định dạng số cho UI. Giá trị thanh ghi là bigint uint64.

const MASK64 = (1n << 64n) - 1n;

/** Hex không tiền tố, đệm 0 tới `digits` ký tự, chữ hoa. Số âm -> bù hai 64-bit. */
export function hex(v: bigint | number, digits = 0): string {
  let b = typeof v === 'bigint' ? v : BigInt(Math.trunc(v));
  if (b < 0n) b &= MASK64;
  return b.toString(16).toUpperCase().padStart(digits, '0');
}

/** 64-bit hex nhóm 4 ký tự: 0x37 -> "0000_0000_0000_0037". */
export function hex64Grouped(v: bigint): string {
  const s = hex(v & MASK64, 16);
  return `${s.slice(0, 4)}_${s.slice(4, 8)}_${s.slice(8, 12)}_${s.slice(12, 16)}`;
}

/** Diễn giải `bits` bit thấp của v như số có dấu (bù hai):
 *  toSignedDec(4294967281n, 32) = "-15" (eax sau `mov eax,-5; imul eax,3`). */
export function toSignedDec(v: bigint, bits = 64): string {
  return BigInt.asIntN(bits, v).toString(10);
}

/** Diễn giải `bits` bit thấp của v như số không dấu. */
export function toUnsignedDec(v: bigint, bits = 64): string {
  return BigInt.asUintN(bits, v).toString(10);
}

/** 1 byte -> "0A". */
export function byteHex(b: number): string {
  return (b & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

// ---------------- Độ rộng thanh ghi (64/32/16/8 bit) ----------------

export type RegWidth = 64 | 32 | 16 | 8;

// Thứ tự = REG_NAMES (enum Reg trong include/cpu.h). Tên khớp reg_name() trong src/disasm.c.
// Hàng: [64, 32, 16, 8]. Không import từ engine để utils không phụ thuộc engine.
const REG_ALIASES: readonly (readonly [string, string, string, string])[] = [
  ['rax', 'eax', 'ax', 'al'],
  ['rcx', 'ecx', 'cx', 'cl'],
  ['rdx', 'edx', 'dx', 'dl'],
  ['rbx', 'ebx', 'bx', 'bl'],
  ['rsp', 'esp', 'sp', 'spl'],
  ['rbp', 'ebp', 'bp', 'bpl'],
  ['rsi', 'esi', 'si', 'sil'],
  ['rdi', 'edi', 'di', 'dil'],
  ...[8, 9, 10, 11, 12, 13, 14, 15].map(
    (n) => [`r${n}`, `r${n}d`, `r${n}w`, `r${n}b`] as const,
  ),
];

const WIDTH_COL: Record<RegWidth, number> = { 64: 0, 32: 1, 16: 2, 8: 3 };

/** Tên thanh ghi theo độ rộng: regName(0, 32) = "eax", regName(8, 8) = "r8b". */
export function regName(index: number, bits: RegWidth): string {
  const row = REG_ALIASES[index];
  if (!row) return `r?${index}`;
  return row[WIDTH_COL[bits]];
}

/** Giữ `bits` bit thấp (kết quả không âm). */
export function truncate(v: bigint, bits: RegWidth): bigint {
  return BigInt.asUintN(bits, v);
}

/** Hex của `bits` bit thấp, đủ bits/4 chữ số, nhóm 4 bằng "_":
 *  hexW(0x1234567n, 32) = "0123_4567", hexW(0xABn, 8) = "AB". */
export function hexW(v: bigint, bits: RegWidth): string {
  const s = hex(truncate(v, bits), bits / 4);
  return s.match(/.{1,4}/g)!.join('_');
}
