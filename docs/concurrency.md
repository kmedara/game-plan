# Concurrency

Two people can change the same thing at once. GamePlan does not lock rows. A write succeeds only when the row is still the one the caller read. The loser gets a conflict and tries again, or is told the data moved.

The helper is `fieldUpdate` in `functions/lib/dynamo/field-update.ts`. It changes only the named fields, so a write does not wipe attributes another request just set.

## Version check

Most shared rows carry a `version` number, bumped on every write.

| Mode | What it does | When |
| --- | --- | --- |
| Check (`{ read }`) | Fails unless the stored version is still the one just read, then stores the next number | The new values were worked out from that read |
| Bump (`'bump'`) | Adds one with no check | The change is safe on top of any other write, and should make a stale checked write fail |

A missing `version` (rows written before versions existed) matches "no version yet." A failed check is `ConditionalCheckFailedException`. Areas turn that into HTTP 409 `condition_failed`, or a more specific code such as `event_changed`.

## What shares a row

| Data | How a clash is handled |
| --- | --- |
| Event edit | Version check. Loser gets `event_changed`. Other fields, such as cancelled dates, stay as stored. |
| Cancel one date of a series | Appends that instant only if the list does not already hold it, and bumps `version`. Two cancels at once both stick. An edit that read the series earlier fails instead of writing the old list back. |
| Unlink a fixture | Removes `fixtureId` only and bumps `version`. A simultaneous edit of the start or venue is kept. An edit that read the game while it was still linked fails. |
| Lineup | One row per occurrence. The first save wins with `attribute_not_exists`. Later saves check `version`. The app shows `lineup_changed`. |
| Carpool | One row per date. Read, apply the change (including "is there a seat?"), write if `version` matches. On a loss, read again and reapply, up to five times. Chats update only after the row is stored. If every try loses, the API returns `carpool_busy`. |
| Volunteer sign-ups | Same shared row and version check, with no server retry. The loser gets `condition_failed` and retries from the app. Two edits of different slots on the same occurrence also collide. |
| Poll vote | One row per person (`VOTE#…#<userId>`). Voters never rewrite the message. Counts are computed when the poll is read. |
| Team due | Status changes check `version`, so a webhook retry and a staff "mark paid" cannot overwrite each other. An open Checkout session is reused. |
| Plan (Stripe) | Skips an event older than the one already stored (`stripeEventCreated`). A lost version check is left for Stripe to retry. A plan copied from an organization ignores the team's own subscription events. |

## One-time use and several rows

Socket tickets and the native sign-in handoff code are deleted with a condition that the row exists. The second caller finds nothing.

Creating a team, writing chat membership, and storing a Stripe customer plus its lookup use `TransactWriteItems`: those rows commit together or not at all.

## After the write

The HTTP handler stores the row, enqueues a fan-out job, and returns. Sockets and push run from the queue, which retries. Clients should tolerate the same event twice. See [realtime.md](realtime.md).

On the device, refresh calls in flight collapse to one. RSVP, carpool, and lineup wait while offline and resume later. Sign-ups do not: a claim replayed hours later could take a place that is gone. Most other writes fail immediately offline. Chat sends are not queued.
