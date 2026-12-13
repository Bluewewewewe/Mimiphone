import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft, Download } from 'lucide-react'

export const metadata: Metadata = {
  title: '米米宇宙招新啦',
  description: '查看米米宇宙招聘岗位，并下载米米宇宙招聘文档。',
}

export default function RecruitmentPage() {
  return (
    <main className="h-[100dvh] overflow-y-auto overscroll-y-contain bg-[#eee9d5] px-4 py-5 text-[#29242d] [-webkit-overflow-scrolling:touch] sm:py-8">
      <div className="mx-auto w-full max-w-[430px]">
        <header className="mb-4 grid grid-cols-[40px_1fr_40px] items-center">
          <Link
            href="/phone"
            aria-label="返回手机主页"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/70 text-[#174f87] shadow-sm transition-colors hover:bg-white"
          >
            <ArrowLeft size={20} />
          </Link>
          <div className="text-center">
            <h1 className="text-xl font-bold tracking-wide">米米宇宙招新</h1>
            <p className="mt-1 text-xs text-[#6d674f]">期待和你一起建设米米宇宙</p>
          </div>
          <span aria-hidden="true" />
        </header>

        <p className="mb-3 text-center text-xs text-[#6d674f]">
          招聘海报较长，可在页面内上下滑动查看完整内容。
        </p>

                <section className="overflow-hidden rounded-[24px] border border-white/70 bg-white shadow-[0_14px_40px_rgba(62,54,27,0.12)]">
          <Image
            src="/recruitment/recruitment-poster.jpg"
            alt="米米宇宙招聘海报：招聘管理运营、推广运营、法务、财务、美工、审核和研发等岗位"
            width={512}
            height={1024}
            priority
            sizes="(max-width: 462px) calc(100vw - 32px), 430px"
            className="h-auto w-full"
          />
          <div className="border-t border-[#e7dfc3] bg-[#fff9dc] p-4">
            <p className="mb-2 text-xs font-semibold text-[#6d5b20]">
              招聘附件（你提供的原始 Word 文档）
            </p>
            <a
              href="/recruitment/mimi-recruitment.doc"
              download="米米宇宙招聘.doc"
              className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#174f87] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#103e6b]"
            >
              <Download size={18} />
              <span>下载米米宇宙招聘.doc</span>
            </a>
          </div>
        </section>
      </div>
    </main>
  )
}
