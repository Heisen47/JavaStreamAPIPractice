import app from './app.js';
import { getStore } from './db/database.js';
import { resolveJavaToolchain } from './services/javaRunner.js';

const PORT = Number(process.env.PORT || 4000);

// Only bind a local port outside Vercel's serverless runtime
if (!process.env.VERCEL) {
  app.listen(PORT, async () => {
    try {
      const [store, jdk] = await Promise.all([getStore(), resolveJavaToolchain()]);
      console.log(
        `[StreamTrainer API] Listening on http://localhost:${PORT} (${store.getProblemCount()} problems, storage=${store.mode})`
      );
      console.log(
        `[StreamTrainer JDK] Ready: ${jdk.version} (mode=${jdk.mode}${jdk.javacPath ? `, ${jdk.javacPath}` : ''})`
      );
    } catch (err) {
      console.warn(`[StreamTrainer] Startup warning: ${err.message}`);
    }
  });
}

export default app;
