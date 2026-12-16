'use client'

import { useState } from 'react'
import { ArrowLeft, RotateCcw, Trash2 } from 'lucide-react'
import {
  TRASH_RETENTION_DAYS,
  type DailyTask,
  type TaskPhotoMap,
  type TrashPhoto,
} from '@/lib/daily-tasks'

interface TaskTrashProps {
  trash: TrashPhoto[]
  isAdmin: boolean
  authToken?: string | null
  onBack: () => void
  onChanged: (tasks: DailyTask[], photos: TaskPhotoMap, trash: TrashPhoto[]) => void
}

function formatDay(value: string): string {
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return ''
  const date = new Date(time)
  return `${date.getMonth() + 1}/${date.getDate()}`
}

export default function TaskTrash({ trash, isAdmin, authToken, onBack, onChanged }: TaskTrashProps) {
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<TrashPhoto | null>(null)

  function token(): string {
    return authToken || (typeof window !== 'undefined' ? localStorage.getItem('auth_token') : '') || ''
  }

  async function post(action: string, extra: Record<string, unknown> = {}): Promise<boolean> {
    try {
      const res = await fetch('/api/daily-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: token(), action, ...extra }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '操作失败')
      onChanged(data.tasks as DailyTask[], data.photos as TaskPhotoMap, data.trash as TrashPhoto[])
      setError('')
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请重试')
      return false
    }
  }

  async function restore(item: TrashPhoto) {
    if (!isAdmin) return
    setBusyId(item.id)
    const success = await post('restore-photo', { trashId: item.id })
    if (success) setPreview(null)
    setBusyId(null)
  }

  async function purge(item: TrashPhoto) {
    if (!isAdmin) return
    setBusyId(item.id)
    const success = await post('purge-photo', { trashId: item.id })
    if (success) setPreview(null)
    setBusyId(null)
  }

  async function purgeAll() {
    if (!isAdmin || trash.length === 0) return
    const ok = window.confirm(`把最近删除里的 ${trash.length} 张照片彻底删掉？删了就找不回来了。`)
    if (!ok) return
    setBusyId('all')
    await post('purge-trash')
    setBusyId(null)
  }

  return (
    <div className="tr-root">
      <header className="tr-header">
        <button type="button" className="tr-back" onClick={onBack} aria-label="返回每日任务">
          <ArrowLeft size={20} />
        </button>
        <span className="tr-header-title">最近删除</span>
        <span className="tr-header-spacer" aria-hidden="true" />
      </header>

      <div className="tr-scroll">
        <div className="tr-body">
          <p className="tr-hint">
            删掉或换掉的照片会先放这里，保留 {TRASH_RETENTION_DAYS} 天，过期自动清理。
          </p>

          {error ? (
            <p className="tr-error" role="alert">
              {error}
            </p>
          ) : null}

          {trash.length === 0 ? (
            <div className="tr-empty">
              <span className="tr-empty-icon" aria-hidden="true">
                🗑️
              </span>
              <p className="tr-empty-title">最近删除是空的</p>
              <p className="tr-empty-sub">换掉或删掉的任务照片会先放进来</p>
            </div>
          ) : (
            <div className="tr-grid">
              {trash.map((item) => (
                <div key={item.id} className="tr-tile">
                  <button
                    type="button"
                    className="tr-thumb"
                    onClick={() => setPreview(item)}
                    aria-label="查看这张照片"
                  >
                    <img src={item.url} alt={`${item.taskTitle} ${item.moduleTitle}`} loading="lazy" />
                  </button>
                  <span className="tr-meta">
                    {item.moduleTitle || item.taskTitle}
                    {item.deletedAt ? ` · ${formatDay(item.deletedAt)}` : ''}
                  </span>
                  {isAdmin ? (
                    <div className="tr-actions">
                      <button
                        type="button"
                        className="tr-btn"
                        onClick={() => restore(item)}
                        disabled={busyId === item.id}
                      >
                        <RotateCcw size={12} />
                        恢复
                      </button>
                      <button
                        type="button"
                        className="tr-btn tr-btn-danger"
                        onClick={() => purge(item)}
                        disabled={busyId === item.id}
                        aria-label="彻底删除"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}

          {isAdmin && trash.length > 0 ? (
            <button type="button" className="tr-clear" onClick={purgeAll} disabled={busyId === 'all'}>
              <Trash2 size={14} />
              全部清空
            </button>
          ) : null}
        </div>
      </div>

      {preview ? (
        <div
          className="tr-preview"
          role="dialog"
          aria-modal="true"
          aria-label="查看照片"
          onClick={() => setPreview(null)}
        >
          <button
            type="button"
            className="tr-preview-close"
            onClick={() => setPreview(null)}
            aria-label="关闭"
          >
            ×
          </button>
          <img src={preview.url} alt={preview.moduleTitle} onClick={(e) => e.stopPropagation()} />
          {isAdmin ? (
            <div className="tr-preview-actions" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="tr-preview-btn"
                onClick={() => restore(preview)}
                disabled={busyId === preview.id}
              >
                <RotateCcw size={14} />
                恢复这张
              </button>
              <button
                type="button"
                className="tr-preview-btn tr-preview-btn-danger"
                onClick={() => purge(preview)}
                disabled={busyId === preview.id}
              >
                <Trash2 size={14} />
                彻底删除
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      <style jsx>{`
        .tr-root {
          position: relative;
          display: flex;
          flex-direction: column;
          height: 100%;
          min-height: 0;
          background: #f4f1dd;
          color: #2b2617;
        }
        .tr-header {
          flex: 0 0 auto;
          display: grid;
          grid-template-columns: 40px 1fr 40px;
          align-items: center;
          padding: 14px 14px 10px;
          background: rgba(244, 241, 221, 0.94);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          border-bottom: 1px solid rgba(92, 88, 45, 0.1);
          z-index: 2;
        }
        .tr-back {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 36px;
          height: 36px;
          border: 0;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.72);
          color: #3f4a1d;
          box-shadow: 0 2px 8px rgba(80, 76, 40, 0.12);
          cursor: pointer;
        }
        .tr-back:active {
          transform: scale(0.94);
        }
        .tr-header-title {
          text-align: center;
          font-size: 15px;
          font-weight: 700;
          letter-spacing: 0.06em;
          color: #4b5120;
        }
        .tr-header-spacer {
          width: 36px;
        }

        .tr-scroll {
          flex: 1 1 auto;
          min-height: 0;
          overflow-y: auto;
          overscroll-behavior-y: contain;
          -webkit-overflow-scrolling: touch;
          padding: 14px 14px calc(28px + env(safe-area-inset-bottom, 0px));
        }
        .tr-body {
          max-width: 460px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .tr-hint {
          margin: 0;
          padding: 10px 12px;
          border-radius: 14px;
          background: rgba(255, 253, 246, 0.7);
          border: 1px dashed rgba(92, 93, 45, 0.22);
          font-size: 11.5px;
          line-height: 1.6;
          color: #7a7448;
        }

        .tr-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 8px;
        }
        .tr-tile {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .tr-thumb {
          position: relative;
          display: block;
          width: 100%;
          aspect-ratio: 1;
          padding: 0;
          border: 0;
          border-radius: 14px;
          overflow: hidden;
          background: #ece9d2;
          cursor: zoom-in;
        }
        .tr-thumb img {
          display: block;
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .tr-meta {
          font-size: 9.5px;
          color: #9a9464;
          text-align: center;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .tr-actions {
          display: flex;
          gap: 4px;
        }
        .tr-btn {
          flex: 1 1 0;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 2px;
          height: 24px;
          border: 0;
          border-radius: 999px;
          background: rgba(185, 195, 60, 0.22);
          color: #4a5c1e;
          font-size: 10.5px;
          font-weight: 700;
          cursor: pointer;
        }
        .tr-btn:disabled {
          opacity: 0.5;
        }
        .tr-btn-danger {
          flex: 0 0 26px;
          background: rgba(192, 57, 43, 0.12);
          color: #b53227;
        }

        .tr-clear {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          width: 100%;
          padding: 12px 0;
          border: 1.5px solid rgba(192, 57, 43, 0.24);
          border-radius: 18px;
          background: rgba(192, 57, 43, 0.06);
          color: #b53227;
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
        }
        .tr-clear:disabled {
          opacity: 0.5;
        }

        .tr-empty {
          padding: 40px 16px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
          border-radius: 22px;
          background: rgba(255, 253, 246, 0.6);
          border: 1px dashed rgba(92, 93, 45, 0.2);
        }
        .tr-empty-icon {
          font-size: 30px;
        }
        .tr-empty-title {
          margin: 0;
          font-size: 14px;
          font-weight: 800;
          color: #4b5120;
        }
        .tr-empty-sub {
          margin: 0;
          font-size: 11px;
          color: #9a9464;
        }

        .tr-error {
          margin: 0;
          padding: 10px 12px;
          border-radius: 12px;
          background: #fdecea;
          color: #a12b20;
          font-size: 12px;
          font-weight: 600;
        }

        .tr-preview {
          position: absolute;
          inset: 0;
          z-index: 40;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 14px;
          padding: 14px;
          background: rgba(18, 16, 8, 0.88);
          backdrop-filter: blur(4px);
          -webkit-backdrop-filter: blur(4px);
        }
        .tr-preview img {
          max-width: 100%;
          max-height: 68%;
          object-fit: contain;
          border-radius: 12px;
          box-shadow: 0 18px 48px rgba(0, 0, 0, 0.45);
        }
        .tr-preview-close {
          position: absolute;
          top: 14px;
          right: 14px;
          width: 34px;
          height: 34px;
          display: flex;
          align-items: center;
          justify-content: center;
          border: 0;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.18);
          color: #fff;
          font-size: 20px;
          line-height: 1;
          cursor: pointer;
        }
        .tr-preview-actions {
          display: flex;
          gap: 10px;
        }
        .tr-preview-btn {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 9px 16px;
          border: 0;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.2);
          color: #fff;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }
        .tr-preview-btn-danger {
          background: rgba(214, 92, 52, 0.85);
        }
      `}</style>
    </div>
  )
}
