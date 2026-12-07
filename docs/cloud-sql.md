# Cloud SQL for UAT and production

Every GKE sandbox has its own throwaway PostgreSQL (`deploy/app/postgres.yaml`). UAT and
production each get their **own Cloud SQL instance**: same structure, separate data
(`standards/coding.md` CODE-10..13). Until an environment is connected, it uses in-memory data.

| | UAT | Production |
|---|---|---|
| Instance | `tp-sdlc-uat` | `tp-sdlc-prod` |
| API runs on | Cloud Run | GKE (`tp-sdlc-prod`, 9 stable + 1 canary) |
| How it connects | Cloud Run's built-in Cloud SQL connection (Unix socket) | Cloud SQL Auth Proxy beside each API copy (`deploy/prod/cloudsql-patch.yaml`), signed in with Workload Identity |
| Connection string | Secret Manager `tp-sdlc-uat-database-url` | Secret Manager `tp-sdlc-prod-database-url`, copied into the Kubernetes secret `api-database` |
| Switched on by | GitHub variable `UAT_CLOUDSQL_INSTANCE` | GitHub variable `PROD_CLOUDSQL_INSTANCE` |

## Set up (once, about 15 minutes, a project owner in Cloud Shell)

```bash
git clone --recurse-submodules https://github.com/gprothia/TP-SDLC.git && cd TP-SDLC
scripts/cloudsql-setup.sh uat
scripts/cloudsql-setup.sh prod
```

Each run creates the instance (PostgreSQL 16, smallest tier, daily backups), the database, a
user whose password goes only into Secret Manager, and the access the API needs. It ends by
printing the GitHub variable to add (TP-SDLC → Settings → Secrets and variables → Actions →
Variables). Then:

- **UAT:** re-run the latest "Deploy to UAT" run.
- **Production:** re-run the latest "Release (canary)" run, or merge any PR.

The API creates its tables itself at start-up (`services/api/migrations/`). Check the logs for
`"event": "startup", "storage": "postgres"`. Cost: two of the smallest instances, a few dollars
a day each.

## How UAT and production stay in sync

They share **structure**, never data:

1. Schema changes are numbered migration files in the repository (CODE-11), never manual edits.
2. Every merge deploys the same image to UAT first; it applies the new migrations at start-up.
3. The release then starts the production canary from the **same image**, which applies the
   same migrations to production's database. Stable and canary share that database, so each
   migration must work with the old and new code at once (CODE-13).
4. **`.github/workflows/db-sync.yml`** checks it after every release, every morning, and on
   demand: it asks both APIs for `/healthz/schema` (migrations applied, with checksums, and a
   fingerprint of every table and column) and fails if they differ. Its run page shows the
   two side by side.

To show it: Actions → "Database in sync (UAT vs production)" → **Run workflow**, then open the
run's summary. Locally: `scripts/prod.sh schema`.

**Going back to in-memory:** delete the GitHub variable and redeploy. The instance and its data
stay until you delete them (`gcloud sql instances delete tp-sdlc-uat`).
