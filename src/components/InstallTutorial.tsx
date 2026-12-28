import { useEffect, useRef, useState } from 'react'
import { getCopy } from '../lib/i18n'
import {
  detectInstallPlatform,
  getInstallSteps,
} from '../lib/installTutorial'
import type { InstallPlatform } from '../lib/installTutorial'
import type { Language } from '../types'

function InstallPicture({ platform }: { platform: InstallPlatform }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="mx-auto mb-4 h-20 w-20 text-black"
      aria-hidden="true"
      focusable="false"
    >
      {platform === 'apple' ? (
        <>
          <rect x="12" y="25" width="40" height="31" rx="4" />
          <path d="M32 40V8" />
          <path d="M22 18 32 8l10 10" />
        </>
      ) : (
        <>
          <circle cx="14" cy="14" r="2" fill="currentColor" stroke="none" />
          <circle cx="32" cy="14" r="2" fill="currentColor" stroke="none" />
          <circle cx="50" cy="14" r="2" fill="currentColor" stroke="none" />
          <rect x="12" y="29" width="40" height="27" rx="4" />
          <path d="M32 36v13M25.5 42.5h13" />
        </>
      )}
    </svg>
  )
}

export default function InstallTutorial({ language, onClose }: {
  language: Language
  onClose: () => void
}) {
  const [platform, setPlatform] = useState<InstallPlatform>(() => (
    detectInstallPlatform(navigator.userAgent, navigator.maxTouchPoints)
  ))
  const dialogRef = useRef<HTMLDivElement>(null)
  const copy = getCopy(language)
  const steps = getInstallSteps(platform, language)

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const buttons = dialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])')
      if (!buttons || buttons.length === 0) return
      const first = buttons[0]
      const last = buttons[buttons.length - 1]
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
      previousFocus?.focus()
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-tutorial-title"
        aria-describedby="install-tutorial-intro"
        tabIndex={-1}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-[#F7F2E7] p-6 text-black shadow-xl outline-none"
        style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
      >
        <h2 id="install-tutorial-title" className="text-2xl font-extrabold leading-tight text-black">
          {copy.installTutorialTitle}
        </h2>
        <p id="install-tutorial-intro" className="mt-2 text-base leading-relaxed text-black">
          {copy.installTutorialIntro}
        </p>

        <div className="my-5 grid grid-cols-2 gap-3" role="group" aria-label={copy.installTutorialIntro}>
          {(['apple', 'android'] as InstallPlatform[]).map(option => (
            <button
              key={option}
              type="button"
              aria-pressed={platform === option}
              className={`min-h-11 min-w-11 rounded-lg border border-black px-4 py-2 text-base font-bold touch-manipulation ${platform === option ? 'bg-black text-[#F7F2E7]' : 'bg-transparent text-black'}`}
              onClick={() => setPlatform(option)}
            >
              {option === 'apple' ? 'Apple' : 'Android'}
            </button>
          ))}
        </div>

        <InstallPicture platform={platform} />
        <ol className="space-y-4" aria-live="polite">
          {steps.map((step, index) => (
            <li key={step} className="flex items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black text-sm font-bold text-[#F7F2E7]">
                {index + 1}
              </span>
              <p className="pt-1 text-base leading-relaxed text-black">{step}</p>
            </li>
          ))}
        </ol>

        <p className="mt-5 text-sm leading-relaxed text-neutral-700">{copy.installTutorialNote}</p>
        <button
          type="button"
          className="mt-5 min-h-11 min-w-11 w-full rounded-lg border border-black bg-black px-4 py-3 text-base font-bold text-[#F7F2E7] touch-manipulation"
          onClick={onClose}
        >
          {copy.installTutorialDone}
        </button>
      </div>
    </div>
  )
}
