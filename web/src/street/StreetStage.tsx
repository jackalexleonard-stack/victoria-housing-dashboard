// The picture, and everything that happens on it: it pans (a swipe, the
// arrows, or by following the mouse), far things slide more slowly than near
// ones, trams and cars run along the road, and each clickable thing carries a
// label and lights up. What a click opens is the caller's business.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, PauseIcon, PlayIcon } from './icons'
import { HOTSPOT_IDS, type HotspotId } from './ids'
import { clamp, fitStage, followTarget } from './pan'
import type { Loop, Mover, StreetScene, Sway } from './scene'
import './street.css'

export interface SpotText {
  name: string             // "Bank"
  value: string | null     // "4.83%"
  brief: string | null     // "cash rate"
  // The label's whole name, as read out. It starts with the visible words
  // and goes on to say where and when the figure is for, and what it answers.
  spoken: string
}

const path = (shapes: readonly (readonly (readonly [number, number])[])[]) =>
  shapes.map(s => `M${s.map(p => `${p[0]} ${p[1]}`).join('L')}Z`).join('')

// Largest outline last, so a small thing standing in front of a big one (the
// builder before the building site) still takes the click.
function byArea(scene: StreetScene): HotspotId[] {
  const area = (id: HotspotId) => Math.max(...scene.spots[id].shapes.map(s => {
    const xs = s.map(p => p[0]), ys = s.map(p => p[1])
    return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys))
  }))
  return [...HOTSPOT_IDS].sort((a, b) => area(b) - area(a))
}

const EASE = { in: 'cubic-bezier(0.33, 0, 0.67, 0.33)', out: 'cubic-bezier(0.33, 0.67, 0.67, 1)' } as const

function runMover(el: HTMLElement, m: Mover): Animation | null {
  if (typeof el.animate !== 'function') return null
  const at = (x: number) => `translate3d(${x}px, 0, 0)`
  const frames: Keyframe[] = m.legs.map(l => ({
    transform: at(l.x), offset: clamp(l.t / m.period, 0, 1), easing: l.ease ? EASE[l.ease] : 'linear',
  }))
  const last = m.legs[m.legs.length - 1]
  // Between trips it waits out of sight where the last leg left it.
  if (last.t < m.period) frames.push({ transform: at(last.x), offset: 1 })
  return el.animate(frames, { duration: m.period * 1000, iterations: Infinity, delay: -m.delay * 1000 })
}

function runSway(el: HTMLElement, s: Sway): Animation | null {
  if (typeof el.animate !== 'function') return null
  // A gust: over, back past upright, and settle. Never quite the same twice
  // across the street, because every tree has its own length of gust.
  const lean = [0, 1, -0.5, 0.65, -0.2, 0].map(k => ({ transform: `skewX(${(k * s.lean).toFixed(3)}deg)` }))
  return el.animate(lean, { duration: s.period * 1000, iterations: Infinity, delay: -s.delay * 1000,
                            easing: 'ease-in-out' })
}

