#!/usr/bin/env bash
# One-time setup: a Cloud SQL PostgreSQL database for UAT or production (docs/cloud-sql.md).
# Run by a project owner in Cloud Shell, from the repository root:
#
#   scripts/cloudsql-setup.sh uat     Cloud SQL for the UAT API (Cloud Run)
#   scripts/cloudsql-setup.sh prod    Cloud SQL for the production API (GKE, via the Auth Proxy)
#
# Each environment gets its OWN instance: UAT and production share structure (the same
# migrations, checked by .github/workflows/db-sync.yml), never data (standards CODE-13).
# Safe to re-run: existing pieces are kept. Prints the GitHub variable to set at the end.
set -euo pipefail
ENV="${1:?usage: cloudsql-setup.sh uat|prod}"
[[ "$ENV" == uat || "$ENV" == prod ]] || { echo "usage: cloudsql-setup.sh uat|prod"; exit 1; }

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
while IFS='=' read -r key value; do
  [[ -z "$key" || "$key" =~ ^# ]] && continue
  [[ -z "${!key:-}" ]] && export "$key=$value"
done < "$ROOT/deploy/sandbox/sandbox.env"
REPO_SLUG="$(basename "$(git -C "$ROOT" remote get-url origin)" .git | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9\n' '-')"
INSTANCE="${REPO_SLUG}-${ENV}"
CONNECTION="${PROJECT_ID}:${REGION}:${INSTANCE}"
SECRET="${REPO_SLUG}-${ENV}-database-url"
say() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }

say "APIs"
gcloud services enable sqladmin.googleapis.com secretmanager.googleapis.com --project "$PROJECT_ID"

say "Instance $INSTANCE (PostgreSQL 16, smallest tier) - takes a few minutes the first time"
gcloud sql instances describe "$INSTANCE" --project "$PROJECT_ID" >/dev/null 2>&1 ||
  gcloud sql instances create "$INSTANCE" --project "$PROJECT_ID" --database-version=POSTGRES_16 \
    --edition=ENTERPRISE --tier=db-f1-micro --region="$REGION" --backup
gcloud sql databases describe roadside --instance "$INSTANCE" --project "$PROJECT_ID" >/dev/null 2>&1 ||
  gcloud sql databases create roadside --instance "$INSTANCE" --project "$PROJECT_ID"

say "User and connection string (kept only in Secret Manager: SEC-1, CODE-12)"
if ! gcloud secrets describe "$SECRET" --project "$PROJECT_ID" >/dev/null 2>&1; then
  PASSWORD="$(openssl rand -hex 24)"
  gcloud sql users create roadside --instance "$INSTANCE" --project "$PROJECT_ID" --password="$PASSWORD" 2>/dev/null ||
    gcloud sql users set-password roadside --instance "$INSTANCE" --project "$PROJECT_ID" --password="$PASSWORD"
  if [[ "$ENV" == uat ]]; then   # Cloud Run: Unix socket mounted at /cloudsql
    URL="postgresql://roadside:${PASSWORD}@/roadside?host=/cloudsql/${CONNECTION}"
  else                           # GKE: the Auth Proxy sidecar listens on 127.0.0.1:5432
    URL="postgresql://roadside:${PASSWORD}@127.0.0.1:5432/roadside"
  fi
  printf '%s' "$URL" | gcloud secrets create "$SECRET" --project "$PROJECT_ID" --data-file=-
  unset PASSWORD URL
fi

if [[ "$ENV" == uat ]]; then
  say "Let the UAT API reach the instance and read its secret"
  SA="$(gcloud run services describe "${REPO_SLUG}-uat-api" --region "$REGION" --project "$PROJECT_ID" \
        --format='value(spec.template.spec.serviceAccountName)')"
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$SA" \
    --role=roles/cloudsql.client --condition=None >/dev/null
  gcloud secrets add-iam-policy-binding "$SECRET" --project "$PROJECT_ID" --member="serviceAccount:$SA" \
    --role=roles/secretmanager.secretAccessor >/dev/null
  VAR=UAT_CLOUDSQL_INSTANCE
else
  say "Let production's API identity (Kubernetes service account 'api') reach the instance"
  NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
  NS="${REPO_SLUG}-prod"
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --condition=None >/dev/null \
    --member="principal://iam.googleapis.com/projects/${NUMBER}/locations/global/workloadIdentityPools/${PROJECT_ID}.svc.id.goog/subject/ns/${NS}/sa/api" \
    --role=roles/cloudsql.client
  say "Copy the connection string into production's Kubernetes secret 'api-database'"
  gcloud container clusters get-credentials "$CLUSTER" --region "$REGION" --project "$PROJECT_ID" >/dev/null
  kubectl get namespace "$NS" >/dev/null 2>&1 || { echo "Production space $NS doesn't exist yet: release once, then re-run."; exit 1; }
  gcloud secrets versions access latest --secret "$SECRET" --project "$PROJECT_ID" |
    kubectl -n "$NS" create secret generic api-database --from-file=url=/dev/stdin --dry-run=client -o yaml |
    kubectl apply -f - >/dev/null
  VAR=PROD_CLOUDSQL_INSTANCE
fi

say "Done. Last step, in GitHub (TP-SDLC -> Settings -> Secrets and variables -> Actions -> Variables):"
echo "    $VAR = $CONNECTION"
echo "Then re-run the latest 'Deploy to UAT' (uat) or 'Release (canary)' (prod) run."
