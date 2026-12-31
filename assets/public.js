import { Application } from '@hotwired/stimulus';
import NavController from './controllers/components/nav_controller.js';
import PwaInstallController from './controllers/components/pwa_install_controller.js';
import './styles/global.css';
import './styles/components/mk.css';
import './styles/components/logo.css';
import './styles/site.css';

const application = Application.start();
application.register('nav', NavController);
application.register('pwa-install', PwaInstallController);

// The rest is only loaded by the pages that use it.
const others = {
  address: () => import('./controllers/site/address_controller.js'),
  agenda: () => import('./controllers/site/agenda_controller.js'),
  auth: () => import('./controllers/auth_controller.js'),
  check: () => import('./controllers/site/check_controller.js'),
  cipher: () => import('./controllers/site/cipher_controller.js'),
  count: () => import('./controllers/site/count_controller.js'),
  crew: () => import('./controllers/site/crew_controller.js'),
  desk: () => import('./controllers/site/desk_controller.js'),
  door: () => import('./controllers/site/door_controller.js'),
  'extension-stage': () => import('./controllers/components/extension_stage_controller.js'),
  install: () => import('./controllers/site/install_controller.js'),
  keep: () => import('./controllers/site/keep_controller.js'),
  lend: () => import('./controllers/site/lend_controller.js'),
  lent: () => import('./controllers/site/lent_controller.js'),
  letter: () => import('./controllers/site/letter_controller.js'),
  maker: () => import('./controllers/site/maker_controller.js'),
  move: () => import('./controllers/site/move_controller.js'),
  'pending-login': () => import('./controllers/pending_login_controller.js'),
  phrase: () => import('./controllers/site/phrase_controller.js'),
  plan: () => import('./controllers/site/plan_controller.js'),
  play: () => import('./controllers/components/play_controller.js'),
  read: () => import('./controllers/site/read_controller.js'),
  story: () => import('./controllers/site/story_controller.js'),
  seek: () => import('./controllers/site/seek_controller.js'),
  'support-chat': () => import('./controllers/support_chat_controller.js'),
  switch: () => import('./controllers/site/switch_controller.js'),
  tester: () => import('./controllers/site/tester_controller.js'),
  toasts: () => import('./controllers/components/toasts_controller.js'),
  trip: () => import('./controllers/site/trip_controller.js'),
};

for (const [name, load] of Object.entries(others)) {
  if (document.querySelector(`[data-controller~="${name}"]`)) {
    load().then((module) => application.register(name, module.default));
  }
}

/* The comb of the dark panels lights up around the pointer. */
document.addEventListener('pointermove', ({ target, clientX, clientY }) => {
  const panel = target.closest?.('.mk-forest, .night');
  if (!panel) return;
  const box = panel.getBoundingClientRect();
  panel.style.setProperty('--x', `${clientX - box.left}px`);
  panel.style.setProperty('--y', `${clientY - box.top}px`);
}, { passive: true });

/* Scenes that play once start when they are on screen. */
const watcher = new IntersectionObserver((entries) => entries.forEach(({ isIntersecting, target }) => {
  if (!isIntersecting) return;
  target.classList.add('is-seen');
  watcher.unobserve(target);
}), { threshold: 0.35 });
document.querySelectorAll('[data-seen]').forEach((scene) => watcher.observe(scene));
