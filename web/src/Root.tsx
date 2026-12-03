import { useEffect, useRef } from 'react'
import App from './App'
import { useUrlState } from './lib/urlState'
import StreetView from './street/StreetView'

// The site has two faces: the street (the front door) and the briefing. The
// address says which, so either can be linked to, and Back moves between them.
export default function Root({ now }: { now?: Date }) {
  const { state } = useUrlState()
  // Changing view is a change of page: start it from the top.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    window.scrollTo(0, 0)
  }, [state.view])
  return state.view === 'briefing' ? <App now={now} /> : <StreetView now={now} />
}
