export interface ShareTarget {
  title: string
  url: string
}

export interface ShareProvider {
  share?: (target: ShareTarget) => Promise<void>
  copyText?: (text: string) => Promise<void>
}

export type ShareResult = 'shared' | 'copied' | 'unavailable' | 'cancelled' | 'error'

function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
}

export async function shareStory(target: ShareTarget, provider: ShareProvider): Promise<ShareResult> {
  try {
    if (provider.share) {
      await provider.share(target)
      return 'shared'
    }
    if (provider.copyText) {
      await provider.copyText(target.url)
      return 'copied'
    }
    return 'unavailable'
  } catch (error) {
    return isAbortError(error) ? 'cancelled' : 'error'
  }
}
