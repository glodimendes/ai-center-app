# MVP upgrade and rollback

## Compatibility review

The installed lineage runs from `7aa30a8` through the MCP launch fix `a865130` to cleanup at `afe091a`. The comparison also covers `e875b54`, the first in-app agent build, and the MVP on `mvp`.

| Existing data | Upgrade behavior |
| --- | --- |
| Settings | Existing keys overlay defaults and are preserved on read. Missing notification rules leave notifications off. Missing schedule settings use the three default slots, and startup prerequisites still gate runs. An existing macOS provider selection is retained. Missing Gmail credentials and training confirmation leave Gmail triage gated. |
| Plan cache, sync state, seen tasks, timer | Same filenames and vault identity checks where applicable. The flat sync state loads under the existing provider (macOS for this upgrade). Switching to Google saves that state separately, so Google reads cannot dismiss or unpin blocks based on macOS sync records. Previously saved clock metadata still follows the existing clock conversion. |
| Usage metrics | Same daily JSONL files and append behavior. Existing startup expiry still removes files whose modification time exceeds 90 days. |
| Proposals, deduplication refs, results and briefs | Same proposal and ref files and vault paths. The normal startup import still applies pending MCP inbox entries and consumes the queue. |
| Google Calendar credentials | The MVP uses the shared Google connection configured in Mail for both Gmail and Google Calendar. It leaves the old Calendar token file and client fields in place for rollback; they do not configure the shared connection. After step 2, **Settings → Mail** offers to remove them. |
| MCP | The installed binary, script, data directory and socket remain at the same paths. The token is optional for existing external clients. The installed launch command still supplies `ELECTRON_RUN_AS_NODE=1` and `AI_CENTER_DATA`. |

The synthetic fixture test checks that the legacy readers load the records without changing the fixture bytes. The existing suites cover planning and time ranges, calendar recurrence and sync diff, recorded time, Update context and undo, MCP socket and queue handling, weekly vault data and cleanup. They do not exercise the packaged renderer, the live Keychain or provider, or sessions from each external client.

## Install after approval

1. Note the running version, the active vault path and vault revision, the current timer and the pending feed items. Briefly pause scheduled runs in outside clients so they cannot write to the MCP inbox during backup or restore.
2. Quit AI Center. Copy the current app bundle and persistent contents of the app data folder into `backups/pre-install-<date>/` within that folder. Exclude the backups directory itself and the live MCP socket. Check that the backup includes settings, planner state, timer, feed queues, metrics and token files. Keep a separate backup or recoverable snapshot of the vault, including uncommitted work.
3. From the approved commit on `mvp`, run `npm run install-app` and reopen AI Center. Verify that it opens the same vault, shows the same tasks and settings, and resumes the timer if one was running.
4. Compare the planner and all Calendar views against the previous app. Confirm the same calendar account and visible calendars, planner blocks with matching events, and no duplicates in the sync preview. Use a disposable event for any approved live calendar write. Check recorded time and timer controls, weekly review and cleanup preview. Open Update context and verify its diff and Undo on an agreed test edit.
5. Use each existing Claude Code, Codex and AionUI MCP setup to call `get_today`. Check the existing brief, feed results and pending proposals. Resume the outside schedules after the checks. Then complete the setup and MVP checks below.

## Set up the MVP after reopening

1. In **Settings → Mail**, re-enter the Google OAuth desktop client ID and secret if issued, save, then click **Connect or reconnect Google**. Choose the intended account and grant all four scopes in the same consent flow: Gmail read-only, Gmail compose, Calendar events and Calendar List read-only. The packaged app always uses real Gmail.
2. On Home, choose **Sign in to Claude for agents**. The packaged app has its own agent login folder in app data.
3. Confirm model training is off for that account and tick the confirmation in **Settings → Mail**.
4. In the real vault's planner preferences, set or verify `protectedCalendars` for the Google calendars the app must never write to. Check the names against the Google account before switching.
5. In Settings, switch the calendar provider to **Google Calendar**. Check calendar visibility, protected calendars, existing time blocks and the sync preview before approving any writes.

## MVP smoke checks

The December 21 dev-app checks covered Google connect, Gmail triage, morning brief, evening wrap-up, executor send after approval, and approval of a calendar bundle on a test calendar with matching audit entries. Repeat the relevant checks in the packaged app after approval.

- Check the daily assistant schedule and Home results for triage, morning brief and evening wrap-up. If Gmail is unavailable, check for the mail-skipped note and confirm the brief or wrap-up still completes.
- Review the exact text and recipients of a test reply before approving send or save to Gmail drafts. Check the remote result and local audit.
- Check that calendar bundles show times in local time and offer only writable, unprotected targets. Use a test calendar to verify approval, the resulting change and its audit entry. Check that a meeting request can produce a proposal for review.
- Check notification settings and vault retrieval through an existing MCP client.

## Rollback

Quit AI Center and pause external writers. Save a copy of the failed build's data and any vault changes or queued MCP entries made since the backup. Restore the previous app bundle and the backed-up app data to their original locations, keeping the backup itself. Reconcile post-install vault edits from the saved copy before reverting any vault changes. Calendar and mail actions already applied remotely require separate review. Reopen the previous app and verify vault selection, timer, calendar connection and MCP, then resume outside schedules.
