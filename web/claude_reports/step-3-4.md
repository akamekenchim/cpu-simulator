# Bước 3 + 4 — Engine mock + thanh ghi, cờ, mã ASM, bộ nhớ, stack

Gộp Bước 3 và 4 vào một lượt vì cả hai cùng sửa `App.tsx`; tách làm hai commit thì commit giữa sẽ không build được.

## Engine (coder_hard)
- `src/engine/types.ts`: hợp đồng dữ liệu (`CpuState`, `CpuEngine`, `StateDiff`...), bám `include/cpu.h` và `web/api.c`.
- `src/engine/mockCpu.ts`: interpreter JS port từ C (`alu.c` cho cờ, `exec.c`, `run.c`). Hỗ trợ mov, movzx, lea, add, sub, cmp, imul, jmp, jcc, hlt.
- `src/engine/asm.ts`: parser cú pháp Intel, có label, báo lỗi tiếng Việt theo số dòng.
- `src/engine/demos.ts`: 6 demo. Id 0–4 khớp `build_demo()` trong `api.c`, id 5 là "Stack frame".
- `src/engine/diff.ts`, `src/utils/format.ts`.
- `src/engine/index.ts`: `createEngine()` là chỗ **duy nhất** cần đổi khi chuyển sang WASM.
- `src/hooks/useCpu.ts`: state, diff, timer Run/Pause.
- Self-test (`temp/selftest.ts`): 12/12 PASS. Ví dụ: tổng 1..10 cho rax=55; demo cờ cho ZF/CF rồi OF đúng; demo fault cho MEM_OOB tại rip=1; vòng vô hạn cho STEP_LIMIT.

## Component (coder_main)
- `RegistersPanel`: thứ tự rax, rbx, rcx, rdx, rsi, rdi, rsp, rbp, r8–r15, còn rip tách riêng. Có nút gạt Hex / Dec có dấu / Dec không dấu. Thanh ghi vừa đổi được viền vàng và nháy.
- `FlagsPanel`: 4 "đèn" ZF, SF, CF, OF kèm giải thích tiếng Việt.
- `CodePanel`: số thứ tự lệnh, dòng `rip` có ▶ và tự cuộn theo. Hiện badge HLT khi dừng, banner fault khi lỗi.
- `MemoryPanel`: hex dump 16 byte/hàng, cửa sổ 256 byte, ô nhập địa chỉ, nút nhanh và ◀ ▶. Tự nhảy tới byte vừa ghi.
- `StackPanel`: ô qword, địa chỉ cao ở trên, có nhãn `rsp ▶` / `rbp ▶` và offset theo rbp.

## Cách chạy
`cd web/ui && npm run dev`. Chọn demo trong select, bấm **Step** (đã tạm nối ở bước này).

## Đề xuất cho C/WASM (chưa làm, chỉ ghi lại)
1. `api_fault_name` còn thiếu case BAD_WIDTH / BAD_OPERAND / BAD_OPCODE.
2. Thêm `api_load_source(const char*)` để nạp chương trình từ text (hiện chỉ mock có `loadSource`).
3. Thêm push/pop/call/ret. Demo stack hiện đang dựng khung thủ công bằng mov/sub.
4. Thêm `api_mem_ptr()` để JS đọc thẳng `HEAPU8`, thay vì gọi `api_mem_byte` 65 536 lần.
5. `fmt_inst` in nhãn nhảy dạng `L<n>`, còn mock in tên label, nên text sẽ hơi khác nhau giữa hai engine.
6. Thêm demo "Stack frame" (id 5) vào `api.c` nếu muốn giữ đồng bộ.
