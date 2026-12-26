import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer } from 'recharts'
import Settings from './components/Settings'
import { QUOTES } from './data/quotes'
import { STORIES } from './data/stories'
import {
  clampDuration,
  formatRemainingTime,
  getNextStartIndex,
  getStoryBatch,
  getStoryScrollOptions,
  isLocalStory,
  quoteToStory,
  STORIES_PER_REFRESH,
} from './lib/feed'
import { getCopy } from './lib/i18n'
import type { Copy } from './lib/i18n'
import { addReadStoryId, parseReadStoryIds, READ_STORIES_STORAGE_KEY } from './lib/readStories'
import { shareStory } from './lib/share'
import { filterByLanguage, isLanguage, loadStoryPool } from './lib/storyPool'
import type { FontScale, Language, Preferences, Quote, Story } from './types'

const STORAGE_KEY = 'good-news-feed-v2'
const DEFAULT_DURATION_MS = 12 * 60 * 60 * 1000

interface StoredFeed {
  durationMs: number
  language: Language
  fontScale: FontScale
  timerEndsAt: number
  batchStart: number
  cycle: number
  feedQuoteIndex: number | null
}

function getPreferredLanguage(): Language {
  return typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('nl') ? 'nl' : 'en'
}

function loadFeed(): StoredFeed {
  const fallback: StoredFeed = {
    durationMs: DEFAULT_DURATION_MS,
    language: getPreferredLanguage(),
    fontScale: 'standard',
    timerEndsAt: Date.now() + DEFAULT_DURATION_MS,
    batchStart: 0,
    cycle: 0,
    feedQuoteIndex: null,
  }
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<StoredFeed> | null
    if (!parsed) return fallback
    const durationMs = clampDuration(parsed.durationMs ?? DEFAULT_DURATION_MS)
    return {
      durationMs,
      language: isLanguage(parsed.language) ? parsed.language : getPreferredLanguage(),
      fontScale: parsed.fontScale === 'large' ? 'large' : 'standard',
      timerEndsAt: typeof parsed.timerEndsAt === 'number' && Number.isFinite(parsed.timerEndsAt)
        ? parsed.timerEndsAt
        : Date.now() + durationMs,
      batchStart: typeof parsed.batchStart === 'number' && Number.isFinite(parsed.batchStart)
        ? Math.max(0, Math.trunc(parsed.batchStart))
        : 0,
      cycle: typeof parsed.cycle === 'number' && Number.isFinite(parsed.cycle)
        ? Math.max(0, Math.trunc(parsed.cycle))
        : 0,
      feedQuoteIndex: typeof parsed.feedQuoteIndex === 'number' && Number.isFinite(parsed.feedQuoteIndex)
        ? Math.max(0, Math.trunc(parsed.feedQuoteIndex))
        : null,
    }
  } catch {
    return fallback
  }
}

function loadReadStories(): string[] {
  try {
    return parseReadStoryIds(JSON.parse(localStorage.getItem(READ_STORIES_STORAGE_KEY) ?? 'null'))
  } catch {
    return []
  }
}

function useLand() {
  const [land, setLand] = useState(() => {
    try {
      return localStorage.getItem('goed-nieuws-land') || 'Worldwide'
    } catch {
      return 'Worldwide'
    }
  })
  const kies = (country: string) => {
    setLand(country)
    try {
      localStorage.setItem('goed-nieuws-land', country)
    } catch {}
  }
  return { land, kies }
}

