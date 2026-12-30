import { defineConfig } from '@playwright/test';

// SwiftShader flags: official Chromium pairing for headless WebGL.
// NEON_BASE_URL / PORT let tools/verify.mjs run the suite against its own
// static server instance (and tools/run-three-states.mjs against temp
// copies). PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH lets environments that
// provide a system Chromium (and block browser downloads) point Playwright
// at it; on a normal dev machine it is unset and the Playwright-bundled
// Chromium from `npx playwright install chromium` is used.
const port = Number(process.env.PORT || 4173);
const baseURL = process.env.NEON_BASE_URL || `http://127.0.0.1:${port}`;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;

export default defineConfig({
  testDir: 'tests/playwright',
  timeout: 60_000,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: 'list',
  use: {
    baseURL,
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
    launchOptions: {
      executablePath,
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader'
      ]
    }
  },
  webServer: {
    command: 'node tools/serve.mjs',
    url: `${baseURL}/reference/`,
    reuseExistingServer: true,
    timeout: 30_000,
    env: { PORT: String(port) }
  }
});
