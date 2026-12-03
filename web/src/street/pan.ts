// The arithmetic of showing a picture wider than the window: how big it is
// drawn, and where the mouse asks it to be.

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

// How big the picture is drawn. It fills most of the window's height and
// spills out sideways (that is what there is to pan across); on a window so
// wide that it would not even fill the width, it grows until it does.
export function fitStage(vw: number, vh: number, w: number, h: number): { scale: number; height: number } {
  const pref = vw < 640 ? clamp(vh * 0.56, 300, 520) : clamp(vh - 210, 380, 860)
  let scale = Math.max(pref / h, vw / w)
  let height = h * scale
  const cap = Math.max(300, vh * 0.9)
  if (height > cap) { height = cap; scale = height / h }
  return { scale, height: Math.round(height) }
}

// Where the mouse asks the picture to be: a pointer a little in from the
// left edge of the clear area shows the picture's left end, a little in from
// the right edge its right end, and in between in proportion, so the thing
// under the pointer stays under it as the picture settles.
export function followTarget(x: number, free: number, max: number): number {
  const margin = Math.min(free * 0.14, 140)
  return clamp((x - margin) / Math.max(1, free - 2 * margin), 0, 1) * max
}
