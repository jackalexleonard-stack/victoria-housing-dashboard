import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import siteReal from '../test/fixtures/site.real.json'
import newsReal from '../test/fixtures/news.real.json'
import type { NewsData, SiteData } from '../lib/types'
import Root from '../Root'
import { HOTSPOTS, newsStat, statFor } from './hotspots'
import { HOTSPOT_IDS, type HotspotId } from './ids'
import { SCENE } from './scene'
import StreetView from './StreetView'

const site = siteReal as unknown as SiteData
const news = newsReal as unknown as NewsData
const NOW = new Date('2026-07-21T12:00:00Z')

beforeAll(() => {
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} unobserve() {} })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  vi.stubGlobal('scrollTo', vi.fn())
  HTMLDialogElement.prototype.showModal ??= function () { this.open = true }
  HTMLDialogElement.prototype.close ??= function () { this.open = false }
  Element.prototype.scrollIntoView = vi.fn()
})

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('vh.welcomeSeen', '1')
  history.replaceState(null, '', '/')
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
    ok: true, json: async () => (String(url).includes('news') ? news : site),
  })))
})

const label = (id: HotspotId) => document.getElementById(`street-label-${id}`)!
const panel = () => screen.queryByTestId('street-panel')

async function street(url = '/') {
  history.replaceState(null, '', url)
  const view = render(<StreetView now={NOW} />)
  await screen.findByTestId('street-stage')
  return view
}

test('a skeleton stands in until the data arrives, and a failure offers a retry', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })))
  render(<StreetView now={NOW} />)
  expect(screen.getByRole('main').querySelector('[aria-busy="true"]')).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: /retry/i })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'The street didn’t load'.replace('’', "'") })).toBeInTheDocument()
})

test('every stop on the street carries its live figure from the data', async () => {
  await street()
  for (const id of HOTSPOT_IDS.filter(i => i !== 'news')) {
    const s = statFor(site, id, 'melbourne')!
    expect(label(id)).toHaveTextContent(HOTSPOTS[id].short)
    expect(label(id)).toHaveTextContent(s.value)
    expect(label(id)).toHaveTextContent(s.brief)
    expect(label(id)).toHaveAccessibleName(
      `${HOTSPOTS[id].short} ${s.value} ${s.brief}, ${s.place}, ${s.period}. ${HOTSPOTS[id].ask}`)
  }
  const n = newsStat(news, NOW)!
  expect(label('news')).toHaveAccessibleName(`Newsstand ${n.value} ${n.brief}. ${HOTSPOTS.news.ask}`)
  // With no figure to show, a label is still its name and its question.
  expect(newsStat({ ...news, items: [] }, NOW)).toBeNull()
})

test('the page says the picture is a stand-in, not a photograph', async () => {
  await street()
  expect(SCENE.standIn).toBe(true)
  expect(screen.getByText(SCENE.credit)).toBeInTheDocument()
})

test('opening a stop shows its panel, puts it in the address and moves focus to its heading', async () => {
  await street()
  expect(panel()).not.toBeInTheDocument()
  await userEvent.click(label('bank'))
  const p = screen.getByRole('region', { name: 'The bank' })
  expect(p).toBe(panel())
  expect(location.search).toBe('?h=bank')
  expect(label('bank')).toHaveAttribute('aria-expanded', 'true')
  expect(label('bank')).toHaveAttribute('aria-controls', p.id)
  expect(within(p).getByRole('heading', { name: 'The bank' })).toHaveFocus()
  expect(within(p).getByText(HOTSPOTS.bank.ask)).toBeInTheDocument()
  const s = statFor(site, 'bank', 'melbourne')!
  const stat = within(p).getByTestId('street-panel-stat')
  expect(stat).toHaveTextContent(s.value)
  expect(stat).toHaveTextContent(`${s.label} · ${s.place} · ${s.period}`)
  // Its charts are the dashboard's own cards.
  for (const cid of HOTSPOTS.bank.charts) {
    const title = site.charts.find(c => c.id === cid)!.title
    expect(within(p).getByRole('button', { name: `${title} — open details` })).toBeInTheDocument()
  }
})

test('Close shuts the panel, clears the address and returns focus to the label', async () => {
  await street()
  await userEvent.click(label('rent'))
  await userEvent.click(within(panel()!).getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(panel()).not.toBeInTheDocument())
  expect(location.search).toBe('')
  await waitFor(() => expect(label('rent')).toHaveFocus())
  expect(label('rent')).toHaveAttribute('aria-expanded', 'false')
})

