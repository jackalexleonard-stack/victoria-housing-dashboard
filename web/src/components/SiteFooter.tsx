export const DATA_URL =
  'https://github.com/jackalexleonard-stack/victoria-housing-dashboard/tree/main/data'

export function SiteFooter() {
  return (
    <footer className="text-xs text-faint border-t border-line mt-12 pt-4">
      Free public sources, updated daily by GitHub Actions ·{' '}
      <a className="underline" href={DATA_URL}>data & methodology</a>
    </footer>
  )
}
