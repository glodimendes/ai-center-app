import type { AppState } from '@shared/api'
import type { CSSProperties } from 'react'
import { NO_AREA } from '@shared/categories'
import type { CategoryPref } from '@shared/types'

import { AREA_HUES, type AreaHue } from '@shared/areaHue'
const automatic = AREA_HUES.slice(0, -1)

export function areaHues(categories: Pick<CategoryPref, 'key' | 'hue'>[]): Map<string, AreaHue> {
  const hues = new Map<string, AreaHue>([[NO_AREA, 'slate']])
  for (const { key, hue } of categories) {
    if (key !== NO_AREA && hue && AREA_HUES.includes(hue)) hues.set(key, hue)
  }
  let next = 0
  for (const { key } of categories) {
    if (hues.has(key)) continue
    const available = automatic.find((hue) => !Array.from(hues.values()).includes(hue))
    hues.set(key, available ?? automatic[next++ % automatic.length])
  }
  return hues
}

type ColorVars = CSSProperties & Record<`--${string}`, string>

export function areaVars(hue: AreaHue = 'slate'): ColorVars {
  return { '--a': `var(--area-${hue})`, '--a-soft': `var(--area-${hue}-soft)`, '--a-ink': `var(--area-${hue}-ink)` }
}

export function calendarVars(color: string): ColorVars {
  return {
    '--cal': color,
    '--a': 'var(--cal)',
    '--a-soft': 'color-mix(in srgb, var(--cal) 14%, var(--color-panel))',
    '--a-ink': 'color-mix(in srgb, var(--cal) 58%, var(--color-ink))'
  }
}

export function areaColor(state: AppState, key: string): string {
  return areaVars(areaHues(state.vault.preferences.categories).get(key))['--a']
}
