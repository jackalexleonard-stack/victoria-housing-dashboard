import { viewHref, type UrlState, type View } from '../lib/urlState'

const VIEWS: readonly { view: View; label: string }[] = [
  { view: 'street', label: 'Street' },
  { view: 'briefing', label: 'Briefing' },
]

// The two faces of the site, as real links: a plain click switches in place,
// anything else (a new tab, copy link) gets the view's own address.
export function ViewSwitch({ state, onView }: {
  state: Pick<UrlState, 'view' | 'range' | 'geo'>
  onView: (view: View) => void }) {
  return (
    <nav aria-label="Views" className="inline-flex rounded-md border border-line overflow-hidden self-center">
      {VIEWS.map(({ view, label }) => (
        <a key={view} href={viewHref(view, state)}
           aria-current={state.view === view ? 'page' : undefined}
           onClick={e => {
             if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
             e.preventDefault()
             if (state.view !== view) onView(view)
           }}
           className={`px-2.5 py-1 text-xs pointer-coarse:px-3 pointer-coarse:py-2.5 pointer-coarse:text-sm
             ${state.view === view ? 'bg-blue/10 text-blue font-medium' : 'text-muted hover:text-ink'}`}>
          {label}
        </a>
      ))}
    </nav>
  )
}
