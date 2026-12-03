// The picture the street view shows, and where on it each clickable thing is.
// Everything is in pixels of the picture itself, so the page can show it at
// any size.
//
// THIS IS A STAND-IN: a computer render of a 3D model of an imagined street
// (the model is not kept in this repository), cut into the pieces a real
// picture will arrive in, so the page can be built and tested before it does.
// The numbers below were written by a script from that render.
//
// To swap the picture: replace `src` (and the pieces, or drop them: every
// piece but `src` is optional), set `width` and `height`, trace each thing's
// outline into `shapes`, put `anchor` on the thing and `label` in clear space
// above it.
import type { HotspotId } from './ids'

export type Pt = readonly [number, number]

export interface SpotShape {
  shapes: readonly (readonly Pt[])[]   // outlines of the thing
  anchor: Pt                           // the point its label points at
  label: Pt                            // where the label sits (its bottom centre)
}

// A picture of what lies far behind the street. It slides more slowly than
// the street does, which is what gives the scene its depth: 0 would pin it to
// the screen, 1 would move it with the street.
export interface BackLayer { src: string; depth: number }

// A cut-out that stands on the street and leans in the wind about its foot.
export interface Sway {
  src: string; x: number; y: number; width: number; height: number
  foot: Pt          // the point it leans about
  lean: number      // furthest lean, in degrees
  period: number    // seconds for one gust to pass
  delay: number     // seconds into the gust at which it starts
}

// A cut-out that never moves but stands in front of the far lanes: traffic
// there passes behind it.
export interface Front { src: string; x: number; y: number; width: number; height: number }

// One point on a mover's trip: `t` seconds in, its left edge is at `x`.
// `ease` shapes the leg that starts here: 'out' slows to a stop, 'in' pulls away.
export interface Leg { t: number; x: number; ease?: 'in' | 'out' }

// Something that travels along the road: a tram, a car.
export interface Mover {
  src: string; width: number; height: number
  y: number               // its top edge
  lane: 'far' | 'near'    // far: beyond the tram stop; near: in front of everything
  flip: boolean           // drawn mirrored (the cut-outs all face right)
  period: number          // seconds between one trip and the next
  delay: number           // seconds into the cycle at which it starts
  legs: readonly Leg[]
}

// A short film that plays over part of the picture, for something that moves
// on the spot (leaves, a flag, people waiting). `mask` is a picture whose
// opaque parts are the parts of the film to show.
export interface Loop {
  src: string; x: number; y: number; width: number; height: number
  poster?: string; mask?: string
}

export interface StreetScene {
  src: string                 // the street itself (see-through where `back` shows)
  width: number
  height: number
  alt: string
  // Shown under the picture: what it is and how it was made.
  credit: string
  standIn: boolean
  back?: readonly BackLayer[]
  sways?: readonly Sway[]
  fronts?: readonly Front[]
  movers?: readonly Mover[]
  loops?: readonly Loop[]
  spots: Record<HotspotId, SpotShape>
}

