// What each clickable thing on the street stands for: the question it
// answers, the one figure worth putting on its label, and which of the
// dashboard's charts its panel shows. This is the data side of the street;
// it knows nothing about the picture, so the picture can change (a
// photograph, a film loop, a 3D scene) without touching any of it.
import { fmtPeriod, fmtUnit } from '../lib/format'
import { GEO_LABEL } from '../lib/selectors'
import type { ChartSpec, NewsData, SiteData } from '../lib/types'
import type { Geo } from '../lib/urlState'
import { HOTSPOT_IDS, type HotspotId } from './ids'

export interface StatRef {
  chart: string            // the chart whose series carries the figure
  metric: string
  label: string            // what the figure is, in full
  brief: string            // the same in two or three words, for the picture
  // 'change': show how far the figure has moved over a year, for index
  // series whose level means nothing on its own.
  as?: 'value' | 'change'
}

export interface HotspotDef {
  id: HotspotId
  name: string             // the thing in the picture
  short: string            // its label on the picture
  topic: string            // the part of the housing market it stands for
  section: string          // the briefing section that holds the rest
  ask: string              // the question its panel answers
  // The figure on its label. Where several are listed, the first whose chart
  // covers the reader's geography wins (a Melbourne figure for a Melbourne
  // reader, the statewide one for a Victoria reader).
  stat: readonly StatRef[]
  charts: readonly string[]
  kind?: 'news' | 'world'
  note?: string            // an honest caveat shown in the panel
}

const DEFS: readonly HotspotDef[] = [
  {
    id: 'bank', name: 'The bank', short: 'Bank', topic: 'Money and credit', section: 'money',
    ask: 'What does it cost to borrow?',
    stat: [{ chart: 'cash_rate', metric: 'cash_rate', label: 'Cash rate', brief: 'cash rate' }],
    charts: ['cash_rate', 'mortgage_rates', 'lending', 'credit'],
  },
  {
    id: 'news', name: 'The newsstand', short: 'Newsstand', topic: 'News', section: 'news',
    ask: 'What is making housing news?',
    stat: [], charts: [], kind: 'news',
  },
  {
    id: 'people', name: 'The tram stop', short: 'Tram stop', topic: 'People', section: 'people',
    ask: 'How many people need somewhere to live?',
    stat: [
      { chart: 'population_gccsa', metric: 'net_overseas_migration',
        label: 'Net overseas migration', brief: 'net arrivals from overseas' },
      { chart: 'population', metric: 'net_overseas_migration',
        label: 'Net overseas migration', brief: 'net arrivals from overseas' },
    ],
    charts: ['population_gccsa', 'population'],
  },
  {
    id: 'rent', name: 'The flats to let', short: 'To let', topic: 'Rents and vacancy', section: 'rents',
    ask: 'What does it cost to rent?',
    stat: [{ chart: 'median_rent', metric: 'median_rent', label: 'Median weekly rent', brief: 'median rent' }],
    charts: ['median_rent', 'vacancy', 'rent_growth', 'median_rent_by_type'],
  },
  {
    id: 'house', name: 'The terrace house', short: 'For sale', topic: 'Prices', section: 'prices',
    ask: 'What are homes selling for?',
    stat: [
      { chart: 'median_price', metric: 'median_price_house',
        label: 'Median house price', brief: 'median house' },
      { chart: 'mean_price', metric: 'mean_price', label: 'Mean home price', brief: 'mean home' },
    ],
    charts: ['median_price', 'hvi_melbourne', 'mean_price', 'auctions'],
  },
  {
    id: 'social', name: 'The public housing', short: 'Public housing', topic: 'Social housing', section: 'social',
    ask: 'How long is the queue for a home?',
    stat: [{ chart: 'waitlist', metric: 'vhr_total',
             label: 'Applications on the housing register', brief: 'on the register' }],
    charts: ['waitlist', 'social_housing_rogs'],
  },
  {
    id: 'apartments', name: 'The new apartments', short: 'Apartments', topic: 'Prices and supply', section: 'prices',
    ask: 'What do units cost, and how many are on the way?',
    stat: [{ chart: 'median_price', metric: 'median_price_attached',
             label: 'Median unit price', brief: 'median unit' }],
    charts: ['median_price', 'approvals'],
  },
  {
    id: 'worker', name: 'The construction worker', short: 'Builder', topic: 'Cost of building', section: 'supply',
    ask: 'What does it cost to build a home?',
    stat: [{ chart: 'output_costs', metric: 'output_house_construction',
             label: 'House building prices, change in a year', brief: 'to build, in a year', as: 'change' }],
    charts: ['output_costs', 'input_costs'],
    note: 'Construction jobs and wages are not in the dashboard yet. These are the prices builders charge and pay.',
  },
  {
    id: 'construction', name: 'The building site', short: 'Building site', topic: 'Supply and construction', section: 'supply',
    ask: 'How many homes are being built?',
    stat: [{ chart: 'activity', metric: 'dwellings_under_construction',
             label: 'Homes under construction', brief: 'homes under way' }],
    charts: ['activity', 'accord', 'approvals'],
  },
  {
    id: 'truck', name: 'The delivery truck', short: 'Materials', topic: 'Materials and the world', section: 'world',
    ask: 'What do building materials cost, here and abroad?',
    stat: [{ chart: 'input_costs', metric: 'input_all_groups',
             label: 'Building material prices, change in a year', brief: 'materials, in a year', as: 'change' }],
    charts: ['input_costs'], kind: 'world',
  },
  {
    id: 'land', name: 'The land release', short: 'Land', topic: 'Land supply', section: 'supply',
    ask: 'How much land is ready for new homes?',
    stat: [{ chart: 'land', metric: 'greenfield_years_of_supply',
             label: 'Greenfield land supply', brief: 'of land supply' }],
    charts: ['land', 'approvals'],
  },
]

