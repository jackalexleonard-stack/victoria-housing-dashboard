// What a stop on the street opens: the question it answers, its one live
// figure, and the dashboard's own charts behind it. Provisional layout: the
// look is to be redrawn from the Paper design.
import { useEffect, useRef } from 'react'
import { ChartCard } from '../components/ChartCard'
import { NewsSection } from '../components/NewsSection'
import { StatusChip } from '../components/StatusChip'
import { WorldTiles } from '../components/WorldTiles'
import { REGION_BADGE } from '../lib/geoBands'
import type { NewsData, SiteData } from '../lib/types'
import type { Geo, Range } from '../lib/urlState'
import { chartsFor, geoFor, HOTSPOTS, neighbours, type Stat } from './hotspots'
import { ChevronLeft, ChevronRight, CloseIcon } from './icons'
import type { HotspotId } from './ids'

// A plain click is handled in the page; anything else (a new tab, a new
// window) is left to the browser and the link's own address.
const plainClick = (e: React.MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey

export function StreetPanel({ id, panelId, site, news, geo, range, now, stat, onClose, onStep,
                              onOpenChart, briefingHref, onBriefing }: {
  id: HotspotId
  panelId: string
  site: SiteData; news: NewsData; geo: Geo; range: Range; now: Date
  stat: Stat | null
  onClose: () => void
  onStep: (id: HotspotId) => void
  onOpenChart: (chartId: string) => void
  briefingHref: string                 // the briefing, opened at this stop's section
  onBriefing: () => void
}) {
  const def = HOTSPOTS[id]
  const root = useRef<HTMLElement>(null)
  const head = useRef<HTMLHeadingElement>(null)
  // Opening a stop (or stepping to the next) puts the reader at the top of
  // its panel, wherever they came from.
  useEffect(() => {
    if (root.current) root.current.scrollTop = 0
    head.current?.focus({ preventScroll: true })
  }, [id])

  const { prev, next } = neighbours(id)
  const sectionLabel = site.sections.find(([sid]) => sid === def.section)?.[1] ?? def.topic
  const entry = stat?.seriesId ? site.series[stat.seriesId] : undefined
  const where = stat ? [stat.place, stat.period].filter(Boolean).join(' · ') : ''

  return (
    <section ref={root} id={panelId} className="street-panel" aria-labelledby={`${panelId}-title`}
             data-testid="street-panel">
      <div className="street-panel-head">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-wider text-faint">{def.topic}</p>
          <h2 ref={head} id={`${panelId}-title`} tabIndex={-1}
              className="font-display text-2xl leading-tight">{def.name}</h2>
        </div>
        <button type="button" onClick={onClose} className="street-panel-close" aria-label="Close">
          <CloseIcon />
        </button>
      </div>

      <div className="street-panel-body">
        <p className="font-display text-lg text-muted">{def.ask}</p>

        {stat && (
          <div className="mt-3" data-testid="street-panel-stat">
            <p className="num text-4xl font-semibold leading-none">{stat.value}</p>
            <p className="text-sm text-muted mt-1.5">
              {stat.label}{where && <span className="text-faint"> · {where}</span>}
            </p>
            {entry && <div className="text-xs text-faint mt-1.5"><StatusChip entry={entry} now={now} /></div>}
          </div>
        )}
        {def.note && <p className="text-xs text-faint mt-3">{def.note}</p>}

        <div className="mt-5 space-y-3">
          {def.kind === 'news' && <NewsSection news={news} now={now} />}
          {chartsFor(site, id).map(c => {
            // Each chart is drawn for the reader's own geography where it is
            // published there, otherwise for the nearest one that is, and
            // then says which.
            const own = geoFor(c, geo)
            return (
              <ChartCard key={c.id} site={site} chart={c} finding={site.findings[c.id]?.[own] ?? ''}
                         range={range} geo={own} now={now} onOpen={onOpenChart}
                         scopeBadge={own !== geo ? (REGION_BADGE[own] ?? own) : undefined} />
            )
          })}
          {def.kind === 'world' && (
            <WorldTiles site={site} charts={site.charts.filter(c => c.section === 'world')}
                        now={now} onOpen={onOpenChart} />
          )}
        </div>

        <p className="mt-5 text-sm">
          <a href={briefingHref} className="text-blue underline underline-offset-2"
             onClick={e => { if (plainClick(e)) { e.preventDefault(); onBriefing() } }}>
            Open the briefing at {sectionLabel}</a>
        </p>

        <nav className="street-panel-steps" aria-label="Other stops on the street">
          {prev ? (
            <button type="button" onClick={() => onStep(prev)}>
              <ChevronLeft />
              <span><span className="sr-only">Previous stop:</span>{' '}{HOTSPOTS[prev].short}</span>
            </button>
          ) : <span />}
          {next ? (
            <button type="button" onClick={() => onStep(next)}>
              <span><span className="sr-only">Next stop:</span>{' '}{HOTSPOTS[next].short}</span>
              <ChevronRight />
            </button>
          ) : <span />}
        </nav>
      </div>
    </section>
  )
}