function Photo({ story, copy }: { story: Story; copy: Copy }) {
  const [broken, setBroken] = useState(false)
  return (
    <figure className="my-4">
      {story.imageUrl && !broken ? (
        <img
          src={story.imageUrl}
          alt={story.imageAlt ?? story.headline}
          onError={() => setBroken(true)}
          loading="lazy"
          className="w-full rounded-lg object-cover"
          style={{ height: 180 }}
        />
      ) : (
        <div
          className="w-full rounded-lg flex flex-col items-center justify-center text-neutral-700"
          style={{ background: story.photoColor, height: 180 }}
        >
          <svg
            viewBox="0 0 48 48"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            className="h-10 w-10"
            aria-hidden="true"
          >
            <rect x="6" y="8" width="36" height="32" rx="2" />
            <circle cx="17" cy="18" r="3" />
            <path d="M8 36l10-10 7 7 6-6 9 9" />
          </svg>
          <span className="mt-2 text-sm">{copy.imageUnavailable}</span>
        </div>
      )}
      <figcaption className="text-xs text-neutral-600 mt-1" style={{ fontFamily: '"Times New Roman", Times, serif' }}>
        <span>{story.imageAlt ?? story.headline}</span>
        {story.imageCredit && (
          <span className="block mt-1">
            {copy.photo}{' '}
            <a href={story.imageCredit.sourceUrl} target="_blank" rel="noreferrer" className="underline">
              {story.imageCredit.author}
            </a>
            {' · '}
            <a href={story.imageCredit.licenseUrl} target="_blank" rel="noreferrer" className="underline">
              {story.imageCredit.license}
            </a>
          </span>
        )}
      </figcaption>
    </figure>
  )
}

