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

/** Diễn giải `bits` bit thấp của v như số có dấu (bù hai). */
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
