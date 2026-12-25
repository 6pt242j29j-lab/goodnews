import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { getSlidingValue, MAX_STORY_COUNT, MIN_STORY_COUNT } from '../lib/feed'
import type { Preferences } from '../types'

const LANDEN: { flag: string; country: string }[] = [
  { flag: '🌍', country: 'Worldwide' },
  { flag: '🇳🇱', country: 'Netherlands' },
  { flag: '🇧🇪', country: 'Belgium' },
  { flag: '🇩🇪', country: 'Germany' },
  { flag: '🇬🇧', country: 'United Kingdom' },
  { flag: '🇫🇷', country: 'France' },
  { flag: '🇪🇸', country: 'Spain' },
  { flag: '🇪🇺', country: 'European Union' },
  { flag: '🇺🇸', country: 'United States' },
  { flag: '🇰🇪', country: 'Kenya' },
  { flag: '🇧🇷', country: 'Brazil' },
  { flag: '🇲🇽', country: 'Mexico' },
]

interface SettingsProps {
  land: string
  durationMs: number
  storyCount: number
  onLandChange: (land: string) => void
  onSave: (preferences: Preferences) => void
}

interface SlidingWordsProps {
  id: string
  label: string
  min: number
  max: number
  value: number
  rangeLabel: string
  formatValue: (value: number) => string
  onChange: (value: number) => void
}

function SlidingWords({ id, label, min, max, value, rangeLabel, formatValue, onChange }: SlidingWordsProps) {
  const [offset, setOffset] = useState(0)
  const drag = useRef<{ pointerId: number; startY: number; startValue: number; lastValue: number } | null>(null)
  const safeValue = Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : min
  const previous = safeValue > min ? formatValue(safeValue - 1) : ''
  const next = safeValue < max ? formatValue(safeValue + 1) : ''

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { pointerId: event.pointerId, startY: event.clientY, startValue: safeValue, lastValue: safeValue }
    setOffset(0)
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return
    const delta = event.clientY - drag.current.startY
    const nextValue = getSlidingValue(drag.current.startValue, delta, min, max)
    setOffset(delta)
    if (nextValue !== drag.current.lastValue) {
      drag.current.lastValue = nextValue
      onChange(nextValue)
    }
  }

  const finishDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId === event.pointerId && event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    drag.current = null
    setOffset(0)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let nextValue = safeValue
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') nextValue += 1
    else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') nextValue -= 1
    else if (event.key === 'Home') nextValue = min
    else if (event.key === 'End') nextValue = max
    else return
    event.preventDefault()
    onChange(Math.min(max, Math.max(min, nextValue)))
  }

  return (
    <div className="mt-4">
      <div className="flex items-baseline justify-between gap-4">
        <span id={`${id}-label`} className="block text-sm font-bold text-black">{label}</span>
        <span className="text-xs text-neutral-600">{rangeLabel}</span>
      </div>
      <div
        id={id}
        role="slider"
        tabIndex={0}
        aria-labelledby={`${id}-label`}
        aria-orientation="vertical"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={safeValue}
        aria-valuetext={formatValue(safeValue)}
        className="sliding-words my-2 h-36 overflow-hidden border-y border-black/20"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onLostPointerCapture={() => { drag.current = null; setOffset(0) }}
        onKeyDown={handleKeyDown}
      >
        <div
          style={{
            transform: `translateY(${offset}px)`,
            transition: drag.current ? 'none' : 'transform 450ms ease-out',
            willChange: 'transform',
          }}
        >
          <p className="h-12 flex items-center justify-center text-lg text-neutral-400">{previous || '\u00a0'}</p>
          <p className="h-12 flex items-center justify-center text-2xl font-bold text-black">{formatValue(safeValue)}</p>
          <p className="h-12 flex items-center justify-center text-lg text-neutral-400">{next || '\u00a0'}</p>
        </div>
      </div>
      <p className="text-sm leading-relaxed text-neutral-600">Swipe the words up or down.</p>
    </div>
  )
}

export default function Settings({ land, durationMs, storyCount, onLandChange, onSave }: SettingsProps) {
  const [timerHours, setTimerHours] = useState(() => Math.min(12, Math.max(1, Math.round(durationMs / 3_600_000))))
  const [count, setCount] = useState(storyCount)

  return (
    <div
      className="min-h-screen max-w-xl mx-auto px-6 py-10"
      style={{
        background: '#F7F2E7',
        fontFamily: '"Times New Roman", Times, serif',
        paddingTop: 'max(2.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(2.5rem, env(safe-area-inset-bottom))',
      }}
    >
      <div
        className="sticky z-10 -mx-6 mb-8 flex items-center justify-between bg-[#F7F2E7] px-6 py-4"
        style={{ top: 'env(safe-area-inset-top)' }}
      >
        <h1 className="text-2xl font-extrabold tracking-tight text-black">Settings</h1>
        <button
          className="min-h-11 min-w-11 rounded-lg border border-black bg-black px-4 py-2 text-base font-bold text-[#F7F2E7] touch-manipulation"
          onClick={() => onSave({ durationMs: timerHours * 3_600_000, storyCount: count })}
          aria-label="Confirm settings"
        >
          ✓ Confirm
        </button>
      </div>

      <section>
        <h2 className="text-lg font-bold text-black">Refresh timer</h2>
        <p className="text-sm leading-relaxed text-black mt-1">Swipe the words to choose between 1 and 12 hours.</p>
        <SlidingWords
          id="timer-words"
          label="Timer in hours"
          min={1}
          max={12}
          value={timerHours}
          rangeLabel="1–12 hours"
          formatValue={hours => `${hours} ${hours === 1 ? 'hour' : 'hours'}`}
          onChange={setTimerHours}
        />
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-bold text-black">Stories per refresh</h2>
        <p className="text-sm leading-relaxed text-black mt-1">Swipe the words to choose 1–15 news stories. A reset quote is added separately.</p>
        <SlidingWords
          id="story-count-words"
          label="Number of stories"
          min={MIN_STORY_COUNT}
          max={MAX_STORY_COUNT}
          value={count}
          rangeLabel="1–15 stories"
          formatValue={value => `${value} ${value === 1 ? 'story' : 'stories'}`}
          onChange={setCount}
        />
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-bold text-black mb-2">Country</h2>
        <p className="text-base leading-relaxed text-black mb-6">
          Stories from your region appear first and are marked as local, so you can spot them at a glance.
        </p>
        <div className="space-y-5">
          {LANDEN.map(item => (
            <button
              key={item.country}
              className={`flex min-h-11 items-center gap-3 w-full text-left cursor-pointer pb-5 touch-manipulation ${item.country !== 'Mexico' ? 'border-b border-black' : ''}`}
              onClick={() => onLandChange(item.country)}
            >
              <span className="text-2xl" aria-hidden>{item.flag}</span>
              <span className={`text-xl leading-snug ${land === item.country ? 'font-extrabold' : 'font-bold'} text-black`}>
                {item.country}
              </span>
              {land === item.country && <span className="ml-auto text-sm text-black">✓</span>}
            </button>
          ))}
        </div>
      </section>

    </div>
  )
}
