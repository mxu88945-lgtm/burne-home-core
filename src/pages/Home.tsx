import { Link } from 'react-router-dom'
import type { ComponentType } from 'react'
import { useProfileStore, daysTogether } from '@/store/profileStore'
import { useChatStore } from '@/store/chatStore'
import { usePeriodStore } from '@/store/periodStore'
import { computeStat } from '@/lib/period'
import { EditIcon } from '@/components/ui/icons'
import { PhoneIcon, ChatIcon, MailIcon, DatabaseIcon, BookIcon, GearIcon, HeartIcon, ImageIcon, NotebookIcon, CardsIcon } from '@/components/ui/navIcons'
import Avatar from '@/components/ui/Avatar'
import WeatherClock from '@/components/home/WeatherClock'
import { useMusicStore } from '@/store/musicStore'
import { useLetterStore } from '@/store/letterStore'
import { unreadCount } from '@/lib/letters'

const avatarStyle = {
  backgroundColor: 'var(--card-strong)',
  border: '2px solid var(--card-border)',
  boxShadow: '0 8px 22px var(--shadow)',
}

function QuickEntry({
  to,
  Icon,
  title,
  sub,
  tint,
  onClick,
}: {
  to: string
  Icon: ComponentType<{ className?: string }>
  title: string
  sub: string
  /** 专属主色（hex），做图标牌的柔和渐变 */
  tint: string
  onClick?: () => void
}) {
  return (
    <Link
      to={to}
      onClick={onClick}
      className="glass flex min-h-[108px] flex-col items-center justify-center gap-2 rounded-2xl px-3 py-4 text-center transition active:scale-[0.98]"
    >
      <span
        className="grid h-10 w-10 place-items-center rounded-xl"
        style={{
          background: `linear-gradient(135deg, ${tint}33, ${tint}14)`,
          boxShadow: `0 6px 16px ${tint}26`,
          border: `1px solid ${tint}33`,
          color: tint,
        }}
      >
        <Icon className="h-[22px] w-[22px]" />
      </span>
      <span className="text-sm font-medium leading-tight text-ink">{title}</span>
      <span className="line-clamp-1 text-[10px] leading-tight text-muted">{sub}</span>
    </Link>
  )
}

