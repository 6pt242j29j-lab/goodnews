import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  detectInstallPlatform,
  getInstallSteps,
  parseInstallTutorialSeen,
} from '../src/lib/installTutorial.ts'

test('install tutorial detects Apple mobile devices and defaults other devices to Android', () => {
  assert.equal(detectInstallPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'apple')
  assert.equal(detectInstallPlatform('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)'), 'apple')
  assert.equal(detectInstallPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 2), 'apple')
  assert.equal(detectInstallPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 0), 'android')
  assert.equal(detectInstallPlatform('Mozilla/5.0 (Linux; Android 15)'), 'android')
  assert.equal(detectInstallPlatform('Mozilla/5.0 (Windows NT 10.0)'), 'android')
})

test('only an explicit seen record dismisses the first-open tutorial', () => {
  assert.equal(parseInstallTutorialSeen({ seen: true }), true)
  assert.equal(parseInstallTutorialSeen({ seen: false }), false)
  assert.equal(parseInstallTutorialSeen({ seen: 1 }), false)
  assert.equal(parseInstallTutorialSeen(null), false)
  assert.equal(parseInstallTutorialSeen('true'), false)
  assert.equal(parseInstallTutorialSeen([]), false)
})

test('Apple and Android steps are short, simple and localized', () => {
  for (const language of ['en', 'nl'] as const) {
    for (const platform of ['apple', 'android'] as const) {
      const steps = getInstallSteps(platform, language)
      assert.equal(steps.length, 3)
      for (const step of steps) {
        assert.ok(step.length > 10)
        assert.ok(step.split(/\s+/).length <= 12)
      }
    }
  }
  assert.match(getInstallSteps('apple', 'en').join(' '), /Safari/)
  assert.match(getInstallSteps('apple', 'en').join(' '), /Add to Home Screen/)
  assert.match(getInstallSteps('apple', 'nl').join(' '), /Zet op beginscherm/)
  assert.match(getInstallSteps('android', 'en').join(' '), /Chrome/)
  assert.match(getInstallSteps('android', 'en').join(' '), /Install app/)
  assert.match(getInstallSteps('android', 'nl').join(' '), /drie puntjes/)
  assert.match(getInstallSteps('android', 'nl').join(' '), /App installeren/)
})

test('the tutorial dialog is keyboard accessible and touch friendly', () => {
  const component = readFileSync(new URL('../src/components/InstallTutorial.tsx', import.meta.url), 'utf8')
  assert.ok(component.includes('role="dialog"'))
  assert.ok(component.includes('aria-modal="true"'))
  assert.ok(component.includes('aria-pressed'))
  assert.ok(component.includes('min-h-11'))
  assert.ok(component.includes("event.key === 'Escape'"))
  assert.ok(component.includes("document.body.style.overflow = 'hidden'"))
  assert.ok(component.includes('previousFocus?.focus()'))
  assert.ok(component.includes('querySelectorAll<HTMLButtonElement>'))
  assert.ok(component.includes('aria-hidden="true"'))
  assert.ok(component.includes('copy.installTutorialDone'))
})

test('the app shows the tutorial once and stores the dismissal locally', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  assert.ok(app.includes('INSTALL_TUTORIAL_STORAGE_KEY'))
  assert.ok(app.includes('parseInstallTutorialSeen'))
  assert.ok(app.includes('showInstallTutorial &&'))
  assert.ok(app.includes('closeInstallTutorial'))
  assert.ok(app.includes('JSON.stringify({ seen: true })'))
  assert.ok(app.includes('localStorage.getItem(INSTALL_TUTORIAL_STORAGE_KEY)'))
  assert.ok(app.includes('localStorage.setItem(INSTALL_TUTORIAL_STORAGE_KEY,'))
  assert.ok(app.includes('<InstallTutorial language={language} onClose={closeInstallTutorial} />'))
})
