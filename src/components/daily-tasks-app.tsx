'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, ChevronRight, Flame, NotebookPen, Pencil, Plus, Trash2 } from 'lucide-react'
import {
  WEIBO_NIGHT_ID,
  notePreview,
  type DailyTask,
  type TaskPhotoMap,
  type TrashPhoto,
} from '@/lib/daily-tasks'
import TaskPoster from '@/components/task-poster'
import TaskNote from '@/components/task-note'
import TaskTrash from '@/components/task-trash'

interface DailyTasksAppProps {
  onClose: () => void
  isAdmin: boolean
  authToken?: string | null
}

export default function DailyTasksApp({ onClose, isAdmin, authToken }: DailyTasksAppProps) {
  const [tasks, setTasks] = useState<DailyTask[]>([])
  const [photos, setPhotos] = useState<TaskPhotoMap>({})
  const [trash, setTrash] = useState<TrashPhoto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null)
  /** 打开的笔记：null 表示没开，'new' 表示新建 */
  const [noteOpen, setNoteOpen] = useState<'new' | string | null>(null)
  const [trashOpen, setTrashOpen] = useState(false)

  const [formMode, setFormMode] = useState<'create' | 'edit'>('create')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [formIcon, setFormIcon] = useState('✨')
  const [formTitle, setFormTitle] = useState('')
  const [formSubtitle, setFormSubtitle] = useState('')
  const [saving, setSaving] = useState(false)

  const loadTasks = useCallback(async () => {
    try {
      const res = await fetch('/api/daily-tasks', { cache: 'no-store' })
      const data = await res.json()
      if (data?.success) {
        setTasks(data.tasks || [])
        setPhotos(data.photos || {})
        setTrash(data.trash || [])
        setError('')
      } else {
        setError(data?.error || '任务加载失败')
      }
    } catch {
      setError('任务加载失败，稍后再试')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadTasks()
  }, [loadTasks])

  function token(): string {
    return authToken || (typeof window !== 'undefined' ? localStorage.getItem('auth_token') : '') || ''
  }

  function openCreate() {
    setFormMode('create')
    setEditingId(null)
    setFormIcon('✨')
    setFormTitle('')
    setFormSubtitle('')
    setFormOpen(true)
    setError('')
  }

  function openEdit(task: DailyTask) {
    setFormMode('edit')
    setEditingId(task.id)
    setFormIcon(task.icon)
    setFormTitle(task.title)
    setFormSubtitle(task.subtitle)
    setFormOpen(true)
    setError('')
  }

  function closeForm() {
    setFormOpen(false)
    setEditingId(null)
    setFormTitle('')
    setFormSubtitle('')
  }

  async function submitForm() {
    const title = formTitle.trim()
    if (!title || saving) return
    setSaving(true)
    setError('')
    try {
      const res = await fetch('/api/daily-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: token(),
          action: formMode === 'edit' ? 'update-task' : 'add-task',
          taskId: formMode === 'edit' ? editingId : undefined,
          icon: formIcon.trim() || '✨',
          title,
          subtitle: formSubtitle.trim(),
        }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '保存失败')
      setTasks(data.tasks || [])
      setPhotos(data.photos || {})
      closeForm()
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败，请重试')
    } finally {
      setSaving(false)
    }
  }

  async function deleteTask(taskId: string) {
    if (!isAdmin) return
    setError('')
    try {
      const res = await fetch('/api/daily-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: token(), action: 'delete-task', taskId }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '删除失败')
      setTasks(data.tasks || [])
      setPhotos(data.photos || {})
      if (activeTaskId === taskId) setActiveTaskId(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败，请重试')
    }
  }

  async function toggleImportant(task: DailyTask) {
    if (!isAdmin) return
    setError('')
    try {
      const res = await fetch('/api/daily-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: token(),
          action: 'set-important',
          taskId: task.id,
          important: !task.important,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || '设置失败')
      setTasks(data.tasks || [])
    } catch (err) {
      setError(err instanceof Error ? err.message : '设置失败，请重试')
    }
  }

  const activeTask = tasks.find((t) => t.id === activeTaskId) || null
  const sortedTasks = [...tasks].sort(
    (a, b) =>
      Number(b.important) - Number(a.important) ||
      Number(b.kind === 'note') - Number(a.kind === 'note')
  )

  if (trashOpen) {
    return (
      <TaskTrash
        trash={trash}
        isAdmin={isAdmin}
        authToken={authToken}
        onBack={() => setTrashOpen(false)}
        onChanged={(nextTasks, nextPhotos, nextTrash) => {
          setTasks(nextTasks)
          setPhotos(nextPhotos)
          setTrash(nextTrash)
        }}
      />
    )
  }

  if (noteOpen !== null) {
    const noteTask = noteOpen === 'new' ? null : tasks.find((t) => t.id === noteOpen) || null
    return (
      <TaskNote
        key={noteOpen}
        task={noteTask}
        isAdmin={isAdmin}
        authToken={authToken}
        onBack={() => setNoteOpen(null)}
        onSaved={(nextTasks, nextPhotos) => {
          setTasks(nextTasks)
          setPhotos(nextPhotos)
          setNoteOpen(null)
        }}
      />
    )
  }

  if (activeTask) {
    return (
      <TaskPoster
        task={activeTask}
        photos={photos[activeTask.id] || {}}
        isAdmin={isAdmin}
        authToken={authToken}
        onBack={() => setActiveTaskId(null)}
        onDataChange={(nextTasks, nextPhotos, nextTrash) => {
          setTasks(nextTasks)
          setPhotos(nextPhotos)
          if (nextTrash) setTrash(nextTrash)
        }}
      />
    )
  }

  return (
    <div className="dt-root">
      <header className="dt-header">
        <button type="button" className="dt-back" onClick={onClose} aria-label="返回手机主页">
          <ArrowLeft size={20} />
        </button>
        <span className="dt-header-title">每日任务</span>
        <span className="dt-header-spacer" aria-hidden="true" />
      </header>

      <div className="dt-scroll">
        <div className="dt-body">
          <section className="dt-hero">
            <p className="dt-kicker">MIMI UNIVERSE · 每日任务</p>
            <h1 className="dt-title">今天做点啥</h1>
            <div className="dt-hero-foot">
              <p className="dt-subtitle">挑一个任务点进去，按图操作就行</p>
              {isAdmin ? (
                <button
                  type="button"
                  className="dt-hero-trash"
                  onClick={() => setTrashOpen(true)}
                  aria-label="最近删除"
                >
                  <Trash2 size={12} />
                  <span>最近删除</span>
                  {trash.length > 0 ? <span className="dt-hero-trash-count">{trash.length}</span> : null}
                </button>
              ) : null}
            </div>
          </section>

          {error ? (
            <p className="dt-error" role="alert">
              {error}
            </p>
          ) : null}

          {loading ? (
            <p className="dt-loading">任务加载中…</p>
          ) : (
            <>
              {isAdmin ? (
                <button type="button" className="dt-add dt-note-add" onClick={() => setNoteOpen('new')}>
                  <NotebookPen size={18} />
                  <span>新建笔记板块</span>
                </button>
              ) : null}

              {sortedTasks.length === 0 ? (
                <p className="dt-loading">还没有任务{isAdmin ? '，在下面新建一个吧' : ''}</p>
              ) : (
                <div className="dt-list">
                  {sortedTasks.map((task) => (
                    <div
                      key={task.id}
                      className={`dt-card${task.important ? ' is-important' : ''}${task.kind === 'note' ? ' is-note' : ''}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        if (task.kind === 'note') {
                          setNoteOpen(task.id)
                        } else {
                          setActiveTaskId(task.id)
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          if (task.kind === 'note') {
                            setNoteOpen(task.id)
                          } else {
                            setActiveTaskId(task.id)
                          }
                        }
                      }}
                    >
                      <span className="dt-card-icon" aria-hidden="true">
                        {task.icon}
                      </span>
                      <span className="dt-card-text">
                        <span className="dt-card-title">
                          {task.important ? (
                            <span className="dt-card-star">
                              <Flame size={11} />
                              重要
                            </span>
                          ) : null}
                          {task.title}
                          {task.id === WEIBO_NIGHT_ID ? <span className="dt-card-tag">内置</span> : null}
                          {task.kind === 'note' ? (
                            <span className="dt-card-tag dt-card-tag-note">笔记</span>
                          ) : null}
                        </span>
                        {task.subtitle || (task.kind === 'note' ? notePreview(task) : '') ? (
                          <span className="dt-card-subtitle">
                            {task.subtitle || notePreview(task)}
                          </span>
                        ) : null}
                      </span>

                      {isAdmin ? (
                        <span className="dt-card-actions">
                          <button
                            type="button"
                            className={`dt-icon-btn${task.important ? ' is-on' : ''}`}
                            aria-label={task.important ? `取消重要：${task.title}` : `设为重要：${task.title}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              toggleImportant(task)
                            }}
                          >
                            <Flame size={14} />
                          </button>
                          <button
                            type="button"
                            className="dt-icon-btn"
                            aria-label={`编辑${task.title}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              if (task.kind === 'note') {
                                setNoteOpen(task.id)
                              } else {
                                openEdit(task)
                              }
                            }}
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            className="dt-icon-btn dt-icon-btn-danger"
                            aria-label={`删除${task.title}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              deleteTask(task.id)
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </span>
                      ) : (
                        <ChevronRight size={17} className="dt-chevron" aria-hidden="true" />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {isAdmin ? (
            formOpen ? (
              <section className="dt-form" aria-label={formMode === 'edit' ? '编辑任务' : '新建任务板块'}>
                <h2 className="dt-form-title">{formMode === 'edit' ? '编辑任务' : '新建任务板块'}</h2>
                <div className="dt-form-row">
                  <label className="dt-label" htmlFor="dt-icon">
                    图标
                  </label>
                  <input
                    id="dt-icon"
                    className="dt-input dt-input-icon"
                    value={formIcon}
                    maxLength={4}
                    onChange={(e) => setFormIcon(e.target.value)}
                    placeholder="✨"
                  />
                </div>
                <div className="dt-form-row">
                  <label className="dt-label" htmlFor="dt-title">
                    名称
                  </label>
                  <input
                    id="dt-title"
                    className="dt-input"
                    value={formTitle}
                    maxLength={20}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="例如：超话签到任务"
                  />
                </div>
                <div className="dt-form-row">
                  <label className="dt-label" htmlFor="dt-subtitle">
                    简介
                  </label>
                  <input
                    id="dt-subtitle"
                    className="dt-input"
                    value={formSubtitle}
                    maxLength={40}
                    onChange={(e) => setFormSubtitle(e.target.value)}
                    placeholder="一句话说明，可留空"
                  />
                </div>
                <div className="dt-form-actions">
                  <button type="button" className="dt-btn dt-btn-ghost" onClick={closeForm}>
                    取消
                  </button>
                  <button
                    type="button"
                    className="dt-btn dt-btn-primary"
                    onClick={submitForm}
                    disabled={!formTitle.trim() || saving}
                  >
                    {saving ? '保存中…' : formMode === 'edit' ? '保存修改' : '保存板块'}
                  </button>
                </div>
              </section>
            ) : (
              <button type="button" className="dt-add" onClick={openCreate}>
                <Plus size={18} />
                <span>新建任务板块</span>
              </button>
            )
          ) : null}

          {isAdmin && !formOpen ? (
            <p className="dt-tip">点卡片右上角的按钮可以编辑或删除；进入任务后可以加板块、写说明、传照片。</p>
          ) : null}
        </div>
      </div>

      <style jsx>{`
        .dt-root {
          display: flex;
          flex-direction: column;
          height: 100%;
          min-height: 0;
          background: #f4f1dd;
          color: #2b2617;
        }
        .dt-header {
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
        .dt-back {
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
        .dt-back:active {
          transform: scale(0.94);
        }
        .dt-header-title {
          text-align: center;
          font-size: 15px;
          font-weight: 700;
          letter-spacing: 0.06em;
          color: #4b5120;
        }
        .dt-header-spacer {
          width: 36px;
        }

        .dt-scroll {
          flex: 1 1 auto;
          min-height: 0;
          overflow-y: auto;
          overscroll-behavior-y: contain;
          -webkit-overflow-scrolling: touch;
          padding: 14px 14px calc(28px + env(safe-area-inset-bottom, 0px));
        }
        .dt-body {
          max-width: 460px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .dt-hero {
          padding: 20px 18px;
          border-radius: 26px;
          background: linear-gradient(150deg, #dce665 0%, #d3e05c 55%, #c7d447 100%);
          box-shadow: 0 10px 26px rgba(88, 91, 33, 0.2);
        }
        .dt-kicker {
          margin: 0 0 6px;
          font-size: 9px;
          font-weight: 700;
          letter-spacing: 0.24em;
          color: #5d6224;
          text-transform: uppercase;
        }
        .dt-title {
          margin: 0;
          font-size: 24px;
          font-weight: 900;
          color: #22200e;
          letter-spacing: -0.01em;
        }
        .dt-subtitle {
          margin: 8px 0 0;
          font-size: 12px;
          font-weight: 600;
          color: #4f5420;
        }
        /* 绿色框底部一行：左边说明，右边「最近删除」入口 */
        .dt-hero-foot {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 10px;
        }
        .dt-hero-trash {
          flex: 0 0 auto;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 5px 10px;
          border: 0;
          border-radius: 999px;
          background: rgba(255, 253, 240, 0.82);
          color: #4f5420;
          font-size: 10.5px;
          font-weight: 800;
          letter-spacing: 0.02em;
          box-shadow: 0 3px 10px rgba(70, 74, 30, 0.16);
          cursor: pointer;
        }
        .dt-hero-trash:active {
          transform: scale(0.96);
        }
        .dt-hero-trash-count {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 15px;
          height: 15px;
          padding: 0 4px;
          border-radius: 999px;
          background: #b3391f;
          color: #fff;
          font-size: 9px;
          font-weight: 800;
        }

        .dt-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .dt-card {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 14px;
          border-radius: 20px;
          background: #fffdf6;
          border: 1px solid rgba(99, 96, 46, 0.1);
          box-shadow: 0 8px 18px rgba(110, 100, 52, 0.08);
          cursor: pointer;
          transition: transform 150ms ease, box-shadow 150ms ease;
        }
        .dt-card:active {
          transform: scale(0.985);
        }
        /* 重要任务：暖红描边 + 左侧色条，和普通卡片区分开 */
        .dt-card.is-important {
          border-color: rgba(214, 92, 52, 0.38);
          box-shadow: 0 10px 24px rgba(198, 82, 45, 0.18);
        }
        .dt-card.is-important::before {
          content: '';
          flex: 0 0 4px;
          align-self: stretch;
          margin: -14px 0 -14px -14px;
          border-radius: 20px 0 0 20px;
          background: linear-gradient(180deg, #f0864f, #d6472b);
        }
        .dt-card-icon {
          flex: 0 0 auto;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 46px;
          height: 46px;
          border-radius: 14px;
          background: #eef3c4;
          font-size: 22px;
          line-height: 1;
        }
        .dt-card-text {
          flex: 1 1 auto;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 3px;
        }
        .dt-card-title {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 15px;
          font-weight: 800;
          color: #26220f;
        }
        /* 「重要」标识：火焰 + 文字，暖红配色 */
        .dt-card-star {
          display: inline-flex;
          align-items: center;
          gap: 2px;
          padding: 1px 6px;
          border-radius: 999px;
          background: rgba(214, 92, 52, 0.14);
          color: #b3391f;
          font-size: 9px;
          font-weight: 800;
        }
        .dt-card-tag {
          padding: 1px 6px;
          border-radius: 999px;
          background: rgba(185, 195, 60, 0.28);
          color: #5c5a2a;
          font-size: 9px;
          font-weight: 700;
        }
        /* 笔记板块的卡片：图标底色换成淡米色，跟任务卡区分 */
        .dt-card.is-note .dt-card-icon {
          background: #f4edd2;
        }
        .dt-card-tag-note {
          background: rgba(120, 115, 60, 0.14);
          color: #6d6748;
        }
        .dt-card-subtitle {
          font-size: 11.5px;
          color: #7a7448;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .dt-chevron {
          flex: 0 0 auto;
          color: #a8a273;
        }
        .dt-card-actions {
          flex: 0 0 auto;
          display: flex;
          gap: 6px;
        }
        .dt-icon-btn {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 28px;
          height: 28px;
          border: 0;
          border-radius: 999px;
          background: rgba(185, 195, 60, 0.2);
          color: #5c5a2a;
          cursor: pointer;
        }
        .dt-icon-btn:active {
          transform: scale(0.94);
        }
        /* 已标记为重要时火焰按钮高亮 */
        .dt-icon-btn.is-on {
          background: rgba(214, 92, 52, 0.16);
          color: #c2410c;
        }
        .dt-icon-btn-danger {
          background: rgba(192, 57, 43, 0.1);
          color: #b53227;
        }

        .dt-add {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          width: 100%;
          padding: 14px;
          border: 1.5px dashed rgba(92, 93, 45, 0.3);
          border-radius: 20px;
          background: rgba(255, 253, 246, 0.5);
          color: #5c5a2a;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
        }
        .dt-add:active {
          background: rgba(255, 253, 246, 0.85);
        }
        /* 笔记入口：和「新建任务板块」同一尺寸，底色略亮一点 */
        .dt-note-add {
          background: rgba(255, 253, 246, 0.72);
        }

        .dt-form {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 16px;
          border-radius: 20px;
          background: #fffdf6;
          border: 1px solid rgba(99, 96, 46, 0.12);
          box-shadow: 0 8px 18px rgba(110, 100, 52, 0.08);
        }
        .dt-form-title {
          margin: 0;
          font-size: 14px;
          font-weight: 800;
          color: #33340f;
        }
        .dt-form-row {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .dt-label {
          flex: 0 0 34px;
          font-size: 12px;
          color: #7a7448;
        }
        .dt-input {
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
        .dt-input:focus {
          border-color: #b9c33c;
        }
        .dt-input-icon {
          flex: 0 0 60px;
          text-align: center;
          font-size: 18px;
        }
        .dt-form-actions {
          display: flex;
          gap: 10px;
          margin-top: 4px;
        }
        .dt-btn {
          flex: 1 1 auto;
          padding: 10px 0;
          border: 0;
          border-radius: 12px;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
        }
        .dt-btn:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }
        .dt-btn-ghost {
          background: #efecd9;
          color: #5c5a2a;
        }
        .dt-btn-primary {
          background: #c7d447;
          color: #23250c;
        }

        .dt-error {
          margin: 0;
          padding: 10px 12px;
          border-radius: 12px;
          background: #fdecea;
          color: #a12b20;
          font-size: 12px;
          font-weight: 600;
        }
        .dt-loading {
          margin: 0;
          padding: 16px;
          text-align: center;
          font-size: 12px;
          color: #8a8557;
        }
        .dt-tip {
          margin: 0;
          text-align: center;
          font-size: 10.5px;
          line-height: 1.6;
          color: #9a9464;
        }
      `}</style>
    </div>
  )
}
