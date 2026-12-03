import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HOTSPOT_IDS, type HotspotId } from './ids'
import { SCENE, type StreetScene } from './scene'
import { StreetStage, type SpotText } from './StreetStage'

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
})

const text = Object.fromEntries(HOTSPOT_IDS.map(id =>
  [id, { name: id.toUpperCase(), value: '42', brief: 'of something',
         spoken: `${id.toUpperCase()} 42 of something, Somewhere, 2026. About ${id}?` }],
)) as Record<HotspotId, SpotText>

type Props = Parameters<typeof StreetStage>[0]
const noop = () => {}

function tree(props: Partial<Props> = {}) {
  return (
    <>
      <h2 id="title">The street</h2>
      <StreetStage scene={SCENE} text={text} active={null} onOpen={noop} onClose={noop}
                   inset={0} panelId="panel" labelledBy="title" motion={false} onMotion={noop}
                   follow={false} still {...props} />
    </>)
}

function show(props: Partial<Props> = {}) {
  const onOpen = vi.fn(), onClose = vi.fn(), onMotion = vi.fn()
  const view = render(tree({ onOpen, onClose, onMotion, ...props }))
  return { ...view, onOpen, onClose, onMotion }
}

const label = (id: HotspotId) => document.getElementById(`street-label-${id}`)!

test('every stop is a button that says what it is, its figure, where and when, and what it answers', () => {
  show()
  for (const id of HOTSPOT_IDS) {
    expect(screen.getByRole('button',
      { name: `${id.toUpperCase()} 42 of something, Somewhere, 2026. About ${id}?` })).toBe(label(id))
    expect(label(id)).toHaveAttribute('aria-expanded', 'false')
  }
  // The labels come in street order, so Tab walks from the city to the fringe.
  expect([...document.querySelectorAll('.street-label')].map(b => b.id))
    .toEqual(HOTSPOT_IDS.map(id => `street-label-${id}`))
})

test('the spoken name starts with the words on the label', () => {
  show()
  for (const id of HOTSPOT_IDS) {
    const seen = label(id).textContent!
    expect(seen).toBe(`${id.toUpperCase()}42 of something`)
    expect(label(id).getAttribute('aria-label')!.startsWith(`${id.toUpperCase()} 42 of something`)).toBe(true)
  }
})

test('a stop with no figure still has its label', () => {
  show({ text: { ...text, news: { name: 'NEWS', value: null, brief: null, spoken: 'NEWS. What is new?' } } })
  expect(screen.getByRole('button', { name: 'NEWS. What is new?' })).toBe(label('news'))
  expect(label('news')).toHaveTextContent(/^NEWS$/)
})

test('the stage is a region named by its heading, and the picture says what it shows', () => {
  show()
  expect(screen.getByRole('region', { name: 'The street' })).toBe(screen.getByTestId('street-stage'))
  expect(screen.getByRole('img', { name: SCENE.alt })).toBeInTheDocument()
  expect(SCENE.alt.length).toBeGreaterThan(40)
})

test('a click on a label, or on the thing itself, opens that stop', async () => {
  const { onOpen, container } = show()
  await userEvent.click(label('rent'))
  expect(onOpen).toHaveBeenLastCalledWith('rent')
  fireEvent.click(container.querySelector('[data-spot="land"]')!)
  expect(onOpen).toHaveBeenLastCalledWith('land')
  expect(container.querySelectorAll('.street-hit')).toHaveLength(HOTSPOT_IDS.length)
})

test('the open stop is marked, points at its panel, and closes from its own label or the empty picture', async () => {
  const { onOpen, onClose } = show({ active: 'house' })
  expect(label('house')).toHaveAttribute('aria-expanded', 'true')
  expect(label('house')).toHaveAttribute('aria-controls', 'panel')
  expect(label('bank')).not.toHaveAttribute('aria-controls')
  await userEvent.click(label('house'))
  expect(onClose).toHaveBeenCalledTimes(1)
  expect(onOpen).not.toHaveBeenCalled()
  fireEvent.click(screen.getByTestId('street-scroller'))
  expect(onClose).toHaveBeenCalledTimes(2)
})

