'use client'

import { useState } from 'react'
import { AppShell, Card, Pill, ScrollArea, C } from '../shared'
import { CATEGORIES, SHOP_PRODUCTS, ShopProduct } from './data'

interface CartLine {
  product: ShopProduct
  qty: number
}

// 啪多多 · 一级页面：商城首页（购物车为页面内浮层，与原仓库一致）
export default function ShoppingApp({ onBack }: { onBack: () => void }) {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('全部')
  const [cart, setCart] = useState<CartLine[]>([])
  const [showCart, setShowCart] = useState(false)
  const [balance] = useState(520)
  const [toast, setToast] = useState('')

  const list =
    category === '全部' ? SHOP_PRODUCTS : SHOP_PRODUCTS.filter((p) => p.category === category)

  const addToCart = (product: ShopProduct) => {
    setCart((prev) => {
      const found = prev.find((l) => l.product.id === product.id)
      if (found) {
        return prev.map((l) =>
          l.product.id === product.id ? { ...l, qty: l.qty + 1 } : l
        )
      }
      return [...prev, { product, qty: 1 }]
    })
    setToast(`已加入购物车：${product.name}`)
    setTimeout(() => setToast(''), 1600)
  }

  const total = cart.reduce((s, l) => s + l.product.price * l.qty, 0)
  const count = cart.reduce((s, l) => s + l.qty, 0)

  return (
    <AppShell background="#fff7f7">
      <div
        style={{
          flexShrink: 0,
          padding: '10px 12px',
          background: 'linear-gradient(135deg,#dc2626,#b91c1c)',
          color: '#fff',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <button
          onClick={onBack}
          aria-label="返回"
          style={{ background: 'none', border: 'none', color: '#fff', fontSize: 20, cursor: 'pointer' }}
        >
          ‹
        </button>
        <span style={{ fontSize: 17, fontWeight: 800, letterSpacing: 2, flex: 1 }}>🛒 啪多多</span>
        <span style={{ fontSize: 11 }}>🪙 {balance}</span>
        <button
          onClick={() => setShowCart(true)}
          style={{
            background: 'rgba(255,255,255,0.2)',
            border: 'none',
            color: '#fff',
            borderRadius: 14,
            padding: '4px 10px',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          🛒 {count > 0 ? count : ''}
        </button>
      </div>

      <div style={{ display: 'flex', gap: 8, padding: '10px 12px', overflowX: 'auto' }}>
        {CATEGORIES.map((cat) => (
          <Pill key={cat} active={category === cat} onClick={() => setCategory(cat)}>
            {cat}
          </Pill>
        ))}
      </div>

      <ScrollArea padding={12}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {list.map((product) => (
            <Card key={product.id} style={{ overflow: 'hidden' }}>
              <div
                style={{
                  height: 110,
                  background: `linear-gradient(150deg,${product.colors[0]},${product.colors[1]})`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 44,
                }}
              >
                {product.emoji}
              </div>
              <div style={{ padding: '9px 10px 11px' }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: C.text,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {product.name}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', marginTop: 6 }}>
                  <span style={{ fontSize: 15, fontWeight: 800, color: '#dc2626' }}>
                    ¥{product.price}
                  </span>
                  <span style={{ fontSize: 9, color: C.sub, marginLeft: 6 }}>
                    已售 {product.sales}
                  </span>
                  <button
                    onClick={() => addToCart(product)}
                    style={{
                      marginLeft: 'auto',
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      border: 'none',
                      background: '#dc2626',
                      color: '#fff',
                      fontSize: 15,
                      lineHeight: 1,
                      cursor: 'pointer',
                    }}
                  >
                    +
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </ScrollArea>

      {toast && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 30,
            transform: 'translateX(-50%)',
            background: 'rgba(36,50,38,0.88)',
            color: '#fff',
            fontSize: 11,
            padding: '8px 14px',
            borderRadius: 16,
            whiteSpace: 'nowrap',
          }}
        >
          {toast}
        </div>
      )}

      {showCart && (
        <div
          onClick={() => setShowCart(false)}
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(0,0,0,0.35)',
            zIndex: 30,
            display: 'flex',
            alignItems: 'flex-end',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              background: '#fff',
              borderRadius: '18px 18px 0 0',
              padding: 16,
              maxHeight: '70%',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 14, fontWeight: 700 }}>🛒 购物车（{count}件）</span>
              <button
                onClick={() => setShowCart(false)}
                style={{ background: 'none', border: 'none', fontSize: 18, cursor: 'pointer' }}
              >
                ×
              </button>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', marginTop: 10 }}>
              {cart.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '30px 0', color: C.sub, fontSize: 12 }}>
                  购物车还是空的
                </div>
              ) : (
                cart.map((line) => (
                  <div
                    key={line.product.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 0',
                      borderBottom: `1px solid ${C.border}`,
                    }}
                  >
                    <span style={{ fontSize: 24 }}>{line.product.emoji}</span>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{line.product.name}</div>
                      <div style={{ fontSize: 11, color: '#dc2626', marginTop: 3 }}>
                        ¥{line.product.price} × {line.qty}
                      </div>
                    </div>
                    <button
                      onClick={() =>
                        setCart((prev) =>
                          prev
                            .map((l) =>
                              l.product.id === line.product.id ? { ...l, qty: l.qty - 1 } : l
                            )
                            .filter((l) => l.qty > 0)
                        )
                      }
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 11,
                        border: `1px solid ${C.border}`,
                        background: '#fff',
                        cursor: 'pointer',
                      }}
                    >
                      -
                    </button>
                  </div>
                ))
              )}
            </div>
            <button
              disabled={cart.length === 0}
              onClick={() => {
                setCart([])
                setShowCart(false)
                setToast('下单成功，等待发货（演示）')
                setTimeout(() => setToast(''), 2000)
              }}
              style={{
                marginTop: 12,
                padding: '11px',
                borderRadius: 20,
                border: 'none',
                background: cart.length === 0 ? '#f3b4b4' : '#dc2626',
                color: '#fff',
                fontSize: 14,
                fontWeight: 700,
                cursor: cart.length === 0 ? 'default' : 'pointer',
              }}
            >
              结算 ¥{total}
            </button>
          </div>
        </div>
      )}
    </AppShell>
  )
}
