# GamePlan

Teams keep practices, games, and chat in one product. One CDK app, one Lambda per area, and an Expo app for the website and the phones.

Day-to-day work runs on the laptop. Design and cloud detail live in [ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Run locally

`npm run up` starts DynamoDB, the API, and the website. `npm run down` stops them. Compose Watch syncs source into the containers; the API restarts and the website reloads. After a Dockerfile or lockfile change, run `npm run up:build` once.

| Service   | URL                        |
| --------- | -------------------------- |
| Website   | http://localhost:4200      |
| API proxy | http://localhost:3000      |
| API docs  | http://localhost:3000/docs |
| DynamoDB  | http://localhost:8000      |

`GET http://127.0.0.1:3000/identity/health` returns `{ "ok": true, "service": "identity" }`. The same path exists for teams, schedule, chat, media, socket, and fanout.

Startup seeds two demo clubs: Peoria Pigs and Seacoast Men's Rugby. `npm run db:seed` wipes the local table down to those clubs.

To run the API on the host instead of Compose: `npm install`, `npm run db:up`, `npm run db:create`, `npm run db:seed`, `npm run dev`. Add `npm run client:start` for the website.

| Prefix      | Area     | Port |
| ----------- | -------- | ---- |
| `/identity` | identity | 3101 |
| `/teams`    | teams    | 3102 |
| `/schedule` | schedule | 3103 |
| `/chat`     | chat     | 3104 |
| `/media`    | media    | 3105 |
| `/places`   | places   | 3106 |
| `/socket`   | socket   | 3107 |
| `/fanout`   | fanout   | 3108 |
| `/payments` | payments | 3109 |
| `/billing`  | billing  | 3110 |
| `/orgs`     | orgs     | 3111 |

The local WebSocket is `ws://127.0.0.1:3000/socket?ticket=`. The cloud URL is `wss://<site host>/api/socket`. Mint the ticket with `POST /identity/socket-ticket`.

## Debug the API

`npm run up` does not attach a debugger. When the API logs `Debugger listening`, use **Run and Debug** → **Attach teams** (or the matching area). **Attach API (all)** connects to every inspector. Configs are in [`.vscode/launch.json`](.vscode/launch.json).

| Process  | Port | Process | Port |
| -------- | ---- | ------- | ---- |
| identity | 9229 | media   | 9233 |
| teams    | 9230 | places  | 9234 |
| schedule | 9231 | socket  | 9235 |
| chat     | 9232 | fanout  | 9236 |
| payments | 9237 | billing | 9238 |
| orgs     | 9239 | proxy   | 9240 |

## Sign in

Compose reads Cognito settings from `.env`:

- `COGNITO_USER_POOL_ID`
- `COGNITO_CLIENT_ID`
- `COGNITO_HOSTED_UI_DOMAIN`
- `COGNITO_REGION` (default `us-east-1`)
- `AUTH_CALLBACK_URL` (`http://localhost:4200/api/identity/oauth/callback`)
- `CLIENT_ORIGIN`

Sign-in starts at `GET /identity/oauth/login`. Without those variables the API rejects every token. Fully offline work sets `AUTH_PROVIDER=local` and `LOCAL_JWT_SECRET`. That mode is refused when `NODE_ENV=production`.

The website keeps the refresh token in an HttpOnly cookie. The phone app sends `X-Refresh-Delivery: body` and stores the token in secure storage. Both send the access token as `Authorization: Bearer`.

Maps setup is in [docs/maps/README.md](docs/maps/README.md). Interactive route docs are in [docs/api-docs.md](docs/api-docs.md).

## Repo

- `client/expo` — website, iOS, and Android. `npm run client:start` for dev, `npm run client:build` for the static export. Architecture and cache: [docs/client.md](docs/client.md). Store builds: [docs/store-release.md](docs/store-release.md).
- `lib/schemas` — Zod contracts. `npm run generate:types` writes `lib/types` (also part of `npm run typecheck`). Commit the generated file.
- `functions/<area>` — one Lambda per area. HTTP areas, routes, and auth: [docs/api.md](docs/api.md).

## Cloud

`npm run synth` prints the CloudFormation templates. Staging and production are the same four stacks in separate accounts: `GamePlanDns`, `GamePlanPlatform`, `GamePlanApi`, `GamePlanSite`.

| Workflow | When |
| -------- | ---- |
| [ci.yml](.github/workflows/ci.yml) | Pull requests and pushes to `master`. Typecheck and tests. |
| [deploy.yml](.github/workflows/deploy.yml) | Push to `master` updates staging. A GitHub release updates production. |

The deploy job runs `cdk deploy --all`, applies the Stripe and Expo Terraform ([infrastructure/terraform](infrastructure/terraform/README.md)), builds the Expo site, syncs the bucket, and invalidates CloudFront. Re-run it from the Actions tab to choose `staging` or `production`.

Each GitHub environment has one secret, `AWS_ROLE_ARN`. The Stripe key and Expo token Terraform uses are in Parameter Store (`<prefix>/stripe-api-key`, test mode for staging and live for production, and `<prefix>/expo-token`). Hostnames, certificates, and CloudFront are in [docs/dns-and-hosting.md](docs/dns-and-hosting.md). Security, secrets, and auth: [docs/security.md](docs/security.md). Deploy parameters: [docs/configuration.md](docs/configuration.md).

### Invite email and texts

GamePlan sends team invites from its own address and number ([how](docs/ARCHITECTURE.md#invites-sent-by-gameplan)). Until each channel is set up in an account, the app opens the person's own mail or messages app. Once per account:

1. **Email.** Deploy with the hosted zone set; the site stack verifies the mail domain in SES (the bare domain in production, `<environment>.<domain>` elsewhere) and writes its DKIM records. Then request SES production access (SES console → Account dashboard), or mail only reaches addresses verified in SES. The same identity can carry Cognito's account email, and the production deploy can write your mail provider's records for `support@`: see [docs/email.md](docs/email.md).
2. **Texts.** In AWS End User Messaging SMS, request a US toll-free number with the SMS capability and submit its toll-free registration (use case: team invitations; sample message as in `functions/teams/src/invite-message.ts`). Approval takes about 1–4 weeks. Raise the account's SMS spending limit above the $1 default. Put the number's ARN in `<prefix>/sms-origination-identity` and deploy.

## Consoles

Where each outside service is managed. Staging and production are separate AWS accounts, Stripe modes (test and live), and EAS environments (`preview` and `production`).

| Service | Console | Used for |
| ------- | ------- | -------- |
| AWS | [Console](https://console.aws.amazon.com/) | CDK stacks ([CloudFormation](https://console.aws.amazon.com/cloudformation/home)), Lambda, DynamoDB, [Cognito](https://console.aws.amazon.com/cognito/v2/home), [SES](https://console.aws.amazon.com/ses/home), [End User Messaging SMS](https://console.aws.amazon.com/sms-voice/home), [Parameter Store](https://console.aws.amazon.com/systems-manager/parameters), CloudFront, Route 53 |
| Expo (EAS) | [expo.dev › kmedaras-team › gameplan](https://expo.dev/accounts/kmedaras-team/projects/gameplan) | Builds, submissions, EAS environment variables, credentials, [access tokens](https://expo.dev/settings/access-tokens) |
| Apple | [App Store Connect](https://appstoreconnect.apple.com/apps) | iOS listing, TestFlight, review, App Store Connect API keys |
| Apple | [Developer account](https://developer.apple.com/account/resources/identifiers/list) | Bundle id `com.gameplan.app`, certificates, push (APNs) keys, Sign in with Apple |
| Google Play | [Play Console](https://play.google.com/console/) | Android listing, tracks, App integrity (signing key fingerprints) |
| Google Cloud | [Credentials](https://console.cloud.google.com/apis/credentials) | Maps Platform keys ([terraform-google](infrastructure/terraform-google/README.md)), Play service account for EAS submit |
| Firebase | [Console](https://console.firebase.google.com/) | FCM V1 service account key for Android push |
| Stripe | [Dashboard](https://dashboard.stripe.com/) | Billing plans, Connect payments, webhooks ([test mode](https://dashboard.stripe.com/test/dashboard) for staging) |
| ImprovMX | [Dashboard](https://app.improvmx.com/) | Forwards `support@` mail to an existing inbox ([docs/email.md](docs/email.md)) |
| GitHub | [Actions](https://github.com/kmedara/game-plan/actions) | CI, deploys, and the `staging` / `production` [environments](https://github.com/kmedara/game-plan/settings/environments) |
