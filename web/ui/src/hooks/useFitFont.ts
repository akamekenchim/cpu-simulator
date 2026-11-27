import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'

/**
 * Co giãn cỡ chữ giá trị (chuỗi `chars` ký tự mono) cho vừa bề rộng thật của phần tử `.stack-val` đầu tiên trong `ref`.
 * Ghi biến CSS `--val-fs` lên `ref`. Trần = font-size hiện tại của `ref`, sàn = `min` px.
 * Chỉ dùng cho StackPanel.
 */
export function useFitFont(ref: RefObject<HTMLElement | null>, chars: number, deps: unknown[], k = 0.64, min = 11) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      const val = el.querySelector<HTMLElement>('.stack-val')
      if (!val) return
      const max = parseFloat(getComputedStyle(el).fontSize) || 16
      const w = val.clientWidth
      el.style.setProperty('--val-fs', `${Math.max(min, Math.min(max, w / (chars * k))).toFixed(2)}px`)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}
