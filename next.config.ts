import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // outputFileTracingRoot: path.resolve(__dirname, '../../'),  // Uncomment and add 'import path from "path"' if needed
  /* config options here */
  allowedDevOrigins: ['*.dev.coze.site'],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*',
        pathname: '/**',
      },
    ],
  },
  // 有用户反馈「复制网址打开跳到了色情站」。查下来不是站点被黑，
  // 是 mimicosmos.com 解析在 Fly 新加坡，属于跨境流量，国内链路上
  // 被人做了 BGP 路由劫持 / DNS 投毒，把访问导去黑产落地页。
  // 这种事站点没法完全挡，但把下面几个头补齐能少挨一半打：
  //   - HSTS：告诉浏览器这站只准走 https，堵死 http 明文那段的 302 注入
  //   - nosniff / Referrer-Policy：顺手补的基础项
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains',
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-DNS-Prefetch-Control', value: 'off' },
        ],
      },
    ];
  },
};

export default nextConfig;