test('Escape shuts the panel too', async () => {
  await street()
  await userEvent.click(label('social'))
  expect(panel()).toBeInTheDocument()
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(panel()).not.toBeInTheDocument())
  await waitFor(() => expect(label('social')).toHaveFocus())
})

test('Back closes a stop that was opened here', async () => {
  await street()
  await userEvent.click(label('land'))
  expect(location.search).toBe('?h=land')
  history.back()
  await waitFor(() => expect(panel()).not.toBeInTheDocument())
  expect(location.search).toBe('')
})

test('a link to a stop opens the street with that stop open', async () => {
  await street('/?h=construction&geo=vic')
  expect(screen.getByRole('region', { name: 'The building site' })).toBeInTheDocument()
  expect(label('construction')).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('radio', { name: 'Victoria' })).toBeChecked()
})

test('the panel steps to the stops either side, in street order', async () => {
  await street()
  await userEvent.click(label('bank'))
  const steps = () => within(screen.getByRole('navigation', { name: 'Other stops on the street' }))
  expect(steps().queryByRole('button', { name: /Previous stop/ })).not.toBeInTheDocument()
  await userEvent.click(steps().getByRole('button', { name: 'Next stop: Newsstand' }))
  expect(location.search).toBe('?h=news')
  const p = screen.getByRole('region', { name: 'The newsstand' })
  expect(within(p).getByRole('heading', { name: 'The newsstand' })).toHaveFocus()
  expect(steps().getByRole('button', { name: 'Previous stop: Bank' })).toBeInTheDocument()
  expect(steps().getByRole('button', { name: 'Next stop: Tram stop' })).toBeInTheDocument()
  // Stepping reuses the one history entry: a single Back closes the panel.
  history.back()
  await waitFor(() => expect(panel()).not.toBeInTheDocument())
})

test('the newsstand shows the stories, not charts', async () => {
  await street('/?h=news')
  const p = panel()!
  expect(within(p).getByRole('button', { name: `Show all ${news.items.length} stories` })).toBeInTheDocument()
  expect(within(p).queryByRole('button', { name: /open details/ })).not.toBeInTheDocument()
  expect(within(p).getAllByRole('link').some(a => a.getAttribute('target') === '_blank')).toBe(true)
})

test('the delivery truck adds the world prices to its own chart', async () => {
  await street('/?h=truck')
  const p = panel()!
  const world = site.charts.filter(c => c.section === 'world')
  expect(world.length).toBeGreaterThan(0)
  const input = site.charts.find(c => c.id === 'input_costs')!.title
  expect(within(p).getByRole('button', { name: `${input} — open details` })).toBeInTheDocument()
  expect(within(p).getAllByRole('button').length).toBeGreaterThan(world.length)
})

test('the builder is honest about what is not in the data yet', async () => {
  await street('/?h=worker')
  expect(within(panel()!).getByText(HOTSPOTS.worker.note!)).toBeInTheDocument()
})

test('choosing a place changes the figures, and a chart drawn for another place says so', async () => {
  await street()
  const melb = statFor(site, 'rent', 'melbourne')!
  const reg = statFor(site, 'rent', 'regional_vic')!
  expect(melb.value).not.toBe(reg.value)
  expect(label('rent')).toHaveTextContent(melb.value)
  await userEvent.click(screen.getByRole('radio', { name: 'Regional' }))
  expect(location.search).toBe('?geo=regional_vic')
  expect(label('rent')).toHaveTextContent(reg.value)
  expect(label('rent')).toHaveAccessibleName(new RegExp(`${reg.place}, ${reg.period}`))
  // Homes under construction are only published statewide.
  await userEvent.click(label('construction'))
  const p = panel()!
  expect(within(p).getByTestId('street-panel-stat')).toHaveTextContent('Victoria')
  expect(within(p).getAllByText('Victoria-wide').length).toBeGreaterThan(0)
})

