import { renderHook, act } from '@testing-library/react'
import { parseUrl, useUrlState, viewHref } from './urlState'

test('parse defaults and explicit values', () => {
  expect(parseUrl('')).toMatchObject({ range: '5y', geo: 'melbourne', detail: null, compare: null })
  expect(parseUrl('?range=1y&geo=vic&s=cash_rate&vs=credit'))
    .toMatchObject({ range: '1y', geo: 'vic', detail: 'cash_rate', compare: 'credit' })
  expect(parseUrl('?range=99y&geo=mars')).toMatchObject({ range: '5y', geo: 'melbourne' })
})

test('filters replace, detail pushes, close pops', async () => {
  history.replaceState(null, '', '/?range=5y')
  const depth = history.length
  const { result } = renderHook(() => useUrlState())
  act(() => result.current.setFilters({ range: '1y' }))
  expect(location.search).toContain('range=1y')
  expect(history.length).toBe(depth)               // replace, not push
  act(() => result.current.openDetail('cash_rate'))
  expect(location.search).toContain('s=cash_rate')
  expect(history.length).toBe(depth + 1)           // pushed one entry
  await act(async () => {
    result.current.closeDetail()
    // jsdom's history.back() queues two nested setTimeout(0) tasks before
    // firing popstate (SessionHistory.js traverseByDelta -> traverseHistory),
    // so wait two ticks for the popstate handler to re-sync state.
    await new Promise((r) => setTimeout(r, 0))
    await new Promise((r) => setTimeout(r, 0))
  })
  expect(result.current.state.detail).toBeNull()
})

test('close on a shared link strips params without popping', () => {
  history.replaceState(null, '', '/?s=cash_rate&vs=credit')
  const { result } = renderHook(() => useUrlState())
  expect(result.current.state.detail).toBe('cash_rate')
  const depth = history.length
  act(() => result.current.closeDetail())
  expect(location.search).not.toContain('s=')
  expect(history.length).toBe(depth)               // replaced, not popped
})

describe('sections param (2.5)', () => {
  test('absent param parses to null; present parses to the id list', () => {
    history.replaceState(null, '', '/')
    expect(parseUrl(location.search).sections).toBeNull()
    history.replaceState(null, '', '/?sections=rents,money')
    expect(parseUrl(location.search).sections).toEqual(['rents', 'money'])
  })

  test('an empty param means "all closed", distinct from absent', () => {
    history.replaceState(null, '', '/?sections=')
    expect(parseUrl(location.search).sections).toEqual([])
  })

  test('stray commas are dropped', () => {
    history.replaceState(null, '', '/?sections=rents,,money,')
    expect(parseUrl(location.search).sections).toEqual(['rents', 'money'])
  })
})

// Two ticks: jsdom's history.back() fires popstate from nested timeouts.
const settle = async () => {
  await new Promise((r) => setTimeout(r, 0))
  await new Promise((r) => setTimeout(r, 0))
}

