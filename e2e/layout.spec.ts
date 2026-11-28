import { test, expect } from '@playwright/test'
import { VIEWPORTS, auditOverflow } from './helpers'

const PAGES = [
  { name: 'mimi 主站（含小作坊 V2）', path: '/mimi/mimi_university_new1/index.html' },
  { name: 'mimi 入口页', path: '/mimi/index.html' },
]

for (const target of PAGES) {
  test(`布局溢出 · ${target.name}`, async ({ page }) => {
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

      const issues = await auditOverflow(page)
      total += issues.length
      if (issues.length === 0) {
        report.push(`[${vp.name}] OK`)
      } else {
        report.push(`[${vp.name}] ${issues.length} 个问题`)
        for (const i of issues) {
          report.push(`    · ${i.type} ${i.label} — ${i.detail}`)
        }
      }
    }

    console.log(`\n===== ${target.name} =====\n` + report.join('\n'))
    expect(total, `${target.name} 共 ${total} 个布局问题\n` + report.join('\n')).toBe(0)
  })
}
