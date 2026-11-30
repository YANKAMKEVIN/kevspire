import { defineConfig, devices } from '@playwright/test';

// Port réglable (machine partagée, plusieurs serveurs en parallèle) : PW_PORT=5643 npm run e2e
const port = Number(process.env.PW_PORT ?? 4317);

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 240_000,
  // Captures de référence : une seule image par projet (pas de suffixe de plateforme).
  snapshotPathTemplate: '{testDir}/captures/{projectName}/{arg}{ext}',
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled', caret: 'hide', scale: 'css' } },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'off',
    // En local (conteneur), on réutilise le Chromium préinstallé ; en CI, celui de Playwright.
    // Rendu du texte sans hinting : les captures de référence ne dépendent pas des réglages de police de la machine.
    launchOptions: {
      args: ['--font-render-hinting=none'],
      ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
    },
  },
  webServer: {
    command: `npx vite preview --port ${port} --strictPort`,
    port,
    // Jamais un serveur déjà lancé : sur une machine partagée, ce pourrait être un autre jeu.
    reuseExistingServer: false,
  },
  projects: [
    // Le jeu est pensé pour le téléphone : tout tourne sur un Pixel 7 émulé…
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testIgnore: /clavier|bureau/ },
    // … sauf le jeu au clavier et les captures d'écran d'ordinateur.
    { name: 'bureau', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } }, testMatch: /clavier|bureau/ },
  ],
});
