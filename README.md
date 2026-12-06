# CPU Mini x86

Trình mô phỏng CPU x86-64 thu nhỏ để học assembly: chạy từng lệnh và xem thanh ghi, cờ, bộ nhớ, stack thay đổi ngay trên màn hình.

**Dùng thử:** https://akamekenchim.github.io/cpu-simulator/

## Tính năng

- Chạy từng lệnh (Step), chạy liên tục (Run) hoặc chạy thẳng tới cuối.
- Tô sáng thanh ghi, cờ và ô nhớ vừa thay đổi.
- Có sẵn bài mẫu, hoặc tự viết ASM (cú pháp Intel) ngay trên trang.
- Chế độ máy chiếu cho lớp học.

Các lệnh hỗ trợ: `mov`, `movzx`, `lea`, `add`, `sub`, `imul`, `cmp`, `jmp`, các lệnh nhảy có điều kiện (`je`, `jle`, `ja`...) và `hlt`.
Có thông báo lỗi đầy đủ, các cờ OF, ZF, CF, SF.

## Chạy trên máy

Cần Node.js 20.19 trở lên.

```
cd web/ui
npm install
npm run dev
```

Mở http://localhost:5173/cpu-simulator/

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `src/`, `include/` | Lõi CPU và assembler viết bằng C |
| `tests/` | Test cho lõi C (`mingw32-make test`) |
| `web/api.c` | Lớp nối lõi C với web, build ra WebAssembly |
| `web/ui/` | Giao diện React + Vite |

## Cập nhật trang web

Mỗi lần push lên `main`, GitHub Actions tự build giao diện và đưa lên GitHub Pages. Actions không build lại lõi C: sau khi sửa lõi, chạy `mingw32-make web` (cần emsdk) rồi commit `sim.js` và `sim.wasm` trong `web/ui/src/engine/wasm/`.
