# StreamDrill — Java Stream API Daily Drill & Compiler Trainer

Zero-sign-in Java Stream API daily practice platform with real Java compilation (`javac` + `java`), Stream-Only Gate, SM-2 spaced repetition, and a strict zero-autocomplete Monaco Editor.

## Local Development

### Prerequisites
- **Node.js 20+**
- **JDK 21+** (`javac` & `java` on `PATH`, `JAVA_HOME`, or Homebrew OpenJDK)

### Option 1: Vercel Services Local Dev
```bash
npm run install:all
npx vercel dev
```

### Option 2: Standalone Terminals
```bash
# 1. Install dependencies (server + client)
npm run install:all

# 2. Verify local JDK & all 25 seeded Stream problems (optional)
npm run verify:problems

# 3. Terminal 1 — Start Express + SQLite + Local JDK backend (port 4000)
npm run dev:server

# 4. Terminal 2 — Start React + Vite + Monaco frontend (port 5173)
npm run dev:client
```

Open `http://localhost:5173`.

## Deploying to Vercel (Multi-Service Project)

Configured via root `vercel.json` using **Vercel Services**:
- **`client` service** (`root: "client"`, `framework: "vite"`) — serves the React + Monaco SPA on `/(.*)`.
- **`server` service** (`root: "server"`, `framework: "express"`, `entrypoint: "index.js"`) — serves REST endpoints on `/api/(.*)`.
- **Java Compilation on Vercel:** Automatically uses local JDK when installed, or remote OpenJDK 25 (Codapi, with Wandbox OpenJDK 21 fallback) on Vercel while preserving the Stream-Only Gate and JSON test harness.
- **SM-2 Progress Persistence:** Locally uses SQLite (`better-sqlite3`, listed under `optionalDependencies`); on Vercel serverless, SM-2 schedules, streaks, and unlocked solutions persist in browser `localStorage`.

### Deploy Steps
1. Push repository to GitHub and import into Vercel (Root Directory = `.`).
2. Or deploy from CLI:
   ```bash
   npx vercel --prod
   ```

## Keyboard Shortcuts
- `Ctrl+Enter` (`Cmd+Enter` on macOS): **Run Code** (sample tests + optional custom input)
- `Ctrl+Shift+Enter` (`Cmd+Shift+Enter` on macOS): **Submit Solution** (all sample + hidden edge-case tests + SM-2 update)
- `Ctrl+Space`: Explicitly unbound (zero-autocomplete training mode)
