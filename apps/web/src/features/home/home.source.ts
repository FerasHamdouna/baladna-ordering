import { HOME_SECTIONS_DEFAULT, HomeContent } from '@baladna/shared'
import { API_URL } from '@/lib/api'
import { KITCHEN_PHOTOS } from '@/features/photos/photos.data'

/**
 * The landing page's owner-managed parts (offers, kitchen photos, which sections show) from
 * `GET /home`, fetched on every request so an edit in the settings shows on the next load.
 * If the API cannot be reached, the page still renders: every section, no offers (prices could be
 * stale) and the starting photo strip.
 */
export async function getHomeContent(): Promise<HomeContent> {
  try {
    const res = await fetch(`${API_URL}/home`, { cache: 'no-store', signal: AbortSignal.timeout(6_000) })
    if (!res.ok) throw new Error(`GET /home ${res.status}`)
    return HomeContent.parse(await res.json())
  } catch (e) {
    console.warn(`home: API unavailable, showing the starting content instead (${(e as Error).message})`)
    return {
      sections: HOME_SECTIONS_DEFAULT,
      offers: [],
      photos: KITCHEN_PHOTOS.map((p, i) => ({ id: `fallback-${i}`, imageUrl: p.src, alt: p.alt })),
    }
  }
}