function Chart({ chart }: { chart: NonNullable<Story['chart']> }) {
  const color = '#1a1a1a'
  return (
    <figure className="my-4">
      <div style={{ height: 110 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chart.data} margin={{ top: 5, right: 5, bottom: 0, left: -20 }}>
            <XAxis dataKey="name" tick={{ fontSize: 10, fill: color }} axisLine={{ stroke: color }} tickLine={false} />
            <YAxis tick={{ fontSize: 10, fill: color }} axisLine={false} tickLine={false} />
            <Bar dataKey="value" fill={color} barSize={40} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="text-xs text-neutral-600 mt-1">{chart.note}</figcaption>
    </figure>
  )
}

function QuotePreview({ quote }: { quote: Quote }) {
  return (
    <article className="my-6 border-y border-black py-6">
      <h2 className="text-2xl font-bold leading-snug text-black">“{quote.text}”</h2>
      <p className="text-sm text-neutral-600 mt-2">{quote.author} · {quote.lifespan}</p>
      <p className="text-base leading-relaxed text-black mt-3">{quote.bio}</p>
      <a href={quote.sourceUrl} target="_blank" rel="noreferrer" className="inline-block text-sm underline text-black mt-3">
        {quote.work}
      </a>
    </article>
  )
}

function ResetChoice({ quote, copy, refreshing, onStories, onQuote, onSettings }: {
  quote: Quote
  copy: Copy
  refreshing: boolean
  onStories: () => void
  onQuote: () => void
  onSettings: () => void
}) {
  return (
    <main
      className="min-h-screen max-w-xl mx-auto px-6 py-10"
      style={{ background: '#F7F2E7', fontFamily: '"Times New Roman", Times, serif' }}
    >
      <div className="flex justify-between items-start gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-black">{copy.resetTitle}</h1>
          <p className="text-lg font-bold tabular-nums text-black mt-2">00:00:00</p>
        </div>
        <button className="min-h-11 text-lg font-bold text-black cursor-pointer" onClick={onSettings}>{copy.settings}</button>
      </div>
      <p className="text-base leading-relaxed text-black mt-6">{copy.resetText}</p>
      <QuotePreview quote={quote} />
      <div className="space-y-3">
        <button
          className="w-full min-h-11 rounded-lg border border-black bg-black px-4 py-3 font-bold text-[#F7F2E7] disabled:opacity-60"
          onClick={onStories}
          disabled={refreshing}
        >
          {refreshing ? copy.loading : copy.loadNewStories}
        </button>
        <button className="w-full min-h-11 rounded-lg border border-black bg-transparent px-4 py-3 font-bold text-black" onClick={onQuote}>
          {copy.readQuote}
        </button>
      </div>
    </main>
  )
}

function QuoteView({ quote, copy, onBack }: { quote: Quote; copy: Copy; onBack: () => void }) {
  return (
    <main
      className="min-h-screen max-w-xl mx-auto px-6 py-10"
      style={{ background: '#F7F2E7', fontFamily: '"Times New Roman", Times, serif' }}
    >
      <button className="min-h-11 text-lg font-bold text-black cursor-pointer" onClick={onBack}>{copy.backToStories}</button>
      <article className="mt-8">
        <h1 className="text-3xl font-extrabold leading-tight text-black">“{quote.text}”</h1>
        <p className="text-sm text-neutral-600 mt-3">{quote.author} · {quote.lifespan}</p>
        <p className="text-xs text-neutral-600 mt-2">
          <a href={quote.sourceUrl} target="_blank" rel="noreferrer" className="underline">{quote.work}</a>
        </p>
        <p className="text-base leading-relaxed text-black mt-6">{quote.bio}</p>
        <p className="text-base leading-relaxed text-black mt-4">{quote.context}</p>
      </article>
    </main>
  )
}

export default function App() {
  const [initial] = useState(loadFeed)
  const [durationMs, setDurationMs] = useState(initial.durationMs)
  const [language, setLanguage] = useState<Language>(initial.language)
  const [fontScale, setFontScale] = useState<FontScale>(initial.fontScale)
  const [timerEndsAt, setTimerEndsAt] = useState(initial.timerEndsAt)
  const [batchStart, setBatchStart] = useState(initial.batchStart)
  const [cycle, setCycle] = useState(initial.cycle)
  const [feedQuoteIndex, setFeedQuoteIndex] = useState(initial.feedQuoteIndex)
  const [now, setNow] = useState(() => Date.now())
  const [open, setOpen] = useState<Story['id'] | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [instellingen, setInstellingen] = useState(false)
  const [quoteOpen, setQuoteOpen] = useState(false)
  const [remoteStories, setRemoteStories] = useState<Story[] | null>(null)
  const [poolError, setPoolError] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const storyElements = useRef(new Map<Story['id'], HTMLDivElement>())
  const [readStoryIds, setReadStoryIds] = useState<string[]>(loadReadStories)
  const [shareFeedback, setShareFeedback] = useState<{ id: Story['id']; message: string } | null>(null)
  const { land, kies } = useLand()
  const copy = getCopy(language)

  const refreshStoryPool = useCallback(async () => {
    const result = await loadStoryPool(
      (input, init) => fetch(input, init),
      {
        getItem: key => localStorage.getItem(key),
        setItem: (key, value) => localStorage.setItem(key, value),
      },
    )
    setRemoteStories(result.stories)
    setPoolError(!result.fresh)
    return result.stories
  }, [])

  useEffect(() => {
    void refreshStoryPool()
  }, [refreshStoryPool])

  useEffect(() => {
    setShareFeedback(null)
    if (open === null) return
    setReadStoryIds(current => addReadStoryId(current, open))
    const frame = requestAnimationFrame(() => {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      storyElements.current.get(open)?.scrollIntoView(getStoryScrollOptions(reducedMotion))
    })
    return () => cancelAnimationFrame(frame)
  }, [open])

  useEffect(() => {
    try {
      localStorage.setItem(READ_STORIES_STORAGE_KEY, JSON.stringify(readStoryIds))
    } catch {}
  }, [readStoryIds])

  useEffect(() => {
    const root = document.documentElement
    const previous = root.style.fontSize
    root.style.fontSize = fontScale === 'large' ? '112.5%' : '100%'
    return () => { root.style.fontSize = previous }
  }, [fontScale])

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    try {
      const stored: StoredFeed = { durationMs, language, fontScale, timerEndsAt, batchStart, cycle, feedQuoteIndex }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stored))
    } catch {}
  }, [durationMs, language, fontScale, timerEndsAt, batchStart, cycle, feedQuoteIndex])

  const remainingMs = Math.max(0, timerEndsAt - now)
  const expired = remainingMs === 0
  const timer = formatRemainingTime(remainingMs)
  const pendingQuote = QUOTES[cycle % QUOTES.length]
  const feedQuote = feedQuoteIndex === null ? null : QUOTES[feedQuoteIndex % QUOTES.length]
  const activePool = remoteStories !== null && remoteStories.length > 0 ? remoteStories : STORIES
  const localizedPool = filterByLanguage(activePool, language)
  const batch = getStoryBatch(localizedPool, batchStart, STORIES_PER_REFRESH)

  const verhalen = [...batch].sort((a, b) => Number(isLocalStory(b, land)) - Number(isLocalStory(a, land)))
  if (feedQuote) verhalen.unshift(quoteToStory(feedQuote))

  const handleShare = async (story: Story) => {
    setShareFeedback(null)
    const result = await shareStory(
      { title: story.headline, url: story.sourceUrl },
      {
        share: navigator.share ? target => navigator.share(target) : undefined,
        copyText: navigator.clipboard ? text => navigator.clipboard.writeText(text) : undefined,
      },
    )
    if (result === 'cancelled') return
    const message = result === 'shared'
      ? copy.shared
      : result === 'copied'
        ? copy.linkCopied
        : result === 'unavailable'
          ? copy.shareUnavailable
          : copy.shareError
    setShareFeedback({ id: story.id, message })
  }

  const savePreferences = (preferences: Preferences) => {
    const nextDuration = clampDuration(preferences.durationMs)
    setDurationMs(nextDuration)
    setLanguage(preferences.language)
    setFontScale(preferences.fontScale)
    setBatchStart(0)
    setTimerEndsAt(Date.now() + nextDuration)
    setNow(Date.now())
    setInstellingen(false)
    setQuoteOpen(false)
    setOpen(null)
  }

  const chooseStories = async () => {
    if (isRefreshing) return
    setIsRefreshing(true)
    try {
      const latestRemote = await refreshStoryPool()
      const latestPool = latestRemote.length > 0 ? latestRemote : STORIES
      const latestLocalized = filterByLanguage(latestPool, language)
      setFeedQuoteIndex(cycle % QUOTES.length)
      setBatchStart(value => getNextStartIndex(value, STORIES_PER_REFRESH, latestLocalized.length))
      setCycle(value => value + 1)
      setTimerEndsAt(Date.now() + durationMs)
      setNow(Date.now())
      setQuoteOpen(false)
      setOpen(null)
    } finally {
      setIsRefreshing(false)
    }
  }

  const chooseQuote = () => {
    setFeedQuoteIndex(cycle % QUOTES.length)
    setCycle(value => value + 1)
    setTimerEndsAt(Date.now() + durationMs)
    setNow(Date.now())
    setQuoteOpen(true)
    setOpen(null)
  }

  const showOtherLanguage = () => {
    setLanguage(value => value === 'nl' ? 'en' : 'nl')
    setBatchStart(0)
    setOpen(null)
  }

  if (instellingen) {
    return (
      <Settings
        land={land}
        durationMs={durationMs}
        language={language}
        fontScale={fontScale}
        onLandChange={kies}
        onSave={savePreferences}
      />
    )
  }

  if (expired) {
    return (
      <ResetChoice
        quote={pendingQuote}
        copy={copy}
        refreshing={isRefreshing}
        onStories={() => { void chooseStories() }}
        onQuote={chooseQuote}
        onSettings={() => setInstellingen(true)}
      />
    )
  }

  if (quoteOpen && feedQuote) {
    return <QuoteView quote={feedQuote} copy={copy} onBack={() => setQuoteOpen(false)} />
  }

  return (
    <div
      className="min-h-screen max-w-xl mx-auto px-6 py-10"
      style={{ background: '#F7F2E7', fontFamily: '"Times New Roman", Times, serif' }}
    >
      <div className="flex justify-between items-start mb-8">
        <h1 className="text-2xl font-extrabold tracking-tight text-black">{copy.appName}</h1>
        <button className="min-h-11 text-lg font-bold text-black cursor-pointer" onClick={() => setInstellingen(true)} aria-label={copy.openSettings}>
          {copy.settings}
        </button>
      </div>

      {poolError && <p role="status" className="text-sm leading-relaxed text-neutral-700 mb-6">{copy.offlineWarning}</p>}

      {remoteStories !== null && localizedPool.length === 0 && (
        <section className="mb-8 border-y border-black py-6">
          <h2 className="text-xl font-bold text-black">{copy.noStoriesTitle}</h2>
          <p className="text-base leading-relaxed text-black mt-2">{copy.noStoriesBody}</p>
          <button className="min-h-11 mt-4 rounded-lg border border-black px-4 py-3 font-bold text-black" onClick={showOtherLanguage}>
            {language === 'nl' ? copy.showEnglish : copy.showDutch}
          </button>
        </section>
      )}

      <div className="space-y-8">
        {verhalen.map((story, index) => {
          const isOpen = open === story.id
          const isRead = readStoryIds.includes(String(story.id))
          return (
            <motion.div
              key={story.id}
              ref={element => {
                if (element) storyElements.current.set(story.id, element)
                else storyElements.current.delete(story.id)
              }}
              initial={false}
              onClick={() => setOpen(isOpen ? null : story.id)}
              onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') setOpen(isOpen ? null : story.id)
              }}
              role="button"
              tabIndex={0}
              aria-expanded={isOpen}
              className={`scroll-mt-4 cursor-pointer select-none pb-8 ${index < verhalen.length - 1 ? 'border-b border-black' : ''}`}
            >
              <h2 className={`text-xl leading-snug ${isRead ? 'font-medium text-neutral-600' : 'font-bold text-black'}`}>
                {story.headline}
              </h2>
              <div className="flex gap-3">
                {isRead && <p className="text-sm text-neutral-600 mt-1 italic">{copy.read}</p>}
                {isLocalStory(story, land) && <p className="text-sm text-black mt-1 italic">{copy.local}</p>}
                {story.category === 'science' && <p className="text-sm text-black mt-1 italic">{copy.science}</p>}
              </div>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.25 }}
                    className="overflow-hidden"
                    onClick={event => { event.stopPropagation(); setOpen(null) }}
                  >
                    <p className="text-xs text-neutral-600 mb-2 pt-2">
                      {story.date} · <a href={story.sourceUrl} target="_blank" rel="noreferrer" className="underline">{story.source}</a>
                    </p>
                    <button
                      type="button"
                      className="min-h-11 mb-3 rounded-lg border border-black px-4 py-2 text-sm font-bold text-black touch-manipulation"
                      onClick={event => {
                        event.stopPropagation()
                        void handleShare(story)
                      }}
                    >
                      {copy.share}
                    </button>
                    {shareFeedback?.id === story.id && (
                      <p role="status" className="text-sm leading-relaxed text-neutral-700 mb-3">{shareFeedback.message}</p>
                    )}
                    {story.imageUrl && <Photo story={story} copy={copy} />}
                    {story.body.map((paragraph, paragraphIndex) => (
                      <p key={paragraphIndex} className="text-base leading-relaxed text-black">{paragraph}</p>
                    ))}
                    {story.chart && <Chart chart={story.chart} />}
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )
        })}
      </div>

      <motion.div
        initial={false}
        className="mt-12 pt-4 pb-6 cursor-pointer select-none"
        style={{ borderTop: '1px solid black' }}
        onClick={() => setRevealed(value => !value)}
      >
        <h2 className="text-xl font-bold leading-snug text-black tabular-nums">{timer}</h2>
        <AnimatePresence initial={false}>
          {revealed && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25 }}
              className="overflow-hidden"
            >
              <p className="text-base leading-relaxed text-black pt-2">{copy.timerExplanation}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
      <a href="./images/stories/ATTRIBUTION.md" target="_blank" rel="noreferrer" className="text-xs underline text-neutral-600">
        {copy.photoCredits}
      </a>
    </div>
  )
}
