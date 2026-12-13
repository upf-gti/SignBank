# SignBank Deployment Guide

See also: [OPERATIONS_PLAN.md](./OPERATIONS_PLAN.md) | [DATABASE.md](./DATABASE.md) | [OPERATIONS_PROGRESS.md](./OPERATIONS_PROGRESS.md)

---

## Environments

| Environment | Compose file | Entry |
|-------------|--------------|-------|
| Local dev | `docker-compose-local.yaml` | `make setup` |
| Test (Dockploy) | `docker-compose.dockploy.yaml` | Dockploy UI |
| Test (manual) | `docker-compose-test.yaml` | `make test-up` |
| Production | `docker-compose-production.yaml` | `make bootstrap-prod` then `make deploy-prod` |
| Dockploy (manual) | `docker-compose.dockploy.yaml` | `make deploy-dockploy` |

---

## Deploy scripts

| Script | Purpose |
|--------|---------|
| `bash scripts/prod-bootstrap.sh` | First-time setup: `.env`, dirs, SSL certs, nginx config |
| `bash scripts/deploy.sh prod` | Pre-deploy backup, build, up, migrate status check |
| `bash scripts/deploy.sh dockploy` | Build and deploy Dockploy compose (no nginx) |
| `bash scripts/render-nginx-config.sh` | Regenerate nginx prod config from `BASE_URL` |

Makefile shortcuts: `make bootstrap-prod`, `make deploy-prod`, `make deploy-dockploy`, `make render-nginx`

---

## GitHub Actions (CI)

Workflow: `.github/workflows/ci.yml`

| Event | Tests + build | Publish to GHCR |
|-------|---------------|-----------------|
| Pull request into `main` | Yes | No |
| Push / merge to `main` | Yes | Yes (after tests pass) |
| Manual **Run workflow** on `main` | Yes | Yes |

**Images published:**
- `ghcr.io/upf-gti/signbank/backend:main`, `:latest`, `:sha-abc123`
- `ghcr.io/upf-gti/signbank/frontend:main`, `:latest`, `:sha-abc123`

(GHCR lowercases the repo name: `SignBank` → `signbank`.)

**One-time GitHub setup:**

1. **Repository variable** `BASE_URL` — your test/prod hostname (used when building frontend images), e.g. `test.signbank.example.com`
2. **Make GHCR packages public** (required for Dockploy without registry login):
   - GitHub → **upf-gti** org → **Packages** (or repo → Packages after first publish)
   - Open `backend` and `frontend` packages → **Package settings** → **Change visibility** → **Public**
   - Org packages are **private by default**; private packages return `unauthorized` on pull without credentials
3. **Dockploy** — use `docker-compose.ghcr.yaml` and set:
   - `GHCR_OWNER=upf-gti`, `GHCR_REPO=signbank`, `IMAGE_TAG=main`

**If pull fails with `unauthorized`:** images were never published yet, or packages are still private. Until both are fixed, use `docker-compose.dockploy.yaml` (builds on the server, no GHCR).

**Re-publish manually:** Actions → **CI** → **Run workflow** → branch `main`.

**Local pull-based deploy:**
```bash
export GHCR_OWNER=upf-gti GHCR_REPO=signbank IMAGE_TAG=main
docker compose -f docker-compose.ghcr.yaml pull
docker compose -f docker-compose.ghcr.yaml up -d
```

---

## First-time deploy checklist

### 1. Prerequisites

- [ ] Server with Docker (or Dockploy installed)
- [ ] Domain pointed at server (for test/prod)
- [ ] Git repo connected (Dockploy) or cloned on server

### 2. Environment variables

Copy `.env.example` → `.env` and set:

| Variable | Required | Notes |
|----------|----------|-------|
| `BASE_URL` | Yes | Hostname only, e.g. `test.signbank.example.com` |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Yes | Strong password in prod |
| `DATABASE_URL` / `DATABASE_URL_DOCKER` | Yes | Docker URL uses service name `postgres` |
| `JWT_SECRET` | Yes | Min 32 chars; the backend refuses to start without it in every environment |
| `JWT_EXPIRATION` | No | Access token lifetime, default `15m` |
| `REFRESH_TOKEN_TTL_DAYS` | No | Refresh token (session) lifetime, default `30` |
| `TYPESENSE_API_KEY` | Yes | Random string |
| `TYPESENSE_HOST` | Yes | `typesense` in Docker network |
| `TYPESENSE_PORT` | Yes | `8108` |
| `DUFS_URL` | Yes | `http://dufs:5000` in Docker |
| `DUFS_USER` / `DUFS_PASSWORD` | Yes | Account the backend uses to write to Dufs. Letters and digits only (it is passed on the Dufs command line). Anonymous users can only read files |
| `GOOGLE_DRIVE_API_KEY` | If DB has Drive URLs | Google Cloud API key with Drive API enabled. Files must be shared as **Anyone with the link** |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | First deploy | Creates admin if none exists |
| `SEED_DB` | Test only | `true` seeds sample data, but only into an empty database and never with `NODE_ENV=production` (Dockploy/production images) unless `ALLOW_DESTRUCTIVE_SEED=true`, which wipes the database |

**Google Drive videos:** create a Google Cloud API key, enable the **Google Drive API**, and set `GOOGLE_DRIVE_API_KEY`. An API key cannot use your personal Drive permissions — share the video folder as **Anyone with the link** (Viewer). Restrict the key to the Drive API (and optionally your server IPs).

### 3. File storage

Create video directories (not in git):

```bash
mkdir -p FileServer/gloss-videos FileServer/example-videos FileServer/definition-videos
```

