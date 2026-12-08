import type { Page } from '@playwright/test'

/** 覆盖手机 / 平板 / 笔记本 / 台式机，含断点两侧（320 与 768 是最容易爆的两档） */
export const VIEWPORTS = [
  { name: '320-phone-small', width: 320, height: 568 },
  { name: '390-phone', width: 390, height: 844 },
  { name: '414-phone-large', width: 414, height: 896 },
  { name: '768-tablet-portrait', width: 768, height: 1024 },
  { name: '834-tablet-air', width: 834, height: 1112 },
  { name: '1024-tablet-landscape', width: 1024, height: 768 },
  { name: '1440-laptop', width: 1440, height: 900 },
  { name: '1920-desktop', width: 1920, height: 1080 },
]

export type OverflowIssue = {
  type: 'scroll-x' | 'scroll-y' | 'clipped-x' | 'element-out'
  label: string
  detail: string
}

/**
 * 横向溢出检测。
 * 1) 文档级：scrollWidth > clientWidth 说明出现了横向滚动条
 * 2) 容器级：overflow-x 为 hidden 但内容更宽，说明内容被裁掉了（几何检测的经典盲区）
 * 3) 元素级：定位到最外层越界元素，方便直接改
 */
export async function auditOverflow(page: Page): Promise<OverflowIssue[]> {
  return page.evaluate(() => {
    const issues: OverflowIssue[] = []
    const doc = document.documentElement
    const vw = doc.clientWidth
    const vh = doc.clientHeight

    const desc = (el: Element) => {
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.') : ''
      return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls ? '.' + cls : ''}`
    }

    // 1) 文档级横向滚动
    if (doc.scrollWidth - vw > 1) {
      issues.push({
        type: 'scroll-x',
        label: 'documentElement',
        detail: `scrollWidth=${doc.scrollWidth} clientWidth=${vw} 溢出 ${doc.scrollWidth - vw}px`,
      })
    }

    const all = Array.from(document.querySelectorAll('body *')) as HTMLElement[]

    // 2) 被 overflow:hidden 裁掉的内容
    for (const el of all) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      if (cs.overflowX === 'hidden' && el.scrollWidth - el.clientWidth > 4 && el.clientWidth > 0) {
        issues.push({
          type: 'clipped-x',
          label: desc(el),
          detail: `内容宽 ${el.scrollWidth}px，容器宽 ${el.clientWidth}px，被裁 ${el.scrollWidth - el.clientWidth}px`,
        })
      }
    }

    // 3) 越界元素：只报「自身越界但父元素没越界」的最外层
    const overflowing = new Set<HTMLElement>()
    for (const el of all) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      if (r.right > vw + 1 || r.left < -1) overflowing.add(el)
    }
    // 元素若位于「本身没越界的横向滚动容器」内，是设计内的横向滑动，不算屏幕溢出
    const inScroller = (el: HTMLElement) => {
      let p = el.parentElement
      while (p && p !== document.documentElement) {
        const cs = getComputedStyle(p)
        if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') {
          const pr = p.getBoundingClientRect()
          if (pr.left >= -1 && pr.right <= vw + 1) return true
        }
        p = p.parentElement
      }
      return false
    }

    for (const el of overflowing) {
      const parent = el.parentElement
      if (parent && overflowing.has(parent)) continue
      if (inScroller(el)) continue
      const r = el.getBoundingClientRect()
      issues.push({
        type: 'element-out',
        label: desc(el),
        detail: `left=${Math.round(r.left)} right=${Math.round(r.right)} width=${Math.round(r.width)} vw=${vw}`,
      })
    }

    return issues.slice(0, 25)
  })
}

export type DialogIssue = {
  type: 'dialog-horizontal-out' | 'dialog-vertical-out' | 'dialog-not-centered-x' | 'dialog-not-centered-y' | 'overlay-overflow'
  label: string
  detail: string
}

/**
 * 弹窗检查：强制打开页面上所有 .modal / [role=dialog]，检查
 * - 面板是否超出视口
 * - 面板是否在视口居中（能装进视口时才判居中）
 * - 遮罩层自身是否因 width:100% + padding 而横向溢出
 */
export async function auditDialogs(page: Page): Promise<{ panelCount: number; issues: DialogIssue[] }> {
  await page.evaluate(() => {
    document.querySelectorAll('.modal').forEach((m) => {
      ;(m as HTMLElement).style.display = 'flex'
    })
  })
  await page.waitForTimeout(200)

  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth
    const vh = document.documentElement.clientHeight
    const issues: DialogIssue[] = []

    const desc = (el: Element) => {
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.') : ''
      return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls ? '.' + cls : ''}`
    }

    // 遮罩层自身溢出（.modal 是 width:100% + padding:20px，若 box-sizing 不是 border-box 会多出 40px）
    for (const overlay of Array.from(document.querySelectorAll('.modal')) as HTMLElement[]) {
      const cs = getComputedStyle(overlay)
      if (cs.display === 'none') continue
      const r = overlay.getBoundingClientRect()
      if (r.width === 0) continue
      if (r.right > vw + 1 || r.left < -1) {
        issues.push({
          type: 'overlay-overflow',
          label: desc(overlay),
          detail: `left=${Math.round(r.left)} right=${Math.round(r.right)} width=${Math.round(r.width)} vw=${vw} box-sizing=${cs.boxSizing}`,
        })
      }
    }

    // 弹窗面板
    const panels: HTMLElement[] = []
    const seen = new Set<Element>()
    const sel = '.modal-content, .modal-dialog-wrap, [role="dialog"], [aria-modal="true"]'
    for (const el of Array.from(document.querySelectorAll(sel)) as HTMLElement[]) {
      if (seen.has(el)) continue
      seen.add(el)
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      panels.push(el)
    }

    for (const el of panels) {
      const r = el.getBoundingClientRect()
      const label = desc(el)

      if (r.left < -1 || r.right > vw + 1) {
        issues.push({
          type: 'dialog-horizontal-out',
          label,
          detail: `left=${Math.round(r.left)} right=${Math.round(r.right)} width=${Math.round(r.width)} vw=${vw}`,
        })
      } else {
        const dx = Math.abs((r.left + r.right) / 2 - vw / 2)
        if (dx > 2) {
          issues.push({ type: 'dialog-not-centered-x', label, detail: `水平偏移 ${dx.toFixed(1)}px` })
        }
      }

      if (r.top < -1 || r.bottom > vh + 1) {
        issues.push({
          type: 'dialog-vertical-out',
          label,
          detail: `top=${Math.round(r.top)} bottom=${Math.round(r.bottom)} height=${Math.round(r.height)} vh=${vh}`,
        })
      } else {
        const dy = Math.abs((r.top + r.bottom) / 2 - vh / 2)
        if (dy > 2) {
          issues.push({ type: 'dialog-not-centered-y', label, detail: `垂直偏移 ${dy.toFixed(1)}px` })
        }
      }
    }

    return { panelCount: panels.length, issues }
  })
}
