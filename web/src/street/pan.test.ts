import { fitStage, followTarget } from './pan'

const W = 2880, H = 630

test('on a desktop the picture fills the height under the heading and spills out sideways', () => {
  const { scale, height } = fitStage(1440, 900, W, H)
  expect(height).toBe(690)
  expect(scale).toBeCloseTo(690 / H)
  expect(W * scale).toBeGreaterThan(1440)          // there is street to pan across
})

test('on a phone it takes a little over half the screen', () => {
  const { scale, height } = fitStage(393, 851, W, H)
  expect(height).toBe(477)
  expect(W * scale).toBeGreaterThan(5 * 393)
})

test('it never gets shorter than it can be read at, or taller than the window', () => {
  expect(fitStage(1280, 500, W, H).height).toBe(380)
  expect(fitStage(393, 400, W, H).height).toBe(300)
  expect(fitStage(1920, 1400, W, H).height).toBe(860)
})

test('a window wider than the whole street: the picture grows to fill it, up to nine tenths of the height', () => {
  const fills = fitStage(3840, 1300, W, H)
  expect(W * fills.scale).toBeGreaterThanOrEqual(3840)
  const capped = fitStage(5120, 1000, W, H)
  expect(capped.height).toBe(900)
  expect(W * capped.scale).toBeLessThan(5120)      // and is centred by the stage
})

test('the mouse maps across the clear area to along the street, with a margin at each end', () => {
  const free = 1000, max = 500
  expect(followTarget(0, free, max)).toBe(0)
  expect(followTarget(140, free, max)).toBe(0)
  expect(followTarget(500, free, max)).toBe(250)
  expect(followTarget(860, free, max)).toBe(500)
  expect(followTarget(1000, free, max)).toBe(500)
  // Narrow clear area: the margin shrinks with it and nothing divides by zero.
  expect(followTarget(50, 100, max)).toBe(250)
  expect(followTarget(10, 0, max)).toBe(500)
})
