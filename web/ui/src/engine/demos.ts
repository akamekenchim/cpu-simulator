// Demo programs as plain source text. WasmCpu.load(id) feeds `source` to the C assembler
// (api_load_source in web/api.c), exactly like a program the student types in.
// Demo 5 builds the stack frame by hand because the C core has no push/pop/call yet.

export interface DemoProgram {
  id: number;
  title: string;
  description: string;
  source: string;
  /** Giới hạn bước riêng cho bài (vd vòng vô hạn: 200 để thấy STEP_LIMIT sau vài giây). */
  stepLimit?: number;
}

export const DEMOS: DemoProgram[] = [
  {
    id: 0,
    title: 'Tổng 1..10 (vòng lặp, jle)',
    description: 'Cộng dồn ecx = 1..10 vào eax bằng vòng lặp cmp + jle; kết thúc eax = 55.',
    source: `# Tính 1 + 2 + ... + 10, kết quả ở eax
mov eax, 0          # tổng = 0
mov ecx, 1          # i = 1
loop:
    add eax, ecx    # tổng += i
    add ecx, 1      # i++
    cmp ecx, 10     # so sánh i với 10
    jle loop        # i <= 10 thì lặp tiếp
hlt
`,
  },
  {
    id: 1,
    title: 'Little-endian (mov dword, movzx byte)',
    description: 'Ghi 0x11223344 vào bộ nhớ rồi đọc từng byte: byte thấp (0x44) nằm ở địa chỉ thấp.',
    source: `# Little-endian: byte thấp nằm ở địa chỉ thấp
mov dword [0x1000], 0x11223344
movzx eax, byte [0x1000]   # eax = 0x44
movzx ecx, byte [0x1003]   # ecx = 0x11
hlt
`,
  },
  {
    id: 2,
    title: 'Cờ ZF/CF/OF khi tràn số',
    description: '0xFFFFFFFF + 1 bật ZF và CF (tràn không dấu); 0x7FFFFFFF + 1 bật OF (tràn có dấu).',
    source: `# Quan sát cờ sau mỗi phép cộng 32-bit
mov eax, -1           # eax = 0xFFFFFFFF
add eax, 1            # = 0 -> ZF=1, CF=1, OF=0
mov ecx, 0x7FFFFFFF   # số dương lớn nhất 32-bit
add ecx, 1            # = 0x80000000 -> OF=1, SF=1, CF=0
hlt
`,
  },
  {
    id: 3,
    title: 'Fault: đọc ngoài bộ nhớ',
    description: 'Đọc 4 byte tại 0xFFFE vượt quá 64 KiB: CPU báo MEM_OOB, rip đứng yên ở lệnh lỗi, eax vẫn = 7.',
    source: `# Bộ nhớ chỉ có 64 KiB (0x0000..0xFFFF)
mov eax, 7
mov eax, dword [0xFFFE]   # cần 4 byte 0xFFFE..0x10001 -> MEM_OOB
hlt
`,
  },
  {
    id: 4,
    title: 'Vòng vô hạn (step limit)',
    description: 'Lệnh jmp nhảy về chính nó mãi mãi; Run dừng lại vì vượt giới hạn số bước (STEP_LIMIT).',
    stepLimit: 200,
    source: `# Không bao giờ tới hlt
start:
    jmp start
`,
  },
  {
    id: 5,
    title: 'Stack frame (rbp, rsp, biến cục bộ)',
    description: 'Dựng khung stack thủ công: đặt rbp, hạ rsp 32 byte, lưu biến cục bộ ở [rbp-8], [rbp-16] rồi đọc lại.',
    source: `# Mô phỏng prologue/epilogue của một hàm (chưa có push/pop/call)
mov rsp, 0x8000            # đỉnh stack ban đầu
mov rbp, rsp               # rbp = khung của hàm
sub rsp, 32                # cấp 32 byte cho biến cục bộ
mov qword [rbp - 8], 100   # a = 100
mov qword [rbp - 16], 23   # b = 23
mov rax, 0x1122334455667788
mov qword [rsp], rax       # ô thấp nhất của khung
mov rax, qword [rbp - 8]   # rax = a
add rax, qword [rbp - 16]  # rax = a + b = 123
mov qword [rbp - 24], rax  # c = a + b
lea rdx, [rbp - 24]        # rdx = địa chỉ của c
mov rsp, rbp               # epilogue: thu hồi vùng biến cục bộ
hlt
`,
  },
];
