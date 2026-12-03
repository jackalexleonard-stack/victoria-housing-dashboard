// The landing page: the street, a label on each thing that stands for a part
// of the housing market, and the panel a click opens. Provisional layout:
// the look is to be redrawn from the Paper design.
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { DetailView } from '../components/DetailView'
import { Segmented } from '../components/FilterBar'
import { Masthead } from '../components/Masthead'
import { DATA_URL, SiteFooter } from '../components/SiteFooter'
import { ViewSwitch } from '../components/ViewSwitch'
import { fmtDate } from '../lib/format'
import { loadAll } from '../lib/load'
import { GEO_SHORT } from '../lib/selectors'
import { failedSources, siteIsStale } from '../lib/staleness'
import type { NewsData, SiteData } from '../lib/types'
import { GEOS, useUrlState, viewHref } from '../lib/urlState'
import { useMedia } from '../lib/useMedia'
import { PALETTE } from '../theme/tokens'
import { geoFor, HOTSPOTS, newsStat, statFor, type Stat } from './hotspots'
import { HOTSPOT_IDS, type HotspotId } from './ids'
import { SCENE } from './scene'
import { StreetPanel } from './StreetPanel'
import { StreetStage, type SpotText } from './StreetStage'

const MOTION_KEY = 'vh.streetMotion'
const PANEL_WIDTH = 440        // matches .street-panel in street.css

