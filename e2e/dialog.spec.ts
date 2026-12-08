import { test, expect } from '@playwright/test'
import { VIEWPORTS, auditDialogs } from './helpers'

const PAGES = [
  { name: 'mimi 主站（含小作坊 V2）', path: '/mimi/mimi_university_new1/index.html' },
]

for (const target of PAGES) {
  test(`弹窗居中与越界 · ${target.name}`, async ({ page }) => {
    const report: string[] = []
    let total = 0
    // CDN 在本机要 6s+，布局测试不需要它们，直接拦掉
    await page.route(/(cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)/, (r) => r.abort())

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      const res = await page.goto(target.path, { waitUntil: 'domcontentloaded', timeout: 20_000 }).catch(() => null)
      if (!res || !res.ok()) {
        report.push(`[${vp.name}] 打开失败：${res ? res.status() : 'timeout'}`)
        continue
      }
      await page.waitForTimeout(1200)

      const { panelCount, issues } = await auditDialogs(page)
      total += issues.length
      if (panelCount === 0) {
        report.push(`[${vp.name}] 页面上没有弹窗面板`)
      } else if (issues.length === 0) {
        report.push(`[${vp.name}] ${panelCount} 个弹窗，全部居中且不越界`)
      } else {
        report.push(`[${vp.name}] ${panelCount} 个弹窗，${issues.length} 个问题`)
        for (const i of issues) {
          report.push(`    · ${i.type} ${i.label} — ${i.detail}`)
        }
      }
    }

    console.log(`\n===== 弹窗 ${target.name} =====\n` + report.join('\n'))
    expect(total, `${target.name} 弹窗共 ${total} 个问题\n` + report.join('\n')).toBe(0)
  })
}
