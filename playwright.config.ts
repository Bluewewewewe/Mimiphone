import { defineConfig, devices } from '@playwright/test'

/**
 * 布局 / 弹窗检查配置。
 *
 * 不内置 webServer —— 服务由外部启动，用 BASE_URL 指定目标，
 * 避免测试进程误连到正在跑的 dev server（那会测到别的分支却显示通过）。
 *
 * 跑法一（完整站，需要能起 Next 服务）：
 *   pnpm dev            # 5000 端口
 *   pnpm test:layout
 *
 * 跑法二（只测 public 下的静态页面，不需要 node_modules 起服务）：
 *   python3 -m http.server 4321 --directory public
 *   BASE_URL=http://127.0.0.1:4321 pnpm test:layout
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: process.env.BASE_URL || 'http://127.0.0.1:5000',
    trace: 'off',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})