export default function StreetView({ now = new Date() }: { now?: Date }) {
  const [data, setData] = useState<{ site: SiteData; news: NewsData } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { state, setFilters, openDetail, closeDetail, setCompare, openSpot, closeSpot,
          setView } = useUrlState()
  const titleId = useId()
  const listId = useId()
  const panelId = useId()
  const stageWrap = useRef<HTMLDivElement>(null)

  const reduced = useMedia('(prefers-reduced-motion: reduce)')
  const wide = useMedia('(min-width: 1024px)')
  const mouse = useMedia('(hover: hover) and (pointer: fine)')

  // The tram, the cars and the wind run unless the reader paused them, and
  // start paused for a reader who has asked their device for less motion.
  const [motion, setMotion] = useState(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false
    try { return localStorage.getItem(MOTION_KEY) !== 'off' } catch { return true }
  })
  useEffect(() => { if (reduced) setMotion(false) }, [reduced])
  const onMotion = (on: boolean) => {
    setMotion(on)
    try { localStorage.setItem(MOTION_KEY, on ? 'on' : 'off') } catch { /* not kept, that is all */ }
  }

  const load = () => {
    setError(null)
    loadAll().then(setData).catch(e => setError(String(e)))
  }
  useEffect(load, [])

  const spot = state.spot
  const geo = state.geo

  // Esc closes the open stop (a chart opened from it closes itself first).
  useEffect(() => {
    if (!spot || state.detail) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) closeSpot() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [spot, state.detail, closeSpot])

  // When a stop closes, focus goes back to its label on the picture.
  const lastSpot = useRef<HotspotId | null>(null)
  useEffect(() => {
    const was = lastSpot.current
    lastSpot.current = spot
    if (!was || spot) return
    const at = document.activeElement
    if (!at || at === document.body)
      document.getElementById(`street-label-${was}`)?.focus({ preventScroll: true })
  }, [spot])

  // Opening a stop brings the picture, and the top of the panel under it on
  // a narrow screen, into view.
  const ready = data != null
  useEffect(() => {
    const el = stageWrap.current
    if (!spot || !ready || !el) return
    const r = el.getBoundingClientRect()
    if (r.top >= -8 && r.bottom <= window.innerHeight + 8) return
    el.scrollIntoView?.({ block: 'start', behavior: reduced ? 'auto' : 'smooth' })
  }, [spot, ready, reduced])

  const stats = useMemo(() => {
    if (!data) return null
    return Object.fromEntries(HOTSPOT_IDS.map(id =>
      [id, id === 'news' ? newsStat(data.news, now) : statFor(data.site, id, geo)],
    )) as Record<HotspotId, Stat | null>
    // `now` is a fresh Date on every render; the figures only change with the data.
  }, [data, geo]) // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return (
    <main className="max-w-3xl mx-auto px-4 py-16 text-center">
      <h1 className="font-display text-2xl mb-2">The street didn't load</h1>
      <p className="text-sm text-muted mb-4">{error}</p>
      <button type="button" onClick={load}
              className="border border-line rounded-md px-4 py-2 text-sm hover:border-blue hover:text-blue">
        Retry</button>
      <p className="text-xs text-faint mt-4">
        The raw data is public on <a className="underline" href={DATA_URL}>GitHub</a>.</p>
    </main>
  )
  if (!data || !stats) return (
    <main className="max-w-5xl mx-auto px-4">
      <div aria-busy="true" className="animate-pulse space-y-4 pt-6">
        <div className="h-8 w-64 bg-bg2 rounded" />
        <div className="h-[60vh] bg-bg2 rounded-lg" />
      </div>
    </main>
  )

  const { site, news } = data
  const where = (s: Stat | null, sep: string) => s ? [s.place, s.period].filter(Boolean).join(sep) : ''
  const text = Object.fromEntries(HOTSPOT_IDS.map(id => {
    const s = stats[id]
    const { short, ask } = HOTSPOTS[id]
    // "Bank 4.83% cash rate, Australia-wide, Nov 2026. What does it cost to borrow?"
    const figure = s ? [`${short} ${s.value} ${s.brief}`, s.place, s.period].filter(Boolean).join(', ') : short
    return [id, { name: short, value: s?.value ?? null, brief: s?.brief ?? null,
                  spoken: `${figure}. ${ask}` }]
  })) as Record<HotspotId, SpotText>

  const detailChart = state.detail ? site.charts.find(c => c.id === state.detail) ?? null : null
  const detailGeo = detailChart ? geoFor(detailChart, geo) : geo

  return (
    <main className="pb-16">
      <div className="max-w-5xl mx-auto px-4">
        <Masthead generatedAt={site.generated_at} failedSources={failedSources(site.series, now)}
                  nav={<ViewSwitch state={state} onView={setView} />} />
        {siteIsStale(site.generated_at, now) && (
          <p role="alert" className="text-sm rounded-md px-3 py-2 mb-3"
             style={{ background: PALETTE.chip_warn, color: PALETTE.chip_warn_text }}>
            The daily update hasn't run since {fmtDate(site.generated_at)} — data may be stale.
          </p>
        )}
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3 pb-4">
          <div>
            <h2 id={titleId} className="font-display text-2xl">The housing market, as a street</h2>
            <p className="text-sm text-muted mt-0.5">
              Each labelled thing on the street opens the figures behind it.
            </p>
          </div>
          <div className="sm:ml-auto max-w-full flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span aria-hidden="true">Figures for</span>
            <Segmented options={GEOS} value={geo} label="Figures for" touch
                       format={g => GEO_SHORT[g]} onPick={g => setFilters({ geo: g })} />
          </div>
        </div>
      </div>

      <div ref={stageWrap}>
        <StreetStage scene={SCENE} text={text} active={spot} onOpen={openSpot} onClose={closeSpot}
                     inset={wide && spot ? PANEL_WIDTH : 0} panelId={panelId} labelledBy={titleId}
                     motion={motion} onMotion={onMotion} follow={!reduced && mouse} still={reduced}>
          {spot && (
            <StreetPanel id={spot} panelId={panelId} site={site} news={news} geo={geo}
                         range={state.range} now={now} stat={stats[spot]}
                         onClose={closeSpot} onStep={openSpot} onOpenChart={openDetail}
                         briefingHref={viewHref('briefing', state, [HOTSPOTS[spot].section])}
                         onBriefing={() => setView('briefing', [HOTSPOTS[spot].section])} />
          )}
        </StreetStage>
      </div>

      <div className="max-w-5xl mx-auto px-4">
        <p className="text-xs text-faint mt-2">{SCENE.credit}</p>

        <section aria-labelledby={listId} className="pt-8">
          <h2 id={listId} className="font-display text-xl mb-3">The street at a glance</h2>
          <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {HOTSPOT_IDS.map(id => {
              const s = stats[id]
              return (
                <li key={id}>
                  <button type="button" onClick={() => openSpot(id)}
                          className="w-full h-full text-left bg-card border border-line rounded-lg px-3 py-2.5
                                     hover:border-blue">
                    <span className="block text-xs uppercase tracking-wider text-faint">
                      {HOTSPOTS[id].name}</span>
                    {s ? (
                      <>
                        <span className="block mt-0.5">
                          <b className="num font-semibold">{s.value}</b>{' '}
                          <span className="text-sm text-muted">{s.brief}</span>
                        </span>
                        {where(s, ' · ') && (
                          <span className="block text-xs text-faint">{where(s, ' · ')}</span>
                        )}
                      </>
                    ) : (
                      <span className="block mt-0.5 text-sm text-muted">{HOTSPOTS[id].ask}</span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
        <SiteFooter />
      </div>

      {detailChart && (
        <DetailView site={site} chart={detailChart}
                    finding={site.findings[detailChart.id]?.[detailGeo] ?? ''}
                    range={state.range} geo={detailGeo} compare={state.compare}
                    now={now} onClose={closeDetail} onCompare={setCompare} />
      )}
    </main>
  )
}
