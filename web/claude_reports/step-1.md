# Bước 1 — Scaffold + phân tích design_ref + mô hình dữ liệu

## Vibe đọc được từ `web/design_ref/` (10 ảnh)
1. Nền gần đen (#0b0b0f), panel xám than (#19191d) — tương phản cao, hợp phòng tối/máy chiếu.
2. Accent hồng nóng (#f0679a) dùng cho tiêu đề, nút chính, trạng thái "đang chọn"; dải header gradient hồng → đen.
3. Đường kẻ mảnh màu champagne/vàng đồng (#c9a68a) làm divider, có hình thoi ◈ ở giữa và quanh tiêu đề section.
4. Khung panel viền bạc đôi mảnh, góc có trang trí cong → chuyển thành border 1px + pseudo-element góc (SVG tự vẽ).
5. Nút dạng pill: filled gradient hồng (chính) và outline hồng (phụ); nút tròn icon.
6. Hoạ tiết sóng seigaiha rất mờ trên nền, sao lấp lánh nhỏ rải rác.
7. Font sans bo tròn, tiêu đề mảnh-to, nội dung đậm vừa; mật độ thông tin vừa phải, khoảng thở rộng.
8. Bo góc lớn (12–20px), bóng đổ sâu + glow hồng nhẹ khi hover/active.

## Chuyển thành design token (`web/ui/src/styles/tokens.css`)
| Nhóm | Token |
|---|---|
| Màu nền | `--c-bg #0b0b0f`, `--c-surface #19191d`, `--c-surface-2 #232328`, `--c-frame #8e8e98` (viền bạc), `--c-line-gold #c9a68a` |
| Accent | `--c-accent #f0679a`, `--c-accent-strong #e2477f`, `--c-accent-soft rgba(240,103,154,.16)`, `--g-header` gradient hồng→đen |
| Chữ | `--c-text #f5f1f4`, `--c-text-muted #a59fa8` |
| Ngữ nghĩa | `--c-changed #ffb547` (vàng cam — highlight giá trị vừa đổi), `--c-on` = accent (cờ bật), `--c-off #3a3a42`, `--c-danger #ff6b6b`, `--c-ok #6fd3a0` |
| Font | `--font-ui "Nunito"` (bo tròn, có tiếng Việt), `--font-mono "JetBrains Mono"` — cài qua `@fontsource` (offline) |
| Cỡ chữ | thang `clamp()` theo viewport: base 16px laptop → ~20px máy chiếu 1080p+ |
| Spacing | `--sp-1..8` = 4, 8, 12, 16, 24, 32, 48, 64px |
| Radius | `--r-sm 8px`, `--r-md 14px`, `--r-lg 20px`, `--r-pill 999px` |
| Bóng | `--sh-panel` (đen sâu), `--sh-glow` (glow hồng) |
| Chuyển động | `--t-fast 150ms`, `--t-med 250ms`, ease-out; tắt khi `prefers-reduced-motion` |

## Mô hình dữ liệu (bám `include/cpu.h` + `web/api.c`)
- `reg: bigint[16]` theo đúng thứ tự enum C: rax, rcx, rdx, rbx, rsp, rbp, rsi, rdi, r8..r15 (UI tự sắp lại thứ tự hiển thị).
- `rip: number` = **chỉ số lệnh** (giống `api_rip`, chưa phải địa chỉ byte).
- `flags {zf, sf, cf, of}`, `halted`, `fault` (tên giống `api_fault_name`), `steps`, `mem: Uint8Array(65536)`.
- `CpuEngine` interface: `listPrograms / load / reset / step / run / getState` ↔ map 1-1 sang `api_demo_* / api_load_demo / api_reset / api_step / api_run / api_reg_lo|hi, api_flags, api_mem_byte...`.

## Quyết định
- App Vite đặt ở `web/ui/` vì `web/index.html` là file gốc của bạn (không được ghi đè).
- Font cài cục bộ qua npm (`@fontsource/nunito`, `@fontsource/jetbrains-mono`) — không gọi CDN.
- Dùng `bigint` cho thanh ghi 64-bit (JS `number` mất chính xác > 2^53).
