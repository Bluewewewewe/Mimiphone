export interface ForumSection {
  id: string
  icon: string
  title: string
  subtitle: string
  color: string
  postCount: number
}

export interface ForumReply {
  id: string
  author: string
  avatar: string
  content: string
  time: string
  likes: number
}

export interface ForumPost {
  id: string
  sectionId: string
  title: string
  author: string
  avatar: string
  content: string
  time: string
  likes: number
  replies: ForumReply[]
}

export const FORUM_SECTIONS: ForumSection[] = [
  { id: 'chat', icon: '💬', title: '闲聊区', subtitle: '随便聊聊，今天发生了什么', color: '#8b5cf6', postCount: 128 },
  { id: 'help', icon: '🆘', title: '求助区', subtitle: '遇到问题，邻居们来帮忙', color: '#f59e0b', postCount: 46 },
  { id: 'share', icon: '🌸', title: '分享区', subtitle: '好吃的、好玩的、好看的', color: '#ec4899', postCount: 87 },
  { id: 'notice', icon: '📢', title: '公告栏', subtitle: '社区公告与活动通知', color: '#0ea5e9', postCount: 12 },
  { id: 'treehole', icon: '🌳', title: '树洞', subtitle: '说点只想被听见的话', color: '#10b981', postCount: 63 },
]

export const FORUM_POSTS: ForumPost[] = [
  {
    id: 'p1',
    sectionId: 'chat',
    title: '今晚有人一起看星星吗？',
    author: '小满',
    avatar: '🌙',
    content: '天气预报说今晚没有云，阳台上应该能看到很多星星。有人想一起吗？我带热可可。',
    time: '10 分钟前',
    likes: 23,
    replies: [
      { id: 'r1', author: '阿橘', avatar: '🍊', content: '我来我来！我带毯子。', time: '8 分钟前', likes: 4 },
      { id: 'r2', author: '小满', avatar: '🌙', content: '好呀，九点阳台见。', time: '5 分钟前', likes: 2 },
    ],
  },
  {
    id: 'p2',
    sectionId: 'chat',
    title: '楼下的桂花开了',
    author: '阿橘',
    avatar: '🍊',
    content: '早上出门闻到一阵桂花香，原来楼下那棵树开了。秋天真的来了。',
    time: '1 小时前',
    likes: 41,
    replies: [
      { id: 'r3', author: '小满', avatar: '🌙', content: '难怪今天风里甜甜的。', time: '40 分钟前', likes: 6 },
    ],
  },
  {
    id: 'p3',
    sectionId: 'help',
    title: '蛋糕烤塌了怎么办',
    author: '糖糖',
    avatar: '🍰',
    content: '第一次做戚风，出炉以后塌了一大截，还有救吗？在线等，挺急的。',
    time: '25 分钟前',
    likes: 8,
    replies: [
      { id: 'r4', author: '阿橘', avatar: '🍊', content: '塌了也能吃！切成块配奶油就是 trifle。', time: '18 分钟前', likes: 12 },
      { id: 'r5', author: '糖糖', avatar: '🍰', content: '好像有道理，我试试。', time: '10 分钟前', likes: 3 },
    ],
  },
  {
    id: 'p4',
    sectionId: 'share',
    title: '分享一个超好喝的芋泥配方',
    author: '阿橘',
    avatar: '🍊',
    content: '芋头蒸熟压泥，加一点牛奶和炼乳，最后铺一层椰奶冻，冷藏两小时。真的绝了。',
    time: '2 小时前',
    likes: 67,
    replies: [],
  },
  {
    id: 'p5',
    sectionId: 'notice',
    title: '本周六社区电影夜',
    author: '社区管理员',
    avatar: '📢',
    content: '本周六晚七点，中心广场放映《夏日大作战》，自带小板凳，免费入场。',
    time: '昨天',
    likes: 102,
    replies: [],
  },
  {
    id: 'p6',
    sectionId: 'treehole',
    title: '有点想家了',
    author: '匿名',
    avatar: '🌳',
    content: '今天加班到很晚，回家路上突然很想吃妈妈做的番茄炒蛋。就……随便说说。',
    time: '3 小时前',
    likes: 55,
    replies: [
      { id: 'r6', author: '匿名', avatar: '🌳', content: '抱抱你，明天给自己做一份吧。', time: '2 小时前', likes: 9 },
    ],
  },
]
