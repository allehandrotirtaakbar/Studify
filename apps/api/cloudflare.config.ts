import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'api',
    compatibilityDate: '2026-12-07',
    entrypoint,
    env: {
      DB: bindings.d1(),
      JWT_SECRET: bindings.secret(),
      BUCKET: bindings.r2({
        name: 'studify-attachments',
      }),
    },
  },
});