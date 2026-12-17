'use client'

import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { ArrowLeft, Check, Flame, Pencil, Plus, Trash2 } from 'lucide-react'
import {
  MAX_PHOTOS_PER_MODULE,
  type DailyTask,
  type TaskPhotoMap,
  type TrashPhoto,
} from '@/lib/daily-tasks'

interface TaskPosterProps {
  task: DailyTask
  /** 当前任务的照片：moduleId -> 已上传图片 */
  photos: Record<string, string[]>
  isAdmin: boolean
  authToken?: string | null
  onBack: () => void
  onDataChange: (tasks: DailyTask[], photos: TaskPhotoMap, trash?: TrashPhoto[]) => void
}

const THRESHOLDS: Array<{ strong: string; rest?: string }> = [
  { strong: '阳光信用 400–600' },
  { strong: '新号或者没做过微博之夜的', rest: '先助力到 600 以上的号再做任务' },
  { strong: '阳光信用 600 以上', rest: '助力 + 集卡送卡' },
  { strong: '一个号一天最多 20 张', rest: '尽量送满' },
  { strong: '一个号一天五次', rest: '全部助力' },
]

const NOTICES: string[] = [
  '在榜有乐园、唉嘿、林克、猫球，每天任务不一样，注意微博林克猫球发布的目标',
  '凌晨只集卡不送卡，避免吞数量',
  '不要合成红包，一个红包就减少六张卡',
  '推荐电竞、电视剧、电影，避免给对家送人头，前二十都不投，往下找票数量少的投',
]

const WEIBO_MODULE_HINTS: Record<string, string> = {
  vote: '有雷朋的号优先做，按图里步骤投',
  assist: '信用分够 600 再上车，助力 + 集卡一起做',
  anyone: '新号也能做，先把号养起来',
}

