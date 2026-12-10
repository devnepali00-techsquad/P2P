# DropLink Signaling Server

A lightweight **Node.js + Express + TypeScript + Socket.IO** signaling server for DropLink.

- Stores temporary transfer session metadata **in memory only** (`SessionStore`)
- Generates unique **8-character uppercase alphanumeric** transfer codes
- Never stores or relays uploaded file contents
- Never exposes raw Socket.IO socket IDs or other sessions' data to clients
- Coordinates WebRTC signaling (`session:create`, `session:join`, `signal:offer`, `signal:answer`, `signal:ice-candidate`) — *note: receiving or validating a code coordinates signaling only and does not guarantee a direct NAT/firewall-traversed P2P connection*

## Setup & Running Separately

### 1. Run the Backend Signaling Server

```bash
cd server
cp .env.example .env
npm install
npm run dev
```

The signaling server starts on `http://localhost:4000` (health check at `GET /health`).

For a production build:

```bash
cd server
npm run lint
npm run build
npm start
```

### 2. Run the Frontend (Separate Terminal)

From the project root directory:

```bash
npm install
npm run dev
```

The Vite React frontend runs on `http://localhost:3000`, which is permitted by the default `CORS_ORIGIN` in `server/.env.example`.

## Socket.IO Events

| Event | Direction | Purpose |
| --- | --- | --- |
| `session:create` | Client → Server (Ack) | Creates a temporary 8-char code bound to the sender socket and optional file metadata summaries (`name`, `size`, `type`). |
| `session:join` | Client → Server (Ack) | Joins an active session using an 8-char code and returns session file metadata. |
| `session:receiver-connected` | Server → Sender | Notifies the sender when a receiver joins their transfer session. |
| `signal:offer` | Sender → Server → Receiver | Relays validated WebRTC SDP offer to the paired receiver. |
| `signal:answer` | Receiver → Server → Sender | Relays validated WebRTC SDP answer to the paired sender. |
| `signal:ice-candidate` | Peer → Server → Peer | Relays validated ICE candidates between paired sender and receiver. |
| `session:peer-disconnected` | Server → Peer | Notifies the remaining peer when sender or receiver disconnects. |
| `session:expired` | Server → Participants | Emitted when an inactive session exceeds `SESSION_TTL_MS` and is cleaned up. |
| `session:leave` | Client → Server (Ack) | Explicitly leaves and cleans up the current session binding. |
