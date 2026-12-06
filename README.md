# StreamDrill — Java Stream API Daily Drill & Compiler Trainer

Zero-sign-in Java Stream API daily practice platform with real Java compilation (`javac` + `java`), Stream-Only Gate, SM-2 spaced repetition, and a strict zero-autocomplete Monaco Editor.

## Local Development

### Prerequisites
- **Node.js 20+**
- **JDK 21+** (`javac` & `java` on `PATH`, `JAVA_HOME`, or Homebrew OpenJDK)

### Quick Start
```bash
# 1. Install dependencies (root + server + client)
npm run install:all

# 2. Verify local JDK & all 15 seeded Stream problems (optional)
npm run verify:problems

# 3. Terminal 1 — Start Express + SQLite + Local JDK backend (port 4000)
npm run dev:server

# 4. Terminal 2 — Start React + Vite + Monaco frontend (port 5173)
npm run dev:client
```

Open `http://localhost:5173`.

## Deploying to Vercel (All-in-One)

This repository is pre-configured for zero-config Vercel deployment via `vercel.json` and `api/index.js`:
- **Frontend:** Built from `client/` into `client/dist`.
- **API:** Express backend runs at `/api/*` via `api/index.js`.
- **Java Compilation on Vercel:** Because Vercel's Node.js runtime does not ship JDK 21, `server/services/javaRunner.js` automatically detects the missing local JDK and executes Java 21+ code remotely via Codapi (`OpenJDK 25`, with Wandbox `OpenJDK 21` fallback) while keeping the exact same Stream-Only Gate and JSON test harness.
- **SM-2 Progress Persistence:** Locally stored in SQLite (`better-sqlite3`); on Vercel serverless, SM-2 schedules, streaks, and unlocked solutions persist cleanly in browser `localStorage`.

### Deploy Steps
1. Push your repo to GitHub (make sure `node_modules/`, `client/dist/`, and `server/data/*.db*` are untracked).
2. Import the repository in **Vercel** — leave **Root Directory** as `.` (Vercel reads `vercel.json` automatically).
3. Or deploy from the CLI:
   ```bash
   npx vercel --prod
   ```

## Keyboard Shortcuts
- `Ctrl+Enter` (`Cmd+Enter` on macOS): **Run Code** (sample tests + optional custom input)
- `Ctrl+Shift+Enter` (`Cmd+Shift+Enter` on macOS): **Submit Solution** (all sample + hidden edge-case tests + SM-2 update)
- `Ctrl+Space`: Explicitly unbound (zero-autocomplete training mode)
