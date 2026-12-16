'use client'

import { useRef, useState, type ChangeEvent } from 'react'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Plus,
  Trash2,
  Type,
} from 'lucide-react'
import type {
  DailyTask,
  NoteBlock,
  NoteTextAlign,
  NoteTextColor,
  NoteTextSize,
  TaskPhotoMap,
} from '@/lib/daily-tasks'

interface TaskNoteProps {
  /** null = 新建笔记 */
  task: DailyTask | null
  isAdmin: boolean
  authToken?: string | null
  onBack: () => void
  onSaved: (tasks: DailyTask[], photos: TaskPhotoMap) => void
}

const SIZE_OPTIONS: Array<{ id: NoteTextSize; label: string }> = [
  { id: 'sm', label: '小' },
  { id: 'md', label: '中' },
  { id: 'lg', label: '大' },
]

const COLOR_OPTIONS: Array<{ id: NoteTextColor; label: string; value: string }> = [
  { id: 'ink', label: '墨黑', value: '#26220f' },
  { id: 'olive', label: '橄榄绿', value: '#4a5c1e' },
  { id: 'red', label: '暖红', value: '#b3391f' },
  { id: 'muted', label: '淡灰', value: '#8a8557' },
]

const ALIGN_OPTIONS: Array<{ id: NoteTextAlign; label: string; icon: typeof AlignLeft }> = [
  { id: 'left', label: '左对齐', icon: AlignLeft },
  { id: 'center', label: '居中', icon: AlignCenter },
  { id: 'right', label: '右对齐', icon: AlignRight },
]