export const SCENE: StreetScene = {
  src: 'street/photo/plate.webp',
  width: 2880,
  height: 630,
  alt: 'A street running from the city to the edge of town. From left to right: a sandstone bank, '
    + 'a newsagent and a tram stop with people waiting, a block of flats to let, a row of terrace houses, '
    + 'public housing, a new apartment building, a building site with a crane, a truck carrying a '
    + 'shipping container, and a land release with a house frame going up.',
  credit: 'Stand-in picture: a computer render of an imagined street, not a photograph.',
  standIn: true,
  back: [{ src: 'street/photo/back.webp', depth: 0.72 }],
  sways: [
    { src: 'street/photo/tree-1.webp', x: 494, y: 358, width: 176, height: 230, foot: [578, 586], lean: 0.9, period: 9.5, delay: 0 },
    { src: 'street/photo/tree-2.webp', x: 797, y: 334, width: 203, height: 254, foot: [902, 586], lean: 0.7, period: 11, delay: 2.3 },
    { src: 'street/photo/tree-3.webp', x: 1199, y: 341, width: 198, height: 247, foot: [1303, 586], lean: 1.0, period: 8.5, delay: 4.1 },
    { src: 'street/photo/tree-4.webp', x: 1602, y: 363, width: 179, height: 225, foot: [1684, 586], lean: 0.8, period: 10.5, delay: 1.2 },
    { src: 'street/photo/tree-5.webp', x: 1959, y: 387, width: 173, height: 202, foot: [2043, 587], lean: 0.9, period: 9, delay: 3.4 },
  ],
  fronts: [{ src: 'street/photo/stop.webp', x: 222, y: 540, width: 429, height: 76 }],
  movers: [
    { src: 'street/photo/car-4.webp', width: 98.5, height: 38.6, y: 566.6, lane: 'far', flip: false, period: 46, delay: 4,
      legs: [{ t: 0.0, x: -98.5 }, { t: 14.2, x: 2880.0 }] },
    { src: 'street/photo/car-5.webp', width: 105.6, height: 37.6, y: 566.6, lane: 'far', flip: false, period: 46, delay: 27,
      legs: [{ t: 0.0, x: -105.6 }, { t: 14.3, x: 2880.0 }] },
    { src: 'street/photo/tram.webp', width: 303.9, height: 111.7, y: 499.0, lane: 'far', flip: false, period: 56.6, delay: 9,
      legs: [{ t: 0.0, x: -1741.5, ease: 'out' }, { t: 15.0, x: 300.9 }, { t: 26.0, x: 300.9, ease: 'in' }, { t: 38.0, x: 1526.3 }, { t: 51.6, x: 4300.6 }] },
    { src: 'street/photo/car-3.webp', width: 111.6, height: 42.3, y: 586.1, lane: 'near', flip: true, period: 58, delay: 15,
      legs: [{ t: 0.0, x: 2880.0 }, { t: 13.4, x: -111.6 }] },
    { src: 'street/photo/car-1.webp', width: 119.2, height: 37.9, y: 589.4, lane: 'near', flip: true, period: 58, delay: 41,
      legs: [{ t: 0.0, x: 2880.0 }, { t: 13.4, x: -119.2 }] },
  ],
  spots: {
    bank: {
      shapes: [[[53.0, 348.3], [89.7, 345.9], [352.2, 345.9], [352.2, 571.0], [322.7, 579.4], [53.0, 579.4]], [[46.9, 223.1], [117.5, 223.1], [148.3, 224.0], [148.3, 352.4], [117.5, 354.6], [46.9, 354.6]]],
      anchor: [205, 375], label: [150, 140],
    },
    news: {
      shapes: [[[329.7, 411.8], [373.3, 405.9], [483.1, 405.9], [483.1, 572.2], [444.0, 584.9], [329.7, 584.9]]],
      anchor: [400, 470], label: [385, 245],
    },
    people: {
      shapes: [[[273.8, 549.7], [291.4, 545.4], [600.0, 545.4], [600.0, 603.6], [587.1, 608.9], [273.8, 608.9]]],
      anchor: [455, 573], label: [600, 338],
    },
    rent: {
      shapes: [[[609.3, 370.2], [632.9, 367.1], [912.3, 367.1], [912.3, 568.9], [896.8, 577.9], [609.3, 577.9]]],
      anchor: [760, 440], label: [790, 230],
    },
    house: {
      shapes: [[[927.3, 411.2], [940.7, 407.3], [1288.0, 407.3], [1288.0, 568.6], [1283.9, 576.9], [927.3, 576.9]], [[991.7, 545.2], [1000.4, 539.7], [1150.7, 539.7], [1150.7, 578.1], [1144.9, 584.4], [991.7, 584.4]]],
      anchor: [1108, 470], label: [1108, 318],
    },
    social: {
      shapes: [[[1344.2, 382.1], [1347.7, 377.7], [1655.4, 377.7], [1663.5, 382.1], [1663.5, 577.7], [1344.2, 577.7]]],
      anchor: [1504, 440], label: [1504, 280],
    },
    apartments: {
      shapes: [[[1689.4, 246.0], [1696.2, 245.6], [2016.4, 245.6], [2016.4, 578.6], [1696.2, 578.6], [1689.4, 570.2]]],
      anchor: [1853, 320], label: [1853, 170],
    },
    worker: {
      shapes: [[[2053.2, 532.1], [2142.8, 532.1], [2156.0, 537.2], [2156.0, 584.5], [2064.7, 584.5], [2053.2, 578.6]]],
      anchor: [2104, 558], label: [2040, 260],
    },
    construction: {
      shapes: [[[2084.7, 324.5], [2339.6, 324.5], [2398.0, 328.6], [2398.0, 577.7], [2126.6, 577.7], [2084.7, 558.4]], [[2033.2, 145.0], [2043.5, 142.9], [2095.2, 142.9], [2095.2, 562.5], [2043.5, 562.5], [2033.2, 557.3]], [[2043.8, 534.9], [2393.4, 534.9], [2398.5, 536.3], [2398.5, 577.9], [2047.1, 577.9], [2043.8, 576.2]]],
      anchor: [2241, 380], label: [2262, 88],
    },
    truck: {
      shapes: [[[2249.8, 522.5], [2406.9, 522.5], [2422.1, 526.7], [2422.1, 593.1], [2262.6, 593.1], [2249.8, 588.0]]],
      anchor: [2336, 558], label: [2440, 330],
    },
    land: {
      shapes: [[[2436.1, 468.3], [2561.4, 468.3], [2573.4, 470.5], [2573.4, 575.0], [2446.8, 575.0], [2436.1, 571.7]], [[2620.1, 478.2], [2753.6, 478.2], [2815.9, 488.5], [2815.9, 569.4], [2676.0, 569.4], [2620.1, 555.4]], [[2381.6, 537.9], [2776.4, 537.9], [2841.3, 551.4], [2841.3, 576.9], [2427.3, 576.9], [2381.6, 562.2]]],
      anchor: [2505, 505], label: [2660, 400],
    },
  },
}
