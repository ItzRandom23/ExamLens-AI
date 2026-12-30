# Deploy ExamLens AI

The hackathon deployment runs at [ExamLens AI on Railway](https://examlens-web-production.up.railway.app). Railway runs the standard `Dockerfile` for the web service and `Dockerfile.worker` for the worker. Both resolve the MongoDB connection from the private MongoDB service. The Free plan imposes monthly usage and storage caps and can sleep idle services.

For the 0.5 GB Railway MongoDB volume, retain the service's existing authenticated startup command and append `--setParameter indexBuildMinAvailableDiskSpaceMB=96`. This lets MongoDB build indexes within the volume while retaining a free-space threshold. Keep the database on Railway's private network.

To verify the published app from the repository, use the live end-to-end suite. It creates synthetic exam material and temporary accounts.

```powershell
$env:EXAMLENS_TEST_URL = "https://examlens-web-production.up.railway.app"
$env:EXAMLENS_TEST_LIVE = "1"
pnpm test:e2e
```

Run the Next.js web process and the academic worker as separate, long-running services. Both use the same MongoDB database. The worker claims, renews and recovers job leases in MongoDB. GridFS stores uploaded files in the `examFiles.files` and `examFiles.chunks` collections. This layout keeps document processing independent of web request lifetimes and container storage.

## Prerequisites

- Node.js 24 and pnpm 12.28.0 for a direct installation, or Docker with Compose v2.
- A MongoDB deployment reachable from both services. Choose Atlas, an authenticated self-hosted server, or the local Compose profile below. The current application also supports a standalone MongoDB server.
- An Adaption API key for live extraction, classification, mock generation and study guidance. Open **Settings → API keys** in Adaption to create one. Configure it in the web and worker runtime environments. [Adaption quickstart](https://docs.adaptionlabs.ai/inference-stacks/quickstart/)

## Environment

Copy `environment.example.txt` to a local `.env` and set these values. In production, inject them using the host's service configuration or secret manager.

| Variable | Value |
| --- | --- |
| `MONGODB_URI` | Connection string for the application database user |
| `MONGODB_DB` | Database name, `examlens` by default |
| `AUTH_SECRET` | Random secret of at least 32 characters, stable across web replicas and restarts |
| `APP_URL` | Origin students use, such as `https://exam.example.org` or `http://localhost:3000` for local development |
| `ADAPTION_API_KEY` | Server-side key for the configured Adaption organisation |
| `ADAPTION_BASE_URL` | Documented hosted origin, `https://api.prod.adaptionlabs.ai` |
| `ADAPTION_MODEL` | Hosted Responses API model, `gemma-4-31b-it` by default, with a documented 256,000-token context window |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional Google OAuth credentials. Register `<APP_URL>/api/auth/callback/google` in the OAuth client. |

Generate an authentication secret locally and put the value in the environment you control.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

The sample file also contains upload, OCR, concurrency, retry, cache and request-budget settings. Start with the defaults and adjust after observing document sizes and provider usage. Set the reverse proxy request body limit above `MAX_UPLOAD_MB` to leave room for multipart fields. Route `APP_URL` to the web container and terminate TLS at the ingress or reverse proxy.

## Use MongoDB Atlas

1. Create a cluster and a database user with `readWrite` on the application database. Give the user permission to create indexes on that database.
2. Add the web and worker hosts' egress addresses to the Atlas project IP access list or configure a private endpoint. [Atlas network access](https://www.mongodb.com/docs/atlas/security/ip-access-list/)
3. Open **Connect → Drivers**. Put the supplied `mongodb+srv://` URI with the database user's credentials in `MONGODB_URI`. Percent-encode credentials with URI-reserved characters. Set `MONGODB_DB` to the database provisioned for ExamLens. [Atlas driver connection](https://www.mongodb.com/docs/atlas/driver-connection/)
4. Build both service images, initialise the indexes once, then start the services.

```sh
docker compose build web worker
docker compose run --rm worker node --import tsx scripts/indexes.ts
docker compose up -d --wait
```

## Use the local Compose database

1. In `.env`, set `MONGO_ROOT_USERNAME=examlensAdmin` and `MONGO_ROOT_PASSWORD` to a separate random secret. These variables initialise the database administrator when the named volume is empty.
2. Start MongoDB, then open its shell as the database administrator. Enter the administrator password when prompted.

```sh
docker compose --profile local up -d --wait mongo
docker compose --profile local exec mongo mongosh --username examlensAdmin --authenticationDatabase admin
```

3. In `mongosh`, create the dedicated application user. Enter a separate generated password when prompted. Match the database name to `MONGODB_DB`.

```javascript
use examlens
db.createUser({
  user: "examlensApp",
  pwd: passwordPrompt(),
  roles: [{ role: "readWrite", db: "examlens" }]
})
```

4. Set `MONGODB_URI=mongodb://examlensApp:<APP_USER_PASSWORD>@mongo:27017/examlens` in `.env`, using the encoded password and the Compose service hostname. Set the web and Adaption values from the environment section.
5. Build the application, initialise the indexes and start both services alongside MongoDB.

```sh
docker compose --profile local build web worker
docker compose --profile local run --rm worker node --import tsx scripts/indexes.ts
docker compose --profile local up -d --wait
```

Open `http://localhost:3000`. Compose publishes the web service on the host loopback interface. If you choose a different `WEB_PORT`, update `APP_URL` accordingly. The MongoDB port stays inside the Compose network. The `mongo_data` volume preserves database and GridFS contents across restarts and normal container removal. Back up the database and retain the volume for data you need. [MongoDB official image](https://hub.docker.com/_/mongo)

## Start the services directly

Use this flow with an existing Atlas or self-hosted MongoDB deployment. For a self-hosted server, enable authentication, allow only private application network access, and provision a database user as shown above. Use TLS for MongoDB connections that traverse an untrusted network. [MongoDB connection guide](https://www.mongodb.com/docs/manual/connect-to-cluster/)

```sh
pnpm install --frozen-lockfile
pnpm run db:indexes
pnpm run build
```

Next builds a standalone server. When running outside Docker, copy the static assets alongside that server. Copy the `public` directory there as well if your deployment has one. [Next.js standalone output](https://nextjs.org/docs/app/api-reference/config/next-config-js/output)

```powershell
Copy-Item -Recurse -Force .next/static .next/standalone/.next/
if (Test-Path public) { Copy-Item -Recurse -Force public .next/standalone/ }
node --env-file=.env .next/standalone/server.js
```

Run the worker in a separate managed process from the repository directory.

```sh
pnpm run worker
```

## Health and verification

| Check | Expected result |
| --- | --- |
| `GET /api/health` | HTTP 200 when the web server is serving requests |
| `GET /api/ready` | HTTP 200 when authentication configuration is present and MongoDB answers a ping. HTTP 503 otherwise. |
| Worker logs | Job lifecycle events after you submit a job. The web readiness probe does not check worker progress or live Adaption inference. |

An authenticated minimal structured inference request succeeded during development with `gemma-4-31b-it`. Recheck on the deployment's own credentials and network with `pnpm run adaption:smoke`, or use the worker image:

```sh
docker compose run --rm worker node --import tsx scripts/adaption-smoke.ts
```

Before opening a deployment to students, sign in at its public origin and process a permitted test paper and syllabus. Check job progress, source evidence, the resulting mock paper and workspace reopening, and confirm that operators can access both service logs.

Useful Compose checks:

```sh
docker compose --profile local config --quiet
docker compose ps
docker compose logs --tail=80 web worker
```

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Web service is unhealthy | Confirm `AUTH_SECRET`, the MongoDB URI, the database permissions and network rules. In Compose use `mongo` for the bundled database hostname. |
| Sign-in fails at the public URL | Verify that `APP_URL` matches the browser's origin and TLS is enabled at the proxy. Verify the OAuth redirect URI if using Google. |
| Job stays queued | Check the worker process. It must share the web service's MongoDB database. Run the index initialisation command and inspect the worker startup logs. |
| Extraction fails | Review the document's signature, page limit and size. For scans, use an upright, readable image. The Docker worker bundles English OCR data. |
| Adaption rejects the request | Check the configured key and hosted model. For rate limiting, review current organisation limits and reduce worker or AI request concurrency if needed. [Adaption model limits](https://docs.adaptionlabs.ai/inference-stacks/models/) |
| A new MongoDB password is ignored | The official image applies its initial administrator variables to a fresh data volume. Rotate credentials using MongoDB user management for an existing volume. [MongoDB official image](https://hub.docker.com/_/mongo) |
