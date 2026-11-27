# Bước 5 + 6 — Điều khiển, soạn code và hoàn thiện

Bước 5 và 6 được gộp vào một lượt vì cùng sửa các file ControlBar, Header, tokens và layout.

**Đã làm (coder_main):**
- Tạo `components/ControlBar.tsx` (+css): các nút Step, Run, Pause, Reset; select chọn demo kèm mô tả; thanh trượt tốc độ 50–1500ms; chip trạng thái (Sẵn sàng / Đang chạy / Tạm dừng / HLT / Lỗi) có `aria-live`; bộ đếm lệnh; phím tắt `S`/`F10` = Step, `R`/`F5` = Run/Pause, `Esc` = Pause.
- `CodePanel`: thêm nút "✎ Sửa code". Bấm vào sẽ mở textarea, nút "Nạp chương trình" gọi `loadSource`. Nếu có lỗi thì hiện "Dòng N: ..." màu đỏ. Chế độ xem hiển thị cả label.
- `Header`: gradient hồng tươi chuyển sang đen giống ref. Thêm nút **chế độ máy chiếu** (`data-projector="on"`): chữ to hơn khoảng 25%, viền highlight dày hơn, trạng thái lưu vào `localStorage`.
- Layout chuyển sang flex column, không còn phụ thuộc vào chiều cao header ước lượng. Có focus ring hồng, hover glow, và nhích nút lên 1px khi hover.

**Cách chạy:** `cd web/ui && npm run dev`, mở `http://localhost:5173`.

**Chỗ cần bạn kiểm tra:**
1. Demo "Tổng 1..10": bấm Run → khi dừng hiện chip "Đã dừng (HLT)", rax = 55; các nút Run/Step bị disable; bấm Reset thì mọi highlight biến mất.
2. Demo vòng vô hạn: kéo tốc độ sang nhanh nhất rồi Run → hiện "Lỗi: STEP_LIMIT" sau 10 000 lệnh.
3. Demo "Stack frame": bấm Step dần → StackPanel hiện các nhãn `rsp ▶`/`rbp ▶`, MemoryPanel tự nhảy tới byte vừa ghi.
4. Bấm "✎ Sửa code", gõ sai một lệnh → hiện lỗi theo số dòng. Sửa đúng rồi Nạp → chạy được.
5. Bật nút máy chiếu, thu nhỏ và phóng to cửa sổ (≥1600 / 1100 / 760 px) → trang không bị cuộn ngang.

**Quyết định đã tự đưa ra:** thanh trượt kéo sang phải là nhanh hơn; thêm token `--hl-w` và `--fs-base-proj`; chương trình nạp từ source được hiển thị là một option tạm trong select.

**Rủi ro / việc còn dở:**
- Lint còn 1 warning (`MemoryPanel.tsx:18`, gọi setState trong effect để tự nhảy tới byte vừa ghi). Không gây lỗi.
- Phần giao diện chưa ai xem bằng mắt trên trình duyệt thật. Các agent chỉ chạy được build, lint và self-test.
