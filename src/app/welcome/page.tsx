import Link from 'next/link'
import styles from './welcome.module.css'

// 移动端安全区适配说明：
// viewport-fit=cover 已在根布局 src/app/layout.tsx 的 viewport 导出中统一开启，
// 因此本页样式里的 env(safe-area-inset-*) 能取到真实安全区数值，
// 避免底部手势栏遮挡「进入米米宇宙」按钮。

/**
 * 欢迎启动页（项目默认首页），页面只做展示 + 一个跳转按钮，无任何登录/表单逻辑。
 *
 * 图片说明（需手动上传，代码只预留相对路径）：
 *   目录：public/images/welcome/
 *   文件：mimi-hero.png
 *   引用路径：/images/welcome/mimi-hero.png
 *   要求：透明背景的竖版合成图（三个角色头像 + 鱼气泡 + 闪电气泡 +
 *         星星 + 黑色不规则装饰块），不要包含底部按钮。
 *   说明：插画是一个整体容器，随窗口等比缩放；如需单独微调某个装饰，
 *         可将其拆成独立 PNG 后在此容器内绝对定位。
 */
export default function WelcomePage() {
  return (
    <main className={styles.page}>
      <div className={styles.inner}>
        {/* 插画层：纯装饰，无点击事件 */}
        <div className={styles.hero}>
          <div
            className={styles.heroImage}
            role="img"
            aria-label="米米宇宙角色插画"
          />
        </div>

        {/* 页面唯一交互按钮 */}
        <div className={styles.action}>
          {/*
           * 跳转逻辑：目标为登录页 /login。
           * 方案 A（默认实现，可返回欢迎页）：使用 <Link> 默认 push 导航，
           *        会在浏览器历史中新增一条记录，登录页点「返回」可回到欢迎页。
           * 方案 B（不可返回）：把 <Link> 换成 useRouter().replace('/login')，
           *        或用 <Link replace href="/login">，历史记录被替换，返回将跳过欢迎页。
           */}
          <Link href="/login" className={styles.button}>
            进入米米宇宙
          </Link>
        </div>
      </div>
    </main>
  )
}
