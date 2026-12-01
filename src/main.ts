import '@fontsource/fraunces/700.css';
import '@fontsource/fraunces/900.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import '@fontsource/nunito/900.css';
import './ui/styles.css';
import './ui/hud.css';
import './ui/guide.css';
import { App, readLaunchOptions } from './app';
import { initNatif } from './native/natif';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
const app = new App(canvas, ui, readLaunchOptions(location.search));
void app.start();

// Appli Android : bouton retour (voir src/native/retour.ts) et passage en arrière-plan.
initNatif({ etatRetour: () => app.backState, retour: (a) => app.back(a), veille: (cache) => app.sleep(cache) });
