# AI Center

A macOS desktop app that organizes your week from a folder of plain Markdown notes and your calendar, with an assistant that briefs you, triages your mail and answers questions, and one place for the AI tools you already use to report to. Nothing leaves your machine except what you connect yourself (Google, the AI tools), and no AI adds a task, completes one, sends a mail or touches your calendar without your click.

- **A planner you can read.** Your tasks are lines in a Markdown file (`- [ ] Read the paper ~2h due:2026-12-01 !high`). You block time for them on a calendar, or ask for a plan around your events, working hours, daily limits and deadlines. The planning is ordinary code, not AI, so it is predictable and explainable.
- **Your calendar stays yours.** It reads Google Calendar directly, or macOS Calendar (which can include your Google calendars). What you make or edit by hand is written at once; anything planned or proposed for you is shown first and written only when you accept it.
- **A daily assistant.** While the app is open it can write a morning brief, triage unread Gmail, draft replies, propose calendar changes and summarize your day in the evening. You review everything.
- **Your AI tools, one inbox.** Claude Code, Codex, AionUI and other MCP clients read your plan and post results, proposed tasks, logged time and a daily brief. You triage them on Home.
- **Local and inspectable.** Your notes are files (an Obsidian vault works as is), every change the app makes is a small git commit you can undo, and AI edits are shown as a diff you keep or undo.

> Status: version 0.1, a personal project that runs daily for its author on macOS; expect rough edges. Open source under the [MIT license](LICENSE).

## What it looks like in use

| | |
|---|---|
| **Home** | What is on now and next with a timer, today's priorities and deadlines, what needs your review (proposed tasks, reply drafts, calendar proposals, the evening wrap-up) and updates from the brief and your tools. A file picks the update rows. Until you are set up, a short checklist of what is left. |
| **Calendar** | Day, 3 days, week, month and agenda. Create events or time blocks, drag tasks onto time, see deadlines, log what you actually did (a timer, a past slot, or the day in your own words), and ask for a plan ("keep Friday afternoon free"). |
| **Tasks / Inbox** | Your task file as a list or a board with statuses; a quick-capture shortcut (⌘⇧Space) for raw thoughts. |
| **Docs / Review** | A Markdown editor for your notes; planned versus actual time and a weekly review. |

The planner is documented screen by screen in [docs/planner.md](docs/planner.md); the assistant, Gmail and outside AI tools in [docs/mcp.md](docs/mcp.md).

## Requirements