test('a click on the empty picture does nothing when no stop is open', () => {
  const { onClose } = show()
  fireEvent.click(screen.getByTestId('street-scroller'))
  expect(onClose).not.toHaveBeenCalled()
})

test('arrow keys, Home and End move along the labels', async () => {
  show()
  label('bank').focus()
  await userEvent.keyboard('{ArrowRight}')
  expect(label('news')).toHaveFocus()
  await userEvent.keyboard('{End}')
  expect(label('land')).toHaveFocus()
  await userEvent.keyboard('{ArrowRight}')          // nothing past the fringe
  expect(label('land')).toHaveFocus()
  await userEvent.keyboard('{ArrowLeft}')
  expect(label('truck')).toHaveFocus()
  await userEvent.keyboard('{Home}')
  expect(label('bank')).toHaveFocus()
})

test('the motion control says what it will do and asks for the change', async () => {
  const running = show({ motion: true })
  await userEvent.click(screen.getByRole('button', { name: 'Pause motion' }))
  expect(running.onMotion).toHaveBeenLastCalledWith(false)
  running.unmount()
  const paused = show({ motion: false })
  await userEvent.click(screen.getByRole('button', { name: 'Play motion' }))
  expect(paused.onMotion).toHaveBeenLastCalledWith(true)
})

test('a picture with nothing that moves has no motion control', () => {
  const still: StreetScene = { ...SCENE, movers: undefined, sways: undefined, loops: undefined }
  show({ scene: still })
  expect(screen.queryByRole('button', { name: /motion/ })).not.toBeInTheDocument()
})

