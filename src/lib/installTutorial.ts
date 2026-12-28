import type { Language } from '../types'

export const INSTALL_TUTORIAL_STORAGE_KEY = 'good-news-install-tutorial-v1'

export type InstallPlatform = 'apple' | 'android'

export function detectInstallPlatform(userAgent: string, maxTouchPoints = 0): InstallPlatform {
  const normalized = userAgent.toLowerCase()
  const appleMobile = /iphone|ipad|ipod/.test(normalized)
  const touchMac = normalized.includes('macintosh') && maxTouchPoints > 1
  return appleMobile || touchMac ? 'apple' : 'android'
}

export function parseInstallTutorialSeen(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  return (value as { seen?: unknown }).seen === true
}

const INSTALL_STEPS: Record<Language, Record<InstallPlatform, readonly string[]>> = {
  en: {
    apple: [
      'Open this site in Safari.',
      'Tap the square with the arrow pointing up.',
      'Choose Add to Home Screen, then tap Add.',
    ],
    android: [
      'Open this site in Chrome.',
      'Tap the three dots at the top right.',
      'Choose Install app or Add to Home screen.',
    ],
  },
  nl: {
    apple: [
      'Open deze site in Safari.',
      'Tik op het vierkantje met de pijl omhoog.',
      'Kies ‘Zet op beginscherm’ en tik op ‘Voeg toe’.',
    ],
    android: [
      'Open deze site in Chrome.',
      'Tik op de drie puntjes rechtsboven.',
      'Kies ‘App installeren’ of ‘Toevoegen aan startscherm’.',
    ],
  },
}

export function getInstallSteps(platform: InstallPlatform, language: Language): readonly string[] {
  return INSTALL_STEPS[language][platform]
}
