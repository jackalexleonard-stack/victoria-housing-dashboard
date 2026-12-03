import { useEffect, useState } from 'react'

// Whether a media query matches, kept current as the window or the reader's
// settings change.
export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const mq = matchMedia(query)
    const read = () => setOn(mq.matches)
    read()
    mq.addEventListener('change', read)
    return () => mq.removeEventListener('change', read)
  }, [query])
  return on
}