- A Mac with Apple Silicon. The install script builds an arm64 app.
- [Node.js](https://nodejs.org) and npm, a recent version (developed on Node 24).
- Xcode Command Line Tools (`xcode-select --install`), used to compile the small Swift helper that talks to macOS Calendar. They include git, which keeps your notes' history; set your name and email once (`git config --global user.name …` and `user.email …`) so the app can commit.
- Optional, for AI features: [Claude Code](https://claude.com/claude-code) (`claude`) or Codex (`codex`). The assistant and the chat need Claude Code. You sign in to each CLI yourself; the app never asks for your password. The planner works without them.
- Optional, for Gmail and Google Calendar: your own Google OAuth client ([below](#connect-google-gmail-and-calendar)).

## Install

There is no prebuilt download yet, so build it from source:

```bash
git clone https://github.com/glodimendes/ai-center-app.git
cd ai-center-app
npm ci
npm run install-app
```

`install-app` compiles the Calendar helper, builds and packages the app, signs it, and copies it to `/Applications/AI Center.app`. Open it from there; quitting it leaves nothing running.

**First launch**

1. macOS may say the app is from an unidentified developer, because it is not notarized. Right-click the app and choose **Open** once.
2. A setup dialog covers three choices:
   - **Your notes folder.** Accept the starter vault the app creates (with example tasks and its own git history), or choose a folder you already have, such as an Obsidian vault. A chosen folder gets the framework files it lacks (see [the vault](#your-notes-folder-the-vault)); nothing you wrote is changed.
   - **AI tools.** Which command-line tools were found, and how to install the missing ones.
   - **Calendar.** macOS Calendar or Google Calendar.
3. Home then shows a **Get set up** checklist with a button for each open step: connect the calendar, set your areas, make a first time block. Choose which calendars the app reads and which one it writes planner blocks to in **Settings → Calendar** (the default is a placeholder calendar called "Planner", so pick yours before the first sync).
4. In **Settings → Connect AI tools**, connect the tools that should read your plan and report back.
5. For the assistant, [connect Google](#connect-google-gmail-and-calendar) and [start the assistant](#the-daily-assistant).

### Connect Google (Gmail and Calendar)

One sign-in covers both. The app ships no Google credentials, so you create your own OAuth client once:

1. Follow [Google's Personal mode quick setup](https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server#quick_setup_for_personal_use): create a Google Cloud project for your account, enable the **Gmail API**, **Gmail MCP** and **Google Calendar API**, and create a **Desktop app** OAuth client with **Use this client for an AI-powered agent**.
2. In **Settings → Mail**, choose **Gmail**, paste the client ID and secret, click **Save**, then **Connect or reconnect Google** and grant all four permissions (read mail, compose, calendar events, calendar list).
3. To use Google Calendar, pick it in **Settings → Calendar** and list the calendars the app must never write to as protected.

The sign-in is stored encrypted with your Keychain and held only by the executor, a separate process. **Disconnect Google** removes it.

### The daily assistant

1. Turn off model training for the Claude account you will use, and tick the confirmation in **Settings → Mail** (mail is not read without it).
2. On Home, open **⋯ → Assistant runs** and choose **Sign in to Claude for agents**. The assistant keeps its own login, separate from yours.
3. Set the times in **Settings → AI in the app** (07:00 brief and triage, 14:00 triage, 19:00 wrap-up and triage by default); switch off any slot or pause them all. It runs only while the app is open; without Gmail the morning and evening runs still work, without mail.
4. Optional: enable notifications in **Settings → Notifications** (off until you do; with quiet hours and a daily limit).

**About signing.** `install-app` signs the app with a local self-signed certificate named "AI Center Dev" if you have one in your login keychain, so that macOS keeps the Calendar permission across rebuilds. Without that certificate it still builds, with a warning, but macOS will ask for Calendar access again after every rebuild. `scripts/sign-app.sh` explains how to create the certificate.

**Updating.** Pull, run `npm ci` if dependencies changed, then `npm run install-app` again and restart the app. Your notes and settings are untouched.

**Just trying it.** `npm run dev` runs a hot-reloading copy against a scratch vault in `.dev-vault/` with its own data folder; on a fresh clone the app creates it as a starter vault. It never opens your real notes, so it is safe to experiment with.

## Your notes folder (the vault)

Everything the app uses is a plain file in one folder. A new vault starts with this layout:

```
AGENTS.md                    entry point for AI tools: what to load for which task (CLAUDE.md points to it)
projects/                    one note per project
workflows/                   the rules every AI follows: assistant-file-update-rules.md, context-maintenance.md
context/                     about-me.md, current-priorities.md ("## Active Priority Areas", shown in Review), other context
tasks/daily-todos.md         your tasks (headings are areas, "- [ ]" lines are tasks)
tasks/braindump-inbox.md     quick captures
tasks/briefs/ weekly/ planner/ agent-output/ archive/
                             written by the app: daily briefs, weekly logs, planner settings, results from AI tools, done tasks
prompts/                     prompts you keep, e.g. daily-brief.md for a scheduled brief
```

`decisions/` and `references/` are optional. AI tools may read the app's folders but never edit them; the rules files say so.

A new vault gets its own git history right away, so every change the app makes can be undone. If you choose a folder you already have, the app adds the files from this list that it lacks and changes nothing you wrote. It checks this at every start, so after every update: Settings → General → Vault setup lists anything missing, which you add with a click. A folder in another layout, such as numbered folders like `05_Tasks/`, isn't mapped yet; nothing is added to it. Until setup is complete, Home shows a short checklist (vault, AI tool, calendar, areas, first time block).

The app edits single lines, found again by task id, so you can keep editing the same files in Obsidian or any editor at the same time. By default each change is committed to the folder's own git history ("auto-commit" can be turned off in Settings).

A task line can carry optional details: `~2h` estimate, `due:2026-12-01` or `by 1/12`, `!urgent` `!high` `!low`, `@spread` or `@asap`, `repeat:weekly`, `postpone:2026-12-05`, `3x/week`. The full syntax and every planning rule are in [docs/planner.md](docs/planner.md).

## AI and safety

- **The planner is not AI.** The app uses models for the scheduled assistant, the chat and features you start: "Suggest estimates", planning in your own words, the end-of-day wrap-up and "Update context" (⌘U). It uses the cheapest models of Claude Code or Codex.
- **The assistant can only read and propose.** It runs with no built-in tools (no shell, no files, no web) and only a fixed list of AI Center tools, checked by the app on every call. Mail text is treated as data from strangers, and links are removed from what it posts.
- **Outward actions need your click.** A separate executor process holds the Google sign-in. It sends a reply, saves a Gmail draft or applies a calendar bundle only after you approve that exact content; an approval works once and expires after ten minutes. A failed action is never retried by itself.
- **Nothing is changed behind your back.** Proposals and estimates are shown before anything is written; "Update context" edits are a diff you keep or undo.
- **Outside tools are limited.** Their results, briefs and logged time appear at once (as files in the vault); a task they propose waits for your click, and no tool of theirs completes a task or writes a calendar.
- **Calendar safety.** Planner sync only changes events the app created (tagged), and your own events change only when you create, edit or delete them by hand. The assistant can propose up to ten Google Calendar changes at once, applied only after you accept all changes or a selected subset. Accepting a subset rejects the remaining changes. Calendars you mark as protected are never written.

## Assistant chat

Open chat from Home or press ⌘J on any screen. Ask about your plan, tasks, vault notes or Gmail; answers cite what they used. Chat loads Gmail only when it needs mail to answer and can still use the other sources if Gmail is unavailable. It can propose tasks, reply drafts and Google Calendar changes. You review each proposal in the app, and it takes effect only when you click the corresponding action. The conversation is kept for the current session only.

## Outside AI tools

Claude Code, Codex, AionUI and other MCP clients can read your plan, search your vault, report finished work, write a brief, log time and propose tasks (added only when you accept them). See [docs/mcp.md](docs/mcp.md).

## Develop

```bash
npm ci
npm run dev          # hot reload against .dev-vault (never your real vault)
npm test             # unit tests
npm run typecheck
npm run build:helper # compile the macOS Calendar helper
npm run install-app  # build, package, sign, copy to /Applications
```

Stack: Electron, electron-vite, React 19, Tailwind 4, zustand, Milkdown, vitest. The app's main process lives in `electron/main/` (the assistant in `electron/main/agents/`, the executor in `electron/main/executor/`, the model engines in `electron/main/ai/` and the MCP server in `electron/main/mcp/`), the interface in `src/`, shared types in `shared/`, the Swift calendar helper in `native/`.

## Contributing

Issues and ideas are welcome. Before changing anything, read [CONTRIBUTING.md](CONTRIBUTING.md) and the hard rules in [AGENTS.md](AGENTS.md); it is also the starting point if you work on the code with an AI assistant. Open decisions and next steps are in [ROADMAP.md](ROADMAP.md).

## License

[MIT](LICENSE). Contributions are accepted under the same license.

`npm run build:icon` packages the light Root tile. The current single-ICNS build has no automatic dark icon variant.
