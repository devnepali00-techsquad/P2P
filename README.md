# DropLink

**Share Files. Simply. Securely.**

DropLink is a peer-to-peer file-sharing web application built with React, TypeScript, Tailwind CSS, WebRTC DataChannels, and an in-memory Node.js + Socket.IO signaling server. Files stream directly between sender and receiver browsers over DTLS-encrypted WebRTC DataChannels without accounts or cloud file storage.

---

## Architecture Overview

- **Frontend (`src/`)**: React + Vite + TypeScript SPA with drag-and-drop staging, file type previews, 8-character transfer codes, QR code generation & camera/image QR scanning (`qrcode` + `jsqr`), real-time per-file & total transfer progress, smoothed speed & ETA, cancel/retry controls, and browser refresh recovery notices.
- **Signaling Server (`server/`)**: Standalone Node.js + Express + Socket.IO server that coordinates WebRTC SDP/ICE signaling and ephemeral 8-character session metadata strictly **in memory**.
  - Never stores or relays file contents (`INVALID_METADATA` blocks payload fields).
  - Enforces sender approval (`session:approve` / `session:reject`), per-session 64-hex authorization tokens (`crypto.timingSafeEqual`), role checks (`sender` offer / `receiver` answer), session locking (`SESSION_LOCKED`), rate limits, and automatic TTL expiration cleanup.
- **Peer Transport**: WebRTC `RTCDataChannel` (`ordered: true`, 64 KB binary chunking, `bufferedAmountLowThreshold` backpressure handling, and exact per-file byte length verification).

---

## Local Development

### Option A: Split Frontend + Backend (Mirrors Vercel + Render)

1. **Start the Signaling Server (`http://localhost:4000`)**:
   ```bash
   cd server
   cp .env.example .env
   npm install
   npm run dev
   ```
2. **Start the Frontend (`http://localhost:3000`)** in a separate terminal from the project root:
   ```bash
   cp .env.example .env
   # Set VITE_SIGNALING_URL=http://localhost:4000 in .env
   npm install
   npx vite --port 3000
   ```

### Option B: Integrated Dev Server (`http://localhost:3000`)

From the project root:
```bash
npm install
npm run dev
```
This runs `server.ts` on port `3000`, serving Vite middleware and Socket.IO from the same origin (`VITE_SIGNALING_URL` can remain empty).

---

## Production Deployment

DropLink uses a split production topology:
1. **Frontend** deployed as a static Vite SPA on **Vercel**.
2. **Signaling Backend** deployed as a Web Service on **Render** (from the `server/` directory).

### Step 1: Deploy the Signaling Server on Render

Create a new **Web Service** on Render connected to your repository (or use the included `render.yaml` Blueprint) with these exact settings:

| Setting | Value |
| --- | --- |
| **Root Directory** | `server` |
| **Runtime** | `Node` (Node 20+) |
| **Build Command** | `npm install && npm run build` |
| **Start Command** | `npm start` |
| **Health Check Path** | `/health` |

#### Render Environment Variables

| Variable | Required | Example / Recommended Value |
| --- | --- | --- |
| `NODE_ENV` | Yes | `production` |
| `REQUIRE_HTTPS_IN_PROD` | Yes | `true` |
| `CORS_ORIGIN` | Yes | `https://your-app.vercel.app` (comma-separated if using custom domains; no wildcard `*`) |
| `STUN_URLS` | Yes | `stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302` |
| `TURN_URLS` | Strongly Recommended | `turn:relay.example.com:3478,turns:relay.example.com:5349?transport=tcp` |
| `TURN_USERNAME` | If TURN enabled | Your TURN provider username |
| `TURN_CREDENTIAL` | If TURN enabled | Your TURN provider credential/password |
| `SESSION_TTL_MS` | Optional | `900000` (15 minutes) |
| `CLEANUP_INTERVAL_MS` | Optional | `30000` (30 seconds) |
| `RATE_LIMIT_WINDOW_MS` | Optional | `60000` |
| `RATE_LIMIT_MAX_REQUESTS` | Optional | `60` |
| `SOCKET_MAX_CONNECTIONS_PER_IP` | Optional | `15` |
| `SOCKET_MAX_JOIN_ATTEMPTS_PER_MIN` | Optional | `12` |
| `SOCKET_MAX_EVENTS_PER_MIN` | Optional | `180` |
| `MAX_SIGNAL_BUFFER_BYTES` | Optional | `65536` |
| `LOG_LEVEL` | Optional | `info` |

> **Important Note on Render Free Tier**: Render's free Web Service tier spins down after 15 minutes of inactivity, causing cold-start delays (~30–50s) and dropping active in-memory sessions when the instance sleeps. Use Render's Starter tier (or keep-alive) for reliable production availability. Also do not scale horizontally beyond 1 instance without a shared session/Socket.IO adapter, because sessions are stored in single-process memory.

