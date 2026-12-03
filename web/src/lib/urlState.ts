import { useCallback, useEffect, useState } from 'react'
import { isHotspotId, type HotspotId } from '../street/ids'

export const RANGES = ['1y', '3y', '5y', '10y', 'all'] as const
export const GEOS = ['melbourne', 'regional_vic', 'vic', 'australia'] as const
export type Range = (typeof RANGES)[number]
export type Geo = (typeof GEOS)[number]
export const DEFAULT_RANGE: Range = '5y'
export const DEFAULT_GEO: Geo = 'melbourne'

// The two faces of the site: the street (the landing page, a picture whose
// parts open the data) and the briefing (every chart, section by section).
export type View = 'street' | 'briefing'

export interface UrlState {
  range: Range; geo: Geo
  detail: string | null; compare: string | null; detailPushed: boolean
  sections: string[] | null
  view: View
  // The thing on the street whose panel is open (street view only).
  spot: HotspotId | null; spotPushed: boolean
}

export function parseUrl(search: string): UrlState {
  const q = new URLSearchParams(search)
  const range = RANGES.includes(q.get('range') as Range) ? (q.get('range') as Range) : DEFAULT_RANGE
  const geo = GEOS.includes(q.get('geo') as Geo) ? (q.get('geo') as Geo) : DEFAULT_GEO
  const rawSections = q.get('sections')
  const sections = rawSections == null ? null : rawSections.split(',').filter(Boolean)
  const h = q.get('h')
  const spot = isHotspotId(h) ? h : null
  // The street is the front door. A link written before it existed carries
  // only briefing parameters (an open chart, or a set of open sections) and
  // still has to land where it always did.
  const rawView = q.get('view')
  const view: View = rawView === 'briefing' || rawView === 'street' ? rawView
    : sections != null || (q.get('s') != null && !spot) ? 'briefing' : 'street'
  return { range, geo, detail: q.get('s'), compare: q.get('vs'),
           detailPushed: history.state?.detailPushed === true, sections,
           view, spot: view === 'street' ? spot : null,
           spotPushed: history.state?.spotPushed === true }
}

type Push = 'detail' | 'spot' | null

function writeUrl(next: Partial<UrlState>, prev: UrlState, push: Push) {
  const merged = { ...prev, ...next }
  const q = new URLSearchParams()
  if (merged.view === 'briefing') q.set('view', 'briefing')
  if (merged.range !== DEFAULT_RANGE) q.set('range', merged.range)
  if (merged.geo !== DEFAULT_GEO) q.set('geo', merged.geo)
  if (merged.view === 'street' && merged.spot) q.set('h', merged.spot)
  if (merged.detail) q.set('s', merged.detail)
  if (merged.compare) q.set('vs', merged.compare)
  // An empty list still writes `?sections=` — "explicitly all closed" must
  // survive a copy-paste, unlike an absent param (falls back to the
  // reader's own storage).
  if (merged.sections != null) q.set('sections', merged.sections.join(','))
  const url = q.toString() ? `?${q}` : location.pathname
  if (push === 'detail') history.pushState({ ...history.state, detailPushed: true }, '', url)
  else if (push === 'spot') history.pushState({ spotPushed: true }, '', url)
  else history.replaceState(history.state, '', url)
}

// Every mounted useUrlState re-reads the address bar when any of them writes
// to it, so the view switch at the root and the view beneath it never
// disagree about where the reader is.
const listeners = new Set<() => void>()
const notify = () => { for (const l of [...listeners]) l() }

export function useUrlState() {
  const [state, setState] = useState<UrlState>(() => parseUrl(location.search))
  useEffect(() => {
    const read = () => setState(parseUrl(location.search))
    listeners.add(read)
    window.addEventListener('popstate', read)
    return () => {
      listeners.delete(read)
      window.removeEventListener('popstate', read)
    }
  }, [])
  const sync = useCallback(() => {
    setState(parseUrl(location.search))
    notify()
  }, [])

  const setFilters = useCallback((p: { range?: Range; geo?: Geo }) => {
    writeUrl(p, parseUrl(location.search), null); sync()
  }, [sync])

  const openDetail = useCallback((id: string) => {
    writeUrl({ detail: id, compare: null }, parseUrl(location.search), 'detail'); sync()
  }, [sync])

  const closeDetail = useCallback(() => {
    const cur = parseUrl(location.search)
    if (cur.detailPushed) history.back()  // popstate handler re-syncs
    else { writeUrl({ detail: null, compare: null }, cur, null); sync() }
  }, [sync])

  const setCompare = useCallback((id: string | null) => {
    writeUrl({ compare: id }, parseUrl(location.search), null); sync()
  }, [sync])

  const setSections = useCallback((ids: string[] | null) => {
    writeUrl({ sections: ids }, parseUrl(location.search), null); sync()
  }, [sync])

  // Opening a stop on the street adds one history entry, so Back closes it;
  // stepping from one open stop to the next reuses that entry.
  const openSpot = useCallback((id: HotspotId) => {
    const cur = parseUrl(location.search)
    writeUrl({ view: 'street', spot: id, detail: null, compare: null }, cur,
      cur.spot ? null : 'spot')
    sync()
  }, [sync])

  const closeSpot = useCallback(() => {
    const cur = parseUrl(location.search)
    if (cur.spotPushed && !cur.detail) history.back()  // popstate handler re-syncs
    else { writeUrl({ spot: null, detail: null, compare: null }, cur, null); sync() }
  }, [sync])

  // Moving between the street and the briefing. `sections` opens those
  // sections of the briefing on arrival (the street's "see all of Rents").
  const setView = useCallback((view: View, sections?: string[]) => {
    const cur = parseUrl(location.search)
    const next: Partial<UrlState> = { view, spot: null, detail: null, compare: null,
      sections: view === 'briefing' ? (sections ?? cur.sections) : null }
    const merged = { ...cur, ...next }
    const q = new URLSearchParams()
    if (merged.view === 'briefing') q.set('view', 'briefing')
    if (merged.range !== DEFAULT_RANGE) q.set('range', merged.range)
    if (merged.geo !== DEFAULT_GEO) q.set('geo', merged.geo)
    if (merged.sections != null) q.set('sections', merged.sections.join(','))
    // Asked for one section of the briefing: the entry remembers which, so
    // the briefing can bring the reader to it.
    const arriveAt = view === 'briefing' && sections?.length === 1 ? sections[0] : null
    history.pushState(arriveAt ? { arriveAt } : null, '', q.toString() ? `?${q}` : location.pathname)
    sync()
  }, [sync])

  return { state, setFilters, openDetail, closeDetail, setCompare, setSections,
           openSpot, closeSpot, setView }
}

// The address of a view, for links that should also work when opened in a
// new tab (the handlers above take over on a plain click).
export function viewHref(view: View, state: Pick<UrlState, 'range' | 'geo'>,
                         sections?: string[]): string {
  const q = new URLSearchParams()
  if (view === 'briefing') q.set('view', 'briefing')
  if (state.range !== DEFAULT_RANGE) q.set('range', state.range)
  if (state.geo !== DEFAULT_GEO) q.set('geo', state.geo)
  if (view === 'briefing' && sections) q.set('sections', sections.join(','))
  return q.toString() ? `?${q}` : './'
}
