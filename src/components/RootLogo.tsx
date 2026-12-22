import fullMark from '../../docs/design/ui-rework/logo/logo-c.svg?raw'
import smallMark from '../../docs/design/ui-rework/logo/logo-c-small.svg?raw'

export function RootLogo({ size = 18 }: { size?: number }) {
  const svg = (size >= 32 ? fullMark : smallMark).replace(/fill="(?:#[\da-f]+)"/gi, 'fill="currentColor"')
  return <span aria-hidden="true" style={{ width: size, height: size }} className="block shrink-0 text-accent [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />
}