describe('the street and the briefing', () => {
  test('the street is the front door; briefing links from before it still land there', () => {
    expect(parseUrl('')).toMatchObject({ view: 'street', spot: null })
    expect(parseUrl('?geo=vic&range=1y')).toMatchObject({ view: 'street', geo: 'vic' })
    expect(parseUrl('?view=briefing')).toMatchObject({ view: 'briefing' })
    // Written before the street existed: an open chart, or a set of sections.
    expect(parseUrl('?s=cash_rate')).toMatchObject({ view: 'briefing', detail: 'cash_rate' })
    expect(parseUrl('?sections=rents')).toMatchObject({ view: 'briefing' })
    expect(parseUrl('?sections=')).toMatchObject({ view: 'briefing' })
    // An explicit view always wins.
    expect(parseUrl('?view=street&sections=rents')).toMatchObject({ view: 'street' })
  })

  test('an open stop is part of the address, on the street only', () => {
    expect(parseUrl('?h=bank')).toMatchObject({ view: 'street', spot: 'bank' })
    expect(parseUrl('?h=not-a-stop')).toMatchObject({ view: 'street', spot: null })
    // A chart opened from a stop keeps the reader on the street.
    expect(parseUrl('?h=bank&s=cash_rate'))
      .toMatchObject({ view: 'street', spot: 'bank', detail: 'cash_rate' })
    expect(parseUrl('?view=briefing&h=bank')).toMatchObject({ view: 'briefing', spot: null })
  })

  test('opening a stop pushes once, stepping reuses the entry, closing pops', async () => {
    history.replaceState(null, '', '/?geo=vic')
    const { result } = renderHook(() => useUrlState())
    act(() => result.current.openSpot('bank'))
    expect(location.search).toBe('?geo=vic&h=bank')
    act(() => result.current.openSpot('news'))
    expect(location.search).toBe('?geo=vic&h=news')
    expect(result.current.state.spot).toBe('news')
    // One step back lands on the street with nothing open, not on the bank:
    // the second stop reused the first one's history entry.
    await act(async () => { result.current.closeSpot(); await settle() })
    expect(result.current.state.spot).toBeNull()
    expect(location.search).toBe('?geo=vic')
  })

  test('closing a stop on a shared link strips it without leaving the page', () => {
    history.replaceState(null, '', '/?h=rent')
    const { result } = renderHook(() => useUrlState())
    expect(result.current.state.spot).toBe('rent')
    const depth = history.length
    act(() => result.current.closeSpot())
    expect(location.search).toBe('')
    expect(history.length).toBe(depth)
    expect(result.current.state.spot).toBeNull()
  })

  test('a chart opened from a stop closes back to the stop', async () => {
    history.replaceState(null, '', '/')
    const { result } = renderHook(() => useUrlState())
    act(() => result.current.openSpot('bank'))
    act(() => result.current.openDetail('cash_rate'))
    expect(result.current.state).toMatchObject({ view: 'street', spot: 'bank', detail: 'cash_rate' })
    await act(async () => { result.current.closeDetail(); await settle() })
    expect(result.current.state).toMatchObject({ view: 'street', spot: 'bank', detail: null })
  })

  test('switching views pushes a clean address and keeps the filters', async () => {
    history.replaceState(null, '', '/?geo=vic&range=1y&h=bank')
    const { result } = renderHook(() => useUrlState())
    act(() => result.current.setView('briefing', ['money']))
    expect(location.search).toBe('?view=briefing&range=1y&geo=vic&sections=money')
    expect(result.current.state).toMatchObject({ view: 'briefing', spot: null, sections: ['money'] })
    act(() => result.current.setView('street'))
    expect(location.search).toBe('?range=1y&geo=vic')
    expect(result.current.state).toMatchObject({ view: 'street', sections: null })
    // Back returns to the briefing as it was left.
    await act(async () => { history.back(); await settle() })
    expect(result.current.state).toMatchObject({ view: 'briefing', sections: ['money'] })
  })

  test('every mounted hook follows a change made through any of them', () => {
    history.replaceState(null, '', '/')
    const a = renderHook(() => useUrlState())
    const b = renderHook(() => useUrlState())
    act(() => a.result.current.setView('briefing'))
    expect(b.result.current.state.view).toBe('briefing')
    act(() => b.result.current.setFilters({ geo: 'regional_vic' }))
    expect(a.result.current.state.geo).toBe('regional_vic')
  })

  test('viewHref gives each view a real address', () => {
    const base = { range: '5y', geo: 'melbourne' } as const
    expect(viewHref('street', base)).toBe('./')
    expect(viewHref('briefing', base)).toBe('?view=briefing')
    expect(viewHref('briefing', { range: '1y', geo: 'vic' }, ['rents']))
      .toBe('?view=briefing&range=1y&geo=vic&sections=rents')
    expect(viewHref('street', { range: '1y', geo: 'vic' })).toBe('?range=1y&geo=vic')
  })
})
