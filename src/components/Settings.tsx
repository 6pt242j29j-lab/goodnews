import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { getSlidingValue } from '../lib/feed'
import { getCopy } from '../lib/i18n'
import type { FontScale, Language, Preferences } from '../types'

const LANDEN = [
  'Worldwide',
  'Netherlands',
  'Belgium',
  'Germany',
  'United Kingdom',
  'France',
  'Spain',
  'European Union',
  'United States',
  'Kenya',
  'Brazil',
  'Mexico',
]

const COUNTRY_LABELS: Record<string, Record<Language, string>> = {
  Worldwide: { en: 'Worldwide', nl: 'Wereldwijd' },
  Netherlands: { en: 'Netherlands', nl: 'Nederland' },
  Belgium: { en: 'Belgium', nl: 'België' },
  Germany: { en: 'Germany', nl: 'Duitsland' },
  'United Kingdom': { en: 'United Kingdom', nl: 'Verenigd Koninkrijk' },
  France: { en: 'France', nl: 'Frankrijk' },
  Spain: { en: 'Spain', nl: 'Spanje' },
  'European Union': { en: 'European Union', nl: 'Europese Unie' },
  'United States': { en: 'United States', nl: 'Verenigde Staten' },
  Kenya: { en: 'Kenya', nl: 'Kenia' },
  Brazil: { en: 'Brazil', nl: 'Brazilië' },
  Mexico: { en: 'Mexico', nl: 'Mexico' },
}

interface SettingsProps {
  land: string
  durationMs: number
  language: Language
  fontScale: FontScale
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
  instruction: string
  formatValue: (value: number) => string
  onChange: (value: number) => void
}

function SlidingWords({ id, label, min, max, value, rangeLabel, instruction, formatValue, onChange }: SlidingWordsProps) {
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
      <p className="text-sm leading-relaxed text-neutral-600">{instruction}</p>
    </div>
  )
}

export default function Settings({ land, durationMs, language, fontScale, onLandChange, onSave }: SettingsProps) {
  const [timerHours, setTimerHours] = useState(() => Math.min(12, Math.max(1, Math.round(durationMs / 3_600_000))))
  const [selectedLanguage, setSelectedLanguage] = useState<Language>(language)
  const [selectedFontScale, setSelectedFontScale] = useState<FontScale>(fontScale)
  const copy = getCopy(selectedLanguage)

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
        <h1 className="text-2xl font-extrabold tracking-tight text-black">{copy.settings}</h1>
        <button
          className="min-h-11 min-w-11 rounded-lg border border-black bg-black px-4 py-2 text-base font-bold text-[#F7F2E7] touch-manipulation"
          onClick={() => onSave({
            durationMs: timerHours * 3_600_000,
            language: selectedLanguage,
            fontScale: selectedFontScale,
          })}
          aria-label={copy.confirmSettings}
        >
          {copy.confirm}
        </button>
      </div>

      <section>
        <h2 className="text-lg font-bold text-black">{copy.refreshTimer}</h2>
        <p className="text-sm leading-relaxed text-black mt-1">{copy.timerHint}</p>
        <SlidingWords
          id="timer-words"
          label={copy.timerLabel}
          min={1}
          max={12}
          value={timerHours}
          rangeLabel={copy.hoursRange}
          instruction={copy.swipeInstruction}
          formatValue={hours => `${hours} ${hours === 1 ? copy.hour : copy.hours}`}
          onChange={setTimerHours}
        />
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-bold text-black">{copy.fixedStoriesTitle}</h2>
        <p className="text-sm leading-relaxed text-black mt-1">{copy.fixedStoriesHint}</p>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-bold text-black mb-2">{copy.language}</h2>
        <p className="text-base leading-relaxed text-black mb-4">{copy.languageHint}</p>
        <div className="space-y-3">
          {(['nl', 'en'] as Language[]).map(option => (
            <button
              key={option}
              type="button"
              aria-pressed={selectedLanguage === option}
              className="flex min-h-11 w-full items-center rounded-lg border border-black px-4 py-3 text-left text-xl font-bold text-black touch-manipulation"
              onClick={() => setSelectedLanguage(option)}
            >
              <span>{option === 'nl' ? 'Nederlands' : 'English'}</span>
              {selectedLanguage === option && <span className="ml-auto text-sm">{copy.selected}</span>}
            </button>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-bold text-black mb-2">{copy.textSize}</h2>
        <p className="text-base leading-relaxed text-black mb-4">{copy.textSizeHint}</p>
        <div className="space-y-3">
          {(['standard', 'large'] as FontScale[]).map(option => (
            <button
              key={option}
              type="button"
              aria-pressed={selectedFontScale === option}
              className="flex min-h-11 w-full items-center rounded-lg border border-black px-4 py-3 text-left text-xl font-bold text-black touch-manipulation"
              onClick={() => setSelectedFontScale(option)}
            >
              <span>{option === 'standard' ? copy.standardText : copy.largeText}</span>
              {selectedFontScale === option && <span className="ml-auto text-sm">{copy.selected}</span>}
            </button>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-bold text-black mb-2">{copy.country}</h2>
        <p className="text-base leading-relaxed text-black mb-6">{copy.countryHint}</p>
        <div className="space-y-5">
          {LANDEN.map(country => (
            <button
              key={country}
              className={`flex min-h-11 items-center gap-3 w-full text-left cursor-pointer pb-5 touch-manipulation ${country !== 'Mexico' ? 'border-b border-black' : ''}`}
              onClick={() => onLandChange(country)}
            >
              <span className={`text-xl leading-snug ${land === country ? 'font-extrabold' : 'font-bold'} text-black`}>
                {COUNTRY_LABELS[country][selectedLanguage]}
              </span>
              {land === country && <span className="ml-auto text-sm text-black">{copy.selected}</span>}
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
