# Projects and their dashboards

Provisional (step 3). Projects are a group in the sidebar (at the icon rail's width: one Projects icon that opens the same menu); ⌘K → “Projects” opens the view. It uses no AI and is read-only, apart from the due date below.

Every note directly in `projects/` is a project and gets a default dashboard; files in the folders beside those notes are their parts, not projects. To change a project's default, add `projects/<project>/dashboard.md`, a file of your own. The app only reads it: it never creates, changes or commits it, and no AI writes it for you.

```markdown
---
version: 1
project: Sample
headings:
  - Sample
  - Work › Sample launch
area: work
widgets:
  - next-actions
  - deadlines
---

Free notes. The app ignores everything below the settings.
```

| Setting | Value |
|---|---|
| `version` | `1` (required) |
| `project` | The label shown. One line, at most 80 characters |
| `headings` | 1 to 10 headings of your task list that hold the project's tasks, each a name (`Thesis`) or a full path (`Work › Thesis`). They replace the match by the note's name and title |
| `area` | Only tasks of this area: the key of one of your areas (Settings → Areas; kept in `tasks/planner/preferences.md`) |
| `widgets` | Which parts of the dashboard to show: `next-actions`, `deadlines`, `progress`, `time`, `results`, `proposals`, each at most once |

No other settings are accepted. A file that has no settings between `---` lines, breaks a rule, is not valid YAML or is over 16 KiB is not used: the screen says why and shows the default. A link that leads outside the vault is not read.

## The projects

**Hub lines.** The app reads two optional lines of a project's note (outside its frontmatter and code blocks):

| Line | Effect |
|---|---|
| `Status: active \| paused \| done \| archived` | `paused` stays in the sidebar, muted; `done` and `archived` go to **Archived**. No line, or another word, is `active`. The app only reads it |
| `Deadline: YYYY-MM-DD` | The project's due date, which the forecast compares with. Without it, the latest due date among the open tasks |

**Set due date**, **Change due date** and **Remove due date** in a project's header write that one `Deadline:` line, and only on your click: it is replaced where it stands, else added after the `Status:` line, else after the `# ` title, else at the top. The note is read again just before, every other byte stays, and the change is committed like your other edits. A note that is a link or isn't UTF-8 is left alone, and so is one where the change would touch a comment (`<!-- -->` or `%% %%`): the app says so and offers to open the note. No AI, MCP tool or Sync writes it.

**Order.** Pinned projects first (right-click a row, or **Pin** in the header; kept in the app's settings, not the vault), then active ones A–Z, then paused ones, then Archived.

**Workspace.** The project's chat isn't connected yet. Its side panel, closed by default, lists the tasks, files and results, read-only. With the Up.computer app installed, **Open in Up.computer** brings it to the front.

## Your own page

A project can also have `projects/<project>/dashboard.html`: a web page of your own, with any layout, charts and scripts. The screen then shows it, with an **Own page / Default** switch. The app only reads it. After editing it, press Refresh.

The app's own line above the view names the file and says that nothing in it can approve, send or change anything.

The default dashboard is shown instead, with the reason, when the file is over 512 KiB, empty, not UTF-8 or leads outside the vault, when its parsed `<body>` has no visible element and no text (usually broken markup). An element with `hidden` or an inline `display:none`, a hidden input, and `script`, `style`, `template`, `noscript`, `meta` and `link` don't count. A page that builds everything by script needs at least an empty visible container. They are also shown, with a line saying why, when the page:

- hasn't loaded within 5 seconds;
- closes itself or crashes;
- leaves for `about:blank` or an earlier entry (`history.back()`); other addresses and reloads are just refused;
- stops answering for 5 seconds;
- makes the app handle more than 200 messages in a second or 2,000 in all (console lines of any level, errors and policy reports included, title or icon changes, refused navigations, and DevTools events such as a frame being added).

Refresh doesn't restart an unchanged page; pick Own page again.

**What it may do.** It runs in a view of its own: it can't reach the app, your files or storage. It may run its own inline scripts and styles and show `data:` images and fonts. It can't connect anywhere (no `fetch`, libraries, remote images, forms, WebRTC or WebTransport), look host names up, open windows or follow links, `#anchors` included (use `scrollIntoView`).

**Known limit.** A page's memory is not limited: one that creates blobs in a loop can take the app's main process past 1 GB (1.9 GB was seen). The app stays responsive, and the memory is freed when the page closes.

**Frames.** A page can't use frames: a child frame is stopped before it parses anything, so no `srcdoc`, sandboxed or addressed frame shows or runs a document. An empty frame the page makes itself has no WebRTC either. A `javascript:` address is the page's own code and still runs there, under the same limits.

**How that is enforced** (`electron/main/dashboard-view.ts`, `shared/dashboard-view.ts`): a session of its own, not saved, whose proxy leads nowhere; every request but `data:` cancelled and every permission denied; a CSP of `default-src 'none'`; every subframe navigation refused; DNS prefetching off app-wide (`<link rel="dns-prefetch">` looks a name up past the proxy, the filter and the CSP), and every document (the page, empty frames and any the page puts in its own place) told `x-dns-prefetch-control: off` before anything of its own (a page's own `on` would make a hovered link look its name up, switch or not); and a script run through the DevTools protocol in every frame before the page's own, which deletes WebRTC (it gets past the first two and even looks host names up) and stops child frames. Refusing navigation alone is not enough: `srcdoc` documents load without that event. The script reaches child frames only while they stay in the page's process, so `IsolateSandboxedIframes` is off app-wide. With it on, a sandboxed `srcdoc` frame runs its script without waiting for the app, which can only end the page afterwards: a race, not a block. The app still ends such a page, as a second line.

**After an Electron upgrade, check again**, in the running app:

- no `srcdoc` frame (plain or sandboxed) runs script, an `about:blank` child has no `RTCPeerConnection`, and a page probing WebRTC reaches no TCP or UDP listener;
- no lookups: start with `--log-net-log=<file> --net-log-capture-mode=Everything` and show a page that uses made-up `.invalid` names in full `https://` addresses (never `//host`, which is no address inside a `data:` page): `<link>` with `dns-prefetch`, `preconnect`, `prefetch`, `preload` and `modulepreload`, both in the HTML and added by script, an `<a>` that is hovered, `<script type="speculationrules">`, and the same from a `javascript:` frame. Also hover links in a page and in empty frames that add `<meta http-equiv="x-dns-prefetch-control" content="on">`. Also let the page replace itself (`location.href = 'javascript:"<new document>"'`) with a document that turns prefetch `on`, and move the mouse over a link that fills the view: no lookup. None of the names may be in the log. Without the DNS switch the `dns-prefetch` names are; without the `off` lines the hovered ones are.
- a page that replaces `window.postMessage` with a function returning millions of objects doesn't slow the app's own buttons (the data is sent with `void window.postMessage(…)`, so nothing comes back);
- a page that logs in an endless loop, and one that adds `<iframe src="https://…">` endlessly (50 at a time), are ended, and the app's own buttons answer within a second; an idle page and the sample page below keep running.

**What it receives.** One message after it loads, and again when the data changes (a `message` event whose `source` is `parent`, which here is the page's own window):

```js
{ type: 'ai-center/dashboard', version: 1, data: {
  asOf: '2026-01-05T09:00:00.000Z',  // when the files were read
  label: 'Sample',
  tasks: [{ id, title, status, due, priority, heading }],  // status: todo, doing, done, canceled; due may be null
  deadlines: [{ id, title, due }],   // open tasks, soonest first
  progress: { done, total },         // archived tasks included
  time: [{ monday, minutes }],       // this week first, then the 4 before
  results: [{ title, created, ref }],
  proposals: { count, titles }
} }
```

It holds this project only, with no file paths and no mail.

**What it may ask.** To take you to one of its tasks or to “Needs your review” on Home. The app asks you first; after Dismiss it ignores that page until it is shown again. Nothing else is accepted: a page can't approve, send, complete or change anything.

```js
parent.postMessage({ type: 'open', target: 'task', id }, '*')
parent.postMessage({ type: 'open', target: 'review' }, '*')
```

### A minimal page

Task text is shown with `textContent`, never `innerHTML`.

```html
<!doctype html>
<html>
<head>
<style>
  :root { color-scheme: light dark }
  body { font: 13px system-ui; margin: 16px }
  progress { width: 100% }
  li button { margin-left: 8px }
</style>
</head>
<body>
  <h1 id="label">Waiting for data…</h1>
  <p id="count"></p>
  <progress id="bar" value="0" max="1"></progress>
  <h2>Deadlines</h2>
  <ul id="deadlines"></ul>
  <script>
    const $ = (id) => document.getElementById(id)
    addEventListener('message', (e) => {
      if (e.source !== parent || e.data?.type !== 'ai-center/dashboard' || e.data.version !== 1) return
      const d = e.data.data
      $('label').textContent = d.label
      $('count').textContent = `${d.progress.done} of ${d.progress.total} tasks checked`
      $('bar').max = d.progress.total || 1
      $('bar').value = d.progress.done
      $('deadlines').replaceChildren(...d.deadlines.map((t) => {
        const li = document.createElement('li')
        li.textContent = `${t.due} · ${t.title}`
        const open = document.createElement('button')
        open.textContent = 'Open'
        open.onclick = () => parent.postMessage({ type: 'open', target: 'task', id: t.id }, '*')
        li.append(open)
        return li
      }))
    })
  </script>
</body>
</html>
```

### A prompt for an AI session

Replace `Sample` with the project note's file name.

```text
Write projects/Sample/dashboard.html in my vault, a dashboard page for this project.
Read projects/Sample.md and, only if needed, its parts, to choose what is worth seeing.
Follow "Your own page" in AI Center's docs/dashboard.md (I can paste it):
- one self-contained file under 512 KiB: inline CSS and JS, no libraries, no network, data: images only
- draw from the 'ai-center/dashboard' version 1 message and redraw on each one; show data.asOf
- accept the message only from parent; put text in with textContent, never innerHTML
- work in light and dark, and in a narrow window
- don't copy private notes or live task data into the file
Change no other file. Tell me what the page shows.
```

## What the screen shows

A project's tasks are those under its headings, at any depth. Without `headings`, these are the headings named like the note's file name or its `# ` title; with `headings`, any headings you name. Case, bold and punctuation are ignored. Without `area`, every area counts; with it, only headings in that area.

Each heading belongs to at most one project:

- Named in one project's `headings`: that project's, also when another note's name or title matches it.
- Named in the `headings` of two or more, or matched by the name or title of two or more: shown on none of them, and each says who else claims it.
- A name in `headings` that is not in your task list gets a line saying so.

A task belongs where its innermost claimed heading does. With one project on `Work` and another on `Work › Launch`, tasks under Launch show only on the second; if two projects claim Launch, they show on neither, not on the `Work` project. A heading with no claim of its own goes with the one above it. A project that loses a heading to another's `headings` gets a line saying so.

| `widgets` | Part of the default dashboard | Content |
|---|---|---|
| `progress` | **Progress and forecast** | Done against total over the last 8 weeks, in estimated hours (or tasks), with a forecast at the pace of the last 4 weeks. It needs 3 weeks of history, from the vault's git commits; weeks they don't reach show only the finished tasks dated by the check-off log or the done archive, and no total. A task with no estimate counts as 0 h; an estimate above estimated subtasks isn't counted again |
| `next-actions` | **Next actions** | Open tasks with no open subtasks and not postponed, by priority, then deadline |
| `results` | **Latest results** | The 5 latest posted results (not dismissed) whose `ref` points to the project (below) |
| `deadlines` | **Deadline runway** | Open tasks with a deadline of their own, soonest first, with the estimated work left; each opens its task |
| `time` | **Planned vs logged** and **Days worked** | Per week for 8 weeks, time blocks and planned lengths against logged time; and the days of the last 16 weeks with logged time or a task checked off |
| `proposals` | The line at the bottom | Proposed tasks still waiting for Accept, suggested for one of the project's headings or sent with the project's name as source; accepting stays on Home |

Without `widgets`, all parts show; their places are fixed, so the order of the list doesn't matter.

Send a result with `ref: <project>:<work-id>`, where `<project>` is the note's file name. It shows on the one project with the longest file name that the `ref` equals, or starts with followed by `:` or `/`; the source doesn't count.

Task text appears as written. The screen says when it read the files, and reads again when the vault changes; after editing only a `dashboard.html`, press Refresh.
