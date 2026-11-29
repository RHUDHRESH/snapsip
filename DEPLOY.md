# Deploying SnapSip — Google Cloud Run (Backend API) + Vercel (Frontend)

## Architecture
- **Google Cloud Run (`snapsip-api`)**: Runs the containerized Node 24 Next.js standalone backend (`Dockerfile`, `0.0.0.0:8080`) with `node:sqlite`, JWT RBAC, SSE live stream, and live **NVIDIA NIM (`nvidia/nemotron-3.5-bolt-e4b`)** inference.
- **Vercel (Frontend PWA)**: Serves `/` and `/dashboard` from the global edge and reverse-proxies `/api/*` to Cloud Run via `CLOUD_RUN_API_URL` in `next.config.ts`—preserving first-party `HttpOnly; SameSite=Lax` cookies and SSE with zero CORS friction.

---

## Step 1: Store Secrets in Google Cloud Secret Manager

Never pass production API keys as plaintext flags. Store them in Secret Manager first:

```bash
export PROJECT_ID="your-gcp-project-id"
export REGION="us-central1"

gcloud config set project "$PROJECT_ID"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com

# Create secrets (rotate any key previously pasted in chat!)
printf "%s" "YOUR_ROTATED_NVIDIA_API_KEY" | gcloud secrets create snapsip-nvidia-key --data-file=-
openssl rand -hex 32 | gcloud secrets create snapsip-jwt-secret --data-file=-
openssl rand -hex 32 | gcloud secrets create snapsip-taste-card-secret --data-file=-
printf "%s" "YOUR_STRONG_MANAGER_PASSWORD" | gcloud secrets create snapsip-manager-password --data-file=-
```

## Step 2: Deploy Backend to Google Cloud Run

```bash
gcloud run deploy snapsip-api \
  --source . \
  --region "$REGION" \
  --allow-unauthenticated \
  --port 8080 \
  --min-instances 1 \
  --max-instances 1 \
  --timeout 3600 \
  --set-env-vars "NVIDIA_MODEL=nvidia/nemotron-3.5-bolt-e4b,NVIDIA_BASE_URL=https://integrate.api.nvidia.com/v1/chat/completions,MANAGER_EMAIL=manager@roastlab.cafe,SNAPSIP_DB_PATH=/app/data/snapsip.db" \
  --set-secrets "NVIDIA_API_KEY=snapsip-nvidia-key:latest,JWT_SECRET=snapsip-jwt-secret:latest,TASTE_CARD_SECRET=snapsip-taste-card-secret:latest,MANAGER_PASSWORD=snapsip-manager-password:latest"
```

> **Why `--min-instances 1 --max-instances 1 --timeout 3600`?** Keeps the in-process SSE `RadarEventBus` and local SQLite state hot and consistent for hackathon/demo traffic while supporting long-lived Server-Sent Events streams. For multi-instance horizontal scale, move state to Firestore/Cloud SQL + Memorystore Redis Pub/Sub.

Verify the Cloud Run health check:

```bash
CLOUD_RUN_URL=$(gcloud run services describe snapsip-api --region "$REGION" --format="value(status.url)")
curl -sS "$CLOUD_RUN_URL/api/health"
```

## Step 3: Deploy Frontend to Vercel

1. Push this repo to GitHub (confirm `.env.local` is ignored via `git status`).
2. Import the repository in **Vercel** and set ONE environment variable:
   - `CLOUD_RUN_API_URL` = `https://snapsip-api-xxxxxxxxxx-uc.a.run.app` (your Cloud Run URL from Step 2)
3. Deploy! Vercel serves the static/edge PWA UI and seamlessly reverse-proxies `/api/*` (including `/api/scan`, `/api/tickets/claim`, `/api/radar/stream`) directly to your Google Cloud Run backend.
