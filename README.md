# Kevspire — la tour des lucioles

Tower defense **vertical** original, pensé pour le téléphone et le doigt.

Dans l'Archipel des Brises, la Flèche est une tour vivante qui **grandit d'un étage après chaque vague**. À son sommet brille le Cœur d'Aube. La nuit, les Brumâmes (créatures d'encre et de brume) arrivent **de partout** : elles escaladent les murs des deux côtés, foncent depuis le ciel, ou creusent sous l'île pour surgir à mi-hauteur.

## Jouer

```bash
npm install
npm run dev        # puis ouvrir l'adresse affichée (aussi depuis un téléphone sur le même réseau : npm run dev -- --host)
```

- **Accueil** : un seul gros bouton sous le pouce (« Jouer », puis « Niveau N » ou « Reprendre ») lance la partie en un toucher ; niveaux, atelier, bestiaire et réglages sont quatre petits boutons en bas d'écran.
- **Premier niveau guidé** : une main fantôme désigne le balcon, la Baliste, puis le bouton de vague (cible éclairée, reste assombri). On touche à travers elle ; elle s'efface pour de bon dès la première tourelle posée et la première vague lancée.
- **Toucher un balcon** : menu radial des 5 tourelles. Premier appui = aperçu (portée + fiche), second appui = construction.
- **Toucher une tourelle** : améliorer (3 niveaux) ou revendre (70 %).
- **Glisser** : faire défiler la tour. Molette sur ordinateur.
- **Éclat d'aube** : touche le bouton puis la zone à frapper (étourdit et brûle). **Rafale** : fait redescendre les grimpeurs d'un étage et repousse les volants.
- **Appeler la vague en avance** rapporte de l'or.
- **Pause › Exporter le rejeu** (ou en fin de partie) : télécharge un petit fichier qui rejoue la partie à l'identique, à joindre à un signalement de bug. **Réglages › Rejeux › Ouvrir un rejeu** le vérifie (fidèle, divergent ou refusé) et permet de **revoir la partie** à l'écran, sans toucher à la progression.
- **Au clavier** (ordinateur), sans souris : `←` `→` parcourent les balcons (le menu s'ouvre, `Tab` et `Entrée` pour choisir, deux fois `Entrée` pour construire), `↑` `↓` font défiler, `V` appelle la vague, `1` vise l'Éclat (réticule au centre, `Entrée` frappe), `2` lance la Rafale, `F` change la vitesse, `P` ou `Échap` met en pause. Les fenêtres gardent le focus (`Tab` boucle dedans) et `Échap` ferme ce qui peut l'être. L'aide-mémoire est dans la pause.
- **À la manette** (disposition standard, ordinateur ou téléphone) : dans les menus et les fenêtres, la croix (ou le stick gauche) passe d'un bouton à l'autre, `A` valide, `B` revient (comme Échap ou le bouton retour d'Android) ; les curseurs de volume se règlent à gauche et à droite. En partie : croix `◀` `▶` pour les balcons (le menu de tourelle prend alors la croix), `LB` `RB` balcon précédent/suivant même menu ouvert, `▲` `▼` pour défiler, `X` appelle la vague, `Y` change la vitesse, `LT` vise l'Éclat (`A` frappe au réticule), `RT` lance la Rafale, `Start` met en pause ou reprend. L'anneau de focus suit la manette ; l'aide-mémoire de la manette s'affiche dans la pause dès qu'elle a servi.
- Après chaque vague, **choisis le nouvel étage** parmi 3 : Atelier (+25 % de cadence), Belvédère (+18 % de portée), Rempart de ronces (grimpeurs ralentis), Comptoir (+20 or par vague), Sanctuaire (+1 vie par vague).

### Contenu

| | |
|---|---|
| Tourelles | Baliste, Cloche de givre, Mortier à braises, Phare (rayon qui chauffe), Bobine d'orage (éclair en chaîne), 3 niveaux chacune |
| Brumâmes | Grignot, Papillombre, Carapace, Fouisseur, Moucheron d'essaim, Planeur spectral (endort les tourelles), Mère-Brume (boss) |
| Campagne | 9 niveaux sur 3 ambiances (Crépuscule, Nuit, Orage d'aube), étoiles, bestiaire |
| Méta | Atelier : 6 améliorations permanentes payées en éclats d'aube |
| Rejouabilité | Ascension infinie (record sauvegardé) |

## Appli Android

APK installable (Capacitor), plein écran, icône (la Flèche et son Cœur d’Aube) et écran de démarrage tirés des illustrations du jeu. L’APK se télécharge depuis le téléphone : <https://github.com/yankamkevin/kevspire/releases/latest/download/kevspire.apk> (l’ouvrir, puis autoriser l’installation).

- Bouton retour : en partie, il fait comme Échap (ferme le menu de tourelle ou la fenêtre, sinon ouvre la pause) ; dans les menus, il ramène au titre ; il ne quitte l’appli que depuis le titre.
- Quand l’appli passe derrière, la partie se met en pause, le son se coupe et la boucle d’affichage s’arrête.
- Tout est embarqué, polices comprises : l’appli marche hors ligne.

La CI (`.github/workflows/android.yml`) construit l’APK, le fait jouer au doigt sur un émulateur Android (`tests/e2e/android.mjs` : réglages, atelier, bestiaire, niveaux, présentation, baliste posée au doigt, pause, arrière-plan, paysage, « Quitter ») puis le publie dans les Releases à chaque fusion. Signature : secrets `ANDROID_KEYSTORE_BASE64` et `ANDROID_KEYSTORE_PASSWORD`, créés par `bash mobile/creer-cle.sh`.

## Appli iOS

Le même jeu existe en appli iPhone et iPad (Capacitor), construite et lancée sur un simulateur iPhone à chaque PR (`.github/workflows/ios.yml`, `tests/e2e/ios.mjs`).

- **Usages d'iOS** : plein écran sans barre d'état, indicateur d'accueil discret (un premier glisser du bas ne quitte pas la partie par mégarde), interface hors de l'encoche et de la barre d'accueil (`env(safe-area-inset-*)`), pas de rebond de la page. Le **glisser depuis le bord gauche** fait ce que fait le bouton retour d'Android ; l'appli ne se ferme jamais d'elle-même (règle de l'App Store). En arrière-plan, la partie se met en pause.
- **Icône et démarrage** : `npm run mobile:icones-ios` (même source que l'icône Android).
- **Version** : `npm run mobile:ios` reprend la version de `package.json` (et le numéro de build, comme le versionCode d'Android).

```bash
npm run mobile:ios      # jeu construit -> ios/ (Mac avec Xcode pour la suite)
open ios/App/App.xcodeproj
```

**Ce qu'il reste à faire de ton côté (Kevin)** : sans compte Apple Developer (99 $ par an), l'appli n'est pas signée ; elle tourne sur le simulateur mais ne s'installe ni sur un vrai iPhone, ni sur TestFlight, ni sur l'App Store. Avec le compte, il faudra créer l'identifiant `dev.kevin.kevspire` dans App Store Connect et ajouter aux secrets du dépôt le certificat de distribution et une clé d'API App Store Connect ; la CI pourra alors publier sur TestFlight.

## Qualité

| Commande | Rôle |
|---|---|
| `npm run typecheck` | TypeScript strict (`noUncheckedIndexedAccess`, etc.) |
| `npm run lint` | ESLint, fichiers limités à 400 lignes (pas de fichier-dieu) |
| `npm test` | 299 tests Vitest (dont l'interface sous happy-dom), dont **la campagne entière jouée par le bot**, son **rejeu à l'identique**, le **guidage du premier geste**, les **textes de fin de partie** et la **palette** (contrastes, simulation des trois daltonismes) |
| `npm run balance` | Audit d'équilibrage headless : chaque niveau gagné par le bot sur 5 graines, perdu par un joueur passif ou paresseux (`-- --check` échoue sinon, lancé en CI). `-- 9 --graines=50` : balayage plus large, pour information |
| `npm run e2e` | Playwright sur un Pixel 7 émulé : parcours joueur, **gestes tactiles réels** (poser, améliorer, vendre, faire défiler), onglet caché, résolution plafonnée, campagne complète dans le vrai jeu, **export, vérification et visionnage d'un rejeu**, **mesure de perf** (travail par image et allocations pendant le niveau 9, chiffres dans `test-results/perf.json`), **partie entière au clavier**, **à la manette** (manette simulée), **petits téléphones et paysage** (320 px, 360 px, Pixel 7 couché : boutons ≥ 44 px, rien de coupé), la **grille top 10** (`tests/e2e/grille.spec.ts`, voir plus bas) et **18 captures de référence** (14 écrans sur téléphone, 4 sur ordinateur, dans `tests/e2e/captures/` ; le canvas vivant est masqué, on compare l'interface). `PW_PORT` pour changer de port ; le serveur est toujours lancé par Playwright sur 127.0.0.1 (jamais un serveur déjà ouvert) et un contrôle vérifie que la page servie est bien Kevspire ; `PW_CHROMIUM` pour utiliser un Chromium déjà installé |
| `npx playwright test visuel bureau --update-snapshots` | Régénère les captures après un changement visible voulu (relire les images avant de les committer) |
| `npm run verify` | Tout ce qui précède sauf l'e2e |

La CI GitHub Actions bloque sur le typage, le lint, les tests, l'audit d'équilibrage, le build et les tests de bout en bout.

## Grille top 10

Le jeu est tenu à la grille tirée de la QA des dix jeux mobiles les plus téléchargés. Ce que `tests/e2e/grille.spec.ts` mesure à chaque passage de la CI, sur le téléphone émulé :

| Point | Mesure vérifiée |
|---|---|
| Accueil | un seul bouton d'action doré, centré entre 72 et 79 % de la hauteur, au moins 240 × 52 px (412 × 915, 360 × 640 et 320 × 568) ; quatre boutons discrets en dessous |
| Avant de jouer | 2 touchers au plus entre l'accueil et le premier geste (« Jouer », puis la phrase de Lumi), premier geste en moins de 10 s |
| Premier geste | main fantôme visible, qui ne vole aucun toucher ; drapeau `tutorialDone` écrit dans la sauvegarde ; main disparue ensuite, y compris après rechargement |
| Couleurs | contraste réel de chaque texte à l'écran (pixels du fond lus sous le texte, alpha composé) d'au moins 4,5:1, des menus à la fin de partie |
| Cibles | tout bouton visible fait au moins 44 × 44 px ; le cercle éclairé d'un balcon est exactement la zone qui répond au doigt |
| Victoire | 8 titres qui varient, phrase qui nomme la performance, éléments en file toutes les 300 ms (d'un seul coup si le système demande moins de mouvement), prochaine récompense en dernier |
| Défaite | courte, elle dit à quelle vague et par quelle Brumâme le Cœur est tombé, avec la règle à retenir ; « Réessayer » relance en un toucher |

Les modules purs correspondants : `game/guide.ts` (quoi désigner selon l'état), `meta/praise.ts` (titres, performance, raison d'une défaite, récompense suivante), `meta/home.ts` (action du gros bouton). La palette est vérifiée par `tests/unit/palette.test.ts` : une seule couleur d'action (l'or), aucune information portée par la couleur seule, et au moins ΔE 10 entre deux couleurs qui portent une règle, en protanopie, deutéranopie et tritanopie.

## Architecture

```
src/
  core/      types partagés, RNG déterministe sérialisable, maths
  data/      données pures : tourelles, Brumâmes, étages, niveaux, géométrie
  sim/       simulation déterministe à pas fixe, sans DOM (testable et rejouable)
  bot/       joueur automatique qui n'utilise que les commandes du joueur
  meta/      étoiles, éclats, améliorations de l'atelier, action de l'accueil, textes de fin de partie
  save/      sauvegarde versionnée : migrations, somme de contrôle FNV-1a, copie de secours, nettoyage
  render/    rendu Canvas 2D : caméra verticale, tour, Brumâmes, particules en réserve, effets
  audio/     musique générative et sons synthétisés en WebAudio (aucun fichier audio)
  ui/        écrans et HUD en DOM, menu radial, fenêtres, main fantôme du premier geste
  game/      session de jeu : boucle, entrées tactiles, tutoriel du niveau 1, liaison simulation ↔ rendu ↔ interface
```

- **Simulation** : état 100 % JSON (reprise de partie exacte), pas fixe de 1/60 s, événements consommés par le rendu et l'audio.
- **Rejeu déterministe** (`sim/replay.ts`) : chaque commande du joueur est une donnée horodatée en pas de simulation ; `playReplay` rejoue une partie depuis son état de départ et `verifyReplay` compare l'empreinte finale. La session en cours expose son journal (`window.__kevspire.session.replay`) ; le fichier exporté (`save/replayFile.ts`) est validé champ par champ à la relecture (fichier abîmé, trafiqué, trop long : refusé ou signalé, jamais de plantage).
- **Sauvegarde** : enveloppe `{sum, data}`, migrations v1 → v2 → v3 testées (la v3 active le drapeau du tutoriel : un joueur qui a déjà joué ne voit pas la main fantôme), repli automatique sur la copie de secours, partie en cours sauvegardée à chaque vague et validée champ par champ à la lecture (`save/runCheck.ts`), sauvegarde illisible mise en quarantaine plutôt qu'écrasée, stockage plein ou indisponible géré.
- **Accessibilité** : tout se joue au doigt, au clavier ou à la manette (`input/gamepad.ts` lit les boutons sans allocation, `game/pad.ts` les traduit en commandes du clavier) ; fenêtres en dialogue nommé avec focus gardé, anneau de focus visible au clavier et à la manette seulement, boutons de réglage avec état annoncé (`aria-pressed`), animations coupées si le système demande moins de mouvement.
- **Perf mobile** : réserves de projectiles, de Brumâmes, de particules et des événements fréquents (tirs, impacts, éclairs : aucun objet alloué par occurrence, vérifié par les tests), boucle de simulation et de rendu sans allocation par image (calque d'aide au dessin réutilisé ; le HUD ne réécrit le DOM, l'anneau de recharge compris, que si l'affichage change), halos pré-rendus, images WebP redimensionnées, résolution plafonnée et **qualité auto** qui baisse résolution et effets si le téléphone peine, pause automatique et boucle d'affichage arrêtée en arrière-plan.

## Direction artistique

Illustration peinte « crépuscule chaleureux » : bois miel, laiton et pierre crème pour la tour et les Gardiens, encre indigo et yeux cyan pour les Brumâmes. Les images ont été générées avec Codex à partir d'une bible de style commune (voir `tools/art/`), puis optimisées par `npm run assets <dossier>`.

Polices : Fraunces (titres) et Nunito (interface), embarquées.

## À décider par Kevin

Ces constats sont mesurés par le bot ; rien n'a été rééquilibré sans ton accord.

- **Niveau 9 (L'Aube ou rien)** : c'est le seul niveau serré. Sur les 5 graines de la CI, le bot gagne toujours, mais avec parfois **2 vies sur 20**. Sur un balayage de 50 graines (`npm run balance -- 9 --graines=50`), il **perd 7 parties sur 50**, toutes à la **dernière vague** (vague 8) ; les vies restantes des victoires vont de 1 à 13. Les niveaux 7 et 8 restent confortables (20 graines : 20 victoires sur 20, au moins 16 et 9 vies).
- Le bot joue une stratégie fixe et simple, pas comme un humain : c'est un signal de difficulté, pas une preuve. À toi de dire si cette dernière vague doit rester un vrai mur ou être adoucie (moins de Mère-Brume, plus d'or, une vie de plus…).

