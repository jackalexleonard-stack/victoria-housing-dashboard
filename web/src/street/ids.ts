// The clickable things on the street, in the order you meet them walking from
// the city end to the fringe. Kept in its own tiny module so the data side
// (hotspots.ts), the picture (scene.ts) and the page address (urlState.ts)
// share one list of names.
export const HOTSPOT_IDS = [
  'bank', 'news', 'people', 'rent', 'house', 'social',
  'apartments', 'worker', 'construction', 'truck', 'land',
] as const

export type HotspotId = (typeof HOTSPOT_IDS)[number]

export function isHotspotId(v: string | null | undefined): v is HotspotId {
  return !!v && (HOTSPOT_IDS as readonly string[]).includes(v)
}