// The pieces of the picture that move by themselves. Pausing holds everything
// where it is; if the motion has never run (a reader who asked for less of
// it), the trees stand still and the traffic waits out of sight.
function Motion({ scene, running }: { scene: StreetScene; running: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  const anims = useRef<Animation[] | null>(null)
  useEffect(() => () => {
    for (const a of anims.current ?? []) a.cancel()
    anims.current = null
  }, [scene])
  useEffect(() => {
    const el = root.current
    if (!el) return
    const films = [...el.querySelectorAll<HTMLVideoElement>('video')]
    if (!running) {
      for (const a of anims.current ?? []) a.pause()
      for (const v of films) v.pause?.()
      return
    }
    if (anims.current) {
      for (const a of anims.current) a.play()
    } else {
      const made: Animation[] = []
      el.querySelectorAll<HTMLElement>('[data-sway]').forEach(n => {
        const a = runSway(n, scene.sways![Number(n.dataset.sway)]); if (a) made.push(a)
      })
      el.querySelectorAll<HTMLElement>('[data-mover]').forEach(n => {
        const a = runMover(n, scene.movers![Number(n.dataset.mover)]); if (a) made.push(a)
      })
      anims.current = made
    }
    for (const v of films) v.play?.()?.catch(() => { /* autoplay refused: the still stands in */ })
  }, [scene, running])

  const mover = (m: Mover, i: number) => (
    <div key={`m${i}`} className="street-mover" data-mover={i} data-flip={m.flip}
         style={{ top: m.y, width: m.width, height: m.height, transform: `translate3d(${m.legs[0].x}px, 0, 0)` }}>
      <img src={m.src} alt="" draggable={false} />
    </div>
  )
  // A clip sits exactly over the part of the still it was made from, so
  // until it plays (or if it never does) the still shows through.
  const film = (l: Loop, i: number) => (
    <video key={`l${i}`} src={l.src} poster={l.poster} muted loop playsInline
           preload={running ? 'auto' : 'none'} aria-hidden="true" tabIndex={-1}
           style={{ left: l.x, top: l.y, width: l.width, height: l.height,
                    ...(l.mask ? { maskImage: `url(${l.mask})`, WebkitMaskImage: `url(${l.mask})`,
                                   maskSize: '100% 100%', WebkitMaskSize: '100% 100%' } : {}) }} />
  )
  const movers = scene.movers ?? []
  return (
    <div ref={root} aria-hidden="true">
      {(scene.loops ?? []).map(film)}
      {(scene.sways ?? []).map((s, i) => (
        <img key={`s${i}`} className="street-sway" data-sway={i} src={s.src} alt="" draggable={false}
             style={{ left: s.x, top: s.y, width: s.width, height: s.height,
                      transformOrigin: `${s.foot[0] - s.x}px ${s.foot[1] - s.y}px` }} />
      ))}
      {movers.map((m, i) => m.lane === 'far' ? mover(m, i) : null)}
      {(scene.fronts ?? []).map((f, i) => (
        <img key={`f${i}`} src={f.src} alt="" draggable={false}
             style={{ left: f.x, top: f.y, width: f.width, height: f.height }} />
      ))}
      {movers.map((m, i) => m.lane === 'near' ? mover(m, i) : null)}
    </div>
  )
}

export function StreetStage({ scene, text, active, onOpen, onClose, inset, panelId, labelledBy,
                              motion, onMotion, follow, still, children }: {
  scene: StreetScene
  text: Record<HotspotId, SpotText>
  active: HotspotId | null
  onOpen: (id: HotspotId) => void
  onClose: () => void
  inset: number            // how much of the right of the stage the panel covers
  panelId: string
  labelledBy: string
  motion: boolean          // the tram, the cars and the wind are running
  onMotion: (on: boolean) => void
  // The picture follows the mouse while nothing is open. Without it (a touch
  // screen, or a reader who asked for less motion) it is swiped, dragged or
  // moved with the arrows.
  follow: boolean
  // The reader asked for less motion: the picture jumps instead of gliding,
  // and far things do not slide behind near ones.
  still: boolean
  children?: React.ReactNode
}) {
  const { width: W, height: H } = scene
  const stage = useRef<HTMLElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const backs = useRef<(HTMLImageElement | null)[]>([])
  const maskId = useId()
  const [hover, setHover] = useState<HotspotId | null>(null)
  const [edges, setEdges] = useState({ left: false, right: false })
  const [size, setSize] = useState(() => {
    const vw = typeof window === 'undefined' ? 1280 : window.innerWidth || 1280
    const vh = typeof window === 'undefined' ? 800 : window.innerHeight || 800
    return { vw, vh, ...fitStage(vw, vh, W, H) }
  })
  const { vw, scale, height } = size
  const drawn = W * scale                           // the picture's width on screen
  const offset = Math.max(0, (vw - drawn) / 2)      // centred when it is narrower than the window
  const trackWidth = Math.max(vw, drawn + (drawn > vw ? inset : 0))

  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return
    const touch = matchMedia('(pointer: coarse)').matches
    const measure = () => {
      const w = el.clientWidth || window.innerWidth || 1280
      const h = window.innerHeight || 800
      setSize(prev => {
        // A phone's address bar sliding away changes the window's height a
        // little, over and over, in the middle of a scroll: the picture must
        // not change size under the reader's thumb for that.
        const vh = touch && prev.vw === w && Math.abs(h - prev.vh) < 0.2 * prev.vh ? prev.vh : h
        const next = { vw: w, vh, ...fitStage(w, vh, W, H) }
        return prev.vw === next.vw && prev.vh === next.vh && prev.scale === next.scale &&
          prev.height === next.height ? prev : next
      })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('resize', measure)
    // A phone can change the size of what it shows without a resize event.
    window.visualViewport?.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
      window.visualViewport?.removeEventListener('resize', measure)
    }
  }, [W, H])

  // ---- panning ------------------------------------------------------------

  // The mouse drives the picture only while nothing is open: once a stop is
  // open the picture rests on it, and is dragged or stepped with the arrows.
  const following = follow && !active

  const glide = useRef({ target: 0, pos: 0, raf: 0, last: 0 })
  const pointer = useRef<{ x: number; y: number } | null>(null)
  // After a stop is opened or closed the picture stays where it settled; the
  // mouse only takes it back once it has moved clear of where it was.
  const hold = useRef<{ x: number; y: number } | null>(null)

  const sync = useCallback(() => {
    const sc = scroller.current
    if (!sc) return
    const cam = sc.scrollLeft
    const max = sc.scrollWidth - sc.clientWidth
    scene.back?.forEach((b, i) => {
      const el = backs.current[i]
      if (el) el.style.transform = still ? '' : `translate3d(${(cam * (1 - b.depth)) / scale}px, 0, 0)`
    })
    setEdges(prev => {
      const next = { left: cam > 2, right: cam < max - 2 }
      return prev.left === next.left && prev.right === next.right ? prev : next
    })
  }, [scene, scale, still])

  useLayoutEffect(sync, [sync, trackWidth, vw])

  const stopGlide = () => {
    if (glide.current.raf) cancelAnimationFrame(glide.current.raf)
    glide.current.raf = 0
  }

  const glideTo = useCallback((x: number, instant = false) => {
    const sc = scroller.current
    if (!sc) return
    const g = glide.current
    const max = sc.scrollWidth - sc.clientWidth
    g.target = clamp(x, 0, Math.max(0, max))
    if (instant || still) {
      if (g.raf) cancelAnimationFrame(g.raf)
      g.raf = 0
      sc.scrollLeft = g.target
      sync()
      return
    }
    if (g.raf) return
    g.pos = sc.scrollLeft
    g.last = 0
    const tick = (now: number) => {
      const dt = g.last ? Math.min(0.05, (now - g.last) / 1000) : 1 / 60
      g.last = now
      const gap = g.target - g.pos
      const done = Math.abs(gap) < 0.5
      const reach = 2400 * dt
      g.pos = done ? g.target : g.pos + clamp(gap * (1 - Math.exp(-dt / 0.3)), -reach, reach)
      sc.scrollLeft = g.pos
      // Far layers are placed in the same frame, not a frame late on the
      // scroll event, so they never shimmer against the street.
      sync()
      g.raf = done ? 0 : requestAnimationFrame(tick)
    }
    g.raf = requestAnimationFrame(tick)
  }, [still, sync])

  useEffect(() => () => { if (glide.current.raf) cancelAnimationFrame(glide.current.raf) }, [])

  const drag = useRef<{ x: number; left: number; moved: boolean; id: number } | null>(null)
  const swallowClick = useRef(false)

  const onPointerMove = (e: React.PointerEvent) => {
    const sc = scroller.current
    if (!sc || e.pointerType !== 'mouse') return
    pointer.current = { x: e.clientX, y: e.clientY }
    const d = drag.current
    if (d) {
      const dx = e.clientX - d.x
      if (!d.moved && Math.abs(dx) > 5) {
        d.moved = true
        sc.dataset.drag = 'true'
        // From here the pointer belongs to the drag, even off the picture.
        try { sc.setPointerCapture(d.id) } catch { /* the pointer is already gone */ }
      }
      if (d.moved) sc.scrollLeft = d.left - dx
      return
    }
    if (!following) return
    if (hold.current) {
      if (Math.hypot(e.clientX - hold.current.x, e.clientY - hold.current.y) < 24) return
      hold.current = null
    }
    const r = sc.getBoundingClientRect()
    glideTo(followTarget(e.clientX - r.left, r.width - inset, sc.scrollWidth - sc.clientWidth))
  }
  // Without the mouse-follow the picture is dragged instead.
  const onPointerDown = (e: React.PointerEvent) => {
    if (following || e.pointerType !== 'mouse' || e.button !== 0 || !scroller.current) return
    stopGlide()
    drag.current = { x: e.clientX, left: scroller.current.scrollLeft, moved: false, id: e.pointerId }
  }
  const endDrag = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    // Leaving the picture only ends a press that never became a drag.
    if (e.type === 'pointerleave' && d.moved) return
    // The click that ends a drag is not a click on whatever is under it.
    if (d.moved) swallowClick.current = true
    drag.current = null
    if (scroller.current) delete scroller.current.dataset.drag
  }

  // Bring the open stop into the part of the picture the panel leaves clear.
  const first = useRef(true)
  useEffect(() => {
    const sc = scroller.current
    if (!sc) return
    const instant = first.current
    first.current = false
    hold.current = pointer.current
    if (!active) return
    const free = sc.clientWidth - inset
    const at = scene.spots[active].anchor[0] * scale + offset - sc.scrollLeft
    const margin = Math.min(180, free * 0.28)
    if (at >= margin && at <= free - margin) return
    glideTo(scene.spots[active].anchor[0] * scale + offset - free / 2, instant)
  }, [active, inset, scale, offset, scene, glideTo])

  const step = (dir: -1 | 1) => {
    const sc = scroller.current
    if (!sc) return
    hold.current = pointer.current
    glideTo(sc.scrollLeft + dir * (sc.clientWidth - inset) * 0.6)
  }

  // ---- the labels ---------------------------------------------------------

  const onLabelKey = (e: React.KeyboardEvent, id: HotspotId) => {
    const i = HOTSPOT_IDS.indexOf(id)
    const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1
      : e.key === 'Home' ? 0 : e.key === 'End' ? HOTSPOT_IDS.length - 1 : -1
    if (to < 0 || to >= HOTSPOT_IDS.length || to === i) return
    e.preventDefault()
    document.getElementById(`street-label-${HOTSPOT_IDS[to]}`)?.focus()
  }

  // A label reached with the keyboard lights its stop and comes to the middle
  // of the clear part of the picture. (Focus that a click or a script put
  // there does neither.)
  const onLabelFocus = (e: React.FocusEvent<HTMLElement>, id: HotspotId) => {
    let keyboard = false
    try { keyboard = e.currentTarget.matches(':focus-visible') } catch { /* an older engine */ }
    if (!keyboard) return
    setHover(id)
    const sc = scroller.current
    if (!sc || active) return
    hold.current = pointer.current
    glideTo(scene.spots[id].anchor[0] * scale + offset - (sc.clientWidth - inset) / 2)
  }

  const lit = [...new Set([hover, active].filter((x): x is HotspotId => x != null))]
  const compact = scale < 0.72 || vw < 640

  return (
    <section ref={stage} className="street-stage" aria-labelledby={labelledBy}
             data-compact={compact} data-testid="street-stage">
      {/* The controls sit on the picture, wherever the panel goes. */}
      <div className="street-picture">
      <div ref={scroller} className="street-scroller" data-testid="street-scroller"
           data-pan={following ? 'follow' : 'drag'}
           style={{ height, scrollPaddingLeft: 16, scrollPaddingRight: inset + 16 }}
           onScroll={sync} onPointerMove={onPointerMove} onPointerDown={onPointerDown}
           onPointerUp={endDrag} onPointerCancel={endDrag} onPointerLeave={endDrag}
           onClickCapture={e => {
             if (swallowClick.current) { swallowClick.current = false; e.stopPropagation(); e.preventDefault() }
           }}
           onClick={e => {
             // A click on the picture itself, away from anything, closes the open stop.
             const t = e.target as Element
             if (active && !t.closest('.street-label') && !t.closest('.street-hit')) onClose()
           }}>
        <div className="street-track" style={{ width: trackWidth, height }}>
          <div className="street-fit" style={{ left: offset, width: drawn, height }}>
            <div className="street-world" style={{ width: W, height: H, transform: `scale(${scale})` }}>
              {(scene.back ?? []).map((b, i) => (
                <img key={b.src} ref={el => { backs.current[i] = el }} className="street-back" src={b.src}
                     alt="" draggable={false} style={{ left: 0, top: 0, width: W, height: H }} />
              ))}
              <img src={scene.src} alt={scene.alt} draggable={false} fetchPriority="high"
                   style={{ left: 0, top: 0, width: W, height: H }} />
              <Motion scene={scene} running={motion} />
            </div>

            <svg className="street-overlay" viewBox={`0 0 ${W} ${H}`} width={drawn} height={height}
                 aria-hidden="true" focusable="false">
              <defs>
                <mask id={`${maskId}dim`} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
                  <rect width={W} height={H} fill="#fff" />
                  {active && <path d={path(scene.spots[active].shapes)} fill="#000" />}
                </mask>
                {HOTSPOT_IDS.map(id => (
                  <mask key={id} id={`${maskId}${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
                    <rect width={W} height={H} fill="#fff" />
                    <path d={path(scene.spots[id].shapes)} fill="#000" />
                  </mask>
                ))}
              </defs>
              <rect className="street-dim" width={W} height={H} fill="#0e0c16"
                    mask={`url(#${maskId}dim)`} style={{ opacity: active ? 0.5 : 0 }} />
              {HOTSPOT_IDS.map(id => {
                const s = scene.spots[id]
                const on = lit.includes(id)
                return (
                  <g key={id} className="street-spot" data-lit={on}>
                    {/* The ring is a stroke round every outline of the thing with
                        its inside masked away, so overlapping outlines read as
                        one shape. */}
                    <path className="street-ring" d={path(s.shapes)} strokeWidth={5}
                          mask={`url(#${maskId}${id})`} style={{ opacity: on ? 1 : 0 }} />
                    <line className="street-leader-case" x1={s.label[0]} y1={s.label[1]} x2={s.anchor[0]} y2={s.anchor[1]} />
                    <line className="street-leader" x1={s.label[0]} y1={s.label[1]} x2={s.anchor[0]} y2={s.anchor[1]} />
                    <circle className="street-dot" cx={s.anchor[0]} cy={s.anchor[1]} r={4 / scale} />
                  </g>
                )
              })}
              {byArea(scene).map(id => (
                <path key={id} className="street-hit" data-spot={id} d={path(scene.spots[id].shapes)}
                      onPointerEnter={() => setHover(id)}
                      onPointerLeave={() => setHover(h => (h === id ? null : h))}
                      onClick={() => onOpen(id)} />
              ))}
            </svg>

            {HOTSPOT_IDS.map(id => {
              const s = scene.spots[id]
              const t = text[id]
              return (
                <button key={id} type="button" id={`street-label-${id}`} className="street-label"
                        style={{ left: s.label[0] * scale, top: s.label[1] * scale }}
                        data-lit={lit.includes(id)} aria-label={t.spoken}
                        aria-expanded={active === id} aria-controls={active === id ? panelId : undefined}
                        onClick={() => (active === id ? onClose() : onOpen(id))}
                        onPointerEnter={() => setHover(id)}
                        onPointerLeave={() => setHover(h => (h === id ? null : h))}
                        onFocus={e => onLabelFocus(e, id)}
                        onBlur={() => setHover(h => (h === id ? null : h))}
                        onKeyDown={e => onLabelKey(e, id)}>
                  <span className="street-label-name">{t.name}</span>
                  {t.value && (
                    <span className="street-label-fig">
                      <b>{t.value}</b>{t.brief && <>{' '}<span>{t.brief}</span></>}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {!following && edges.left && (
        <button type="button" className="street-arrow" data-side="left" onClick={() => step(-1)}
                aria-label="Move along the street, toward the city">
          <ChevronLeft />
        </button>
      )}
      {!following && edges.right && (
        <button type="button" className="street-arrow" data-side="right" onClick={() => step(1)}
                style={{ right: inset + 12 }}
                aria-label="Move along the street, toward the edge of town">
          <ChevronRight />
        </button>
      )}
      {((scene.movers?.length ?? 0) + (scene.sways?.length ?? 0) + (scene.loops?.length ?? 0)) > 0 && (
        <button type="button" className="street-motion" onClick={() => onMotion(!motion)}>
          {motion ? <PauseIcon /> : <PlayIcon />}
          {motion ? 'Pause motion' : 'Play motion'}
        </button>
      )}
      </div>
      {children}
    </section>
  )
}
