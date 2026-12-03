import siteReal from '../test/fixtures/site.real.json'
import newsReal from '../test/fixtures/news.real.json'
import { GEOS } from '../lib/urlState'
import type { NewsData, SiteData } from '../lib/types'
import { HOTSPOT_IDS } from './ids'
import { chartsFor, geoFor, HOTSPOTS, neighbours, newsStat, regionFor, statFor } from './hotspots'

const site = siteReal as unknown as SiteData
const news = newsReal as unknown as NewsData
const chart = (id: string) => site.charts.find(c => c.id === id)!

test('every stop on the street is defined, in street order', () => {
  expect(Object.keys(HOTSPOTS).sort()).toEqual([...HOTSPOT_IDS].sort())
  for (const id of HOTSPOT_IDS) expect(HOTSPOTS[id].id).toBe(id)
})

test('every chart and briefing section a stop names exists in the data', () => {
  const sections = site.sections.map(([id]) => id)
  for (const id of HOTSPOT_IDS) {
    const def = HOTSPOTS[id]
    expect(sections).toContain(def.section)
    expect(chartsFor(site, id).map(c => c.id)).toEqual([...def.charts])
    for (const ref of def.stat) {
      const c = chart(ref.chart)
      expect(c, `${id} reads its figure from ${ref.chart}`).toBeDefined()
      expect(Object.keys(site.series[c.series_id].units)).toContain(ref.metric)
    }
  }
})

test('every stop but the newsstand has a figure at every geography', () => {
  for (const id of HOTSPOT_IDS.filter(i => i !== 'news')) {
    for (const geo of GEOS) {
      const s = statFor(site, id, geo)
      expect(s, `${id} at ${geo}`).not.toBeNull()
      expect(s!.value).not.toBe('')
      expect(s!.period).not.toBe('')
      expect(s!.place).not.toBe('')
    }
  }
  expect(statFor(site, 'news', 'melbourne')).toBeNull()
})

test('a figure never names a place it has no rows for', () => {
  // The place on the label is the region the figure was actually read from.
  for (const id of HOTSPOT_IDS.filter(i => i !== 'news')) {
    for (const geo of GEOS) {
      const s = statFor(site, id, geo)!
      const c = chart(s.chart)
      const region = regionFor(c, geo)
      expect(site.series[c.series_id].points.some(p => p.region === region)).toBe(true)
    }
  }
})

test('the figure follows the reader where the data allows', () => {
  expect(statFor(site, 'bank', 'melbourne')).toMatchObject({ label: 'Cash rate', place: 'Australia-wide' })
  expect(statFor(site, 'rent', 'melbourne')!.place).toBe('Melbourne')
  expect(statFor(site, 'rent', 'regional_vic')!.place).toBe('Regional Vic')
  // Rents are not published nationally: the statewide figure is the nearest.
  expect(statFor(site, 'rent', 'australia')!.place).toBe('Victoria')
  // Migration: the capital-city series for Melbourne, the state series for Victoria.
  expect(statFor(site, 'people', 'melbourne')).toMatchObject({ chart: 'population_gccsa', place: 'Melbourne' })
  expect(statFor(site, 'people', 'vic')).toMatchObject({ chart: 'population', place: 'Victoria' })
  // House prices: the median where it is published, the mean statewide.
  expect(statFor(site, 'house', 'regional_vic')).toMatchObject({ chart: 'median_price', place: 'Regional Vic' })
  expect(statFor(site, 'house', 'vic')).toMatchObject({ chart: 'mean_price', place: 'Victoria' })
})

test('an index is shown as its change over a year, never as a bare level', () => {
  const s = statFor(site, 'worker', 'melbourne')!
  expect(s.value).toMatch(/^[+-]\d+\.\d%$/)
  expect(s.label).toMatch(/change in a year/)
  expect(statFor(site, 'truck', 'vic')!.value).toMatch(/^[+-]\d+\.\d%$/)
})

test('geoFor widens to the nearest geography a chart covers', () => {
  expect(geoFor(chart('median_price'), 'melbourne')).toBe('melbourne')
  expect(geoFor(chart('median_price'), 'vic')).toBe('melbourne')
  expect(geoFor(chart('activity'), 'melbourne')).toBe('vic')
  expect(geoFor(chart('activity'), 'regional_vic')).toBe('vic')
  expect(geoFor(chart('median_rent'), 'australia')).toBe('vic')
  // A chart pinned to one region ignores the reader's geography.
  expect(geoFor(chart('cash_rate'), 'regional_vic')).toBe('regional_vic')
  expect(regionFor(chart('cash_rate'), 'regional_vic')).toBe('australia')
})

test('the newsstand counts the stories of the past seven days', () => {
  const now = new Date('2026-07-21T12:00:00Z')
  const s = newsStat(news, now)!
  const expected = news.items.filter(i => {
    const t = Date.parse(i.published)
    return t >= now.getTime() - 7 * 86_400_000 && t <= now.getTime() + 86_400_000
  }).length
  expect(expected).toBeGreaterThan(0)
  expect(s.value).toBe(expected.toLocaleString('en-AU'))
  expect(s.brief).toBe(expected === 1 ? 'story this week' : 'stories this week')
  // Long after the feed's last story there is nothing to count.
  expect(newsStat(news, new Date('2027-06-01T00:00:00Z'))).toBeNull()
  expect(newsStat({ ...news, items: [] }, now)).toBeNull()
})

test('neighbours walk the street from the city to the fringe', () => {
  expect(neighbours('bank')).toEqual({ prev: null, next: 'news' })
  expect(neighbours('land')).toEqual({ prev: 'truck', next: null })
  expect(neighbours('house')).toEqual({ prev: 'rent', next: 'social' })
})
