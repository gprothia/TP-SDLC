# Connecting UAT to Cloud SQL (PostgreSQL)

Sandboxes already use a real PostgreSQL (`deploy/app/postgres.yaml`). UAT and production keep
in-memory storage until you connect Cloud SQL. This page connects **UAT**; the pipeline picks
it up on the next merge. Rules: `standards/coding.md` CODE-10..12.

Run in Cloud Shell, as a project owner. Costs: the smallest instance is a few dollars a day.

```bash
PROJECT=bold-kit-384717
REGION=us-central1
INSTANCE=tp-sdlc-uat
API_SA=$(gcloud run services describe tp-sdlc-uat-api --region $REGION \
          --format='value(spec.template.spec.serviceAccountName)')

gcloud services enable sqladmin.googleapis.com secretmanager.googleapis.com

# 1. The instance and the database
gcloud sql instances create $INSTANCE --database-version=POSTGRES_16 \
  --edition=ENTERPRISE --tier=db-f1-micro --region=$REGION
gcloud sql databases create roadside --instance=$INSTANCE

# 2. A user with a generated password, kept only in Secret Manager (SEC-1, CODE-12)
PASSWORD=$(openssl rand -base64 24 | tr -d '/+=')
gcloud sql users create roadside --instance=$INSTANCE --password="$PASSWORD"
printf 'postgresql://roadside:%s@/roadside?host=/cloudsql/%s:%s:%s' \
  "$PASSWORD" $PROJECT $REGION $INSTANCE |
  gcloud secrets create tp-sdlc-uat-database-url --data-file=-
unset PASSWORD

# 3. Let the UAT API reach the instance and read the secret
gcloud projects add-iam-policy-binding $PROJECT \
  --member="serviceAccount:$API_SA" --role=roles/cloudsql.client
gcloud secrets add-iam-policy-binding tp-sdlc-uat-database-url \
  --member="serviceAccount:$API_SA" --role=roles/secretmanager.secretAccessor
```

4. In GitHub (TP-SDLC → Settings → Secrets and variables → Actions → Variables), add
   `UAT_CLOUDSQL_INSTANCE` = `bold-kit-384717:us-central1:tp-sdlc-uat`.
5. Re-run the latest "Deploy to UAT" run, or merge any PR. The API applies its migrations at
   start-up; check its logs for `"event": "startup", "storage": "postgres"`.

**To go back to in-memory:** delete the `UAT_CLOUDSQL_INSTANCE` variable and redeploy.

**Production** (GKE) needs the Cloud SQL Auth Proxy beside each API copy and Workload
Identity for the API's Kubernetes service account. It's a separate change to `deploy/prod/`,
which needs a release approval (REL-2).
