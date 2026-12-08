export interface StoreAppItem {
  id: string
  name: string
  icon: string
  category: string
  version: string
  developer: string
  description: string
  status: 'published' | 'beta'
  installed?: boolean
}

// 应用商店一级页展示的数据（本地只读 mock，不依赖登录 / 后端接口）
export const STORE_APPS: StoreAppItem[] = [
  {
    id: 'mimicosmo',
    name: '米米课程表',
    icon: '📚',
    category: '学习',
    version: '1.2.0',
    developer: '米米宇宙',
    description: '大学课程表、成绩、校园生活一站式管理。',
    status: 'published',
    installed: true,
  },
  {
    id: 'miniworkshop',
    name: '迷你小作坊',
    icon: '🛠️',
    category: '社区',
    version: '0.9.3',
    developer: '米米宇宙',
    description: '开团、拼单、手作，和同好一起经营小作坊。',
    status: 'published',
    installed: true,
  },
  {
    id: 'forum',
    name: '社区论坛',
    icon: '🏘️',
    category: '社区',
    version: '2.1.0',
    developer: '米米宇宙',
    description: '和邻居们聊聊天，分享日常与心事。',
    status: 'published',
    installed: true,
  },
  {
    id: 'pickup',
    name: '米米请就位',
    icon: '🎭',
    category: '娱乐',
    version: '1.0.5',
    developer: '米米宇宙',
    description: '发帖组局，找到今晚一起玩的人。',
    status: 'published',
    installed: true,
  },
  {
    id: 'gallery',
    name: '米米相册',
    icon: '🖼️',
    category: '工具',
    version: '1.1.2',
    developer: '米米宇宙',
    description: '官方图库，照片可免费保存到手机。',
    status: 'published',
    installed: true,
  },
  {
    id: 'lpmi',
    name: 'LPMI测试',
    icon: '🌽',
    category: '娱乐',
    version: '1.0.0',
    developer: '米米宇宙',
    description: '人格测试，看看你是哪一颗小玉米。',
    status: 'beta',
  },
  {
    id: 'browser',
    name: '浏览器',
    icon: '🌐',
    category: '工具',
    version: '1.0.0',
    developer: '系统内置',
    description: '输入网址或搜索词，在小手机里浏览网页。',
    status: 'published',
    installed: true,
  },
  {
    id: 'shopping',
    name: '啪多多',
    icon: '🛍️',
    category: '购物',
    version: '3.2.1',
    developer: '啪多多',
    description: '米米币购物，和爸爸妈妈一起逛。',
    status: 'published',
    installed: true,
  },
]