export default function Home() {
  const setMusicSlot = useMusicStore((st) => st.setSlot)
  const { profile, setProfile } = useProfileStore()
  const openLatest = useChatStore((s) => s.openLatest)
  const periodDays = usePeriodStore((s) => s.days)
  const periodLen = usePeriodStore((s) => s.periodLen)
  const pstat = computeStat(periodDays, periodLen)
  const days = daysTogether(profile.anniversary)
  const letters = useLetterStore((s) => s.letters)
  const unreadLetters = unreadCount(letters)
  const lettersOnWay = letters.some((l) => l.from === 'her' && !l.replyId && typeof l.replyDueAt === 'number')
  const letterSub = unreadLetters ? `有 ${unreadLetters} 封新来信` : lettersOnWay ? '信在路上…' : '给他写封信'

  const pMain = !pstat.hasData
    ? '记录'
    : pstat.todayDay
      ? `第 ${pstat.todayDay} 天`
      : pstat.daysUntilNext != null
        ? `${pstat.daysUntilNext} 天`
        : '—'
  const pSub = !pstat.hasData
    ? '生理期日历'
    : pstat.todayDay
      ? '经期中 · 记得喝热水'
      : '距下次生理期'

  function editProfile() {
    const nameA = window.prompt('你的名字', profile.nameA)
    if (nameA === null) return
    const nameB = window.prompt('TA 的名字', profile.nameB)
    if (nameB === null) return
    const anniversary = window.prompt(
      '纪念日（格式 yyyy-mm-dd）',
      profile.anniversary
    )
    if (anniversary === null) return
    const signature = window.prompt('心情签名', profile.signature)
    if (signature === null) return
    setProfile({
      nameA: nameA.trim() || profile.nameA,
      nameB: nameB.trim() || profile.nameB,
      anniversary: anniversary.trim() || profile.anniversary,
      signature: signature.trim() || profile.signature,
    })
  }

  return (
    <div className="home-glassy space-y-2.5">
      <WeatherClock />
      {/* 情侣主视觉 */}
      <section className="glass-strong relative overflow-hidden rounded-3xl px-4 py-5 text-center">
        {/* 头像后一层柔光晕，暖一点、不再白惨惨 */}
        <div
          className="pointer-events-none absolute left-1/2 top-0 h-40 w-64 -translate-x-1/2 -translate-y-1/3 rounded-full"
          style={{ background: 'radial-gradient(circle, var(--accent), transparent 68%)', opacity: 0.16 }}
        />
        <div className="relative flex items-center justify-center gap-4">
          <Avatar
            img={profile.avatarAImg}
            emoji={profile.avatarA}
            className="h-16 w-16 rounded-full text-2xl"
            textCls="text-2xl"
            style={avatarStyle}
          />
          <span className="headline text-xl text-accent-2">&</span>
          <Avatar
            img={profile.avatarBImg}
            emoji={profile.avatarB}
            className="h-16 w-16 rounded-full text-2xl"
            textCls="text-2xl"
            style={avatarStyle}
          />
        </div>
        <h2 className="headline mt-4 text-xl leading-tight text-ink">
          {profile.nameA} <span className="text-accent">♡</span> {profile.nameB}
        </h2>
        <p className="mx-auto mt-1.5 line-clamp-1 max-w-[20rem] text-[11px] leading-relaxed text-muted">
          “{profile.signature}”
        </p>
      </section>

      {/* 纪念日 + 生理期：两条独立横幅，保留主页的重要感。 */}
      <section className="space-y-2.5">
        <button
          type="button"
          onClick={() => {
            const v = window.prompt('你们在一起的纪念日（如 2025-05-01）', profile.anniversary)
            if (v == null) return
            const norm = v.trim().replace(/[./]/g, '-')
            if (norm) setProfile({ anniversary: norm })
          }}
          className="glass relative flex min-h-[88px] w-full items-center justify-center gap-5 overflow-hidden rounded-2xl px-5 py-3 text-center transition active:scale-[0.99]"
        >
          <div
            className="text-4xl font-bold leading-none"
            style={{
              background: 'linear-gradient(135deg, var(--accent), var(--accent-2))',
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              color: 'transparent',
            }}
          >
            {days}
          </div>
          <div className="text-left">
            <div className="label text-[11px]"><span className="text-accent">♡</span> 一起的 {days} 天</div>
            <div className="mt-1 flex items-center gap-1 text-[10px] text-muted">
              Since {profile.anniversary}<EditIcon className="h-3 w-3" />
            </div>
          </div>
        </button>

        <Link
          to="/calendar"
          className="glass flex min-h-[88px] items-center justify-center gap-4 rounded-2xl px-5 py-3 transition active:scale-[0.99]"
        >
          <span
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
            style={{
              background: 'linear-gradient(135deg, #f7a8c433, #f7a8c414)',
              border: '1px solid #f7a8c433',
              color: '#ef7a9b',
            }}
          >
            <HeartIcon className="h-5 w-5" />
          </span>
          <div className="text-right">
            <div className="label text-[11px]">生理期</div>
            <div className="mt-1 whitespace-nowrap text-[10px] text-muted">{pSub}</div>
          </div>
          <div className="whitespace-nowrap text-2xl font-semibold" style={{ color: '#ef7a9b' }}>{pMain}</div>
        </Link>
      </section>

      {/* 音乐小卡：播放器本体挂在 AppLayout（换页不断播），这里只是挂载点 */}
      <div ref={setMusicSlot} />

      {/* 小手机 + 今天聊聊（并排两块） */}
      <section className="grid grid-cols-2 gap-2.5">
        <QuickEntry to="/phone" Icon={PhoneIcon} title="小手机" sub="像发消息一样聊 · 短句" tint="#6aa9f0" />
        <QuickEntry to="/chat" Icon={ChatIcon} title="今天聊聊" sub="说点什么吧" tint="#f48fb1" onClick={openLatest} />
      </section>

      {/* 0.8.18 信箱：和主聊天同级的写信房间 */}
      <Link
        to="/letters"
        className="bw-home-letters glass flex min-h-[64px] items-center gap-3.5 rounded-2xl px-4 py-3 transition active:scale-[0.99]"
      >
        <span
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
          style={{ background: 'linear-gradient(135deg, #8fa3c933, #8fa3c914)', border: '1px solid #8fa3c933', color: '#6f86b3' }}
        >
          <MailIcon className="h-[22px] w-[22px]" />
        </span>
        <span className="min-w-0 flex-1 text-left">
          <span className="block text-sm font-medium leading-tight text-ink">信箱</span>
          <span className="mt-1 block truncate text-[10px] leading-tight text-muted">{letterSub}</span>
        </span>
        {unreadLetters > 0 && (
          <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold leading-none" style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}>
            {unreadLetters}
          </span>
        )}
        <span className="shrink-0 text-muted">›</span>
      </Link>

      {/* 快捷入口（两列平铺） */}
      <section className="grid grid-cols-2 gap-2.5">
        <QuickEntry to="/memories" Icon={DatabaseIcon} title="我们的记忆" sub="摘要 · 核心 · 全部" tint="#b191e0" />
        <QuickEntry to="/reading" Icon={BookIcon} title="一起看书" sub="和 TA 共读一本书" tint="#e6a760" />
        <QuickEntry to="/settings/album" Icon={ImageIcon} title="我们的相册" sub="他随时能翻来看" tint="#e58e7a" />
        <QuickEntry to="/settings/diary" Icon={NotebookIcon} title="他的日记" sub="私人日记 · 有感才写" tint="#7aa6c9" />
        <QuickEntry to="/doudizhu" Icon={CardsIcon} title="斗地主" sub="和伯恩、顾祁砚打一局" tint="#e07b67" />
        <QuickEntry to="/settings" Icon={GearIcon} title="设置" sub="同步 · 备份 · 隐私" tint="#5cb6a6" />
      </section>

      <button
        type="button"
        onClick={editProfile}
        className="mx-auto block text-[10px] leading-none text-muted underline-offset-4 hover:underline"
      >
        ✎ 编辑主页信息
      </button>
    </div>
  )
}