### 4. SSL

- **Local:** `make setup` checks for `nginx/certs/server.crt` + `.key`
- **Dockploy:** Enable Let's Encrypt in Dockploy for your domain
- **Manual prod:** `make bootstrap-prod` generates self-signed certs, or place real certs in `nginx/certs/`
- **Domain change:** update `BASE_URL` in `.env`, then `make render-nginx`

### 5. Deploy

**Local:**
```bash
make setup
make logs
```

**Production (recommended):**
```bash
make bootstrap-prod   # first time only
# edit .env
make deploy-prod
make logs             # COMPOSE_LOCAL for local; use docker compose -f docker-compose-production.yaml logs -f
```

**Production (quick, no backup script):**
```bash
make prod-up
```

**Dockploy:** See [Dockploy routing](#dockploy-routing) below.

### 6. Post-deploy smoke tests

- [ ] `https://<BASE_URL>/` loads frontend
- [ ] Login with admin credentials works
- [ ] Search returns results (after seed or accepted glosses)
- [ ] Video plays from `/lscassets/gloss-videos/...`
- [ ] Google Drive videos play when `GOOGLE_DRIVE_API_KEY` is set and files are shared with "Anyone with the link"
- [ ] Restart backend container → search still works

### 7. Migrations

Migrations run automatically via `backend/docker-entrypoint.sh` on container start.

Verify after deploy:
```bash
docker compose -f docker-compose-production.yaml exec backend npx prisma migrate status
# or: included automatically in make deploy-prod
```

Expected: `Database schema is up to date`

---

## Update deploy (existing environment)

1. Pull latest code / trigger Dockploy rebuild
2. **Backup DB** (prod): see [DATABASE.md](./DATABASE.md)
3. Deploy new containers (`make prod-up` or Dockploy)
4. Check migration status
5. Run smoke tests

Never leave `ALLOW_DESTRUCTIVE_SEED=true` set: with it the seed wipes the database on every restart.

---

## Dockploy routing

When using `docker-compose.dockploy.yaml` (no outer nginx container), publish **only the frontend** on port 80. Frontend nginx proxies `/api` and `/lscassets` on the Docker network:

| Public path | Target service | Port |
|-------------|----------------|------|
| `/` | frontend | 80 |
| `/api/*` | frontend → backend | 3000 (frontend nginx strips `/api`) |
| `/lscassets/*` | frontend → dufs | 5000 |

Videos need a login too: nginx asks `GET /api/auth/media` (via `auth_request`) before serving `/lscassets`, and the Drive proxy checks the same `sb_media` cookie, which the backend sets at login and refresh.

Do **not** publish the `dufs` service directly (e.g. a Traefik domain with path `/lscassets` → dufs:5000). The frontend nginx is what limits `/lscassets` to GET/HEAD on video files and stops uploaded files from being rendered as pages; a direct route bypasses it.

Do not point `/api` at the frontend without that proxy — nginx `try_files` returns **405** on POST (login). Do not also strip `/api` in Traefik if the domain already goes to the frontend; stripping twice would break routing.

Set all env vars in the Dockploy project settings (never commit secrets).

**First test deploy:** use an empty Postgres volume so migrations apply cleanly from scratch.

---

## Troubleshooting

| Symptom | Check |
|---------|-------|
| Backend won't start in prod | Logs for missing `JWT_SECRET` or env validation errors |
| **405 on login** (`POST /api/auth/login`) | `/api` is hitting the SPA nginx, not NestJS. Rebuild frontend (it must proxy `/api/` to `backend:3000`) and publish only the frontend domain in Dockploy |
| 502 on `/api` | Backend container running; `DATABASE_URL` correct; frontend can resolve `backend` on the compose network |
| Search empty after restart | Typesense bootstrap logs; admin `POST /api/typesense/sync` |
| Videos 404 | `FileServer/` exists and dufs volume mounted |
| Migration failed | `prisma migrate status`; see DATABASE.md |
| Typesense / postgres unhealthy | See [Healthcheck failures](#healthcheck-failures) below |

---

## Healthcheck failures

If deploy fails with `typesense is unhealthy` or `postgres failed to start`:

1. **Required env vars in Dockploy** — confirm these are set (not empty):
   - `POSTGRES_PASSWORD`
   - `TYPESENSE_API_KEY` (any long random string; same value used by Typesense and backend)
   - `JWT_SECRET` (32+ characters)

2. **Typesense** — no Docker healthcheck (same as local dev). Backend starts after Typesense **container starts**, not after a health probe. The Typesense image has no `wget`, `curl`, or reliable shell for HTTP/TCP checks.

3. **Postgres** — healthcheck uses `pg_isready -U signbank -d signbank`. Keep `POSTGRES_USER=signbank` and `POSTGRES_DB=signbank`, or update the healthcheck in compose to match.

4. **Redeploy after compose changes** — in Dockploy, stop/remove the stack or redeploy so healthcheck config is recreated (Docker does not always update healthchecks on existing containers).

5. **Inspect logs** (SSH on server):
   ```bash
   docker logs signbank-typesense
   docker logs signbank-postgres
   ```

---

## Admin-only maintenance endpoints

**Note:** After deploying Phase 2 search changes, run `POST /api/typesense/sync/recreate` once (admin) to apply the new schema fields (`lexicalCategory`, `senseTitle`, etc.).

- `GET /typesense/status` — index stats
- `POST /typesense/sync` — full re-index (non-destructive)
- `POST /typesense/sync/init` — ensure collection exists
- `POST /typesense/sync/recreate` — **destructive** drop + recreate + sync
