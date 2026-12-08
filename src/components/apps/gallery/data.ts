export interface Album {
  id: string
  title: string
  description: string
  cover: string
  colors: [string, string]
  photoCount: number
}

export interface Photo {
  id: string
  title: string
  emoji: string
  colors: [string, string]
}

export const ALBUMS: Album[] = [
  {
    id: 'daily',
    title: '米米日常',
    description: '生活里的小片段',
    cover: '🌿',
    colors: ['#d7ecd9', '#a5d6a7'],
    photoCount: 18,
  },
  {
    id: 'trip',
    title: '夏日旅行',
    description: '海风、日出和冰汽水',
    cover: '🌊',
    colors: ['#cfe9f7', '#8fcbe8'],
    photoCount: 24,
  },
  {
    id: 'food',
    title: '好好吃饭',
    description: '每一顿都值得记录',
    cover: '🍰',
    colors: ['#fde8d8', '#f7c9a1'],
    photoCount: 12,
  },
  {
    id: 'pet',
    title: '毛孩子',
    description: '辛巴、大鱼和小十一',
    cover: '🐾',
    colors: ['#f3e8d8', '#dcc3a1'],
    photoCount: 31,
  },
]

const POOL: Array<[string, string, string]> = [
  ['清晨的阳台', '🌤️', '#fdf3d8'],
  ['楼下的桂花', '🌼', '#f7efcf'],
  ['一起做的晚饭', '🍲', '#fbe3d4'],
  ['下雨的窗', '🌧️', '#dbeaf5'],
  ['散步的傍晚', '🌇', '#fbd9cf'],
  ['沙发上的猫', '🐱', '#f0e6d8'],
  ['刚烤好的面包', '🍞', '#f8e8cf'],
  ['海边的日出', '🌅', '#fde0c9'],
  ['一杯热可可', '☕', '#e8d8cb'],
  ['书架一角', '📚', '#e5e6d8'],
  ['路边的花', '🌷', '#fbe0e8'],
  ['晚安灯光', '🌙', '#e0e2f2'],
]

export function photosOfAlbum(albumId: string): Photo[] {
  const album = ALBUMS.find((a) => a.id === albumId)
  const count = album ? Math.min(9, album.photoCount) : 6
  return Array.from({ length: count }).map((_, i) => {
    const item = POOL[(i + ALBUMS.findIndex((a) => a.id === albumId) * 3) % POOL.length]
    return {
      id: `${albumId}-${i}`,
      title: item[0],
      emoji: item[1],
      colors: [item[2], album ? album.colors[1] : '#d7ecd9'],
    }
  })
}
