import cors from 'cors';
import express from 'express';
import { getDb } from './db/database.js';
import drillsRouter from './routes/drills.js';
import problemsRouter from './routes/problems.js';
import { resolveJavaToolchain } from './services/javaRunner.js';

const PORT = Number(process.env.PORT || 4000);
const app = express();

app.use(cors());
app.use(express.json({ limit: '512kb' }));

// Initialize SQLite schema & auto-seed 15 problems on startup
const db = getDb();
const problemCount = db.prepare('SELECT COUNT(*) AS cnt FROM problems').get().cnt;

app.get('/api/health', async (req, res) => {
  try {
    const toolchain = await resolveJavaToolchain();
    res.json({
      ok: true,
      jdkVersion: toolchain.version,
      seededProblems: problemCount,
    });
  } catch (err) {
    res.status(503).json({
      ok: false,
      jdkVersion: null,
      error: err.message,
      seededProblems: problemCount,
    });
  }
});

app.use('/api/drills', drillsRouter);
app.use('/api/problems', problemsRouter);

app.use((err, req, res, _next) => {
  console.error('[Server Error]', err);
  res.status(500).json({ error: err.message || 'Internal Server Error' });
});

app.listen(PORT, async () => {
  console.log(`[StreamTrainer API] Listening on http://localhost:${PORT} (${problemCount} seeded problems)`);
  try {
    const jdk = await resolveJavaToolchain();
    console.log(`[StreamTrainer JDK] Ready: ${jdk.version} (${jdk.javacPath})`);
  } catch (err) {
    console.warn(`[StreamTrainer JDK] Warning: ${err.message}`);
  }
});
