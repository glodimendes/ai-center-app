# UI rework: mockups

Mockup first: the user picks a variant (or a mix) before any app code changes.

| File | What |
|---|---|
| `style-spec.md` | tokens for both themes and both variants, mapped onto `src/styles.css`; type, spacing, focus, motion; component rules |
| `variant-a.html` | Variant A: Home and Calendar |
| `variant-b.html` | Variant B: Home and Calendar |

Open a file in a browser. The bar at the top switches Home / Calendar and System / Light / Dark (System follows macOS). URL shortcuts: `#cal`, `#dark`, `#light`, combinable (`variant-a.html#cal-dark`). Self-contained: no network requests, system fonts only, made-up data.

## A vs B

Both share the layout, the area palette, the indigo accent, the calendar slot styles (event, time block, recorded, proposed) and the math styling. They differ in how much colour sits on surfaces.

| | A: calm, neutral, colour as signal | B: tinted, gradients, more colour |
|---|---|---|
| Surfaces | neutral greys, white cards | lavender-tinted background, gradient sidebar, soft colour wash behind the Home header |
| Active nav item | white pill with a hairline, accent icon | gradient pill with white text; every nav icon in its own hue |
| Greeting | plain 20px | 24px gradient text |
| Primary buttons | flat accent | accent gradient with a soft glow |
| Card icons | accent-soft tile | gradient tile |
| AI cards (brief, assistant) | plain | accent tint fading down from the top |
| Feed items | neutral, AI results marked by a thin gradient bar | each item tinted in its area hue with a coloured left border |
| Time blocks | flat area soft fill, 3px bar | gradient fill, 4px bar |
| Today column, shown week | barely tinted | visibly tinted |
| Display math | grey well | soft violet→pink well |
| Radii | 8 / 12 / 14px | 9 / 14 / 18px |

A stays closest to the AI-tool look the user likes; B is the "more colour" reading. Mixing is easy because B is A plus a skin layer (sidebar, nav, feed tint, block gradient): e.g. A's surfaces with B's feed tint and block gradients.

## What the builder needs

- **Tokens**: replace the values in `src/styles.css` `@theme` and its dark block, and add the new names (`raised`, `sidebar`, `hover`, `line-strong`, `grid`, `accent-btn`, `focus`, `gradient-accent`, status softs, `today-col`, `weekend`, `panel-side`, `math-bg`, the 10 area hues × 3). For B, `sidebar` and `accent-btn` are gradients: use them through `background`, not Tailwind `bg-<color>` classes (e.g. `bg-[image:var(--color-accent-btn)]` or a small `.btn-primary` rule).
- **Area colours**: a hue per area in preferences (Settings → Areas picker), a hue per calendar (default: nearest to its own colour), and an `areaVars(hue)` helper that sets `--a`, `--a-soft`, `--a-ink`. Replace `color + '22'` style alphas in `TimeGrid` and the all-day row with the soft tokens.
- **KaTeX**: add `katex` (npm, MIT) and import `katex/dist/katex.min.css`; its fonts ship with the package and get bundled by Vite (no CDN). Render `$…$` and `$$…$$` in the Markdown renderer used for the feed, brief and results (`src/lib/markdown.tsx` / `mdparse.ts`) and in task titles/notes, with `throwOnError: false` and `trust: false`; never change the vault line. Test: a title with `$` amounts of money (`$5 and $10`) must not turn into math (require no space after the opening `$` and before the closing one, as Pandoc does).
- **Fonts**: none to add; the system font stack stays.
- **Icons**: lucide stays, stroke 1.7 (already in `styles.css`).
- **No component library**: all of this fits the existing `ui.tsx` primitives (Button kinds, Header, Modal, Popover) plus a `Chip` and a `SegmentedControl`.
- **Out of scope here**: math in the Docs editor; other screens (Tasks, Inbox, Alerts, Docs, Review, Settings) follow the same spec once a variant is picked.

## Open questions for the user

1. A, B, or a mix (which parts of B)?
2. Accent: the mockups use indigo/violet in place of today's dark green `#265537`. Keep indigo, or keep the green as the accent and add colour only through the areas?
3. Area hues: pick per area in Settings (default order: blue, violet, pink, coral, orange, amber, green, teal, cyan, slate), or derive them from the calendar colours?
4. Theme: follow macOS only (as now), or also a Light/Dark/System switch in Settings?

Assumptions not yet checked with use: the 10-hue palette is enough; the Now line in accent instead of red is easy enough to find; the gradient text greeting (B) stays readable on all displays.
