'use client'

import { useState, type CSSProperties } from 'react'
import { getAppIconSrc } from '@/lib/app-icons'

// 应用商店里的 APP 图标：与桌面主页读取同一套 public/images/apps/<appId>.png。
// PNG 缺失或加载失败时隐藏图片，露出 emoji 占位，容器尺寸不变、卡片布局不塌陷。
export default function AppIcon({
  appId,
  fallback,
  alt = '',
  className,
  style,
}: {
  appId: string
  fallback: string
  alt?: string
  className?: string
  style?: CSSProperties
}) {
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)

  return (
    <span
      className={className}
      style={{ position: 'relative', overflow: 'hidden', ...style }}
    >
      {!loaded && <span aria-hidden="true">{fallback}</span>}
      {!failed && (
        <img
          src={getAppIconSrc(appId)}
          alt={alt}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
        />
      )}
    </span>
  )
}
