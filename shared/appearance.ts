export const APPEARANCES = ['system', 'light', 'dark'] as const
export type Appearance = typeof APPEARANCES[number]

export function appearanceOf(value: unknown): Appearance {
  return value === 'light' || value === 'dark' ? value : 'system'
}
