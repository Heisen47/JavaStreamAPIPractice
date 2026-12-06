# StreamDrill — Java Stream API Daily Drill & Compiler Trainer

Full-stack local Java Stream API trainer with a real JDK `javac`/`java` execution sandbox, Stream-Only Gate, SM-2 spaced repetition, and a strict zero-autocomplete Monaco Editor.

## Prerequisites
- **Node.js 20+**
- **JDK 21+** (`javac` & `java` on `PATH`, `JAVA_HOME`, or Homebrew OpenJDK)

## Quick Start

1. **Install dependencies (backend + frontend):**
   ```bash
   npm run install:all
   ```

2. **Verify local JDK & all 15 seeded Stream problems (optional):**
   ```bash
   npm run verify:problems
   ```

3. **Start the Express + SQLite backend (port 4000):**
   ```bash
   npm run dev:server
   ```

4. **In a second terminal, start the React + Vite frontend (port 5173):**
   ```bash
   npm run dev:client
   ```

5. Open `http://localhost:5173`.

## Keyboard Shortcuts
- `Ctrl+Enter` (`Cmd+Enter` on macOS): **Run Code** (sample tests + optional custom input)
- `Ctrl+Shift+Enter` (`Cmd+Shift+Enter` on macOS): **Submit Solution** (all sample + hidden edge-case tests + SM-2 update)
- `Ctrl+Space`: Explicitly unbound (zero-autocomplete training mode)
