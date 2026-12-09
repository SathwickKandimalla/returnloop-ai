# ReturnLoop AI — The Lost & Found Detective

ReturnLoop AI is a full-stack, agentic Lost & Found recovery platform built for **PromptWars × NIAT Aurora**. It combines **Google Gemini Vision (`@google/genai`)**, **explainable 4-factor compatibility scoring**, **private server-only ownership verification**, **deduplicated in-app alerts**, and **dual human-confirmed handover tracking** inside a single deployable Node.js Cloud Run service.

---

## Architecture Overview

- **Single Cloud Run Service**: Express (Node.js + TypeScript) serves `/api/*` and the compiled React + Vite + Tailwind CSS SPA from one container on port `8080`.
- **Five Coordinated Backend Agents** (`server/src/orchestrator/workflowOrchestrator.ts`):
  1. `IntakeAgent` (`server/src/agents/intakeAgent.ts`): Validates inputs & magic-byte photo headers, stores photos in a private GCS bucket, and extracts structured attributes via `@google/genai` (`gemini-2.5-flash`) with SHA-256 `analysisCache` deduplication.
  2. `MatchingAgent` (`server/src/agents/matchingAgent.ts`): Enforces category & chronological gates, then scores compatibility across **Visual (35%)**, **Description (30%)**, **Time (15%)**, and **Location Zone (20%)**. Scores are explicitly compatibility indices, not probabilities.
  3. `VerificationAgent` (`server/src/agents/verificationAgent.ts`): Stores private facts exclusively in `verificationSecrets`, grades claimant answers deterministically as the primary gate, and routes uncertain/paraphrased answers to `needs_human_review` (Gemini advisory only, never auto-approving alone).
  4. `NotificationAgent` (`server/src/agents/notificationAgent.ts`): Dispatches idempotent, deduplicated in-app notifications (`notif_{userId}_{type}_{relatedId}`).
  5. `RecoveryAgent` (`server/src/agents/recoveryAgent.ts`): Deterministic state machine enforcing safe handover scheduling and **dual human confirmation** (both owner and finder) before closing competing matches.

---

## Requirements-to-Implementation-to-Test Matrix

