# CLAUDE.md — Quy tắc làm việc

## 1. Phạm vi truy cập (BẮT BUỘC)
- Chỉ đọc/ghi **bên trong thư mục làm việc hiện hành** (project root). Cấm truy cập, đọc, ghi, liệt kê bất kỳ đường dẫn nào ngoài nó (`~`, `/tmp`, `%TEMP%`, `C:\Users\...`, ổ đĩa khác, `..` vượt ra ngoài root).
- Được dùng `npm` để cài package **cục bộ** trong `web/` (`npm install`, `npx` cho tool trong project). Cấm cài global (`npm i -g`, `pip install` ra system). Dependency mới phải ghi lý do trong báo cáo.
- Không gọi mạng ngoài npm registry và `git push` lên remote của repo.
- `.gitignore` phải có `node_modules/`.

## 1b. Stack
- Web dùng **React + Vite** (TypeScript khuyến khích) trong `web/`.
- Agents trong `.claude/agents/`: `orchestrator` (điều phối, review, báo người dùng), `coder_hard`, `coder_main`, `runner`. Chỉ `runner` được commit/push lên `main`, và chỉ sau khi orchestrator duyệt.

## 2. File tạm
- Cần file tạm → tạo trong `./temp/` (ngay trong thư mục hiện hành).
- Đảm bảo `.gitignore` có dòng `temp/`. Nếu chưa có `.gitignore` thì tạo mới; nếu có rồi thì chỉ **thêm** dòng, không sửa/xoá dòng cũ.

## 3. Bảo vệ code gốc (TUYỆT ĐỐI)
- **Không xoá, đổi tên, di chuyển** bất kỳ file code gốc nào của người dùng (ví dụ `cpu.c`, `cpu.h`, file `.asm`, `.c`, `.h`, file cấu hình có sẵn).
- Không ghi đè toàn bộ file gốc. Nếu thật sự phải sửa file gốc (ví dụ thêm một hàm export cho web), chỉ sửa tối thiểu, và liệt kê chính xác file + dòng đã đổi trong báo cáo.
- Code mới đặt trong thư mục riêng (mặc định `web/`).
- Không dùng `rm -rf`, `git clean`, `git reset --hard`, `git checkout -- .` hay lệnh tương tự.

## 4. Cách chạy công việc
- Chạy **một mạch** đến hết. Không hỏi lại người dùng, **trừ khi** là quyết định nghiêm trọng: xoá/ghi đè dữ liệu, sửa file gốc theo cách lớn, đổi kiến trúc của code C, cài thứ gì ngoài project, hoặc yêu cầu mâu thuẫn nhau.
- Với quyết định nhỏ (màu, font, cấu trúc thư mục web, tên file): tự quyết, ghi lại lý do trong báo cáo.
- Chia việc thành các bước nhỏ, kiểm chứng được. Mỗi bước xong thì kiểm tra (chạy/mở/build) trước khi sang bước sau.

## 5. Báo cáo sau MỖI bước
Sau mỗi bước, in báo cáo theo đúng khuôn:

```
### Bước N — <tên bước>
**Đã làm:** <tóm tắt file tạo/sửa, kèm đường dẫn>
**Cách chạy:** <lệnh chính xác, chạy từ thư mục nào, mở URL nào>
**Chỗ cần bạn kiểm tra:** <danh sách cụ thể: màn hình/nút/trạng thái nào, kết quả mong đợi>
**Quyết định đã tự đưa ra:** <nếu có, kèm lý do>
**Rủi ro / việc còn dở:** <nếu có>
```

## 6. Hướng dẫn đọc code — `web/GUIDE.md`
- Tạo và cập nhật `web/GUIDE.md` sau mỗi bước, gồm:
  - Sơ đồ thư mục `web/` và vai trò từng file.
  - Luồng dữ liệu: từ trạng thái CPU (thanh ghi, cờ, bộ nhớ, stack) → giao diện.
  - Thứ tự nên đọc code (file nào trước, hàm nào là điểm vào).
  - Chỗ nào dễ sửa (theme, layout) và chỗ nào không nên đụng.
- Thêm `web/GUIDE.md` vào `.gitignore` (chỉ thêm dòng, không sửa dòng cũ).

## 7. Ngôn ngữ
- Báo cáo và GUIDE viết bằng tiếng Việt, giữ thuật ngữ kỹ thuật tiếng Anh (register, flag, stack, component...).
