import { bindings, defineConfig, triggers } from 'cf/config';
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'api',
    compatibilityDate: '2026-12-07',
    entrypoint,
    // 00:00 UTC = 07:00 WIB
    triggers: [triggers.scheduled({ schedule: '0 0 * * *' })],
    // Web dan API satu alamat: /api/* ke Hono, sisanya file Vue
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*'],
    },
    env: {
      DB: bindings.d1(),
      JWT_SECRET: bindings.secret(),
      RESEND_API_KEY: bindings.secret(),
      BUCKET: bindings.r2({
        name: 'studify-attachments',
      }),
    },
  },
});