import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { formatDurationLabel, getSlidingValue, MAX_STORY_COUNT, MIN_STORY_COUNT } from '../lib/feed'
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
  onClose: () => void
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
      <span id={`${id}-label`} className="block text-sm font-bold text-black">{label}</span>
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
            transition: drag.current ? 'none' : 'transform 160ms ease-out',
            willChange: 'transform',
          }}
        >
          <p className="h-12 flex items-center justify-center text-lg text-neutral-400">{previous || '\u00a0'}</p>
          <p className="h-12 flex items-center justify-center text-2xl font-bold text-black">{formatValue(safeValue)}</p>
          <p className="h-12 flex items-center justify-center text-lg text-neutral-400">{next || '\u00a0'}</p>
        </div>
      </div>
      <p className="text-xs leading-relaxed text-neutral-600">Drag the words up or down, or use the arrow keys.</p>
      <p className="text-xs text-neutral-600 mt-1">{rangeLabel}</p>
    </div>
  )
}

export default function Settings({ land, durationMs, storyCount, onLandChange, onSave, onClose }: SettingsProps) {
  const [customMinutes, setCustomMinutes] = useState(Math.round(durationMs / 60_000))
  const [count, setCount] = useState(storyCount)
  const validDuration = Number.isFinite(customMinutes) && customMinutes >= 1 && customMinutes <= 10_080
  const validCount = Number.isInteger(count) && count >= MIN_STORY_COUNT && count <= MAX_STORY_COUNT
  const canSave = validDuration && validCount
  const timerHours = Number.isFinite(customMinutes) ? Math.round(customMinutes / 60) : 1

  return (
    <div
      className="min-h-screen max-w-xl mx-auto px-6 py-10"
      style={{ background: '#F7F2E7', fontFamily: '"Times New Roman", Times, serif' }}
    >
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-2xl font-extrabold tracking-tight text-black">Settings</h1>
        <button className="text-xl font-bold text-black cursor-pointer" onClick={onClose} aria-label="Back without saving">
          ←
        </button>
      </div>

      <section>
        <h2 className="text-lg font-bold text-black">Refresh timer</h2>
        <p className="text-sm leading-relaxed text-black mt-1">Drag the words in hours, or enter an exact duration in minutes.</p>
        <SlidingWords
          id="timer-words"
          label="Timer in hours"
          min={1}
          max={168}
          value={timerHours}
          rangeLabel="1–168 hours"
          formatValue={hours => formatDurationLabel(hours * 60_000)}
          onChange={hours => setCustomMinutes(hours * 60)}
        />
        <label className="block mt-4 text-sm font-bold text-black" htmlFor="custom-minutes">
          Exact minutes (1–10,080)
        </label>
        <input
          id="custom-minutes"
          type="number"
          min={1}
          max={10_080}
          value={Number.isNaN(customMinutes) ? '' : customMinutes}
          onChange={event => setCustomMinutes(event.target.valueAsNumber)}
          className="mt-2 w-full rounded-lg border border-black bg-transparent px-3 py-2 text-base text-black"
        />
        {!validDuration && <p className="text-sm text-black mt-2">Enter a duration between 1 and 10,080 minutes.</p>}
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-bold text-black">Stories per refresh</h2>
        <p className="text-sm leading-relaxed text-black mt-1">Drag the words to choose 1–15 news stories. A reset quote is added separately.</p>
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
        <label className="block mt-4 text-sm font-bold text-black" htmlFor="story-count">
          Exact number (1–15)
        </label>
        <input
          id="story-count"
          type="number"
          min={MIN_STORY_COUNT}
          max={MAX_STORY_COUNT}
          value={Number.isNaN(count) ? '' : count}
          onChange={event => setCount(event.target.valueAsNumber)}
          className="mt-2 w-full rounded-lg border border-black bg-transparent px-3 py-2 text-base text-black"
        />
        {!validCount && <p className="text-sm text-black mt-2">Enter a whole number between 1 and 15.</p>}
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
              className={`flex items-center gap-3 w-full text-left cursor-pointer pb-5 ${item.country !== 'Mexico' ? 'border-b border-black' : ''}`}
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

      <button
        className="mt-8 w-full rounded-lg border border-black bg-black px-4 py-3 font-bold text-[#F7F2E7] disabled:opacity-40"
        disabled={!canSave}
        onClick={() => onSave({ durationMs: customMinutes * 60_000, storyCount: count })}
      >
        Save and restart timer
      </button>
    </div>
  )
}
