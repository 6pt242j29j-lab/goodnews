import { useState } from 'react'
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
  language: Language
  fontScale: FontScale
  onLandChange: (land: string) => void
  onSave: (preferences: Preferences) => void
}

export default function Settings({ land, language, fontScale, onLandChange, onSave }: SettingsProps) {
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
            language: selectedLanguage,
            fontScale: selectedFontScale,
          })}
          aria-label={copy.confirmSettings}
        >
          {copy.confirm}
        </button>
      </div>

      <section>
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