describe('a street wider than the window', () => {
  const widths = { scrollWidth: 3000, clientWidth: 1000 }
  beforeEach(() => {
    for (const [k, v] of Object.entries(widths))
      Object.defineProperty(HTMLDivElement.prototype, k, { configurable: true, get: () => v })
  })
  afterEach(() => {
    for (const k of Object.keys(widths))
      delete (HTMLDivElement.prototype as unknown as Record<string, unknown>)[k]
  })
  const toCity = { name: 'Move along the street, toward the city' }
  const toEdge = { name: 'Move along the street, toward the edge of town' }

  test('arrows move the picture when the mouse does not, and only toward where there is more', async () => {
    show({ follow: false })
    const scroller = screen.getByTestId('street-scroller')
    expect(screen.queryByRole('button', toCity)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', toEdge))
    expect(scroller.scrollLeft).toBe(600)
    fireEvent.scroll(scroller)
    await userEvent.click(screen.getByRole('button', toCity))
    expect(scroller.scrollLeft).toBe(0)
    fireEvent.scroll(scroller)
    expect(screen.queryByRole('button', toCity)).not.toBeInTheDocument()
    scroller.scrollLeft = 2000
    fireEvent.scroll(scroller)
    expect(screen.queryByRole('button', toEdge)).not.toBeInTheDocument()
  })

  test('while the picture follows the mouse there are no arrows, until a stop is open', () => {
    const { rerender } = show({ follow: true, still: false })
    expect(screen.queryByRole('button', toEdge)).not.toBeInTheDocument()
    expect(screen.getByTestId('street-scroller')).toHaveAttribute('data-pan', 'follow')
    rerender(tree({ follow: true, still: false, active: 'bank' }))
    expect(screen.getByRole('button', toEdge)).toBeInTheDocument()
    expect(screen.getByTestId('street-scroller')).toHaveAttribute('data-pan', 'drag')
  })

  test('a shared link to a stop starts the picture on that stop', () => {
    show({ active: 'land', inset: 0 })
    const scroller = screen.getByTestId('street-scroller')
    expect(scroller.scrollLeft).toBeGreaterThan(1000)
    expect(scroller.scrollLeft).toBeLessThanOrEqual(2000)
  })

  test('with less motion asked for, far layers do not slide behind near ones', () => {
    const calm = show({ still: true })
    const scroller = screen.getByTestId('street-scroller')
    scroller.scrollLeft = 800
    fireEvent.scroll(scroller)
    expect(calm.container.querySelector<HTMLElement>('.street-back')!.style.transform).toBe('')
    calm.unmount()
    const lively = show({ still: false })
    const sc = screen.getByTestId('street-scroller')
    sc.scrollLeft = 800
    fireEvent.scroll(sc)
    expect(lively.container.querySelector<HTMLElement>('.street-back')!.style.transform).toMatch(/^translate3d\(\d/)
  })

  test('dragging pans the picture and the click that ends the drag opens nothing', () => {
    const { onOpen, container } = show({ follow: false })
    const scroller = screen.getByTestId('street-scroller')
    scroller.scrollLeft = 500
    const hit = container.querySelector('[data-spot="bank"]')!
    fireEvent.pointerDown(hit, { pointerType: 'mouse', button: 0, clientX: 400, clientY: 300, pointerId: 1 })
    fireEvent.pointerMove(hit, { pointerType: 'mouse', clientX: 340, clientY: 300, pointerId: 1 })
    expect(scroller.scrollLeft).toBe(560)
    expect(scroller).toHaveAttribute('data-drag', 'true')
    fireEvent.pointerUp(hit, { pointerType: 'mouse', clientX: 340, clientY: 300, pointerId: 1 })
    fireEvent.click(hit)
    expect(onOpen).not.toHaveBeenCalled()
    expect(scroller).not.toHaveAttribute('data-drag')
    // A press that never moved is still a click.
    fireEvent.pointerDown(hit, { pointerType: 'mouse', button: 0, clientX: 400, clientY: 300, pointerId: 1 })
    fireEvent.pointerUp(hit, { pointerType: 'mouse', clientX: 401, clientY: 300, pointerId: 1 })
    fireEvent.click(hit)
    expect(onOpen).toHaveBeenLastCalledWith('bank')
  })
})

describe('the things that move', () => {
  const made: { pause: ReturnType<typeof vi.fn>; play: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn> }[] = []
  beforeEach(() => {
    made.length = 0
    ;(Element.prototype as unknown as { animate: unknown }).animate = vi.fn(() => {
      const a = { pause: vi.fn(), play: vi.fn(), cancel: vi.fn() }
      made.push(a)
      return a
    })
  })
  afterEach(() => { delete (Element.prototype as unknown as { animate?: unknown }).animate })

  const count = (SCENE.movers?.length ?? 0) + (SCENE.sways?.length ?? 0)

  test('nothing is set moving for a reader who starts paused', () => {
    show({ motion: false })
    expect(made).toHaveLength(0)
  })

  test('every tree and vehicle runs, pausing holds them where they are, and playing carries on', () => {
    expect(count).toBeGreaterThan(0)
    const { rerender, unmount } = show({ motion: true })
    expect(made).toHaveLength(count)
    rerender(tree({ motion: false }))
    for (const a of made) { expect(a.pause).toHaveBeenCalledTimes(1); expect(a.cancel).not.toHaveBeenCalled() }
    rerender(tree({ motion: true }))
    expect(made).toHaveLength(count)              // the same runs, not new ones from the start
    for (const a of made) expect(a.play).toHaveBeenCalledTimes(1)
    unmount()
    for (const a of made) expect(a.cancel).toHaveBeenCalledTimes(1)
  })

  test('a vehicle runs its legs across one period, then waits out of sight', () => {
    show({ motion: true })
    const animate = (Element.prototype as unknown as { animate: ReturnType<typeof vi.fn> }).animate
    const movers = SCENE.movers!
    const calls = animate.mock.calls.slice(-movers.length)
    movers.forEach((m, i) => {
      const [frames, timing] = calls[i] as [Keyframe[], KeyframeAnimationOptions]
      expect(timing.duration).toBe(m.period * 1000)
      expect(timing.iterations).toBe(Infinity)
      expect(frames[0].offset).toBe(0)
      expect(frames.at(-1)!.offset).toBe(1)
      const offsets = frames.map(f => f.offset as number)
      expect([...offsets].sort((a, b) => a - b)).toEqual(offsets)
    })
  })
})
