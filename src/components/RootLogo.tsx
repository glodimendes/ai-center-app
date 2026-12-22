import mark from '../../docs/design/ui-rework/logo/logo-c.svg?raw'

// The checked-in mark supplies the paths. Use the interface accent in both themes.
const svg = mark.replace(/(stroke|fill)="(?:#[\da-f]+)"/gi, '$1="currentColor"')

export function RootLogo() {
  return <span aria-hidden="true" className="block size-[18px] shrink-0 text-accent [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />
}
