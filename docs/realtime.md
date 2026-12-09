# Realtime and push

How live updates reach clients after an HTTP write. The system overview diagram is in [`ARCHITECTURE.md`](ARCHITECTURE.md#system-overview); the **Realtime and push** page in [Lucidchart](https://lucid.app/lucidchart/5dd975a6-4a54-4ddd-893c-fae6ea78e583/edit) walks through registration and delivery.

| | Choice | Main cost |
| --- | --- | --- |
| Writes | HTTP areas validate, persist, then publish | Others see changes slightly later than a direct broadcast |
| Delivery | SNS topic → socket and push SQS queues → fan-out Lambda | At-least-once; clients must ignore duplicates |
| Online | API Gateway WebSocket, delivery only | No replay while the socket is down |
| Offline | Expo (native) + Web Push (browser) | Token lifecycle in DynamoDB; no SNS mobile push |

## End-to-end flow

Clients change data over HTTP (`POST` messages, RSVPs, sign-ups, and so on). The area Lambda stores the row, then publishes one **fan-out job** to the `gameplan-fanout` SNS topic. Each job carries a `pushMode` attribute (`never`, `fallback`, or `always`, from `fanoutPushMode`). The topic copies the job to two queues:

- **Socket queue** (`gameplan-fanout-socket`) gets every job. The socket stage posts a JSON frame to every open **WebSocket** connection for each recipient. For `fallback` jobs (`chat_message`, `event_moved`), recipients no socket reached are handed to the push queue.
- **Push queue** (`gameplan-fanout-push`) gets `always` jobs straight from the topic (subscription filter `pushMode = always`), plus the socket stage's handoffs. The push stage sends to registered devices.

One fanout Lambda consumes both queues and picks the stage from the record's source queue. The queues have separate concurrency caps (socket 20, push 10), so a slow push provider cannot hold up live delivery. A job over 100 recipients is split into slices of 100 on its stage's queue, and each slice delivers 10 recipients at a time.

The write response does not wait on delivery. Each queue retries; after five failed attempts the message lands on that queue's dead-letter queue.

```mermaid
sequenceDiagram
  participant Client
  participant Area as Area Lambda
  participant Ddb as DynamoDB
  participant SNS as SNS topic
  participant SQ as Socket queue
  participant PQ as Push queue
  participant Fanout as fanout Lambda
  participant WS as API Gateway WebSocket
  participant Push as Expo / Web Push

  Client->>Area: HTTP write
  Area->>Ddb: persist
  Area->>SNS: FanoutJob + pushMode
  Area-->>Client: 2xx
  SNS->>SQ: every job
  SNS->>PQ: pushMode = always
  SQ->>Fanout: socket stage
  loop each recipient (10 at a time)
    Fanout->>WS: PostToConnection
  end
  WS-->>Client: JSON event
  opt fallback job, recipients not reached
    Fanout->>PQ: handoff (userIds)
  end
  PQ->>Fanout: push stage
  Fanout->>Push: device tokens
```

Areas never call each other for side effects; they share the table and use `enqueueFanout` (`functions/lib/fanout-enqueue.ts`).

## WebSocket connect

HTTP uses CloudFront → Lambda function URLs. **WebSockets still use API Gateway**, because function URLs cannot hold long-lived connections.

- **URL:** `wss://<site-host>/api/socket?ticket=…` (same host as the website and `/api`).
- **CloudFront** forwards the upgrade so connects hit the same **WAF** as HTTP (`SocketConnectIp` rate limit on `/api/socket`). WAF cannot attach to a WebSocket API directly.
- **Origin verify:** CloudFront adds `x-origin-verify` (value from Parameter Store `<prefix>/socket-origin-verify`). The `$connect` authorizer rejects connects that skip CloudFront (for example old native builds still dialing `execute-api`).
- **Ticket:** Browsers cannot set `Authorization` on a WebSocket, and putting the access token in the query string would leak into logs. The client calls `POST /identity/socket-ticket`, gets a one-time ticket (60 seconds), and passes it as `ticket`. `$connect` redeems it with a conditional delete (`functions/socket/src/authorize.ts`, `functions/lib/socket-ticket.ts`).

Open connections are stored at `USER#<userId>` / `CONN#<connectionId>`. The socket Lambda has no product logic; it only authorizes connect and handles keepalive on `$default`.

### Keepalive and reconnect

API Gateway closes idle WebSockets after **10 minutes**. The client sends a keepalive frame every **4 minutes** (`client/expo/src/live-socket.ts`), which also surfaces a socket the OS killed without a proper `close`.

**Events are not replayed** while the socket is down. Phones drop the socket when the app backgrounds, so every reconnect after the first runs `resyncAfterReconnect` (`client/expo/src/queries/live.ts`): invalidate chats, messages, schedule, sign-ups, join requests, and dues so mounted screens refetch.

On the website, reconnect also runs on `pageshow` (Safari back-forward cache) and `online`. Native uses `AppState` (foreground reconnect, background disconnect).

## Fan-out jobs

Payload shapes live in `lib/schemas/src/fanout.ts` and are shared by the queue, the socket, and push `data`.

| `type` | Typical source | Recipients | Push when no socket | Push even if socket delivered |
| --- | --- | --- | --- | --- |
| `chat_message` | `chat` | Chat members | Yes | No |
| `poll_updated` | `chat` polls | Chat members | No (socket only) | No |
| `schedule_changed` | `schedule` | Team roster (permission-filtered) | No | No |
| `signups_changed` | `schedule` sign-ups | Team roster | No | No |
| `event_moved` | `schedule` | Team roster | Yes | No |
| `event_reminder` | `schedule` reminder sweep | `userIds` on job | Yes | Yes |
| `join_requested` | `teams` | Staff who can manage invites | Yes | Yes |
| `dues_reminder` | `payments` sweep | `userIds` on job | Yes | Yes |
| `waiver_reminder` | `teams` sweep | `userIds` on job | Yes | Yes |
| `payment_received` | `payments` webhook | `userIds` on job | Yes | Yes |

Reminder and payment jobs already list **recipient user ids**, so fan-out skips a roster query.

Queue-only fields `userIds` (retry slice) and `attempt` (throttle retry count) are stripped before anything is sent to clients (`clientPayload` in `functions/fanout/src/deliver.ts`).

### Push rules

Implementation: `deliverSocketJob`, `deliverPushJob`, and `publishPush` in `functions/fanout/src/deliver.ts`; push modes in `fanoutPushMode` (`functions/lib/fanout-enqueue.ts`).

- **Socket first:** If any connection for the user gets a successful `PostToConnection`, that user is considered "online" for push purposes, except for the "push anyway" (`always`) types in the table above. Those reach the push queue from the topic and push regardless of sockets.
- **Handoff only:** The push stage refuses a `fallback` job with no `userIds` (`push_without_handoff`), because only the socket stage knows who it reached.
- **Recipients once:** Every `always` job carries `userIds` when it is published. Join requests resolve their approvers in the teams area (`joinRequestApproverIds`, `functions/lib/join-approvers.ts`), so neither stage reads the roster; fan-out keeps that lookup only for a job sent without them.
- **Device reads:** Each person has a `USER#<id>` / `DEVICES` summary of their push devices, and the push stage reads a whole slice of summaries in one `BatchGetItem` (`functions/lib/device-summary.ts`). The summary is never patched: registering or removing a device, or fan-out deleting a gone one, rebuilds it from the `DEVICE#` rows under a version check. Someone with no summary yet is read from the rows and gets one built, so the first push to each person after the change costs a query, and later pushes do not.
- **No push:** `schedule_changed`, `signups_changed`, and `poll_updated` never send push (live socket or refetch only).
- **Gone connection:** `410 Gone` from the management API deletes the `CONN#` row.
- **Wording:** `pushText` in `functions/fanout/src/push-text.ts` writes every title and body. The title names the team, the chat, or the sender. The body gives what someone needs without opening the app: event times in the team's time zone (`6:30 PM`), places, a moved event's new time and place, amounts, due days (`Sun, Nov 1`), and the children a reminder is about. Fan-out reads the team row (name, time zone) and, for a chat, the chat row (name, kind) once per job; if that read fails, the push still goes with less detail. Dues and waiver sweeps send one job per group of recipients who act for the same children (`functions/lib/reminder-recipients.ts`), so `memberNames` never shows a parent another family's child.
- **Cost:** the wording has limits.
  - **English only.** Push text ignores the app language, because fan-out does not know a recipient's language. Spanish pushes need the device language stored with each push token, and fan-out to pick wording per recipient.
  - **Team time zone, not the reader's.** Times match the team's schedule screen, so a parent travelling, or a team set to the wrong zone, sees times that are not their local clock. A team with no zone, or one `Intl` does not know, falls back to UTC.
  - **More jobs per reminder.** A dues or waiver reminder becomes one job per group of recipients rather than one per charge or waiver, so a large team with many families can enqueue many small jobs.
  - **Names are cut short.** A reminder lists at most 20 children and trims each name to 120 characters. The body then summarizes (`Mo, Ada, and 2 more`) and is cut at 240 characters, and phones show less than that.
  - **One read per push job.** Each job that pushes reads the team row, plus the chat row for a chat message. If the read fails, the push still goes, without the team or chat name and with times in UTC.
- **Throttled post:** API Gateway may throttle `PostToConnection`. Those users are requeued on the socket queue with `userIds` set to them only, exponential backoff (cap 60s), up to five attempts—**no push handoff** on that attempt.

## Offline push (not SNS mobile push)

SNS is only the fan-out topic; device push does **not** use SNS mobile push. The push stage reads `USER#<userId>` / `DEVICE#<deviceId>` rows and sends:

- **iOS / Android:** Expo push HTTP API (`functions/fanout/src/push-send.ts`).
- **Web:** Web Push with VAPID (`web-push`).

Devices register with `PUT /media/devices/:deviceId` (token or JSON subscription). Registration is separate from the socket.

- **Why not SNS:** SNS mobile push expects APNS/FCM platform apps and per-device platform endpoints. Web Push does not fit that model. Expo already fronts APNS/FCM for native builds.
- **Cost:** You maintain tokens in the table (refresh on register, delete on `404`/`410` or Expo `DeviceNotRegistered`).

| Config | Where |
| --- | --- |
| VAPID private key | Parameter Store `<prefix>/vapid-private-key` (fanout reads at runtime) |
| VAPID public key + subject | Lambda environment (not secret) |
| Missing VAPID | Web push skipped; Expo still works |

## Client handling

The signed-in shell wires a single `LiveSocket` (`client/expo/src/live-socket.ts`) and applies events in `applyLiveEvent` (`client/expo/src/queries/live.ts`):

- **`chat_message`:** Prepend into the open thread cache if loaded; invalidate chat list. Duplicates are skipped upstream in the shell.
- **`poll_updated`:** Patch poll tallies in cache (no push).
- **`schedule_changed` / `event_moved` / `event_reminder`:** Invalidate that team's schedule and fixtures queries.
- **`signups_changed`:** Invalidate sign-ups for that occurrence.
- **`join_requested`:** Invalidate join requests for the team.
- **`dues_reminder` / `payment_received`:** Invalidate my dues and team charges.

See [Client cache](client.md#client-cache) for TanStack Query defaults and persistence (live events do not persist message history).

## Asking for notifications

Permission is requested only from a tap on the notification banner or the profile button (`client/expo/src/notification-prompt.tsx`). "Not now" hides the banner for seven days. Each launch re-saves an already-allowed subscription without prompting.

iPhone Safari only allows web notifications from the Home Screen app, so the site ships a web app manifest and the banner explains Add to Home Screen in a normal tab. A notification tap opens the relevant screen (`public/sw.js`).

- **Why:** Safari ignores prompts not triggered by a gesture; iOS allows one system dialog, so context first protects that chance.
- **Cost:** Users who dismiss the banner stay unsubscribed until they opt in from profile or the banner returns.

## Local development

With `npm run up`, areas do not talk to real SNS or SQS unless configured. Producers **POST** the job body to **`POST /fanout/deliver`** on the fanout process, which runs both stages inline as the topic would (`deliverFanoutJob`). Slices, throttle retries, and push handoffs post back to **`/fanout/deliver/socket`** and **`/fanout/deliver/push`**. The local stack may use a lightweight WebSocket server instead of API Gateway; set `WEBSOCKET_CALLBACK_URL` accordingly.

## Key files

| Path | Role |
| --- | --- |
| `lib/schemas/src/fanout.ts` | Job schema and event types |
| `functions/lib/fanout-enqueue.ts` | SNS publish with push mode (or local deliver URL) |
| `functions/fanout/src/deliver.ts` | Socket stage, push stage, handoff, throttle retry |
| `functions/fanout/src/stage-queue.ts` | Direct enqueue onto one stage's queue |
| `functions/fanout/src/concurrency.ts` | Slicing and bounded concurrency |
| `functions/lib/device-summary.ts` | Device summary rebuild and batch read |
| `functions/lib/join-approvers.ts` | Who is told about a join request |
| `functions/fanout/src/push-send.ts` | Expo + Web Push |
| `functions/fanout/src/push-text.ts` | Push titles and bodies |
| `functions/lib/reminder-recipients.ts` | Groups reminder recipients by the children they act for |
| `functions/fanout/src/routes/sqs.ts` | Queue consumer; picks the stage from the source queue |
| `infrastructure/lib/api.ts` | Topic, stage queues, subscriptions, concurrency caps |
| `functions/socket/src/authorize.ts` | `$connect` ticket + origin verify |
| `client/expo/src/live-socket.ts` | Connect, keepalive, reconnect |
| `client/expo/src/queries/live.ts` | Cache updates and resync |
| `infrastructure/lib/site-api.ts` | CloudFront `/api/socket` behavior |

## Operations notes

- **First deploy gap:** API may require `x-origin-verify` before the site stack attaches the header to CloudFront; connects can fail for a few minutes (`ARCHITECTURE.md` gaps).
- **Old native builds:** Still using `execute-api` miss live socket delivery until rebuilt against `wss://<site>/api/socket`; HTTP writes and push still work.
- **IAM:** `fanout` may put and delete `USER#` items, and batch-read the prefixes it reads. In code it only deletes a known gone connection or device and rebuilds the `DEVICES` summary; `dynamodb:LeadingKeys` cannot narrow that to sort keys.
- **Two dead-letter queues:** `gameplan-fanout-dlq` (socket) and `gameplan-fanout-push-dlq` (push). A record from a queue fanout does not recognize fails with `unknown_queue` and ends in that queue's dead-letter queue.
- **Duplicates:** Each stage is at-least-once. A failed socket slice is retried whole, and may hand the same users to push again. A dedupe key per `(job, user)` on the push stage is the open fix.
