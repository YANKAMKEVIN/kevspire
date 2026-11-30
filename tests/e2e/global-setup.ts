import type { FullConfig } from '@playwright/test';

/**
 * Machine partagée : avant de lancer les tests, on s'assure que le serveur qui répond est bien
 * celui de Kevspire (et non un autre jeu lancé sur le même port).
 */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const base = config.projects[0]?.use.baseURL;
  if (!base) throw new Error('baseURL manquante dans playwright.config.ts');
  const html = await (await fetch(base)).text();
  if (!/<title>Kevspire<\/title>/.test(html)) {
    throw new Error(`${base} ne sert pas Kevspire : un autre serveur occupe ce port (choisir PW_PORT=5xxx).`);
  }
}
