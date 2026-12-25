import { useState } from 'react'
import { formatDurationLabel, MAX_STORY_COUNT, MIN_STORY_COUNT } from '../lib/feed'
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

const TIMER_PRESETS = [60, 360, 720, 1440]
const STORY_PRESETS = [1, 3, 5, 10, 15]

interface SettingsProps {
  land: string
  durationMs: number
  storyCount: number
  onLandChange: (land: string) => void
  onSave: (preferences: Preferences) => void
  onClose: () => void
}

function choiceClass(active: boolean): string {
  return `rounded-full border border-black px-4 py-2 text-sm font-bold ${active ? 'bg-black text-[#F7F2E7]' : 'bg-transparent text-black'}`
}

export default function Settings({ land, durationMs, storyCount, onLandChange, onSave, onClose }: SettingsProps) {
  const [customMinutes, setCustomMinutes] = useState(Math.round(durationMs / 60_000))
  const [count, setCount] = useState(storyCount)
  const validDuration = Number.isFinite(customMinutes) && customMinutes >= 1 && customMinutes <= 10_080
  const validCount = Number.isInteger(count) && count >= MIN_STORY_COUNT && count <= MAX_STORY_COUNT
  const canSave = validDuration && validCount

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
        <p className="text-sm leading-relaxed text-black mt-1">Choose a preset or enter a custom duration in minutes.</p>
        <div className="flex flex-wrap gap-2 mt-4">
          {TIMER_PRESETS.map(minutes => (
            <button key={minutes} className={choiceClass(customMinutes === minutes)} onClick={() => setCustomMinutes(minutes)}>
              {formatDurationLabel(minutes * 60_000)}
            </button>
          ))}
        </div>
        <label className="block mt-4 text-sm font-bold text-black" htmlFor="custom-minutes">
          Custom minutes (1–10,080)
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
        <p className="text-sm text-black mt-2">Selected: {validDuration ? formatDurationLabel(customMinutes * 60_000) : 'enter a valid duration'}.</p>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-bold text-black">Stories per refresh</h2>
        <p className="text-sm leading-relaxed text-black mt-1">Choose 1–15 news stories. A reset quote is added separately.</p>
        <div className="flex flex-wrap gap-2 mt-4">
          {STORY_PRESETS.map(preset => (
            <button key={preset} className={choiceClass(count === preset)} onClick={() => setCount(preset)}>
              {preset}
            </button>
          ))}
        </div>
        <label className="block mt-4 text-sm font-bold text-black" htmlFor="story-count">
          Custom number (1–15)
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
