export interface ShopProduct {
  id: string
  name: string
  emoji: string
  price: number
  category: '服装' | '家居' | '数码' | '食品' | '礼物' | '其他'
  sales: number
  colors: [string, string]
}

export const SHOP_PRODUCTS: ShopProduct[] = [
  { id: 's1', name: '软绵绵家居服', emoji: '🧸', price: 89, category: '服装', sales: 326, colors: ['#fde8d8', '#f7c9a1'] },
  { id: 's2', name: '奶油色小台灯', emoji: '💡', price: 59, category: '家居', sales: 208, colors: ['#fdf3d8', '#f5dfa8'] },
  { id: 's3', name: '无线蓝牙耳机', emoji: '🎧', price: 199, category: '数码', sales: 154, colors: ['#e3f2fd', '#b3d9f2'] },
  { id: 's4', name: '手工曲奇礼盒', emoji: '🍪', price: 45, category: '食品', sales: 512, colors: ['#f3e8d8', '#dcc3a1'] },
  { id: 's5', name: '向日葵小花束', emoji: '🌻', price: 66, category: '礼物', sales: 98, colors: ['#fdf6d8', '#f2e08a'] },
  { id: 's6', name: '亚麻抱枕', emoji: '🛋️', price: 39, category: '家居', sales: 267, colors: ['#eaf4ec', '#c5e2c9'] },
  { id: 's7', name: '草莓味气泡水', emoji: '🍓', price: 12, category: '食品', sales: 863, colors: ['#fde8f1', '#f8c8dc'] },
  { id: 's8', name: '迷你拍立得', emoji: '📷', price: 299, category: '数码', sales: 76, colors: ['#ede8f8', '#cbb8ec'] },
]

export const CATEGORIES = ['全部', '服装', '家居', '数码', '食品', '礼物', '其他'] as const
