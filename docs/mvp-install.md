# MVP upgrade and rollback

## Compatibility review

The installed lineage runs from `7aa30a8` through the MCP launch fix `a865130` to cleanup at `afe091a`. The comparison also covers `e875b54`, the first in-app agent build, and the MVP on `mvp`.

| Existing data | Upgrade behavior |
| --- | --- |
| Settings | Existing keys overlay defaults and are preserved on read. Missing notification rules leave notifications off. Missing schedule settings use the three default slots, and startup prerequisites still gate runs. Gmail has separate credentials and storage. |
| Plan cache, sync state, seen tasks, timer | Same filenames, vault identity checks where applicable, and readers. Previously saved clock metadata still follows the existing clock conversion. |
| Usage metrics | Same daily JSONL files and append behavior. Existing startup expiry still removes files whose modification time exceeds 90 days. |
| Proposals, deduplication refs, results and briefs | Same proposal and ref files and vault paths. The normal startup import still applies pending MCP inbox entries and consumes the queue. |
| Google Calendar credentials | Same token file and Keychain decryption path. The Gmail connection uses a separate file. |
| MCP | The installed binary, script, data directory and socket remain at the same paths. The token is optional for existing external clients. The installed launch command still supplies `ELECTRON_RUN_AS_NODE=1` and `AI_CENTER_DATA`. |

The synthetic fixture test checks that the legacy readers load the records without changing the fixture bytes. The existing suites cover planning and time ranges, calendar recurrence and sync diff, recorded time, Update context and undo, MCP socket and queue handling, weekly vault data and cleanup. They do not exercise the packaged renderer, the live Keychain or provider, or sessions from each external client.

## Install after approval

1. Note the running version, the active vault path and vault revision, the current timer and the pending feed items. Briefly pause scheduled runs in outside clients so they cannot write to the MCP inbox during backup or restore.
2. Quit AI Center. Copy the current app bundle and persistent contents of the app data folder into `backups/pre-install-<date>/` within that folder. Exclude the backups directory itself and the live MCP socket. Check that the backup includes settings, planner state, timer, feed queues, metrics and token files. Keep a separate backup or recoverable snapshot of the vault, including uncommitted work.
3. From the approved commit on `mvp`, run `npm run install-app` and reopen AI Center. Verify that it opens the same vault, shows the same tasks and settings, and resumes the timer if one was running.
4. Compare the planner and all Calendar views against the previous app. Confirm the same calendar account and visible calendars, planner blocks with matching events, and no duplicates in the sync preview. Use a disposable event for any approved live calendar write. Check recorded time and timer controls, weekly review and cleanup preview. Open Update context and verify its diff and Undo on an agreed test edit.
5. Use each existing Claude Code, Codex and AionUI MCP setup to call `get_today`. Check the existing brief, feed results and pending proposals. Resume the outside schedules after the checks. Verify MVP-specific flows separately before relying on them with live data.

## Rollback

Quit AI Center and pause external writers. Save a copy of the failed build's data and any vault changes or queued MCP entries made since the backup. Restore the previous app bundle and the backed-up app data to their original locations, keeping the backup itself. Reconcile post-install vault edits from the saved copy before reverting any vault changes. Calendar and mail actions already applied remotely require separate review. Reopen the previous app and verify vault selection, timer, calendar connection and MCP, then resume outside schedules.
