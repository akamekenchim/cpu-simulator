# Bước 2 — Khung trang + layout + design token + logo placeholder (+ engine song song)

**Đã làm (coder_main, commit 3488d35):**
- `web/ui/src/styles/tokens.css` — toàn bộ design token (màu, font, cỡ chữ clamp, spacing, radius, shadow, motion).
- `web/ui/src/styles/base.css` — reset, nền seigaiha SVG tự vẽ (data-URI), focus-visible.
- `web/ui/src/styles/layout.css` — grid 5 panel + dải Controls, 4 breakpoint (≥1600 / 1100–1599 / 760–1099 / <760).
- `web/ui/src/components/Logo.tsx` — **logo placeholder duy nhất**.
- `Header.tsx`, `Panel.tsx` (khung viền bạc + góc champagne + tiêu đề ◈), `Divider.tsx`, `icons.tsx` (SVG tự vẽ, `currentColor`).
- Xoá file mẫu của Vite (`App.css`, `index.css`, `assets/*`) — không phải code gốc.

**Song song (coder_hard):** `src/engine/*`, `src/hooks/useCpu.ts`, `src/utils/format.ts` — commit cùng Bước 3–4 khi build pass.

**Cách chạy:** `cd web/ui && npm run dev` → mở `http://localhost:5173`.

**Chỗ cần kiểm tra:** header gradient + sao nhấp nháy, logo "LOGO"; 5 panel có ◈ ở tiêu đề, hover viền hồng; thu/phóng cửa sổ để thấy 3 → 2 → 1 cột; trang không cuộn ngang.

**Quyết định:** Controls đặt trong một Panel cho đồng bộ khung; từ 1100px app cao đúng 1 màn hình, panel tự cuộn bên trong.

**Rủi ro:** gradient header hơi tối so với ref (chỉnh ở Bước 6); chiều cao header ước lượng 96px.
