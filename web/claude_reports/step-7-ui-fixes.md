# Bước 7: Sửa lỗi giao diện theo phản hồi của giáo viên

Kiểm thử bằng Chrome headless (DevTools Protocol, script `cdp.mjs` trong thư mục temp) ở **1366×768, 1500×780, 1920×1080**, cả chế độ thường và máy chiếu. Orchestrator chấm cuối bằng số đo `getBoundingClientRect` / overflow và ảnh chụp.

## Lỗi đã sửa
| # | Lỗi | Cách sửa | Agent |
|---|---|---|---|
| 1 | Máy chiếu làm mất thông tin (Thanh ghi còn 3 dòng, CF/OF bị cắt, Bộ nhớ cắt ngang) | Máy chiếu dùng đúng lưới 1 màn hình, chữ chỉ tăng theo vw+vh (~12% ở 1366, ~22% ở 1920). Cờ 4 thẻ trên 1 hàng. Hàng Cờ/Ngăn xếp cao theo Cờ (Ngăn xếp `contain: size`, cuộn bên trong). Bộ nhớ tự chọn 16 hoặc 8 byte/hàng. Thanh ghi 2 cột, cỡ chữ co giãn theo bề rộng. Header và Điều khiển gọn lại (≤56px và ≤64px ở màn thấp) | coder_main A + B |
| 2 | "Vòng vô hạn" phải chờ ~8 phút | Bài này có `stepLimit: 200`. Thêm nút **⏭ Chạy tới cuối** (chạy ngay qua `engine.run(n)`, ↔ `api_run`) | coder_hard + B |
| 3 | "Dec có dấu" hiện 4294967281 thay vì −15 | Nút chọn **64 / 32 / 16 / 8 bit** (tên đổi theo: eax, ax, al...), kèm dòng phụ `eax = -15` khi 32 bit thấp là số âm | coder_hard + B |
| 4 | Số thứ tự gắn nhầm vào nhãn | Chương trình hiển thị theo dòng source: chỉ lệnh có số (= rip), nhãn và chú thích không có số. Highlight đúng lệnh sắp chạy | B (dùng `srcLine` do coder_hard cấp) |
| 5 | Phím tắt bị "nuốt" sau khi chọn bài | `blur()` ô chọn bài và thanh tốc độ | B |
| 6 | Chú thích bị ẩn khi chạy | Chú thích inline mờ ở cột phải (cắt bằng `…`, đủ nội dung trong tooltip), thêm hộp **"Dòng đang chạy"** ở đáy bảng Chương trình hiện toàn văn chú thích | B |
| 7 | Chữ khó đọc lúc nháy | Chỉ nháy viền/glow `--c-changed`, nền rất nhẹ, chữ sáng (#fff / #ffd58a) | A |

## Lỗi phát sinh trong lúc sửa (đã sửa)
- Vòng 1 cho máy chiếu cuộn cả trang → Cờ và Ngăn xếp bị đẩy ra ngoài màn hình (người dùng phát hiện). Đã bỏ, quay về lưới 1 màn hình.
- Ngăn xếp có dữ liệu làm phình hàng dưới, ép bảng Thanh ghi lại → dùng `contain: size`.
- Bảng Thanh ghi rơi về 1 cột ở 1366 máy chiếu / chế độ Dec → quyết định số cột chỉ dựa vào bề rộng.

## Bổ sung theo yêu cầu người dùng (vòng sau)
- **Comment `#` (GNU as)**: người dùng biên dịch bằng gcc với `.intel_syntax noprefix`, nên comment dùng `#` (xem `practice_asm/hello.asm`). Trong GAS, `;` là dấu ngăn cách lệnh nên parser báo lỗi kèm gợi ý dùng `#`. Các directive `.intel_syntax noprefix`, `.text`, `.globl` được bỏ qua để học sinh dán thẳng code gcc vào. Các demo đã đổi sang `#`. Helper dùng chung: `splitComment()` trong `engine/asm.ts` (coder_hard).
- **Đánh số mọi dòng source** (cả nhãn, comment, dòng trống ở giữa; bỏ dòng trống cuối file). Ô rip ghi "lệnh #2 · dòng 5", và hộp "Dòng đang chạy" ghi "Dòng 5 · lệnh #2" để không nhầm chỉ số lệnh với số dòng (coder_main).
- Cỡ chữ bảng Thanh ghi tính theo giá trị dài nhất đang hiển thị, nên chế độ "Có dấu" không còn bị co nhỏ.
- Duyệt lại toàn bộ bằng `temp/review.mjs` và `temp/src-test.mjs` (Chrome headless): đạt hết. Self-test engine: 42 PASS.

## Cách chạy / kiểm tra
`cd web/ui && npm run dev` → `http://localhost:5173`. Bật máy chiếu bằng nút tròn ở góc phải header.

## Việc còn lại
- Thư mục `temp/` bị chuyển sang `tests/temp/` trong lúc làm (không phải do agent nào); chờ người dùng xác nhận.
- `selftest.ts` hiện nằm trong `tests/temp/`.
