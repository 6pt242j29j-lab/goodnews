export interface ImageCredit {
  author: string
  sourceUrl: string
  license: string
  licenseUrl: string
}

export interface Story {
  id: number
  headline: string
  date: string
  source: string
  sourceUrl: string
  body: string[]
  chart?: { data: { name: string; value: number }[]; note: string }
  flags: { flag: string; country: string }[]
  photoColor: string
  photoEmoji: string
  imageUrl?: string
  imageAlt?: string
  imageCredit?: ImageCredit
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
  durationMs: number
  storyCount: number
}
