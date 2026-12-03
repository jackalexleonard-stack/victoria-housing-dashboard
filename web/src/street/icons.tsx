// The street's few icons, drawn here rather than taken from the icon font:
// they show at once, and an icon-only button never spells out a ligature
// ("chevron_right") while that font is still on its way.
const base = {
  width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
  'aria-hidden': true, focusable: false,
} as const

export const ChevronLeft = () => <svg {...base}><path d="M15 5l-7 7 7 7" /></svg>
export const ChevronRight = () => <svg {...base}><path d="M9 5l7 7-7 7" /></svg>
export const CloseIcon = () => <svg {...base}><path d="M6 6l12 12M18 6L6 18" /></svg>
export const PauseIcon = () => <svg {...base}><path d="M9 6v12M15 6v12" /></svg>
export const PlayIcon = () => (
  <svg {...base} fill="currentColor" stroke="none"><path d="M8 5.5v13l11-6.5z" /></svg>
)