---

### Step 2: Deploy the Frontend on Vercel

Import the repository into **Vercel** (`vercel.json` is pre-configured):

| Setting | Value |
| --- | --- |
| **Root Directory** | `.` (Repository Root) |
| **Framework Preset** | `Vite` |
| **Build Command** | `npm run build` |
| **Output Directory** | `dist` |

#### Vercel Environment Variables

| Variable | Value |
| --- | --- |
| `VITE_SIGNALING_URL` | `https://your-signaling-service.onrender.com` (exact Render HTTPS URL, no trailing slash) |

After Vercel assigns your production URL (and any custom domain), verify that exact origin is listed in **`CORS_ORIGIN`** on Render (e.g., `https://droplink.vercel.app,https://droplink.yourdomain.com`) and redeploy Render if changed.

---

## CORS & HTTPS / WSS Security Configuration

- **HTTPS / WSS Enforcement**:
  - Vercel serves the frontend over HTTPS automatically (required by browsers for `navigator.mediaDevices.getUserMedia` camera QR scanning and `navigator.clipboard`).
  - `src/services/signalingClient.ts` automatically upgrades Socket.IO connections to `wss://` when the page or `VITE_SIGNALING_URL` uses `https://`.
  - Render terminates TLS at its reverse proxy and forwards `X-Forwarded-Proto`. With `app.set('trust proxy', 1)` and `REQUIRE_HTTPS_IN_PROD=true`, `server/src/app.ts` redirects plain `http://` requests with `308 Permanent Redirect` to `https://`.
- **Strict CORS Allowlist**:
  - Wildcard `*` is explicitly stripped by `server/src/config/env.ts`.
  - Origins are normalized via `new URL(...).origin`, preventing trailing-slash mismatches.
  - Both Express HTTP endpoints (`/health`, `/api/ice-config`) and the Socket.IO handshake enforce `CORS_ORIGIN`.

---

## STUN / TURN Configuration Instructions

STUN servers discover public IP/port mappings for peers behind standard home/office NATs, while **TURN relay servers** are essential when either sender or receiver is on a symmetric NAT, cellular carrier (4G/5G), or strict corporate/university firewall.

1. Choose a TURN service (e.g., **Metered TURN**, **Twilio Network Traversal**, **Cloudflare Calls TURN**, or self-hosted **coturn** with TLS on port `5349`/`443`).
2. Set the variables on your **Render** signaling service (never put TURN credentials in `VITE_*` frontend variables):
   ```env
   STUN_URLS=stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302
   TURN_URLS=turn:global.relay.metered.ca:80,turn:global.relay.metered.ca:443?transport=tcp,turns:global.relay.metered.ca:443?transport=tcp
   TURN_USERNAME=your-turn-username
   TURN_CREDENTIAL=your-turn-credential
   ```
3. Verify `/api/ice-config` returns both the STUN entry and the TURN entry (with `Cache-Control: no-store`) when requested from your Vercel origin:
   ```bash
   curl -H "Origin: https://your-app.vercel.app" https://your-signaling-service.onrender.com/api/ice-config
   ```

---

## Verification & Pre-Launch Test Checklist

### Automated Verification Commands

```bash
# Frontend TypeScript check & production bundle
npm run lint && npm run build

# Backend TypeScript check & production bundle
npm --prefix server run lint && npm --prefix server run build
```

### Live Peer-to-Peer Verification (Required Before Declaring Production-Ready)

Because real WebRTC NAT traversal, camera hardware permissions, and cross-network TURN relaying cannot be fully substituted by single-host signaling tests, execute this manual verification matrix on your deployed Vercel + Render URLs before public launch:

- [ ] **Two Separate Browsers (Same Machine)**: Chrome ↔ Firefox or Chrome ↔ Safari transfer completes with exact file byte size and checksum (`sha256sum` / `shasum -a 256` match).
- [ ] **Two Different Devices (Cross-Network)**: Desktop (Wi-Fi) ↔ Mobile (5G/LTE) via QR scan & manual code entry.
- [ ] **Small & Large Payloads**: Verify tiny text/image files (<100 KB), multi-file batches (e.g., 5+ files), and large files (>250 MB) for backpressure stability and accurate speed/ETA metrics.
- [ ] **Transfer Cancellation**: Cancel from Sender and cancel from Receiver mid-transfer; verify clean UI state and session closure.
- [ ] **Network Interruption**: Toggle airplane mode / Wi-Fi mid-transfer; verify 3.5s grace period / failure notice and clean retry capability.
- [ ] **TURN Relay Verification**: Test behind a restrictive NAT/cellular network (or temporarily test with `iceTransportPolicy: 'relay'` in browser DevTools / test environment) to confirm TURN credentials relay traffic properly.