test('a chart opened from a panel closes back to the panel', async () => {
  await street()
  await userEvent.click(label('bank'))
  const title = site.charts.find(c => c.id === 'cash_rate')!.title
  await userEvent.click(within(panel()!).getByRole('button', { name: `${title} — open details` }))
  expect(location.search).toBe('?h=bank&s=cash_rate')
  const dlg = await screen.findByRole('dialog')
  // Escape belongs to the chart while it is open.
  await userEvent.click(within(dlg).getByRole('button', { name: /close/i }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(location.search).toBe('?h=bank')
  expect(panel()).toBeInTheDocument()
})

test('the list under the picture opens the same stops', async () => {
  await street()
  const list = screen.getByRole('region', { name: 'The street at a glance' })
  const items = within(list).getAllByRole('button')
  expect(items).toHaveLength(HOTSPOT_IDS.length)
  const s = statFor(site, 'house', 'melbourne')!
  expect(items[HOTSPOT_IDS.indexOf('house')]).toHaveTextContent(`${s.value} ${s.brief}`)
  await userEvent.click(items[HOTSPOT_IDS.indexOf('house')])
  expect(location.search).toBe('?h=house')
  expect(screen.getByRole('region', { name: 'The terrace house' })).toBeInTheDocument()
})

describe('motion', () => {
  const media = (reduced: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('prefers-reduced-motion') ? reduced : false,
    media: q, addEventListener: () => {}, removeEventListener: () => {},
  }))
  afterEach(() => media(true))                  // as src/test/setup.ts leaves it

  test('starts paused for a reader who asked for less motion, and they can still play it', async () => {
    media(true)
    await street()
    await userEvent.click(screen.getByRole('button', { name: 'Play motion' }))
    expect(screen.getByRole('button', { name: 'Pause motion' })).toBeInTheDocument()
  })

  test('runs otherwise, and a pause is remembered', async () => {
    media(false)
    const first = await street()
    await userEvent.click(screen.getByRole('button', { name: 'Pause motion' }))
    expect(localStorage.getItem('vh.streetMotion')).toBe('off')
    first.unmount()
    await street()
    expect(screen.getByRole('button', { name: 'Play motion' })).toBeInTheDocument()
  })

  test('a remembered "play" never overrides a later request for less motion', async () => {
    localStorage.setItem('vh.streetMotion', 'on')
    media(true)
    await street()
    expect(screen.getByRole('button', { name: 'Play motion' })).toBeInTheDocument()
  })
})

describe('the street and the briefing', () => {
  test('the front door is the street; the switch goes to the briefing and back', async () => {
    render(<Root now={NOW} />)
    await screen.findByTestId('street-stage')
    const views = () => within(screen.getByRole('navigation', { name: 'Views' }))
    expect(views().getByRole('link', { name: 'Street' })).toHaveAttribute('aria-current', 'page')
    expect(views().getByRole('link', { name: 'Briefing' })).toHaveAttribute('href', '?view=briefing')
    await userEvent.click(views().getByRole('link', { name: 'Briefing' }))
    expect(location.search).toBe('?view=briefing')
    await screen.findByRole('navigation', { name: 'Filters and sections' })
    expect(screen.queryByTestId('street-stage')).not.toBeInTheDocument()
    expect(views().getByRole('link', { name: 'Briefing' })).toHaveAttribute('aria-current', 'page')
    expect(views().getByRole('link', { name: 'Street' })).toHaveAttribute('href', './')
    await userEvent.click(views().getByRole('link', { name: 'Street' }))
    expect(location.search).toBe('')
    await screen.findByTestId('street-stage')
  })

  test('the place the reader chose travels with them', async () => {
    history.replaceState(null, '', '/?geo=vic')
    render(<Root now={NOW} />)
    await screen.findByTestId('street-stage')
    await userEvent.click(screen.getByRole('link', { name: 'Briefing' }))
    expect(location.search).toBe('?view=briefing&geo=vic')
  })

  test('a link written before the street existed still opens the briefing', async () => {
    history.replaceState(null, '', '/?s=cash_rate')
    render(<Root now={NOW} />)
    await screen.findByRole('navigation', { name: 'Filters and sections' })
    expect(screen.queryByTestId('street-stage')).not.toBeInTheDocument()
  })

  test('a panel opens the briefing at its own section', async () => {
    history.replaceState(null, '', '/?h=bank')
    render(<Root now={NOW} />)
    await screen.findByTestId('street-stage')
    const link = within(panel()!).getByRole('link', { name: 'Open the briefing at Money & credit' })
    expect(link).toHaveAttribute('href', '?view=briefing&sections=money')
    await userEvent.click(link)
    expect(location.search).toBe('?view=briefing&sections=money')
    expect(history.state).toEqual({ arriveAt: 'money' })
    const money = await screen.findByRole('region', { name: 'Money & credit' })
    expect(within(money).getByRole('button', { name: 'Money & credit' })).toHaveAttribute('aria-expanded', 'true')
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled())
    // Back returns to the street.
    history.back()
    await screen.findByTestId('street-stage')
  })
})
