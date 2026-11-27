# Bước 9 — Bảng Ngăn xếp, tô sáng ô nhớ vừa đọc, test engine trong repo

## Lỗi người dùng báo → cách sửa
| # | Lỗi | Sửa | Agent |
|---|---|---|---|
| 1 | Ngăn xếp chỉ thấy ~4 dòng, phải cuộn tìm rsp/rbp; Thanh ghi thừa ~40%, Bộ nhớ chiếm gần hết cột phải | Bố cục 3 cột độc lập: cột giữa Thanh ghi + Cờ cao theo nội dung; cột phải Bộ nhớ / Ngăn xếp **chia đôi khi rsp ≠ 0**, khi rsp = 0 Ngăn xếp thu gọn. Ngăn xếp hiển thị từ `max(rsp,rbp)+8` xuống dưới `rsp` | coder_main (A) |
| 2 | "rsp ▶rbp▶" đè lên địa chỉ khi trỏ cùng ô | Cột nhãn bề rộng cố định; trùng ô thì gộp `rsp=rbp ▶`. Ẩn cột offset khi rbp = 0 (trước hiện `rbp+32768` vô nghĩa) | A |
| 3 | Giá trị Stack mất dấu `_` | Luôn `0000_0000_0000_0064` như bảng Thanh ghi; cỡ chữ tự co giãn theo bề rộng (`hooks/useFitFont.ts`) | A |
| 4 | Ô nhớ đang được **đọc** không sáng | Engine ghi nhận `access = {reads, writes}` của lệnh vừa chạy (`lea` không tính là đọc). Byte vừa đọc tô **xanh**, vừa ghi tô **vàng**, có chú giải; ô Stack tương tự; Bộ nhớ tự nhảy + cuộn hàng vừa truy cập vào giữa khung | coder_hard (engine), A (UI) |

## Test engine đưa vào repo
`temp/` bị dọn làm mất self-test → chuyển thành `web/ui/tests/engine.test.ts` (90 test, `node:test`, không dependency), chạy `cd web/ui && npm test`. Phủ demo, ngữ nghĩa lệnh theo `alu.c`/`exec.c`, parser, format, truy cập bộ nhớ, hợp đồng engine.

## Số đo (Chrome headless; 1366×768, 1500×780, 1920×1080; thường + máy chiếu)
- Stack: rsp và rbp nằm trọn trong khung ở cả 12 bước của bài Stack frame; cỡ chữ giá trị 15px (1366 máy chiếu) → 23px (1920 máy chiếu); không tràn ngang.
- Ô đọc: `mov rax, qword [rbp-8]` → 8 byte 0x7FF8.. + ô `rbp-8` xanh; `lea` → không có; bài 1 `movzx eax, byte [0x1000]` → đúng 1 byte.
- Trang không cuộn ở mọi trường hợp; không gây hồi quy (phím tắt, Chạy tới cuối, comment `#`, máy chiếu).

## Đề xuất cho C (chưa làm)
`api_last_access_count/addr/size/kind` trong `web/api.c`, điền từ `mem_read`/`mem_write` (cần hook nhỏ trong `mem.c`, vd `#ifdef WEB_API`) để bản WASM cũng tô được ô vừa đọc.