function newTextBlock(): NoteBlock {
  return {
    id: `blk-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    type: 'text',
    text: '',
    size: 'md',
    color: 'ink',
    align: 'left',
  }
}

function textPreview(task: DailyTask | null): string {
  const first = task?.note?.blocks.find((block) => block.type === 'text')
  if (!first || first.type !== 'text') return ''
  return first.text.replace(/\s+/g, ' ').trim().slice(0, 30)
}

export default function TaskNote({ task, isAdmin, authToken, onBack, onSaved }: TaskNoteProps) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [icon, setIcon] = useState(task?.icon ?? '📝')
  const [blocks, setBlocks] = useState<NoteBlock[]>(() => {
    const initial = task?.note?.blocks ?? []
    return initial.length > 0 ? initial : [newTextBlock()]
  })
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  const fileRef = useRef<HTMLInputElement>(null)

  const isCreator = isAdmin
  const isNew = !task
  const previewText = textPreview(task)

  function token(): string {
    return authToken || (typeof window !== 'undefined' ? localStorage.getItem('auth_token') : '') || ''
  }

  function patchBlock(id: string, patch: Partial<Extract<NoteBlock, { type: 'text' }>>) {
    setBlocks((prev) =>
      prev.map((block) => (block.id === id && block.type === 'text' ? { ...block, ...patch } : block))
    )
  }

  function patchPhoto(id: string, patch: { url?: string; caption?: string }) {
    setBlocks((prev) =>
      prev.map((block) => (block.id === id && block.type === 'photo' ? { ...block, ...patch } : block))
    )
  }

  function moveBlock(id: string, direction: -1 | 1) {
    setBlocks((prev) => {
      const index = prev.findIndex((block) => block.id === id)
      const target = index + direction
      if (index < 0 || target < 0 || target >= prev.length) return prev
      const next = [...prev]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  function removeBlock(id: string) {
    setBlocks((prev) => (prev.length <= 1 ? prev : prev.filter((block) => block.id !== id)))
  }

  function addText() {
    setBlocks((prev) => [...prev, newTextBlock()])
  }

  function pickPhoto() {
    if (!isCreator) return
    fileRef.current?.click()
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setUploading(true)
    setError('')
    try {
      const form = new FormData()
      form.append('file', file)
      form.append('kind', 'poster')
      const t = token()
      if (t) form.append('token', t)
      const res = await fetch('/api/upload', { method: 'POST', body: form })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '图片上传失败')
      setBlocks((prev) => [
        ...prev,
        {
          id: `blk-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
          type: 'photo',
          url: String(data.url),
          caption: '',
        },
      ])
    } catch (err) {
      setError(err instanceof Error ? err.message : '图片上传失败')
    } finally {
      setUploading(false)
    }
  }

  async function save() {
    if (saving) return
    const name = title.trim()
    if (!name) {
      setError('给这块笔记起个名字吧')
      return
    }
    const usable = blocks.filter((block) =>
      block.type === 'text' ? block.text.trim().length > 0 : Boolean(block.url)
    )
    if (usable.length === 0) {
      setError('先写点内容再保存吧')
      return
    }
    setSaving(true)
    setError('')
    try {
      const res = await fetch('/api/daily-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: token(),
          action: 'save-note',
          taskId: task?.id,
          icon: icon.trim() || '📝',
          title: name,
          blocks: usable,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '保存失败')
      onSaved(data.tasks as DailyTask[], data.photos as TaskPhotoMap)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败，请重试')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="nt-root">
      <header className="nt-header">
        <button type="button" className="nt-back" onClick={onBack} aria-label="返回每日任务">
          <ArrowLeft size={20} />
        </button>
        <span className="nt-header-title">{isNew ? '新建笔记' : '笔记详情'}</span>
        {isCreator ? (
          <button
            type="button"
            className="nt-save"
            onClick={save}
            disabled={saving || uploading}
            aria-label="保存笔记"
          >
            {saving ? '保存中' : '保存'}
          </button>
        ) : (
          <span className="nt-header-spacer" aria-hidden="true" />
        )}
      </header>

      <div className="nt-scroll">
        <div className="nt-body">
          {isCreator ? (
            <section className="nt-title-card">
              <div className="nt-title-row">
                <input
                  className="nt-icon-input"
                  value={icon}
                  maxLength={4}
                  onChange={(e) => setIcon(e.target.value)}
                  aria-label="笔记图标"
                />
                <input
                  className="nt-title-input"
                  value={title}
                  maxLength={20}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="笔记标题，例如：本周应援安排"
                  aria-label="笔记标题"
                />
              </div>
              <p className="nt-title-hint">写完点右上角保存，会自动生成一块笔记板块</p>
            </section>
          ) : (
            <section className="nt-title-card">
              <h1 className="nt-title-view">
                <span aria-hidden="true">{icon}</span>
                {title}
              </h1>
              {previewText ? <p className="nt-title-hint">{previewText}</p> : null}
            </section>
          )}

          {error ? (
            <p className="nt-error" role="alert">
              {error}
            </p>
          ) : null}

          {blocks.map((block, index) =>
            block.type === 'text' ? (
              <section key={block.id} className="nt-block">
                {isCreator ? (
                  <>
                    <div className="nt-toolbar">
                      <span className="nt-tool-group" role="group" aria-label="字号">
                        <Type size={13} className="nt-tool-icon" aria-hidden="true" />
                        {SIZE_OPTIONS.map((option) => (
                          <button
                            key={option.id}
                            type="button"
                            className={`nt-chip${block.size === option.id ? ' is-on' : ''}`}
                            onClick={() => patchBlock(block.id, { size: option.id })}
                          >
                            {option.label}
                          </button>
                        ))}
                      </span>
                      <span className="nt-tool-group" role="group" aria-label="颜色">
                        {COLOR_OPTIONS.map((option) => (
                          <button
                            key={option.id}
                            type="button"
                            className={`nt-dot${block.color === option.id ? ' is-on' : ''}`}
                            style={{ background: option.value }}
                            onClick={() => patchBlock(block.id, { color: option.id })}
                            aria-label={option.label}
                          />
                        ))}
                      </span>
                      <span className="nt-tool-group" role="group" aria-label="对齐">
                        {ALIGN_OPTIONS.map((option) => {
                          const Icon = option.icon
                          return (
                            <button
                              key={option.id}
                              type="button"
                              className={`nt-icon-toggle${block.align === option.id ? ' is-on' : ''}`}
                              onClick={() => patchBlock(block.id, { align: option.id })}
                              aria-label={option.label}
                            >
                              <Icon size={13} />
                            </button>
                          )
                        })}
                      </span>
                      <span className="nt-tool-group nt-tool-group-end">
                        <button
                          type="button"
                          className="nt-icon-toggle"
                          onClick={() => moveBlock(block.id, -1)}
                          disabled={index === 0}
                          aria-label="上移"
                        >
                          <ChevronUp size={14} />
                        </button>
                        <button
                          type="button"
                          className="nt-icon-toggle"
                          onClick={() => moveBlock(block.id, 1)}
                          disabled={index === blocks.length - 1}
                          aria-label="下移"
                        >
                          <ChevronDown size={14} />
                        </button>
                        <button
                          type="button"
                          className="nt-icon-toggle nt-icon-danger"
                          onClick={() => removeBlock(block.id)}
                          disabled={blocks.length <= 1}
                          aria-label="删除这段"
                        >
                          <Trash2 size={13} />
                        </button>
                      </span>
                    </div>
                    <textarea
                      className={`nt-textarea nt-size-${block.size} nt-color-${block.color} nt-align-${block.align}`}
                      value={block.text}
                      maxLength={2000}
                      rows={4}
                      onChange={(e) => patchBlock(block.id, { text: e.target.value })}
                      placeholder="像记笔记一样写，回车换行"
                    />
                  </>
                ) : (
                  <p className={`nt-text nt-size-${block.size} nt-color-${block.color} nt-align-${block.align}`}>
                    {block.text}
                  </p>
                )}
              </section>
            ) : (
              <section key={block.id} className="nt-block nt-block-photo">
                <img className="nt-photo" src={block.url} alt={block.caption || '笔记图片'} loading="lazy" />
                {isCreator ? (
                  <>
                    <input
                      className="nt-caption-input"
                      value={block.caption}
                      maxLength={60}
                      onChange={(e) => patchPhoto(block.id, { caption: e.target.value })}
                      placeholder="给这张图加一句说明（可留空）"
                    />
                    <div className="nt-photo-actions">
                      <button
                        type="button"
                        className="nt-photo-btn"
                        onClick={() => moveBlock(block.id, -1)}
                        disabled={index === 0}
                      >
                        <ChevronUp size={13} />
                        上移
                      </button>
                      <button
                        type="button"
                        className="nt-photo-btn"
                        onClick={() => moveBlock(block.id, 1)}
                        disabled={index === blocks.length - 1}
                      >
                        <ChevronDown size={13} />
                        下移
                      </button>
                      <button
                        type="button"
                        className="nt-photo-btn nt-photo-btn-danger"
                        onClick={() => removeBlock(block.id)}
                      >
                        <Trash2 size={13} />
                        删除
                      </button>
                    </div>
                  </>
                ) : block.caption ? (
                  <p className="nt-caption">{block.caption}</p>
                ) : null}
              </section>
            )
          )}

          {isCreator ? (
            <div className="nt-add-row">
              <button type="button" className="nt-add" onClick={addText}>
                <Plus size={16} />
                <span>加一段文字</span>
              </button>
              <button type="button" className="nt-add" onClick={pickPhoto} disabled={uploading}>
                <ImagePlus size={16} />
                <span>{uploading ? '上传中…' : '加一张照片'}</span>
              </button>
            </div>
          ) : null}

          {isCreator ? (
            <p className="nt-tip">文字可以调字号、颜色和对齐；照片和文字都能上下挪位置。</p>
          ) : null}
        </div>
      </div>

      {isCreator ? (
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={handleFile}
          className="nt-file-input"
          aria-hidden="true"
          tabIndex={-1}
        />
      ) : null}

      <style jsx>{`
        .nt-root {
          display: flex;
          flex-direction: column;
          height: 100%;
          min-height: 0;
          background: #f4f1dd;
          color: #2b2617;
        }
        .nt-header {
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
        .nt-back {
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
        .nt-back:active {
          transform: scale(0.94);
        }
        .nt-header-title {
          text-align: center;
          font-size: 15px;
          font-weight: 700;
          letter-spacing: 0.06em;
          color: #4b5120;
        }
        .nt-header-spacer {
          width: 36px;
        }
        .nt-save {
          height: 32px;
          padding: 0 12px;
          border: 0;
          border-radius: 999px;
          background: #c7d447;
          color: #23250c;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
        }
        .nt-save:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }

        .nt-scroll {
          flex: 1 1 auto;
          min-height: 0;
          overflow-y: auto;
          overscroll-behavior-y: contain;
          -webkit-overflow-scrolling: touch;
          padding: 14px 14px calc(28px + env(safe-area-inset-bottom, 0px));
        }
        .nt-body {
          max-width: 460px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .nt-title-card {
          padding: 16px;
          border-radius: 22px;
          background: #fffdf6;
          border: 1px solid rgba(99, 96, 46, 0.1);
          box-shadow: 0 8px 20px rgba(110, 100, 52, 0.08);
        }
        .nt-title-row {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .nt-icon-input {
          flex: 0 0 48px;
          height: 40px;
          text-align: center;
          font-size: 19px;
          border: 1px solid rgba(120, 115, 60, 0.22);
          border-radius: 12px;
          background: #fff;
          outline: none;
        }
        .nt-title-input {
          flex: 1 1 auto;
          min-width: 0;
          height: 40px;
          padding: 0 12px;
          border: 1px solid rgba(120, 115, 60, 0.22);
          border-radius: 12px;
          background: #fff;
          color: #2b2617;
          font-size: 15px;
          font-weight: 700;
          outline: none;
        }
        .nt-title-input:focus,
        .nt-icon-input:focus {
          border-color: #b9c33c;
        }
        .nt-title-view {
          margin: 0;
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 20px;
          font-weight: 900;
          color: #26220f;
        }
        .nt-title-hint {
          margin: 8px 0 0;
          font-size: 11px;
          color: #9a9464;
        }

        .nt-block {
          padding: 12px;
          border-radius: 20px;
          background: #fffdf6;
          border: 1px solid rgba(99, 96, 46, 0.1);
          box-shadow: 0 6px 16px rgba(110, 100, 52, 0.06);
        }
        .nt-block-photo {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .nt-toolbar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
          margin-bottom: 8px;
          padding-bottom: 8px;
          border-bottom: 1px dashed rgba(120, 115, 60, 0.18);
        }
        .nt-tool-group {
          display: inline-flex;
          align-items: center;
          gap: 3px;
        }
        .nt-tool-group-end {
          margin-left: auto;
        }
        .nt-tool-icon {
          color: #a09a6c;
        }
        .nt-chip {
          min-width: 22px;
          height: 22px;
          padding: 0 6px;
          border: 0;
          border-radius: 8px;
          background: rgba(185, 195, 60, 0.16);
          color: #5c5a2a;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
        }
        .nt-chip.is-on {
          background: #dce665;
          color: #33340f;
        }
        .nt-dot {
          width: 16px;
          height: 16px;
          border-radius: 999px;
          border: 2px solid transparent;
          cursor: pointer;
        }
        .nt-dot.is-on {
          border-color: #33340f;
        }
        .nt-icon-toggle {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 24px;
          height: 22px;
          border: 0;
          border-radius: 8px;
          background: rgba(185, 195, 60, 0.16);
          color: #5c5a2a;
          cursor: pointer;
        }
        .nt-icon-toggle.is-on {
          background: #dce665;
          color: #33340f;
        }
        .nt-icon-toggle:disabled {
          opacity: 0.35;
          cursor: not-allowed;
        }
        .nt-icon-danger {
          background: rgba(192, 57, 43, 0.1);
          color: #b53227;
        }

        .nt-textarea {
          width: 100%;
          box-sizing: border-box;
          padding: 10px 12px;
          border: 1px solid rgba(120, 115, 60, 0.2);
          border-radius: 14px;
          background: #fff;
          color: #26220f;
          line-height: 1.7;
          resize: vertical;
          outline: none;
        }
        .nt-textarea:focus {
          border-color: #b9c33c;
        }
        .nt-text {
          margin: 0;
          white-space: pre-wrap;
          line-height: 1.75;
          color: #26220f;
        }
        .nt-size-sm {
          font-size: 13px;
        }
        .nt-size-md {
          font-size: 16px;
        }
        .nt-size-lg {
          font-size: 20px;
          font-weight: 700;
        }
        .nt-color-ink {
          color: #26220f;
        }
        .nt-color-olive {
          color: #4a5c1e;
        }
        .nt-color-red {
          color: #b3391f;
        }
        .nt-color-muted {
          color: #8a8557;
        }
        .nt-align-left {
          text-align: left;
        }
        .nt-align-center {
          text-align: center;
        }
        .nt-align-right {
          text-align: right;
        }

        .nt-photo {
          display: block;
          width: 100%;
          border-radius: 14px;
          background: #f3f0dd;
        }
        .nt-caption-input {
          width: 100%;
          box-sizing: border-box;
          height: 34px;
          padding: 0 10px;
          border: 1px solid rgba(120, 115, 60, 0.2);
          border-radius: 10px;
          background: #fff;
          font-size: 12px;
          color: #2b2617;
          outline: none;
        }
        .nt-caption {
          margin: 0;
          font-size: 11.5px;
          color: #7a7448;
          text-align: center;
        }
        .nt-photo-actions {
          display: flex;
          gap: 6px;
        }
        .nt-photo-btn {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          height: 26px;
          padding: 0 10px;
          border: 0;
          border-radius: 999px;
          background: rgba(185, 195, 60, 0.18);
          color: #5c5a2a;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
        }
        .nt-photo-btn:disabled {
          opacity: 0.35;
        }
        .nt-photo-btn-danger {
          margin-left: auto;
          background: rgba(192, 57, 43, 0.1);
          color: #b53227;
        }

        .nt-add-row {
          display: flex;
          gap: 10px;
        }
        .nt-add {
          flex: 1 1 0;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          padding: 12px 0;
          border: 1.5px dashed rgba(92, 93, 45, 0.28);
          border-radius: 18px;
          background: rgba(255, 253, 246, 0.5);
          color: #5c5a2a;
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
        }
        .nt-add:active {
          background: rgba(255, 253, 246, 0.85);
        }
        .nt-add:disabled {
          opacity: 0.6;
        }

        .nt-error {
          margin: 0;
          padding: 10px 12px;
          border-radius: 12px;
          background: #fdecea;
          color: #a12b20;
          font-size: 12px;
          font-weight: 600;
        }
        .nt-tip {
          margin: 0;
          text-align: center;
          font-size: 10.5px;
          line-height: 1.6;
          color: #9a9464;
        }
        .nt-file-input {
          position: absolute;
          width: 1px;
          height: 1px;
          opacity: 0;
          pointer-events: none;
        }
      `}</style>
    </div>
  )
}
