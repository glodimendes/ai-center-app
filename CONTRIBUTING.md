# Contributing

- `npm ci`, then `npm run dev` (uses a scratch vault, `.dev-vault/`, and its own data folder; it never touches your real vault).
- `npm test` and `npm run typecheck` must stay green.
- Style: TypeScript strict, no semicolons, single quotes, two spaces. There is no Prettier config: don't run Prettier with its defaults.
- The model engines under `electron/main/ai/` must not import Electron or UI code.
- Keep it general-purpose: no features for one person's use case. Agents, the app's own assistant included, reach it through its MCP server.
- Safety rules are part of the design: AI only proposes changes to tasks and calendars, the user approves them, and vault edits are line-local. Read `AGENTS.md` ("Hard rules") before changing anything that writes files or calendars.
- Never commit vault content, tokens or personal data.
- By contributing you agree that your contributions are licensed under the MIT license (`LICENSE`).
