export interface PickupPost {
  id: string
  author: string
  avatar: string
  title: string
  content: string
  time: string
  likes: number
  replies: number
  tag: string
}

export const PICKUP_POSTS: PickupPost[] = [
  {
    id: 'k1',
    author: '阿橘',
    avatar: '🍊',
    title: '今晚八点，有人一起开黑吗？',
    content: '缺两个队友，脾气好就行。输赢不重要，开心最重要。',
    time: '12 分钟前',
    likes: 18,
    replies: 6,
    tag: '组局',
  },
  {
    id: 'k2',
    author: '小满',
    avatar: '🌙',
    title: '周末去海边看日出，拼车',
    content: '周六凌晨四点出发，还差两个位置。油费 AA，带件外套。',
    time: '1 小时前',
    likes: 32,
    replies: 9,
    tag: '出行',
  },
  {
    id: 'k3',
    author: '糖糖',
    avatar: '🍰',
    title: '想找人一起学做面包',
    content: '买了厨师机一直闲置，有没有同样想学的小伙伴，可以周末一起研究。',
    time: '3 小时前',
    likes: 21,
    replies: 4,
    tag: '兴趣',
  },
  {
    id: 'k4',
    author: '阿橘',
    avatar: '🍊',
    title: '楼下新开的咖啡店有人去过吗',
    content: '看起来装修很舒服，想找个人一起去踩雷或者种草。',
    time: '昨天',
    likes: 14,
    replies: 2,
    tag: '探店',
  },
]
