import cors from 'cors';
import express from 'express';
import { getStore } from './db/database.js';
import drillsRouter from './routes/drills.js';
import problemsRouter from './routes/problems.js';
import { resolveJavaToolchain } from './services/javaRunner.js';

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', async (req, res) => {
    try {
      const [store, toolchain] = await Promise.all([
        getStore(),
        resolveJavaToolchain(),
      ]);
      res.json({
        ok: true,
        jdkVersion: toolchain.version,
        runnerMode: toolchain.mode,
        storageMode: store.mode,
        seededProblems: store.getProblemCount(),
      });
    } catch (err) {
      res.status(503).json({
        ok: false,
        jdkVersion: null,
        error: err.message,
      });
    }
  });

  app.use('/api/drills', drillsRouter);
  app.use('/api/problems', problemsRouter);

  app.use((err, req, res, _next) => {
    console.error('[Server Error]', err);
    res.status(500).json({ error: err.message || 'Internal Server Error' });
  });

  return app;
}

const app = createApp();
export default app;
