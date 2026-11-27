# Lộ trình — các việc CHƯA làm

> Trạng thái: chỉ là kế hoạch. Chưa sửa code C hay UI cho bất kỳ mục nào dưới đây.

## 1. Học sinh tự viết code ASM (ưu tiên cao)

**Hiện trạng:** C đã có phần *thông dịch* (`cpu_step` / `cpu_run` trong `src/run.c`, `src/exec.c`). Phần còn thiếu là *assembler / parser*: chuyển text thành `Inst[]`. `web/api.c` hiện chỉ nạp được các demo viết cứng trong `build_demo()`.

```
"add eax, ecx" ──[parser: CHƯA CÓ]──▶ Inst ──[cpu_step: ĐÃ CÓ]──▶ trạng thái CPU
```

**Hướng chọn:** viết parser bằng C (`src/asm.c`, `include/asm.h`). Lý do: logic ở một chỗ, test được bằng `tests/`, bản native và bản web dùng chung. Có thể port từ bản JS tham khảo `web/ui/src/engine/asm.ts`.
*(Phương án B, không chọn: giữ parser JS rồi đẩy `Inst[]` đã mã hoá vào WASM qua `api_load_insts(ptr, n)`. Cách này nhanh hơn nhưng phải tự khớp layout struct, dễ vỡ khi struct đổi.)*

**Việc cần làm:**
- [ ] Tách dòng thành mnemonic + toán hạng: thanh ghi 64/32/16/8, immediate (dec, hex, âm), bộ nhớ `byte|word|dword|qword [base + index*scale ± disp]`.
- [ ] Label và comment `;`. Parse 2 lượt: lượt 1 thu thập label, lượt 2 thay tên label thành chỉ số lệnh.
- [ ] Báo lỗi theo dòng, bằng tiếng Việt: lệnh không hỗ trợ, sai số toán hạng, kích thước không khớp, mem-mem, thiếu kích thước bộ nhớ, hằng số tràn, label không tồn tại hoặc trùng.
- [ ] Bảng ánh xạ lệnh i → dòng source, để highlight đúng dòng học sinh gõ.
- [ ] `fmt_inst` in tên label thay cho `L<n>` (hoặc giữ bảng label để UI tự hiển thị).
- [ ] API cho web trong `web/api.c`: `api_load_source(const char *src)` trả về số lỗi, kèm `api_error_count / api_error_line(i) / api_error_msg(i)` và `api_inst_src_line(i)`.
- [ ] Test trong `tests/`: chương trình hợp lệ, từng loại lỗi, label nhảy tới/lui.
- [ ] Phía UI: viết `WasmCpu.loadSource()` gọi `api_load_source`. Nút "✎ Sửa code" đã có sẵn, không cần sửa component.

## 2. Lệnh stack: push / pop / call / ret

- [ ] Thêm opcode trong `include/inst.h` và xử lý trong `src/exec.c`.
- [ ] Đặt rsp khởi đầu (vd 0x8000) khi nạp chương trình. Hiện `cpu_init` để rsp = 0.
- [ ] Sửa demo "Stack frame" sang dùng push/pop/call/ret thay vì dựng khung thủ công bằng mov/sub.

## 3. Nối UI với WASM thật

- [ ] Viết `web/ui/src/engine/wasmCpu.ts` (`implements CpuEngine`), đổi một dòng trong `engine/index.ts`. Cách map hàm xem `web/GUIDE.md` mục 4.
- [ ] `api_mem_ptr()` để JS đọc thẳng `HEAPU8` thay vì gọi `api_mem_byte` 65 536 lần mỗi bước.
- [ ] `api_fault_name`: thêm case BAD_WIDTH / BAD_OPERAND / BAD_OPCODE.
- [ ] Thêm demo "Stack frame" (id 5) vào `api.c` cho đồng bộ với mock.
- [ ] Đưa `sim.js` / `sim.wasm` vào `web/ui/public/` lúc build (script copy hoặc sửa target `make web`).

## 4. UI còn dở (nhỏ)

- [ ] Kiểm tra bằng mắt trên trình duyệt thật: laptop và máy chiếu 1920px+.
- [ ] Lint warning `MemoryPanel.tsx:18` (setState trong effect).
- [ ] (Tuỳ chọn) theme sáng `[data-theme="light"]` cho phòng học nhiều ánh sáng.
