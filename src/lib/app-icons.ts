// 桌面主页与应用商店共用的 APP 图标来源。
// 约定：图标资源统一放在 public/images/apps/<appId>.png，
// 只要替换同名 PNG，桌面主页与应用商店会同步更新。
export const APP_ICON_DIR = '/images/apps'

export function getAppIconSrc(appId: string): string {
  return `${APP_ICON_DIR}/${appId}.png`
}
