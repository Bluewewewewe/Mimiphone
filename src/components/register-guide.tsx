'use client'

/**
 * 注册须知弹窗
 *
 * 点「注册」才弹，登录流程完全不碰它。
 * 三项前置条件系统验不了（关注官微、超话等级、发帖），只能让用户自己认领：
 * 勾了才能点「去填注册表」。
 *
 * 样式写死在这一个文件里，不依赖任何 CSS Module，
 * 主站 /login 和小手机 /phone 两个注册入口共用同一份，避免两处文案走样。
 */

import { useState } from 'react'

const TAGS = '🌽#米米宇宙# 🌽#栩你渝生# 🌽#栩渝99#'
const WEIBO_URL = 'https://weibo.com/u/4031498714'

export default function RegisterGuide({
  onClose,
  onConfirm,
}: {
  onClose: () => void
  onConfirm: () => void
}) {
  const [checked, setChecked] = useState(false)
  const [copied, setCopied] = useState(false)

  // iOS Safari 上 clipboard API 要 https + 用户手势，两个都满足就直接用；
  // 万一被拒（老系统 / 内嵌 webview）退回 execCommand，别让人点半天没反应
  const copyTags = async () => {
    try {
      await navigator.clipboard.writeText(TAGS)
    } catch {
      try {
        const el = document.createElement('textarea')
        el.value = TAGS
        el.style.position = 'fixed'
        el.style.top = '-1000px'
        el.style.opacity = '0'
        document.body.appendChild(el)
        el.select()
        document.execCommand('copy')
        document.body.removeChild(el)
      } catch {
        /* 复制不了就算了，下面文字还在，能手动选 */
      }
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div className="rg-mask" onClick={onClose}>
      <div className="rg-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="rg-head">
          <div>
            <div className="rg-title">注册须知</div>
            <div className="rg-sub">三项都满足才能提交申请</div>
          </div>
          <button type="button" className="rg-x" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </div>

        <div className="rg-req">
          <span className="rg-no">1</span>
          <div className="rg-body">
            <div className="rg-t">
              关注{' '}
              <a className="rg-link" href={WEIBO_URL} target="_blank" rel="noopener noreferrer">
                「米米宇宙」
              </a>{' '}
              官方微博
            </div>
            <div className="rg-d">点上面带下划线的字直接去主页，别用小号</div>
          </div>
        </div>

        <div className="rg-req">
          <span className="rg-no">2</span>
          <div className="rg-body">
            <div className="rg-t">栩你渝生超话等级 ≥ 8 级</div>
            <div className="rg-d">注册时填等级，审核会抽查核对</div>
          </div>
        </div>

        <div className="rg-req">
          <span className="rg-no">3</span>
          <div className="rg-body">
            <div className="rg-t">在栩你渝生超话发一条有效帖</div>
            <div className="rg-post">
              <div className="rg-tags">{TAGS}</div>
              <div className="rg-post2">15 字以上手打正文 ＋ 9 张图</div>
              <button type="button" className="rg-copy" onClick={copyTags}>
                {copied ? '已复制 ✓' : '复制这行话题'}
              </button>
            </div>
            <div className="rg-d rg-d2">三个话题都要带，正文自己手打，图凑满九宫格</div>
          </div>
        </div>

        <div className="rg-notice">
          <div className="rg-notice-t">审核说明</div>
          <ul className="rg-list">
            <li>全部人工审核，比较慢，耐心等</li>
            <li>一个邮箱 / 一个微博只对应一个账号，别重复提交</li>
            <li>邀请码注册：通过后直接登录</li>
            <li>邮箱注册：通过后收激活邮件，每天限 100 封</li>
          </ul>
        </div>

        <div className="rg-tree">
          <b>邀请树：</b>
          你邀请的人违规，他下面整条链一起封 30 天；你的名额也跟着扣，扣光就拉不了新人。别乱发码。
        </div>

        <label className="rg-agree">
          <span className={`rg-ck ${checked ? 'on' : ''}`} aria-hidden="true">
            {checked ? '✓' : ''}
          </span>
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            className="rg-ck-input"
          />
          我确认已完成以上三项
        </label>

        <button
          type="button"
          className="rg-go"
          disabled={!checked}
          onClick={() => {
            if (!checked) return
            onConfirm()
          }}
        >
          去填注册表
        </button>
      </div>

      <style>{`
        .rg-mask {
          position: fixed;
          inset: 0;
          z-index: 900;
          display: flex;
          align-items: flex-start;
          justify-content: center;
          padding: 56px 14px 24px;
          background: rgba(30, 22, 50, 0.42);
          overflow-y: auto;
          -webkit-overflow-scrolling: touch;
          font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB",
            "Microsoft YaHei", sans-serif;
        }
        .rg-sheet {
          position: relative;
          width: 100%;
          max-width: 400px;
          padding: 22px 22px 20px;
          border-radius: 26px;
          background: #fffdf6;
          box-shadow: 0 18px 50px rgba(43, 33, 64, 0.28);
          box-sizing: border-box;
        }
        .rg-head {
          position: relative;
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
        }
        .rg-title {
          font-size: 21px;
          font-weight: 800;
          color: #2b2140;
          letter-spacing: 0.5px;
          line-height: 1.3;
        }
        .rg-sub {
          margin-top: 5px;
          font-size: 12px;
          color: #8d86a0;
        }
        .rg-x {
          flex-shrink: 0;
          width: 28px;
          height: 28px;
          margin: -2px -4px 0 0;
          border: none;
          border-radius: 50%;
          background: transparent;
          color: #b3adc0;
          font-size: 15px;
          line-height: 1;
          cursor: pointer;
          -webkit-tap-highlight-color: transparent;
        }
        .rg-x:active { background: #f0eddf; }

        .rg-req { margin-top: 15px; }
        .rg-no {
          display: inline-block;
          width: 24px;
          height: 24px;
          line-height: 24px;
          text-align: center;
          background: #d5e46c;
          color: #2b2140;
          font-size: 12.5px;
          font-weight: 800;
          border-radius: 50%;
          vertical-align: top;
        }
        .rg-body {
          display: inline-block;
          width: calc(100% - 34px);
          margin-left: 10px;
          vertical-align: top;
        }
        .rg-t {
          font-size: 14.5px;
          font-weight: 700;
          color: #2b2140;
          line-height: 21px;
        }
        .rg-d {
          margin-top: 3px;
          font-size: 11.5px;
          color: #8d86a0;
          line-height: 17px;
        }
        .rg-d2 { margin-top: 6px; }

        .rg-link {
          color: #2b2140;
          text-decoration: none;
          border-bottom: 2px solid #b9cd52;
          padding-bottom: 1px;
        }
        .rg-link:active { color: #5f7030; }

        .rg-post {
          margin-top: 8px;
          padding: 10px 12px;
          border: 1.5px dashed #b9cd52;
          border-radius: 14px;
          background: #f5f9dd;
        }
        .rg-tags {
          font-size: 12.6px;
          font-weight: 700;
          color: #3d5220;
          line-height: 19px;
          letter-spacing: -0.2px;
          word-break: break-word;
        }
        .rg-post2 {
          margin-top: 3px;
          font-size: 11.5px;
          color: #6f7d4a;
          line-height: 17px;
        }
        .rg-copy {
          margin-top: 7px;
          padding: 5px 12px;
          border: 1px solid #cfdc8c;
          border-radius: 999px;
          background: #ffffff;
          color: #5f7030;
          font-size: 10.5px;
          line-height: 1.4;
          cursor: pointer;
          -webkit-tap-highlight-color: transparent;
        }
        .rg-copy:active { background: #eef4c4; }

        .rg-notice {
          margin-top: 16px;
          padding: 12px 14px 12px 12px;
          border-left: 4px solid #f0b429;
          border-radius: 12px;
          background: #fff7da;
        }
        .rg-notice-t {
          font-size: 12.5px;
          font-weight: 800;
          color: #8a5d00;
          letter-spacing: 0.3px;
        }
        .rg-list {
          margin: 6px 0 0;
          padding-left: 14px;
          list-style: none;
        }
        .rg-list li {
          position: relative;
          font-size: 11.5px;
          color: #7a5c12;
          line-height: 18.5px;
        }
        .rg-list li::before {
          content: "·";
          position: absolute;
          left: -10px;
          font-weight: 800;
        }

        .rg-tree {
          margin-top: 12px;
          font-size: 10.8px;
          color: #8d86a0;
          line-height: 16.5px;
        }
        .rg-tree b { color: #6b6280; font-weight: 700; }

        .rg-agree {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-top: 16px;
          font-size: 12.5px;
          color: #4a4360;
          line-height: 20px;
          cursor: pointer;
          -webkit-tap-highlight-color: transparent;
        }
        .rg-ck {
          flex-shrink: 0;
          width: 19px;
          height: 19px;
          line-height: 19px;
          text-align: center;
          border: 1.5px solid #d8d2e2;
          border-radius: 6px;
          background: #ffffff;
          color: #2b2140;
          font-size: 12px;
          font-weight: 800;
        }
        .rg-ck.on {
          border-color: #d5e46c;
          background: #d5e46c;
        }
        .rg-ck-input {
          position: absolute;
          opacity: 0;
          width: 0;
          height: 0;
          pointer-events: none;
        }

        .rg-go {
          display: block;
          width: 100%;
          height: 52px;
          margin-top: 14px;
          border: none;
          border-radius: 999px;
          background: #2b2140;
          color: #d5e46c;
          font-size: 16px;
          font-weight: 700;
          letter-spacing: 1px;
          cursor: pointer;
          -webkit-tap-highlight-color: transparent;
        }
        .rg-go:active { background: #3a2d57; }
        .rg-go:disabled {
          background: #ded9e6;
          color: #a9a2b8;
          cursor: default;
        }
      `}</style>
    </div>
  )
}
