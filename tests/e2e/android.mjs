/**
 * Parcours complet de l'appli Android de Kevspire sur un vrai Android (émulateur de la CI ou
 * téléphone branché en USB) : installation, démarrage, polices embarquées, pont natif, menus au
 * doigt (réglages, atelier, bestiaire, niveaux), présentation du niveau 1, tourelle posée au doigt
 * sur un balcon, bouton retour (menus, menu de construction, pause en pleine partie, titre),
 * arrière-plan (partie en pause), paysage, cadence d'images, « Quitter » au doigt, puis sortie.
 *
 * Lancer : npm run mobile:test -- [chemin/vers/app.apk]
 * (APK de debug par défaut : il autorise l'inspection de la WebView par adb)
 */
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync } from 'node:fs';
import { back, check, diag, finish, homeAndBack, inForeground, launch, measureFps, MIN_FPS, OUT, rotate, screenPoint, shot, sh, sleep, tapOn, until, VERSION } from './android-kit.mjs';

const APK = process.argv[2] || 'android/app/build/outputs/apk/debug/app-debug.apk';
const ecran = (nom) => window.__kevspire?.app?.screen === nom;
const visible = (id) => !!document.querySelector(`[data-testid="${id}"]`);
const absent = (id) => !document.querySelector(`[data-testid="${id}"]`);

/** Bouton retour, puis attente de l'état attendu. */
async function retourVers(page, libelle, fn, arg = null) {
  await back();
  if (await until(page, libelle, fn, 8000, arg)) check(true, libelle);
  else await diag(libelle);
}

/** Toucher qui ouvre quelque chose ; recommencé si l'émulateur lent l'a avalé. */
async function ouvrir(page, sel, libelle, fn, arg) {
  for (let essai = 1; essai <= 3; essai++) {
    // Corrigé : si le toucher précédent a agi (le bouton a disparu) mais que l'écran tarde, on
    // l'attend au lieu de retoucher un bouton qui n'existe plus (faux échec « absent » en CI).
    if (essai > 1 && !(await page.evaluate((s) => !!document.querySelector(s), sel))) {
      if (await page.waitForFunction(fn, arg, { timeout: 15000 }).then(() => true, () => false)) return check(true, libelle);
      break;
    }
    await tapOn(page, sel);
    if (await page.waitForFunction(fn, arg, { timeout: 5000 }).then(() => true, () => false)) return check(true, libelle);
    console.log(`      essai ${essai} : ${libelle} pas encore là`);
  }
  check(false, libelle);
  await diag(libelle);
}

/** Toucher réel sur un balcon de la tour (coordonnées données par la partie). */
async function toucherBalcon(page, slot) {
  const p = await page.evaluate((s) => window.__kevspire.session.slotScreen(s), slot);
  const q = await screenPoint(page, p.x, p.y - 10);
  await sh(`input tap ${q.x} ${q.y}`);
}

// Journal d'Android en continu dans un fichier : il reste lisible même si l'émulateur s'arrête net.
mkdirSync(OUT, { recursive: true });
const journal = createWriteStream(`${OUT}/logcat-continu.txt`);
const logcat = spawn('adb', ['logcat', '-v', 'time'], { stdio: ['ignore', 'pipe', 'ignore'] });
logcat.stdout.pipe(journal);
const finJournal = () => {
  logcat.kill();
  const lignes = readFileSync(`${OUT}/logcat-continu.txt`, 'utf8').split('\n');
  const utiles = lignes.filter((l) => /chromium|WebView|renderer|lowmem|lmkd|kill|crash|SIGSEGV|OOM|ActivityManager|Capacitor|AndroidRuntime|DEBUG|libc/i.test(l));
  console.log(`      journal continu (${lignes.length} lignes), dernières lignes utiles :\n${utiles.slice(-60).map((l) => '      | ' + l.trim()).join('\n')}`);
};