| # | Official Requirement | Implemented Feature & Module | Automated Verification Test |
|---|---|---|---|
| 1 | Premium landing page & dashboard | `client/src/pages/LandingPage.tsx`, `client/src/pages/DashboardPage.tsx` (real 5-KPI summary strip) | `client/src/__tests__/app.test.tsx` (Landing render & CTA check) |
| 2 | User authentication | Firebase Auth (`client/src/context/AppModeContext.tsx`) + `verifyIdToken` (`server/src/services/gcpServices.ts`, `server/src/middleware/authMiddleware.ts`) | `server/src/__tests__/apiIntegration.test.ts` (`401` on unauthenticated protected routes) |
| 3 | Lost & found item reporting | `client/src/pages/ReportItemPage.tsx`, `POST /api/items`, `IntakePayloadSchema` | `server/src/__tests__/apiIntegration.test.ts` (end-to-end Lost & Found creation) |
| 4 | Secure photo uploads | Magic-byte validator + 5 MB cap (`server/src/middleware/uploadGuard.ts`), private GCS proxy (`GET /api/items/:id/image`) | `server/src/__tests__/apiIntegration.test.ts` (`400` on spoofed non-image bytes, valid PNG upload) |
| 5 | Gemini image understanding + validation | `@google/genai` `responseSchema` + `GeminiAttributesSchema` + SHA-256 cache (`server/src/services/geminiService.ts`) | `server/src/__tests__/agentsAndMatching.test.ts` (SHA-256 `analysisCache` hit on repeat image) |
| 6 | Explainable multi-factor matching (35/30/15/20) | `evaluateMatchPair`, `checkCategoryCompatibility`, `scoreTimeCompatibility`, `scoreLocationCompatibility` | `server/src/__tests__/agentsAndMatching.test.ts` (weight sum, category rejection, timeline rejection, zone scoring) |
| 7 | Ranked top matches with breakdown | `client/src/components/ScoreBreakdownCard.tsx`, `client/src/pages/ItemDetailPage.tsx` | `client/src/__tests__/app.test.tsx` (explicit non-probability label, weights, traits, mismatches) |
| 8 | Private ownership verification | Server-only `verificationSecrets`, deterministic gate + `needs_human_review` (`server/src/agents/verificationAgent.ts`) | `server/src/__tests__/agentsAndMatching.test.ts` & `apiIntegration.test.ts` (zero secret leakage in JSON) |
| 9 | Five backend workflow modules | `intakeAgent.ts`, `matchingAgent.ts`, `verificationAgent.ts`, `notificationAgent.ts`, `recoveryAgent.ts` | `server/src/__tests__/apiIntegration.test.ts` (all 5 agents executed & reported) |
| 10 | Orchestrator, event logs & notifications | `workflowOrchestrator.ts`, `client/src/pages/AgentActivityPage.tsx`, notification bell in `Navbar.tsx` | `server/src/__tests__/agentsAndMatching.test.ts` (notification deduplication) & `apiIntegration.test.ts` |
| 11 | Recovery tracking & human confirmation | `recoveryAgent.ts`, `client/src/pages/RecoveriesPage.tsx` (schedule + dual confirmation) | `server/src/__tests__/agentsAndMatching.test.ts` & `apiIntegration.test.ts` |
| 12 | Seeded fictional demo records & scenarios | `server/src/seed/demoData.ts` (3 isolated `isDemo: true` scenarios + public `/api/demo/*`) | `server/src/__tests__/apiIntegration.test.ts` (strict isolation between demo & real user items) |

---

## Seven-Criteria Judging Scorecard

| Criterion | Evidence in ReturnLoop AI |
|---|---|
| **1. Code Quality** | Strict TypeScript across client & server (`tsc --noEmit`), Zod validation at every boundary, single-responsibility agents, clean repository interfaces, zero duplicated scoring logic. |
| **2. Security** | Firebase ID token auth (`401`), resource ownership checks (`403`), magic-byte file upload guard, private GCS bucket streamed through authenticated backend proxy, server-only `verificationSecrets` never serialized to clients, Secret Manager support for `GEMINI_API_KEY`, `helmet` CSP headers, no `.env` or credentials in Git. |
| **3. Efficiency** | Gemini Vision called at most once per unique SHA-256 `imageHash` (cached in `analysisCache`); matching, notifications, and recovery run deterministically with zero unnecessary LLM calls; Cloud Run `--min-instances=0` scales to zero. |
| **4. Testing** | Unit tests (`agentsAndMatching.test.ts`), Express + Supertest API integration tests (`apiIntegration.test.ts`), and React Testing Library component/accessibility tests (`app.test.tsx`). |
| **5. Accessibility** | Semantic HTML landmarks (`<header>`, `<nav>`, `<main>`, `<footer>`), skip-to-content link, labeled inputs/ARIA attributes, keyboard focus rings, responsive mobile layout, clear loading/empty/error states. |
| **6. Alignment** | Implements all 12 official requirements for *The Lost & Found Detective* including configurable 35/30/15/20 compatibility weights, category/timeline rejection explanations, and dual human handover confirmation. |
| **7. Google Services** | Uses **Google Gemini API (`@google/genai`)**, **Firebase Authentication**, **Cloud Firestore & Firebase Admin SDK**, **Google Cloud Storage (private bucket)**, **Google Secret Manager**, and **Google Cloud Run**. |

---

## Local Development Quickstart

1. Copy the environment template:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Install dependencies & run checks:
   ```powershell
   npm install
   npm run typecheck
   npm test
   npm run build
   ```