export default function TaskPoster({
  task,
  photos,
  isAdmin,
  authToken,
  onBack,
  onDataChange,
}: TaskPosterProps) {
  const [uploading, setUploading] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [descEditing, setDescEditing] = useState(false)
  const [descDraft, setDescDraft] = useState(task.description)
  const [addingModule, setAddingModule] = useState(false)
  const [newModuleTitle, setNewModuleTitle] = useState('')
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null)
  const [moduleTitleDraft, setModuleTitleDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<{ url: string; alt: string } | null>(null)
  /** 正在等待二次确认的照片（key = moduleId-index），防止误删 */
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  const fileRef = useRef<HTMLInputElement>(null)
  const pendingRef = useRef<{ moduleId: string; slot: number } | null>(null)

  const isWeiboNight = task.kind === 'weibo-night'
  const canEditContent = isAdmin && !isWeiboNight

  useEffect(() => {
    setDescDraft(task.description)
  }, [task.description])

  function token(): string {
    return authToken || (typeof window !== 'undefined' ? localStorage.getItem('auth_token') : '') || ''
  }

  async function postAction(payload: Record<string, unknown>): Promise<boolean> {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/daily-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: token(), ...payload }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '保存失败')
      if (Array.isArray(data.tasks) && data.photos) {
        onDataChange(data.tasks as DailyTask[], data.photos as TaskPhotoMap, data.trash as TrashPhoto[] | undefined)
      }
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败，请重试')
      return false
    } finally {
      setBusy(false)
    }
  }

  function pickPhoto(moduleId: string, slot: number) {
    if (!isAdmin) return
    pendingRef.current = { moduleId, slot }
    fileRef.current?.click()
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    const target = pendingRef.current
    pendingRef.current = null
    if (!file || !target) return

    const key = `${target.moduleId}-${target.slot}`
    setUploading(key)
    setError('')
    try {
      const form = new FormData()
      form.append('file', file)
      form.append('kind', 'poster')
      const t = token()
      if (t) form.append('token', t)

      const uploadRes = await fetch('/api/upload', { method: 'POST', body: form })
      const uploadData = await uploadRes.json()
      if (!uploadRes.ok || !uploadData?.success) {
        throw new Error(uploadData?.error || '图片上传失败')
      }

      const saveRes = await fetch('/api/daily-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: t,
          action: 'set-photo',
          taskId: task.id,
          moduleId: target.moduleId,
          slot: target.slot,
          url: uploadData.url,
        }),
      })
      const saveData = await saveRes.json()
      if (!saveRes.ok || !saveData?.success) {
        throw new Error(saveData?.error || '保存失败')
      }
      if (saveData.photos) {
        onDataChange(
          saveData.tasks as DailyTask[],
          saveData.photos as TaskPhotoMap,
          saveData.trash as TrashPhoto[] | undefined
        )
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '上传失败，请重试')
    } finally {
      setUploading(null)
    }
  }

  /** 删掉单张照片（进最近删除，可恢复），不用再把整个板块删掉 */
  async function removePhoto(moduleId: string, slot: number) {
    setConfirmDelete(null)
    await postAction({ action: 'set-photo', taskId: task.id, moduleId, slot, url: null })
  }

  async function saveDescription() {
    const success = await postAction({ action: 'set-description', taskId: task.id, description: descDraft })
    if (success) setDescEditing(false)
  }

  async function addModule() {
    const title = newModuleTitle.trim()
    if (!title) return
    const success = await postAction({ action: 'add-module', taskId: task.id, title })
    if (success) {
      setAddingModule(false)
      setNewModuleTitle('')
    }
  }

  async function saveModuleTitle(moduleId: string) {
    const title = moduleTitleDraft.trim()
    if (!title) return
    const success = await postAction({ action: 'update-module', taskId: task.id, moduleId, title })
    if (success) setEditingModuleId(null)
  }

  async function removeModule(moduleId: string) {
    const success = await postAction({ action: 'delete-module', taskId: task.id, moduleId })
    if (success) setEditingModuleId(null)
  }

  return (
    <div className="wn-root">
      <header className="wn-header">
        <button type="button" className="wn-back" onClick={onBack} aria-label="返回每日任务">
          <ArrowLeft size={20} />
        </button>
        <span className="wn-header-title">{task.title}</span>
        <span className="wn-header-spacer" aria-hidden="true" />
      </header>

      <div className="wn-scroll">
        <div className="wn-poster">
          <section className="wn-hero">
            <p className="wn-kicker">
              {isWeiboNight ? 'MIMI UNIVERSE · 应援任务' : 'MIMI UNIVERSE · 每日任务'}
            </p>
            {isWeiboNight ? (
              <>
                <h1 className="wn-title">
                  微博之夜任务
                  <span className="wn-title-plus">+</span>
                  注意事项
                </h1>
                <p className="wn-subtitle">先看门槛，再挑任务，别白干</p>
              </>
            ) : (
              <>
                <h1 className="wn-title">
                  <span className="wn-title-emoji">{task.icon}</span>
                  {task.title}
                </h1>
                {task.subtitle ? <p className="wn-subtitle">{task.subtitle}</p> : null}
              </>
            )}
            {task.important ? (
              <p className="wn-flag">
                <Flame size={12} />
                重要任务 · 优先完成
              </p>
            ) : null}
          </section>

          {isWeiboNight ? (
            <section className="wn-threshold" aria-label="参与门槛">
              <div className="wn-threshold-badge">先看这里</div>
              <ul className="wn-threshold-list">
                {THRESHOLDS.map((item) => (
                  <li key={item.strong}>
                    <strong>{item.strong}</strong>
                    {item.rest ? <span>{item.rest}</span> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {error ? (
            <p className="wn-error" role="alert">
              {error}
            </p>
          ) : null}

          {/* 文字说明：所有人可见；超级管理员可编辑 */}
          {!isWeiboNight && (task.description || canEditContent) ? (
            <section className="wn-desc" aria-label="任务说明">
              <div className="wn-desc-head">
                <h2 className="wn-desc-title">任务说明</h2>
                {canEditContent && !descEditing ? (
                  <button type="button" className="wn-icon-btn" onClick={() => setDescEditing(true)} aria-label="编辑任务说明">
                    <Pencil size={14} />
                  </button>
                ) : null}
              </div>
              {descEditing ? (
                <>
                  <textarea
                    className="wn-textarea"
                    value={descDraft}
                    maxLength={1000}
                    rows={4}
                    onChange={(e) => setDescDraft(e.target.value)}
                    placeholder="写下这个任务怎么做、注意什么"
                  />
                  <div className="wn-desc-actions">
                    <button
                      type="button"
                      className="wn-btn wn-btn-ghost"
                      onClick={() => {
                        setDescDraft(task.description)
                        setDescEditing(false)
                      }}
                    >
                      取消
                    </button>
                    <button type="button" className="wn-btn wn-btn-primary" onClick={saveDescription} disabled={busy}>
                      {busy ? '保存中…' : '保存说明'}
                    </button>
                  </div>
                </>
              ) : task.description ? (
                <p className="wn-desc-text">{task.description}</p>
              ) : (
                <p className="wn-desc-empty">还没有文字说明</p>
              )}
            </section>
          ) : null}

          {task.modules.map((mod, modIndex) => {
            const filled = photos[mod.id] || []
            const editingThis = editingModuleId === mod.id
            const showAdd = isAdmin && filled.length < MAX_PHOTOS_PER_MODULE
            return (
              <section key={mod.id} className="wn-module" aria-label={mod.title}>
                <div className="wn-module-head">
                  <span className="wn-module-index">{String(modIndex + 1).padStart(2, '0')}</span>
                  <div className="wn-module-head-text">
                    {editingThis ? (
                      <div className="wn-module-edit">
                        <input
                          className="wn-input"
                          value={moduleTitleDraft}
                          maxLength={20}
                          onChange={(e) => setModuleTitleDraft(e.target.value)}
                          placeholder="板块名称"
                        />
                        <button
                          type="button"
                          className="wn-icon-btn wn-icon-btn-ok"
                          onClick={() => saveModuleTitle(mod.id)}
                          disabled={busy || !moduleTitleDraft.trim()}
                          aria-label="保存板块名称"
                        >
                          <Check size={14} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <h2 className="wn-module-title">{mod.title}</h2>
                        {isWeiboNight && WEIBO_MODULE_HINTS[mod.id] ? (
                          <p className="wn-module-hint">{WEIBO_MODULE_HINTS[mod.id]}</p>
                        ) : null}
                      </>
                    )}
                  </div>
                  {canEditContent && !editingThis ? (
                    <div className="wn-module-actions">
                      <button
                        type="button"
                        className="wn-icon-btn"
                        onClick={() => {
                          setEditingModuleId(mod.id)
                          setModuleTitleDraft(mod.title)
                        }}
                        aria-label={`编辑${mod.title}`}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="wn-icon-btn wn-icon-btn-danger"
                        onClick={() => removeModule(mod.id)}
                        disabled={busy}
                        aria-label={`删除${mod.title}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="wn-photo-grid">
                  {filled.map((url, index) => {
                    const key = `${mod.id}-${index}`
                    const isBusy = uploading === key
                    return (
                      <div key={key} className="wn-photo is-filled">
                        <button
                          type="button"
                          className="wn-photo-open"
                          onClick={() => {
                            setConfirmDelete(null)
                            setPreview({ url, alt: `${mod.title} 示意图 ${index + 1}` })
                          }}
                          aria-label="查看原图"
                        >
                          <img src={url} alt={`${mod.title} 示意图 ${index + 1}`} loading="lazy" />
                        </button>
                        {isAdmin ? (
                          <>
                            <button
                              type="button"
                              className={`wn-photo-delete${confirmDelete === key ? ' is-confirm' : ''}`}
                              onClick={() => {
                                if (confirmDelete === key) {
                                  void removePhoto(mod.id, index)
                                } else {
                                  setConfirmDelete(key)
                                }
                              }}
                              disabled={isBusy || busy}
                              aria-label={confirmDelete === key ? '确认删除这张照片' : '删除这张照片'}
                            >
                              {confirmDelete === key ? '确认删除' : <Trash2 size={12} />}
                            </button>
                            <button
                              type="button"
                              className="wn-photo-replace"
                              onClick={() => {
                                setConfirmDelete(null)
                                pickPhoto(mod.id, index)
                              }}
                              disabled={isBusy}
                            >
                              更换
                            </button>
                          </>
                        ) : null}
                        {isBusy ? <span className="wn-photo-busy">上传中…</span> : null}
                      </div>
                    )
                  })}

                  {showAdd ? (
                    <div className={`wn-photo ${filled.length === 0 ? '' : 'is-new'}`}>
                      <button
                        type="button"
                        className="wn-photo-add"
                        onClick={() => pickPhoto(mod.id, filled.length)}
                        aria-label={`为${mod.title}上传照片`}
                        disabled={uploading === `${mod.id}-${filled.length}`}
                      >
                        <Plus size={22} />
                      </button>
                      {uploading === `${mod.id}-${filled.length}` ? (
                        <span className="wn-photo-busy">上传中…</span>
                      ) : null}
                    </div>
                  ) : null}

                  {!isAdmin && filled.length === 0 ? (
                    <div className="wn-photo is-viewer">
                      <span className="wn-photo-blank" aria-hidden="true" />
                    </div>
                  ) : null}
                </div>
              </section>
            )
          })}

          {/* 超级管理员：给自定义任务添加板块 */}
          {canEditContent ? (
            addingModule ? (
              <section className="wn-module wn-module-new" aria-label="新增板块">
                <input
                  className="wn-input"
                  value={newModuleTitle}
                  maxLength={20}
                  onChange={(e) => setNewModuleTitle(e.target.value)}
                  placeholder="板块名称，例如：签到步骤"
                />
                <div className="wn-desc-actions">
                  <button
                    type="button"
                    className="wn-btn wn-btn-ghost"
                    onClick={() => {
                      setAddingModule(false)
                      setNewModuleTitle('')
                    }}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="wn-btn wn-btn-primary"
                    onClick={addModule}
                    disabled={busy || !newModuleTitle.trim()}
                  >
                    {busy ? '保存中…' : '添加板块'}
                  </button>
                </div>
              </section>
            ) : (
              <button type="button" className="wn-add-module" onClick={() => setAddingModule(true)}>
                <Plus size={16} />
                <span>添加板块</span>
              </button>
            )
          ) : null}

          {isWeiboNight ? (
            <section className="wn-notice" aria-label="注意事项">
              <h2 className="wn-notice-title">注意！</h2>
              <ol className="wn-notice-list">
                {NOTICES.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ol>
            </section>
          ) : null}

          <footer className={isWeiboNight ? 'wn-footer' : 'wn-footer wn-footer-generic'}>
            {isWeiboNight ? (
              <>
                <p></p>
                <p></p>
              </>
            ) : (
              <>
                <p>任务有更新会在这里同步，</p>
                <p>做完记得回来看看有没有新板块～</p>
              </>
            )}
          </footer>
        </div>
      </div>

      {isAdmin ? (
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={handleFile}
          className="wn-file-input"
          aria-hidden="true"
          tabIndex={-1}
        />
      ) : null}

      {preview ? (
        <div
          className="wn-preview"
          role="dialog"
          aria-modal="true"
          aria-label="查看原图"
          onClick={() => setPreview(null)}
        >
          <button
            type="button"
            className="wn-preview-close"
            onClick={() => setPreview(null)}
            aria-label="关闭原图"
          >
            ×
          </button>
          <img src={preview.url} alt={preview.alt} onClick={(e) => e.stopPropagation()} />
          <span className="wn-preview-tip">点击空白处关闭</span>
        </div>
      ) : null}

      <style jsx>{`
        .wn-root {
          position: relative;
          display: flex;
          flex-direction: column;
          height: 100%;
          min-height: 0;
          background: #f4f1dd;
          color: #2b2617;
        }
        .wn-header {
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
        .wn-back {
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
        .wn-back:active {
          transform: scale(0.94);
        }
        .wn-header-title {
          text-align: center;
          font-size: 15px;
          font-weight: 700;
          letter-spacing: 0.06em;
          color: #4b5120;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .wn-header-spacer {
          width: 36px;
        }

        .wn-scroll {
          flex: 1 1 auto;
          min-height: 0;
          overflow-y: auto;
          overscroll-behavior-y: contain;
          -webkit-overflow-scrolling: touch;
          padding: 14px 14px calc(28px + env(safe-area-inset-bottom, 0px));
        }
        .wn-poster {
          max-width: 460px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .wn-hero {
          position: relative;
          padding: 22px 18px 20px;
          border-radius: 26px;
          background: linear-gradient(150deg, #dce665 0%, #d3e05c 55%, #c7d447 100%);
          box-shadow: 0 10px 26px rgba(88, 91, 33, 0.2);
          overflow: hidden;
        }
        .wn-hero::after {
          content: '';
          position: absolute;
          right: -26px;
          top: -30px;
          width: 120px;
          height: 120px;
          border-radius: 50%;
          background: rgba(255, 253, 240, 0.35);
        }
        .wn-kicker {
          position: relative;
          margin: 0 0 8px;
          font-size: 9px;
          font-weight: 700;
          letter-spacing: 0.24em;
          color: #5d6224;
          text-transform: uppercase;
        }
        .wn-title {
          position: relative;
          margin: 0;
          font-size: 26px;
          line-height: 1.18;
          font-weight: 900;
          letter-spacing: -0.01em;
          color: #22200e;
        }
        .wn-title-plus {
          display: inline-block;
          margin: 0 4px;
          color: #c0392b;
          font-weight: 900;
        }
        .wn-title-emoji {
          display: inline-block;
          margin-right: 8px;
        }
        .wn-subtitle {
          position: relative;
          margin: 10px 0 0;
          font-size: 12px;
          font-weight: 600;
          color: #4f5420;
        }
        .wn-flag {
          position: relative;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          margin: 12px 0 0;
          padding: 4px 10px;
          border-radius: 999px;
          background: rgba(255, 253, 240, 0.92);
          color: #b3391f;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.02em;
        }

        .wn-threshold {
          position: relative;
          padding: 18px 16px 16px;
          border-radius: 22px;
          background: #fffdf4;
          border: 1px solid rgba(192, 57, 43, 0.16);
          box-shadow: 0 8px 20px rgba(120, 96, 40, 0.1);
        }
        .wn-threshold-badge {
          position: absolute;
          top: -10px;
          left: 16px;
          padding: 3px 10px;
          border-radius: 999px;
          background: #c0392b;
          color: #fff;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.12em;
        }
        .wn-threshold-list {
          margin: 0;
          padding: 0;
          list-style: none;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .wn-threshold-list li {
          display: flex;
          flex-wrap: wrap;
          align-items: baseline;
          gap: 6px;
          font-size: 13px;
          line-height: 1.55;
          color: #4a4227;
        }
        .wn-threshold-list strong {
          font-size: 15px;
          font-weight: 800;
          color: #b53227;
          letter-spacing: -0.01em;
        }
        .wn-threshold-list span {
          font-size: 12.5px;
          color: #5c5433;
        }

        .wn-desc {
          padding: 16px;
          border-radius: 22px;
          background: #fffdf6;
          border: 1px solid rgba(99, 96, 46, 0.1);
          box-shadow: 0 8px 20px rgba(110, 100, 52, 0.08);
        }
        .wn-desc-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 8px;
        }
        .wn-desc-title {
          margin: 0;
          font-size: 14px;
          font-weight: 800;
          color: #33340f;
        }
        .wn-desc-text {
          margin: 0;
          white-space: pre-wrap;
          font-size: 13px;
          line-height: 1.75;
          color: #4a4227;
        }
        .wn-desc-empty {
          margin: 0;
          font-size: 12px;
          color: #a09a6c;
        }
        .wn-desc-actions {
          display: flex;
          gap: 10px;
          margin-top: 10px;
        }

        .wn-textarea {
          width: 100%;
          box-sizing: border-box;
          padding: 10px 12px;
          border: 1px solid rgba(120, 115, 60, 0.22);
          border-radius: 14px;
          background: #fff;
          color: #2b2617;
          font: inherit;
          font-size: 13px;
          line-height: 1.6;
          resize: vertical;
          outline: none;
        }
        .wn-textarea:focus {
          border-color: #b9c33c;
        }
        .wn-input {
          flex: 1 1 auto;
          min-width: 0;
          padding: 9px 11px;
          border: 1px solid rgba(120, 115, 60, 0.22);
          border-radius: 12px;
          background: #fff;
          color: #2b2617;
          font-size: 13px;
          outline: none;
        }
        .wn-input:focus {
          border-color: #b9c33c;
        }

        .wn-module {
          padding: 16px 16px 18px;
          border-radius: 24px;
          background: #fffdf6;
          border: 1px solid rgba(99, 96, 46, 0.1);
          box-shadow: 0 8px 20px rgba(110, 100, 52, 0.08);
        }
        .wn-module-new {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .wn-module-head {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          margin-bottom: 12px;
        }
        .wn-module-head-text {
          flex: 1 1 auto;
          min-width: 0;
        }
        .wn-module-index {
          flex: 0 0 auto;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 30px;
          height: 30px;
          border-radius: 10px;
          background: #dce665;
          color: #3f4416;
          font-size: 12px;
          font-weight: 900;
          font-variant-numeric: tabular-nums;
        }
        .wn-module-title {
          margin: 2px 0 0;
          font-size: 16px;
          font-weight: 800;
          color: #26220f;
        }
        .wn-module-hint {
          margin: 3px 0 0;
          font-size: 11.5px;
          color: #7a7448;
        }
        .wn-module-edit {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-top: 2px;
        }
        .wn-module-actions {
          flex: 0 0 auto;
          display: flex;
          gap: 6px;
        }
        .wn-icon-btn {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 28px;
          height: 28px;
          border: 0;
          border-radius: 999px;
          background: rgba(185, 195, 60, 0.18);
          color: #5c5a2a;
          cursor: pointer;
        }
        .wn-icon-btn:disabled {
          opacity: 0.5;
        }
        .wn-icon-btn-ok {
          background: #dce665;
          color: #33340f;
        }
        .wn-icon-btn-danger {
          background: rgba(192, 57, 43, 0.1);
          color: #b53227;
        }

        .wn-photo-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }
        .wn-photo {
          position: relative;
          aspect-ratio: 3 / 4;
          border-radius: 16px;
          overflow: hidden;
          background: #f3f0dd;
          border: 1.5px dashed rgba(126, 121, 62, 0.28);
        }
        /* 新追加的空位用实线淡边，和已上传的照片区分开 */
        .wn-photo.is-new {
          border-color: rgba(126, 121, 62, 0.16);
        }
        .wn-photo.is-filled {
          border-style: solid;
          border-color: rgba(99, 96, 46, 0.12);
          background: #ece9d2;
        }
        .wn-photo.is-viewer {
          border-color: transparent;
          background: #f1eeda;
        }
        .wn-photo img {
          display: block;
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .wn-photo-open {
          display: block;
          width: 100%;
          height: 100%;
          padding: 0;
          border: 0;
          background: transparent;
          cursor: zoom-in;
        }
        .wn-preview {
          position: absolute;
          inset: 0;
          z-index: 40;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 14px;
          /* 纯色背景，不再半透明模糊，避免照片后面出现虚影 */
          background: #f4f1dd;
        }
        .wn-preview img {
          max-width: 100%;
          max-height: 100%;
          object-fit: contain;
          border-radius: 12px;
          box-shadow: 0 10px 28px rgba(70, 66, 30, 0.16);
        }
        .wn-preview-close {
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
          background: rgba(75, 81, 32, 0.12);
          color: #3f4a1d;
          font-size: 20px;
          line-height: 1;
          cursor: pointer;
        }
        .wn-preview-tip {
          position: absolute;
          left: 0;
          right: 0;
          bottom: 18px;
          text-align: center;
          font-size: 11px;
          color: #9a9464;
        }
        .wn-photo-blank {
          display: block;
          width: 100%;
          height: 100%;
          background: #f3f0dd;
        }
        .wn-photo-add {
          position: absolute;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 100%;
          height: 100%;
          border: 0;
          background: transparent;
          color: #8b8748;
          cursor: pointer;
        }
        .wn-photo-add:active {
          background: rgba(220, 230, 101, 0.28);
        }
        .wn-photo-replace {
          position: absolute;
          right: 8px;
          bottom: 8px;
          padding: 4px 10px;
          border: 0;
          border-radius: 999px;
          background: rgba(34, 32, 14, 0.72);
          color: #fff;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
        }
        /* 单张照片删除：右上角小圆点，点一次变「确认删除」再点才删 */
        .wn-photo-delete {
          position: absolute;
          top: 8px;
          right: 8px;
          z-index: 2;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 24px;
          height: 24px;
          padding: 0;
          border: 0;
          border-radius: 999px;
          background: rgba(34, 32, 14, 0.6);
          color: #fff;
          cursor: pointer;
        }
        .wn-photo-delete.is-confirm {
          width: auto;
          padding: 0 9px;
          background: #b53227;
          font-size: 10.5px;
          font-weight: 800;
        }
        .wn-photo-delete:disabled {
          opacity: 0.5;
        }
        .wn-photo-busy {
          position: absolute;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          background: rgba(255, 253, 246, 0.82);
          color: #5c5433;
          font-size: 12px;
          font-weight: 600;
        }

        .wn-add-module {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          width: 100%;
          padding: 13px;
          border: 1.5px dashed rgba(92, 93, 45, 0.28);
          border-radius: 20px;
          background: rgba(255, 253, 246, 0.5);
          color: #5c5a2a;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
        }
        .wn-add-module:active {
          background: rgba(255, 253, 246, 0.85);
        }

        .wn-btn {
          flex: 1 1 auto;
          padding: 10px 0;
          border: 0;
          border-radius: 12px;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
        }
        .wn-btn:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }
        .wn-btn-ghost {
          background: #efecd9;
          color: #5c5a2a;
        }
        .wn-btn-primary {
          background: #c7d447;
          color: #23250c;
        }

        .wn-notice {
          padding: 16px;
          border-radius: 22px;
          background: #fff6e3;
          border: 1.5px solid rgba(192, 57, 43, 0.22);
          box-shadow: 0 8px 20px rgba(150, 90, 30, 0.1);
        }
        .wn-notice-title {
          margin: 0 0 10px;
          font-size: 17px;
          font-weight: 900;
          color: #c0392b;
          letter-spacing: 0.04em;
        }
        .wn-notice-list {
          margin: 0;
          padding-left: 18px;
          display: flex;
          flex-direction: column;
          gap: 9px;
          font-size: 12.5px;
          line-height: 1.65;
          color: #4a3a26;
        }
        .wn-notice-list li::marker {
          color: #c0392b;
          font-weight: 900;
        }

        .wn-footer {
          padding: 18px 16px 22px;
          border-radius: 22px;
          background: linear-gradient(145deg, #dce665, #c9d648);
          box-shadow: 0 10px 24px rgba(88, 91, 33, 0.18);
          text-align: center;
          color: #33340f;
          font-size: 13px;
          font-weight: 800;
          line-height: 1.7;
          letter-spacing: 0.02em;
        }
        .wn-footer p {
          margin: 0;
        }
        .wn-footer-generic {
          background: #fffdf6;
          border: 1px solid rgba(99, 96, 46, 0.1);
          box-shadow: 0 8px 20px rgba(110, 100, 52, 0.08);
          color: #6d6748;
          font-weight: 700;
        }

        .wn-error {
          margin: 0;
          padding: 10px 12px;
          border-radius: 12px;
          background: #fdecea;
          color: #a12b20;
          font-size: 12px;
          font-weight: 600;
        }

        .wn-file-input {
          position: absolute;
          width: 1px;
          height: 1px;
          opacity: 0;
          pointer-events: none;
        }

        @media (max-width: 340px) {
          .wn-title {
            font-size: 22px;
          }
        }
      `}</style>
    </div>
  )
}
