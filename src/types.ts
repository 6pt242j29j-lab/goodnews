export type Language = 'nl' | 'en'
export type FontScale = 'standard' | 'large'

export interface ImageCredit {
  author: string
  sourceUrl: string
  license: string
  licenseUrl: string
}

export interface Story {
  id: string | number
  headline: string
  date: string
  source: string
  sourceUrl: string
  body: string[]
  chart?: { data: { name: string; value: number }[]; note: string }
  countries: string[]
  photoColor: string
  imageUrl?: string
  imageAlt?: string
  imageCredit?: ImageCredit
  language?: Language
  category?: 'science' | 'nature' | 'people'
}

export interface Quote {
  id: number
  text: string
  author: string
  lifespan: string
  work: string
  sourceUrl: string
  bio: string
  context: string
}

export interface Preferences {
  language: Language
  fontScale: FontScale
}