3. Start development mode (runs Express API on `:8080` and Vite on `:5173`):
   ```powershell
   npm run dev
   ```
   By default (`APP_RUNTIME_MODE=local`), the app starts immediately with three isolated demo scenarios (`Demo Mode`) and a local sandbox workspace so you can test every feature without cloud credentials.

---

## Manual Setup & Google Cloud Run Deployment Guide

Complete these manual steps with your own Google Cloud & GitHub accounts:

1. **Create a Google Cloud Project & Enable Billing**:
   - In [Google Cloud Console](https://console.cloud.google.com/), create a project (e.g., `returnloop-ai-prod`) and enable billing.
   - Enable required APIs:
     ```bash
     gcloud services enable run.googleapis.com firestore.googleapis.com storage.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
     ```
2. **Configure Firebase Authentication & Cloud Firestore**:
   - Open [Firebase Console](https://console.firebase.google.com/), add Firebase to your Google Cloud project.
   - Enable **Authentication** providers: **Email/Password** and **Google**.
   - Create a **Cloud Firestore** database in Native mode (e.g., `us-central1`).
   - Register a **Web App** in Firebase Project Settings to get `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID`.
3. **Create a Private Cloud Storage Bucket**:
   ```bash
   gcloud storage buckets create gs://returnloop-uploads-YOUR_PROJECT_ID --location=us-central1 --uniform-bucket-level-access --public-access-prevention
   ```
4. **Store Your Gemini API Key in Google Secret Manager**:
   - Create an API key in [Google AI Studio](https://aistudio.google.com/).
   - Store it in Secret Manager (never commit it to Git):
     ```bash
     printf "YOUR_GEMINI_API_KEY" | gcloud secrets create GEMINI_API_KEY --data-file=-
     ```
5. **Create a Least-Privilege Cloud Run Service Account**:
   ```bash
   gcloud iam service-accounts create returnloop-runner --display-name="ReturnLoop Cloud Run Runner"

   gcloud projects add-iam-policy-binding YOUR_PROJECT_ID --member="serviceAccount:returnloop-runner@YOUR_PROJECT_ID.iam.gserviceaccount.com" --role="roles/datastore.user"
   gcloud storage buckets add-iam-policy-binding gs://returnloop-uploads-YOUR_PROJECT_ID --member="serviceAccount:returnloop-runner@YOUR_PROJECT_ID.iam.gserviceaccount.com" --role="roles/storage.objectUser"
   gcloud secrets add-iam-policy-binding GEMINI_API_KEY --member="serviceAccount:returnloop-runner@YOUR_PROJECT_ID.iam.gserviceaccount.com" --role="roles/secretmanager.secretAccessor"
   ```
6. **Deploy to Cloud Run (Single Container, Min Instances = 0)**:
   ```bash
   gcloud run deploy returnloop-ai \
     --source . \
     --region us-central1 \
     --service-account returnloop-runner@YOUR_PROJECT_ID.iam.gserviceaccount.com \
     --allow-unauthenticated \
     --min-instances 0 \
     --max-instances 3 \
     --memory 512Mi \
     --cpu 1 \
     --set-env-vars "NODE_ENV=production,APP_RUNTIME_MODE=gcp,GOOGLE_CLOUD_PROJECT=YOUR_PROJECT_ID,GCS_BUCKET_NAME=returnloop-uploads-YOUR_PROJECT_ID,VITE_FIREBASE_API_KEY=...,VITE_FIREBASE_AUTH_DOMAIN=...,VITE_FIREBASE_PROJECT_ID=...,VITE_FIREBASE_APP_ID=..." \
     --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest"
   ```
   After deployment, copy the Cloud Run URL (e.g. `https://returnloop-ai-xxxx.a.run.app`) and add its domain to **Firebase Authentication -> Settings -> Authorized domains**.
7. **GitHub Submission Verification**:
   - Ensure only one branch (`main`) exists, zero `.env` or key files are tracked, and repo size is well below 10 MB.

