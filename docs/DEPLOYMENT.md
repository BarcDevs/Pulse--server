# AWS Deployment

Server runs on **EC2 (behind an Auto Scaling Group) + RDS** in `eu-central-1` (Frankfurt),
replacing Render. The client (separate repo) and chat run as containers on the same box.

Full history of the ASG/fixed-IP migration (why, and how each step was done/verified):
`docs/ASG-MIGRATION.md`.

Client CI/CD and the first domain setup:
[pulse-client-cicd-and-domain-setup.md](https://github.com/BarcDevs/Pulse--client/blob/main/docs/pulse-client-cicd-and-domain-setup.md)
(client repo). Its CI/CD section predates the shared app box.

## Live infrastructure

| Resource | Value |
|---|---|
| AWS account | `110015905368` (Bardevs) |
| Server ASG | `pulse-server-asg` (min=max=1, `subnet-0efbb5ecf1bd12185`), launch template `pulse-server-lt` (`lt-02283631f77464afa`), `t3.small` (verified 07/12/2026; runs client, server and chat). Replaces a standalone instance — the ASG re-launches automatically on failure. |
| Server fixed private IP | `172.31.16.100` — a dedicated secondary ENI (`eni-0a923c09357bb745b`) the ASG instance attaches to itself at boot (`scripts/deploy/asg-boot.sh`), so this address survives instance replacement. The client's `/api` proxy no longer uses it: it reaches the server as `http://server:8080` on the Docker network. |
| RDS instance | `pulse-db` — `pulse-db.cpwwgeuy62ph.eu-central-1.rds.amazonaws.com:5432`, Postgres 17.10, `db.t4g.micro` (moved from `db.t3.micro` on 19 Nov 2026), encrypted, deletion-protected, not publicly accessible |
| Domain | `pulserehab.app` (Cloudflare, proxied) → Cloudflare Tunnel → the app box (`cloudflared` compose service, outbound-only; token in `pulse/app/CLOUDFLARE_TUNNEL_TOKEN`) → the client container. No Elastic IP and no inbound rules (checked 27/12/2026). Client is the public front door, proxying `/api/:path*` to `http://server:8080` on the `pulse_edge` Docker network. |
| EC2 security group (server) | `sg-0c263224f1d77df26` — SSH (22) closed (shell access via SSM Session Manager), no inbound rules at all (checked 27/12/2026) |
| RDS security group | `sg-0d6e9cdd1a065d584` — Postgres (5432) restricted to the EC2 security group only, no public CIDR |
| IAM role (EC2, server) | `pulse-ec2-role` / instance profile `pulse-ec2-instance-profile` — `secretsmanager:GetSecretValue` on exactly the secrets below, `AmazonSSMManagedInstanceCore` (for SSM Run Command), ECR pull scoped to `pulse-server-app`, and `pulse-eni-attach` (attach/detach on the fixed ENI only, for the ASG boot script). **Pre-migration snapshot:** `ec2-redeploy.sh` runs `aws rds create-db-snapshot` + `aws rds wait db-snapshot-available` on `pulse-db` before applying any pending migration, so the role also needs `rds:CreateDBSnapshot` and `rds:DescribeDBSnapshots` (plus `rds:AddTagsToResource` if snapshots are tagged), scoped to the `pulse-db` instance and `snapshot:pre-migrate-*` ARNs. Without them the deploy aborts before migrating (by design). **Forum recommendations:** inline policy `pulse-bedrock-embed` allows `bedrock:InvokeModel` on `cohere.embed-multilingual-v3` in eu-central-1 only; the redeploy script sets `RAG_ENABLED=true` and `RISK_FLAG_ENABLED=true` (the model check of posts before a low mood sees them, on the paid Google key), and the container reaches the role credentials through the instance metadata hop limit of 2 |
| IAM role (GitHub Actions) | `pulse-server-gh-deploy-role` — assumable only via OIDC by `repo:BarcDevs/HealEase--server:ref:refs/heads/main`; scoped to ECR push on `pulse-server-app` and `ssm:SendCommand` on the `AWS-RunShellScript` document plus any instance tagged `Name=pulse-server` (so the ASG replacing the instance doesn't need a workflow change). No static AWS keys in GitHub. |
| Error logs | CloudWatch log group `/pulse/server-errors` (eu-central-1, 14-day retention). The app ships error-level lines to it itself (`src/utils/cloudWatchErrorTransport.ts`, enabled by `logging.cloudWatchErrorLogGroup` in `config/production.ts`). `pulse-ec2-role` has inline policy `pulse-error-logs-write` (`logs:CreateLogStream`, `logs:PutLogEvents` on that group only). Needs the instance metadata hop limit at 2 so the container can reach the role credentials |
| Error log reader | IAM user `pulse-log-reader`, inline policy `pulse-error-logs-read` (`logs:FilterLogEvents`, `GetLogEvents`, `DescribeLogStreams` on that group only). Its keys live in `.watchers/aws-log-reader.env` (untracked). Used by `scripts/monitor/pull-prod-logs.sh`; replaces the watcher's `ssm:SendCommand` pull |
| Error log alarm | `pulse-server-errors-ingestion`: ingestion of `/pulse/server-errors` >= 100 MB/day (about $2/month at $0.63/GB) notifies SNS `pulse-alerts` |
| CloudTrail | `pulse-trail`, multi-region, logging to `pulse-cloudtrail-logs-110015905368` (log file validation on) |
| ECR | `pulse-server-app` — image scanning on push, AES256 encryption |

## Secrets (AWS Secrets Manager, eu-central-1)

| Secret name | Contents |
|---|---|
| `pulse/rds/master-credentials` | `{"username": "pulse_admin", "password": "..."}`. Migrations only |
| `pulse/rds/app-credentials` | `{"username": "pulse_app", "password": "..."}`. Least-privilege user the app container connects as (data read/write, no DDL). Created by `scripts/security/create-app-db-user.sh`; until it exists, `ec2-redeploy.sh` falls back to the master user and logs a warning |
| `pulse/app/jwt-secret` | Raw JWT signing secret |
| `pulse/app/GOOGLE_AI_API_KEY` | Raw key |
| `pulse/app/OPENAI_API_KEY` | Raw key |
| `pulse/app/GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `pulse/app/GOOGLE_CLIENT_SECRET` | Google OAuth client secret |
| `pulse/app/RESEND_API_KEY` | Resend API key (sending access), passed as `EMAIL_PASSWORD`; SMTP host/port/user/from live in `config/default.ts` |
| `pulse/app/LAUNCH_FUNNEL_SECRET` | Raw shared secret (min 16 chars) preflight sends as `Authorization: Bearer` to `GET /launch-funnel`; must equal preflight's `PULSE_FUNNEL_SECRET`. The server also sends it to preflight (`GET https://launch.bardevs.com/api/funnel-codes/<code>`) before storing a code, so without it no open, guest or registration is recorded. Optional for deploys: when unreadable the endpoint returns 401 to everyone. The EC2 role needs `secretsmanager:GetSecretValue` on it |
| `pulse/app/FUNNEL_EXCLUDED_IPS` | Comma-separated IP addresses or CIDR ranges (for example a home `/64`) left out of the funnel counts, so our own testing is not counted. Compared per request against `CF-Connecting-IP`, never stored. Optional: without it everyone is counted. **IAM:** add this secret's ARN to the `secretsmanager:GetSecretValue` resources of `pulse-ec2-role` |
| `pulse/app/REDIS_PASSWORD` | Raw password of the Redis container. Optional for the server: when the secret exists the deploy script passes `REDIS_HOST=redis` and `REDIS_PASSWORD` to it. Read at boot for the profiles `redis` and `broker`. Created 23 Nov |
| `pulse/app/RABBITMQ_NODE_PASSWORD` | Raw password of the RabbitMQ application user (`pulse_node`). Read at boot for the profile `broker`, which also creates that user on the broker (a replaced box starts with an empty broker volume). Created 23 Nov |
| `pulse/app/CHAT_INTERNAL_API_KEY` | Raw shared key between the server and the Python chat service (sent as `X-Internal-API-Key`). Optional for the server: when the secret exists the deploy script passes `CHAT_SERVICE_URL=http://chat:8080`, `CHAT_SERVICE_API_VERSION` and the key; without it the server starts with chat off. The chat service reads the same secret. Created by `scripts/deploy/create-chat-aws-resources.ps1` in the chat repo, which Bar runs once (`pulse/app/CHAT_DATABASE_URL` is chat-only) |
| `pulse/app/SUPPORT_READER_SECRET` | Raw shared secret (min 16 chars) the Claude support-ticket reader sends as `Authorization: Bearer` to `GET /support/claude/tickets`, `GET /support/claude/tickets/:ticketId` and `GET /chat/claude/guardrail-stats` (the only routes that accept it); passed as `SUPPORT_READER_SECRET`. Optional for deploys: when unreadable the endpoint returns 401 to everyone. **IAM:** add this secret's ARN to the `secretsmanager:GetSecretValue` resources of `pulse-ec2-role` before the first deploy that should serve it, or the redeploy script cannot read it. Create it with a fresh random value, for example `openssl rand -hex 32` |

`GOOGLE_REDIRECT_URI` is not a secret — passed as a plain (non-Secrets-Manager) env
var in `ec2-redeploy.sh`'s `RUN_ARGS`, built from `API_VERSION` (defaults to
`SERVER_API_VERSION`, currently `v2`) as `https://pulserehab.app/api/$API_VERSION/auth/google/callback`,
not hardcoded in `config/production.ts`. Both AWS prod and the Render staging
instance run `NODE_ENV=production` and share `config/production.ts` — hardcoding
one URL there would break whichever environment didn't match it.

The EC2 instance role can read all of these directly — no keys live in `.env` files
or shell history on the box itself.

## DATABASE_URL format

RDS enforces SSL by default. Prod verifies the server certificate against the RDS global CA
bundle (`certs/rds-global-bundle.pem`, copied into the images). The connection string must include:

```
postgresql://<user>:<pass>@<rds-endpoint>:5432/pulse?uselibpqcompat=true&sslmode=verify-full&sslrootcert=/etc/ssl/rds-global-bundle.pem
```

Omitting the query params fails with a misleading Prisma error
(`User was denied access on the database`) — the real cause is `pg` rejecting the
plaintext connection, not a permissions problem.

## Redeploy — automated (CI/CD)

`.github/workflows/deploy.yml` runs automatically on every successful `CI` run on
`main`. It:

1. Builds the `runner` and `builder` (migrate) Docker targets and pushes both to ECR
   (`pulse-server-app`, tagged `runner-<sha>` / `migrate-<sha>` and `-latest`).
2. Authenticates to AWS via GitHub's OIDC provider — assumes
   `pulse-server-gh-deploy-role`, scoped to `repo:BarcDevs/HealEase--server:ref:refs/heads/main`
   only, no long-lived AWS keys stored in GitHub.
3. Triggers `scripts/deploy/ec2-redeploy.sh` on the EC2 box via **SSM Run Command**
   (no SSH port exposure, no key material in CI). The script refuses to run any
   migration that drops, renames, changes a type, tightens a column or rewrites data (full list: `is_destructive_sql` in the script; such changes ship manually under
   a maintenance window — expand/contract only for auto-deploy), then runs
   migrations from the `migrate` image, starts the new `runner` image as a
   candidate (workers off) on the `pulse_edge` network at 172.30.0.11, gates it
   on **`/api/ready`** (a real DB query — `/api/status` alone returns 200 even
   with a broken `DATABASE_URL`) through `docker exec`, and only then swaps it
   into production. The swap has no gap: the candidate takes the network alias
   `server` first, the old container is stopped gracefully, the new `pulse-app`
   starts at 172.30.0.10 with workers on (port 80 stays published until the old
   client box is gone), and the candidate goes once it is healthy. If the
   swapped-in container fails its own health check, the previous container is
   restored automatically; a run that died half way is repaired at the start of
   the next one. The script creates `pulse_edge` and `pulse_internal` itself when
   missing (compose only joins them). Details: `AWS-MIGRATION-MILESTONES.md`, B5.
4. The workflow polls the SSM command status and fails the job (with stderr surfaced)
   if the redeploy or health check fails.
5. A final step curls `https://pulserehab.app/api/ready` through Cloudflare as an
   end-to-end check. It retries for about a minute, because the edge can answer with an error
   for a few seconds right after the swap, and a failed status would keep the last deployed
   commit stale for the next release's classification.

So: merge to `main` (through the usual CI-gated `aws-deploy` → `development` → `main`
hops — see `GIT_RULES.md`) and the redeploy happens automatically unless the ship rules below hold it. Nothing to do by hand.

### Ship rules (#81)

A `classify` job runs before every deploy and decides whether the release ships by itself or is held for the owner. The deploy job runs only when its `hold` output is exactly the string `false`, or the owner cleared the release.

- **Range:** the diff from the last deployed commit (the newest `aws-production` deployment whose newest status is `success`, never a run conclusion) to the release commit. The release must be the head of `main` and the last deployed commit must be its ancestor, so an old re-run cannot roll back. `workflow_dispatch` from any ref but `main` is always held.
- **Rules come from the last deployed commit**, checked out beside the release, so a release cannot weaken its own check. Code: `scripts/deploy/classify-release/` (rules in `rules.ts`, golden fixtures, the required-guards manifest `ship-guards.json`).
- **Held when** the diff touches: migrations and schema; the deploy path; the startup jobs that delete data (and everything they import); auth and security; config and env mapping; AI config, providers, prompts and their callers; the lockfile; routes, schemas and responses; the response contract; build inputs (`package.json`, `tsconfig.json`, `public/`, `.claude/routines/`). Also held: a `Client impact:` line that is not `none` (commit, PR body or PR comment), any `BREAKING CHANGE`, no single pull request for the commit, and any classifier error. The rule files live under `scripts/deploy/`, so editing them is held too. Dependabot commits that change only `uses:` lines in workflow files are exempt.
- **Held release:** the fixer labels the release PR `needs-review` and comments what changed, which rule matched, the new behaviour and the client impact. The PR stays open and unmerged until the owner removes `needs-review` or adds `ship-ok` after the PR head commit; only then is it merged and deployed. The deploy-time check is the backstop for a PR merged some other way, which then does not deploy until cleared. A bot's label change never counts, and a new `needs-review` cancels an earlier clearance.
- **Held PRs cannot merge:** the required status check `Held release check` (`.github/workflows/held-release-check.yml`) fails on a PR to `main` that the ship rules hold or that carries `needs-review`, until the owner clears it. It runs the classifier itself on the PR merge commit (range: last deployed commit to the merge commit, plus the PR body and comments), so it does not depend on anyone labelling the PR first. `enforce_admins` makes it bind admins and the routines alike. It re-runs on label, commit and PR-text edits, and fails closed on any error. Its tools come from `main`, so the PR that changes the check is judged by the old one.
- **Auto release:** deploys with no click, checks `/api/ready`, and sends an ntfy push (repository secret `NTFY_TOPIC`; no secret, no push).
- **No approval click:** the `aws-production` environment has no required reviewer (removed 01/12/2026), so the ship rules above are the only gate. The job keeps `environment: aws-production` because the IAM trust policy of `pulse-server-gh-deploy-role` accepts tokens only from it; keep its branch policy (`main` only).
- **The gate cannot judge itself.** On a `workflow_run` trigger the workflow file is the release's own `deploy.yml`, so a release that rewrites it also rewrites the check. `.github/CODEOWNERS` therefore makes the owner the required reviewer of `/.github/` and `/scripts/deploy/`, and `main`'s branch protection requires code-owner review. The release PRs are opened by the routines' account, so the owner can approve them (GitHub does not let anyone approve their own PR). A release that touches those paths cannot merge to `main` without the owner's approval.

### Manual redeploy (fallback, e.g. CI/CD itself is broken)

The server sits behind an ASG now, so its instance id and public IP can change on replacement —
look it up first: `aws ec2 describe-instances --filters Name=tag:Name,Values=pulse-server
Name=instance-state-name,Values=running --query 'Reservations[].Instances[].[InstanceId,PublicIpAddress]'`.

1. Open a shell with SSM (port 22 is closed): `aws ssm start-session --target <instance-id-from-above>`
2. Pull the latest pushed images and run the redeploy script (already baked into the AMI at
   `/opt/pulse/redeploy.sh` — see `docs/ASG-MIGRATION.md`):
   ```bash
   sudo bash /opt/pulse/redeploy.sh <image-tag>   # or fetch scripts/deploy/ec2-redeploy.sh and run it directly
   ```
   (Needs a tag that was already pushed to ECR — use `latest` if unsure, or build and
   push manually with `docker build --target runner|builder` + `docker push`.)
3. Verify: `curl https://pulserehab.app/api/status` and a real DB-backed route (health
   checks alone don't catch DB/SSL misconfiguration — confirmed the hard way).

## Database performance and observability

- **Pool/timeouts** (`config/default.ts` `database.*`): `poolMax` 10, `connectionTimeoutMs` 5s,
  `idleTimeoutMs` 30s, `statementTimeoutMs` 15s (set per session with `SET statement_timeout`
  on connect, so a runaway query is cancelled with `57014` instead of holding a connection).
  Each container uses up to `poolMax` connections and a redeploy briefly runs two, so keep
  `2 x poolMax x instances` under the `db.t4g.micro` `max_connections`.
- **Connection budget** (read on 19 Nov 2026 from the live instance: `max_connections` 79,
  `superuser_reserved_connections` 3, `shared_buffers` 184,648 kB; 2 `pulse_app` connections idle).
  Worst case is a redeploy, when two containers of a service hold their pools at once:

  | Who | Normal | During a redeploy |
  |---|---|---|
  | Node server (`poolMax` 10) | 10 | 20 |
  | Chat service (planned, pool 5) | 5 | 10 |
  | Migrations and admin (`pulse_admin`) | 1 | 2 |
  | Ad hoc, monitoring, backups | 3 | 3 |
  | Reserved for superuser | 3 | 3 |
  | **Total** | **22** | **38** |

  38 of 79 leaves about 41 spare. Re-read `SHOW max_connections` after any class change: RDS
  derives it from the instance memory.
- **Slow queries**: any query over `database.slowQueryMs` (200ms) is logged as a `Slow database
  query` warning with SQL text (placeholders only) and duration, never bound values.
- **`pg_trgm`**: forum search relies on GIN trigram indexes. The migration runs
  `CREATE EXTENSION IF NOT EXISTS pg_trgm`, which works as `pulse_admin` (migrations user);
  `pulse_app` needs no DDL rights.
- Index-only migrations (`CREATE`/`DROP INDEX`) pass the redeploy destructive-migration gate,
  which only blocks `DROP`/`RENAME COLUMN|TABLE`.

## Support tickets

`POST /support/contact` stores each message in `SupportTicket` (the `20261021120000_support_tickets`
migration) before it emails support. The tables are additive, so the redeploy gate lets the
migration through, but `pulse_app` has no DDL: the migration runs as `pulse_admin` from the
`migrate` image **before** the runner image starts, or the new code fails on the missing table.
`pulse_app` gets DML on the new tables from the default privileges set by
`scripts/security/create-app-db-user.sh`.

- **Retention**: an in-process daily job (like the account purge) deletes `CLOSED` tickets 6
  months after `closedAt` and never-closed tickets 24 months after `createdAt`. A purged
  account's tickets keep their email (`userId` becomes null) until that point.
- **First admin** (the ticket routes need `User.role = 'ADMIN'`, and no route grants it). Run
  once, as `pulse_admin` over SSM, with the account's own email:
  `UPDATE "User" SET role = 'ADMIN' WHERE email = '<admin email>';`
- **Claude reader**: `GET /support/claude/tickets`, `GET /support/claude/tickets/:ticketId` and `GET /chat/claude/guardrail-stats` use `pulse/app/SUPPORT_READER_SECRET` (see the
  secrets table above).
- Tickets hold personal data (sender email, free text); the app never logs them, only ticket ids.

## Known build-time gotchas

- **Prisma generator module format** — `prisma-client` (the generator in
  `prisma/schema.prisma`) defaults to ESM/TS-native output that `require()`s sibling
  `.ts` files directly, assuming a bundler or TS-native runtime. Fixed by pinning
  `moduleFormat = "cjs"` on the generator.
- **Explicit `.ts` extensions in generated imports** — even with `moduleFormat = "cjs"`,
  the generated client's `require()` calls use literal `.ts` extensions
  (`require("./internal/class.ts")`), which plain `tsc` (Node10 resolution) doesn't
  rewrite. Fixed with `rewriteRelativeImportExtensions: true` in `tsconfig.json`
  (TS 5.7+), and `prisma/generated` added to tsconfig's `include` so tsc actually
  compiles it into `dist/`.
- **Jest can't resolve those same extensions** — ts-jest applies the same
  `rewriteRelativeImportExtensions` setting during its own transform, so by the time
  Jest's resolver sees the import it's already rewritten to `.js` — but the raw
  generated source tree (used directly by ts-jest, not the compiled `dist/`) has no
  `.js` files, only `.ts`. Fixed with a `moduleNameMapper` in both `jest.config.ts` and
  `jest.integration.config.ts` stripping `.ts`/`.js` from relative import specifiers
  before Jest resolves them.
- **Webpack is gone** — the old `start:prod`/`prod` scripts and full webpack toolchain
  were Render-only leftovers; `tsc` is the only bundler now (see `Dockerfile`'s
  `builder` stage). `prisma` (the CLI) lives in `devDependencies`, not `dependencies` —
  the runner image's `npm ci --omit=dev` drops it, and migrations run from the
  `builder` target instead (full devDependencies), as a one-off step before rolling
  out the runner image.

## Container hardening

`ec2-redeploy.sh` runs the app container with `--cap-drop ALL`, `--security-opt no-new-privileges`
and `--pids-limit 512`, on top of the Dockerfile's non-root `USER node`. No `--read-only`: the
logger writes `error.log`/`warn.log` under the app dir. The candidate health gate (`/api/ready`)
catches a capability-related boot failure before it replaces the live container.

## Not yet done

- `staging.pulserehab.app` — not yet configured.
- AWS Activate / startup credits — domain and AWS account are both recent, worth
  applying once there's a concrete product description to submit.

## Chat service on the app box

The Python chat service (repo `Pulse--chat`) runs as its own container with its own deploy script (`scripts/deploy/ec2-redeploy.sh` in that repo): on `pulse_edge` for outbound traffic (model provider) and on `pulse_internal` with the alias `chat`, port 8080, never public. The server reaches it as `http://chat:8080`; the browser never does.

- **Version:** the chat service has its own API version, independent of `SERVER_API_VERSION`. `ec2-redeploy.sh` sets `CHAT_API_VERSION="${CHAT_API_VERSION:-v1}"` at the top and passes it to the server as `CHAT_SERVICE_API_VERSION`; keep it equal to `API_VERSION` in the chat repo's script. Never derive one from the other. It is a script variable, not an AWS value.
- **Secrets:** only `pulse/app/CHAT_INTERNAL_API_KEY` reaches the server (optional, see the secrets table). The chat database URL is chat-only.
- **Database:** the chat keeps its history in its own database (not the main one), with a connection pool of 5 counted in the RDS connection budget.
- **Boot:** `boot-stack.sh` starts the chat container after the client from the tag in `/pulse/last-good/chat` (written by the chat deploy script after a healthy deploy), through `/opt/pulse/chat-redeploy.sh` (`PULSE_CHAT_DEPLOY`). Like the client it is skipped when the tag or the script is missing. The chat script, the new `boot-stack.sh` and the new server `redeploy.sh` are baked into the machine image (the current one is named below). A box replacement with chat coming back by itself has not been tested yet.
- **Failure behaviour:** without the key, URL or version the chat routes answer 503 and the chat WebSocket is not opened; the rest of the server is unaffected.

## Redis and RabbitMQ on the app box (added 23 Nov)

Both run as compose services on the app box (`scripts/deploy/compose/docker-compose.yml`) on the internal network, reachable from the server container as `redis` and `rabbitmq`. Which ones start at boot is the Parameter Store value `/pulse/boot/profiles` (comma separated: `tunnel`, `redis`, `broker`; `broker` means Redis and RabbitMQ). The boot script reads only the secrets its profiles need and does not leave them in the environment.

Server settings (all optional; the defaults keep today's behaviour):

| Setting | Meaning |
|---|---|
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` | Empty host: Redis off (in-process rate-limit counters, no cache). The deploy script sets host and password when the secret `pulse/app/REDIS_PASSWORD` exists |
| `RABBITMQ_HOST`, `RABBITMQ_NODE_PASSWORD` | Empty host: no broker |
| `JOB_BACKEND` | `postgres` (default, the polling worker) or `rabbitmq`. `rabbitmq` without a broker host is ignored, so jobs never lose their worker. In production the deploy script reads it from the Parameter Store value `/pulse/job-backend` (anything but `rabbitmq` counts as `postgres`) and passes it, with `RABBITMQ_HOST=rabbitmq` and `RABBITMQ_NODE_PASSWORD`, only when the secret `pulse/app/RABBITMQ_NODE_PASSWORD` exists. To go back to the polling worker: set the value to `postgres` and redeploy |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | Full address traces are sent to. Empty: tracing is off and its code is not loaded. **Not set in production** |
| `OTEL_EXPORTER_OTLP_TRACES_HEADERS` | Headers for that address, for example its key. A secret |
| `OTEL_TRACES_SAMPLER_ARG` | Share of requests recorded, 0 to 1. Default 0.1 |
| `JOB_CONSUMER_CONCURRENCY` | Jobs in flight at once through the broker (default 12, from the load test) |

Tracing: only the attributes listed in `src/constants/tracing.ts` leave the process (route, status, table and queue names, times), never addresses, query strings, SQL or error texts. Trace ids sent by callers are ignored. It adds about 20 MB to the server. With the trace server down requests are not affected.

Failure behaviour: with Redis down the cache reads Postgres and the rate limiters count in memory (logged once per outage). With the broker down the check-in still saves, the job row stays pending, and the sweeper publishes it when the broker is back. To go back to the polling worker, unset `JOB_BACKEND` and redeploy. The queue's design and the load test table are in `docs/RABBITMQ-JOB-QUEUE.md`.

A box replacement restores the whole stack from the machine image (current: `ami-082153bbb3a7eadc1`, launch template `pulse-server-lt` v17, 27 Dec 2026); a measured recovery took 3 minutes 43 seconds with no manual step (milestone F7). The Parameter Store values `/pulse/last-good/server` (the bare commit sha, the script adds `runner-`) and `/pulse/last-good/client` must exist.

**Re-bake after a script change.** A Deploy run sends the repo's `ec2-redeploy.sh` to the box over SSM without saving it, while a replaced box runs the copies baked into the machine image. After a change to `boot-stack.sh` or to any of the three `ec2-redeploy.sh` scripts reaches `main`, run `bash scripts/deploy/rebake-ami.sh` (Git Bash): it writes the `origin/main` copies to the running box, checks their md5, bakes an image and, once you confirm, makes it the launch template default. Then record the new image and version here.