export const HOTSPOTS = Object.fromEntries(DEFS.map(d => [d.id, d])) as Record<HotspotId, HotspotDef>

// Where a figure is read when the reader's own geography has no rows for it:
// the nearest place that does, widening before it narrows. Melbourne is
// tried before Australia for a Victoria reader because most of the state
// lives there.
const NEAREST: Record<Geo, readonly Geo[]> = {
  melbourne: ['melbourne', 'vic', 'australia', 'regional_vic'],
  regional_vic: ['regional_vic', 'vic', 'australia', 'melbourne'],
  vic: ['vic', 'melbourne', 'australia', 'regional_vic'],
  australia: ['australia', 'vic', 'melbourne', 'regional_vic'],
}

// Whether a chart has rows for exactly this geography.
function covers(chart: ChartSpec, geo: Geo): boolean {
  return chart.region_mode.startsWith('fixed:')
    ? chart.region_mode.slice(6) === geo
    : chart.geos.includes(geo)
}

// The geography a chart is read at: the reader's own where the chart covers
// it, otherwise the nearest one it does cover. A chart pinned to one region
// keeps the reader's geography (it ignores it, and says so itself), and so
// does a source with no rows at all (its outage card belongs everywhere).
export function geoFor(chart: ChartSpec, geo: Geo): Geo {
  if (chart.region_mode.startsWith('fixed:') || chart.geos.length === 0) return geo
  return NEAREST[geo].find(g => chart.geos.includes(g)) ?? geo
}

// The region whose rows a chart draws from at that geography.
export function regionFor(chart: ChartSpec, geo: Geo): string {
  return chart.region_mode.startsWith('fixed:') ? chart.region_mode.slice(6) : geoFor(chart, geo)
}

export interface Stat {
  label: string            // "Cash rate"
  brief: string            // "cash rate"
  value: string            // "4.83%"
  period: string           // "Nov 2026"
  place: string            // "Australia-wide"
  chart: string            // the chart that shows the history ('' for news)
  seriesId: string         // the series it was read from ('' for news)
}

const YEAR_MS = 360 * 86_400_000
const signed = (v: number, digits: number) => `${v >= 0 ? '+' : '-'}${Math.abs(v).toFixed(digits)}`

function readStat(site: SiteData, ref: StatRef, geo: Geo): Stat | null {
  const chart = site.charts.find(c => c.id === ref.chart)
  const entry = chart ? site.series[chart.series_id] : undefined
  if (!chart || !entry) return null
  const region = regionFor(chart, geo)
  const pts = entry.points
    .filter(p => p.metric === ref.metric && p.region === region)
    .sort((a, b) => a.date.localeCompare(b.date))
  const latest = pts.at(-1)
  if (!latest) return null
  let value: string
  if (ref.as === 'change') {
    const then = pts.filter(p => Date.parse(p.date) <= Date.parse(latest.date) - YEAR_MS).at(-1)
    if (!then || then.value === 0) return null
    value = `${signed((latest.value / then.value - 1) * 100, 1)}%`
  } else {
    value = fmtUnit(latest.value, entry.units[ref.metric] ?? '')
  }
  return { label: ref.label, brief: ref.brief, value,
           period: fmtPeriod(latest.date, entry.meta.frequency),
           place: GEO_LABEL[region] ?? region, chart: chart.id, seriesId: chart.series_id }
}

export function statFor(site: SiteData, id: HotspotId, geo: Geo): Stat | null {
  const refs = HOTSPOTS[id].stat
  const chartOf = (r: StatRef) => site.charts.find(c => c.id === r.chart)
  // Prefer a figure published for the reader's own geography; failing that,
  // take each in turn at the nearest geography that has one.
  const own = refs.filter(r => { const c = chartOf(r); return !!c && covers(c, geo) })
  for (const ref of [...own, ...refs]) {
    const s = readStat(site, ref, geo)
    if (s) return s
  }
  return null
}

const WEEK_MS = 7 * 86_400_000

// The newsstand's figure comes from the news feed, not from a series: how
// many stories the feed carried in the seven days to `now`.
export function newsStat(news: NewsData, now: Date): Stat | null {
  const since = now.getTime() - WEEK_MS
  const n = news.items.filter(i => {
    const t = Date.parse(i.published)
    return Number.isFinite(t) && t >= since && t <= now.getTime() + 86_400_000
  }).length
  if (n === 0) return null
  return { label: 'Housing stories in the past week', brief: n === 1 ? 'story this week' : 'stories this week',
           value: n.toLocaleString('en-AU'), period: '', place: '', chart: '', seriesId: '' }
}

export function chartsFor(site: SiteData, id: HotspotId): ChartSpec[] {
  return HOTSPOTS[id].charts.flatMap(cid => site.charts.find(c => c.id === cid) ?? [])
}

// The stop before and after, walking the street from the city to the fringe.
export function neighbours(id: HotspotId): { prev: HotspotId | null; next: HotspotId | null } {
  const i = HOTSPOT_IDS.indexOf(id)
  return { prev: HOTSPOT_IDS[i - 1] ?? null, next: HOTSPOT_IDS[i + 1] ?? null }
}