let error = null;
try {
  const t0 = Date.now();
  const page = await launch(APK);
  await until(page, 'le jeu démarre', () => window.__kevspire?.app?.screen === 'title' && !!document.querySelector('[data-testid="jouer"]'), 60000);
  check(true, `appli ouverte et écran titre affiché en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  // Charge les polices depuis les fichiers de l'appli (elles ne sont lues qu'à leur premier usage).
  const POLICES = ['Mochiy Pop One', 'Nunito'];
  await page.evaluate(() => Promise.all(['400 20px "Mochiy Pop One"', '800 20px Nunito'].map((f) => document.fonts.load(f))).then(() => document.fonts.ready)).catch(() => {});
  check(await page.evaluate((noms) => noms.every((n) => [...document.fonts].some((f) => f.family.replace(/"/g, '') === n && f.status === 'loaded')), POLICES), 'polices embarquées chargées (hors ligne)');
  check(await page.evaluate(() => window.Capacitor?.isNativePlatform() && document.documentElement.classList.contains('natif')), 'pont natif Capacitor actif');
  check((await sh('logcat -d -s Capacitor/Console:*')).includes(`KEVSPIRE natif prêt v${VERSION}`), `plugin App branché (journal : « natif prêt v${VERSION} »)`);
  check(await page.evaluate(() => !navigator.serviceWorker?.controller), "pas de service worker dans l'appli (fichiers déjà embarqués)");
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'portrait : aucun débordement horizontal');
  await shot('1-titre');

  // Réglages, atelier, bestiaire et niveaux au doigt ; le retour ramène au titre sans quitter l'appli.
  for (const [id, nom] of [['reglages', 'settings'], ['atelier', 'atelier'], ['bestiaire', 'bestiaire'], ['jouer', 'levels']]) {
    await ouvrir(page, `[data-testid="${id}"]`, `${nom} au toucher`, ecran, nom);
    await retourVers(page, `retour sur « ${nom} » : on revient au titre`, ecran, 'title');
  }

  // Niveau 1 : présentation (le retour la ferme, comme Échap), puis la partie.
  await ouvrir(page, '[data-testid="jouer"]', 'carte des niveaux', ecran, 'levels');
  await shot('2-niveaux');
  await ouvrir(page, '[data-testid="niveau-1"]', 'niveau 1 lancé, présentation de Lumi', visible, 'dialogue');
  await shot('3-presentation');
  await retourVers(page, 'retour sur la présentation : elle se ferme', absent, 'dialogue');
  if (!(await until(page, 'partie en cours', () => window.__kevspire?.app?.screen === 'jeu' && !!window.__kevspire.session && !document.querySelector('[data-testid="dialogue"]'), 10000))) throw new Error("la partie n'a pas commencé");
  await sleep(1200);

  // Menu de construction au doigt sur un balcon ; le retour le ferme ; puis une baliste posée (deux appuis).
  let menu = false;
  for (let essai = 1; essai <= 3 && !menu; essai++) {
    await toucherBalcon(page, 1);
    menu = await page.waitForFunction(() => !!document.querySelector('[data-testid="construire-baliste"]'), null, { timeout: 5000 }).then(() => true, () => false);
  }
  check(menu, 'balcon touché : menu radial des tourelles');
  await shot('4-construction');
  await retourVers(page, 'retour sur le menu de construction : il se ferme', absent, 'menu-construction');
  for (let essai = 1; essai <= 3 && !(await page.evaluate(() => !!window.__kevspire.session.state.slots[1])); essai++) {
    if (!(await page.evaluate(() => !!document.querySelector('[data-testid="construire-baliste"]')))) {
      await toucherBalcon(page, 1);
      await page.waitForFunction(() => !!document.querySelector('[data-testid="construire-baliste"]'), null, { timeout: 5000 }).catch(() => {});
    }
    await tapOn(page, '[data-testid="construire-baliste"]');
    await sleep(500);
    if (await page.evaluate(() => !!document.querySelector('[data-testid="construire-baliste"]'))) await tapOn(page, '[data-testid="construire-baliste"]');
    await sleep(800);
  }
  const tour = await page.evaluate(() => window.__kevspire.session.state.slots[1]);
  if (!check(tour?.kind === 'baliste', `baliste posée au doigt sur le balcon (${JSON.stringify(tour)})`)) await diag('construction');
  await shot('5-tourelle');

  const fps = await measureFps(page);
  check(fps >= MIN_FPS, `cadence en partie : ${fps.toFixed(0)} images/s (minimum ${MIN_FPS} sur l'émulateur sans carte graphique)`);

  // Bouton retour en pleine partie : pause (l'appli ne se ferme pas) ; une deuxième fois : on rejoue.
  await page.waitForFunction(() => !document.querySelector('[data-testid="menu-construction"], [data-testid="fiche-tourelle"]'), null, { timeout: 5000 }).catch(() => {});
  await retourVers(page, "retour en pleine partie : pause (l'appli ne se ferme pas)", visible, 'pause-modale');
  await shot('6-pause');
  await retourVers(page, 'retour sur la pause : la partie reprend', absent, 'pause-modale');

  // Arrière-plan (bouton accueil) : la partie se met en pause.
  await homeAndBack();
  await sleep(1500);
  const pause = await page.evaluate(() => !!document.querySelector('[data-testid="pause-modale"]'));
  if (!check(pause, `après un passage en arrière-plan : partie en pause (${pause})`)) await diag('après accueil');

  // Paysage (téléphone tenu à l'horizontale) : la fenêtre de pause tient entière à l'écran.
  await rotate(page, 1);
  const land = await page.evaluate(() => {
    const m = document.querySelector('[data-testid="pause-modale"] .modale')?.getBoundingClientRect();
    return { w: innerWidth, h: innerHeight, landscape: innerWidth > innerHeight, overflow: document.documentElement.scrollWidth > innerWidth + 1, pause: !!m && m.left >= -1 && m.right <= innerWidth + 1 && m.top >= -1 && m.bottom <= innerHeight + 1 };
  });
  check(land.landscape && !land.overflow && land.pause, `paysage : fenêtre de pause entière à l'écran (${JSON.stringify(land)})`);
  await shot('7-paysage');
  await rotate(page, 0);

  // « Quitter » au doigt : carte des niveaux. Juste après le retour en portrait, le premier toucher
  // peut tomber à côté (écran qui se réajuste) : on vérifie où il a mené et on recommence au besoin.
  await sleep(1500);
  let surCarte = false;
  for (let essai = 1; essai <= 3 && !surCarte; essai++) {
    if (await page.evaluate(() => !document.querySelector('[data-testid="quitter"]'))) {
      await back();
      await page.waitForFunction(() => !!document.querySelector('[data-testid="quitter"]'), null, { timeout: 8000 }).catch(() => {});
    }
    await tapOn(page, '[data-testid="quitter"]');
    surCarte = await page.waitForFunction(() => window.__kevspire.app.screen === 'levels', null, { timeout: 6000 }).then(() => true, () => false);
    if (!surCarte) console.log(`      essai ${essai} : ${JSON.stringify(await page.evaluate(() => ({ ecran: window.__kevspire.app.screen, w: innerWidth, h: innerHeight })))}`);
  }
  check(surCarte, '« Quitter » au doigt depuis la pause : carte des niveaux');
  await retourVers(page, 'retour sur la carte : écran titre', ecran, 'title');
  await sleep(800);
  await back();
  await sleep(2500);
  if (!check(!(await inForeground()), "retour depuis le titre : l'appli se ferme")) await diag('retour au titre');
  logcat.kill();
} catch (e) {
  error = e;
  finJournal();
}
await finish(error);
