// Alignment Pro 2: the few behaviours the page needs. No dependencies.

const html = document.documentElement;
const lang = html.lang === 'es' ? 'es' : 'en';

const T = {
  en: {
    days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    openUntil: (t) => `Open now, until ${t}`,
    closedOpens: (d, t) => `Closed now. Opens ${d} at ${t}`,
    today: 'today', tomorrow: 'tomorrow',
  },
  es: {
    days: ['el domingo', 'el lunes', 'el martes', 'el miércoles', 'el jueves', 'el viernes', 'el sábado'],
    openUntil: (t) => `Abierto ahora, hasta las ${t}`,
    closedOpens: (d, t) => `Cerrado ahora. Abre ${d} a las ${t}`,
    today: 'hoy', tomorrow: 'mañana',
  },
}[lang];

const fmt = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  const h12 = ((h + 11) % 12) + 1;
  return (m ? `${h12}:${String(m).padStart(2, '0')}` : `${h12}`) + (h >= 12 ? ' PM' : ' AM');
};

// Shop-local wall clock, whatever the visitor's own time zone.
function localNow(tz) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
  }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t)?.value;
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { y: +get('year'), mo: +get('month'), d: +get('day'), wd, min: +get('hour') * 60 + +get('minute') };
}

const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const md = (mo, d) => `${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

function statusFor(data) {
  const now = localNow(data.tz);
  const dayHours = (wd) => data.hours.find((h) => h.days.includes(wd));
  const isClosedDate = (offset) => {
    const dt = new Date(Date.UTC(now.y, now.mo - 1, now.d + offset));
    return data.closed.includes(md(dt.getUTCMonth() + 1, dt.getUTCDate()));
  };
  const today = dayHours(now.wd);
  if (today && !isClosedDate(0) && now.min >= toMin(today.open) && now.min < toMin(today.close)) {
    return { open: true, text: T.openUntil(fmt(today.close)), wd: now.wd };
  }
  for (let off = 0; off < 14; off++) {
    const wd = (now.wd + off) % 7;
    const h = dayHours(wd);
    if (!h || isClosedDate(off)) continue;
    if (off === 0 && now.min >= toMin(h.open)) continue;
    const day = off === 0 ? T.today : off === 1 ? T.tomorrow : T.days[wd];
    return { open: false, text: T.closedOpens(day, fmt(h.open)), wd: now.wd };
  }
  return null;
}

function renderStatus() {
  document.querySelectorAll('[data-open-now]').forEach((el) => {
    let data;
    try { data = JSON.parse(el.dataset.openNow); } catch { return; }
    const s = statusFor(data);
    if (!s) return;
    el.classList.toggle('is-open', s.open);
    el.querySelector('.status__text').textContent = s.text;
    el.hidden = false;
    document.querySelectorAll('.hours tr[data-days]').forEach((tr) => {
      tr.classList.toggle('is-today', tr.dataset.days.split(',').map(Number).includes(s.wd));
    });
  });
}
renderStatus();
setInterval(renderStatus, 60_000);

// ---- menu (phones and tablets) ----
const menuBtn = document.querySelector('.nav__menu');
const menu = document.getElementById('menu');
if (menuBtn && menu) {
  const label = menuBtn.querySelector('.nav__menu-label');
  const set = (open) => {
    menuBtn.setAttribute('aria-expanded', String(open));
    menu.hidden = !open;
    if (label) label.textContent = open ? menuBtn.dataset.close : menuBtn.dataset.open;
    menuBtn.querySelector('svg path').setAttribute('d', open ? 'M5.5 5.5l13 13M18.5 5.5l-13 13' : 'M3.5 8h17M3.5 16h17');
  };
  menuBtn.addEventListener('click', () => set(menuBtn.getAttribute('aria-expanded') !== 'true'));
  menu.addEventListener('click', (e) => { if (e.target.closest('a[href^="#"]')) set(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menuBtn.getAttribute('aria-expanded') === 'true') { set(false); menuBtn.focus(); }
  });
  matchMedia('(min-width: 960px)').addEventListener('change', (e) => { if (e.matches) set(false); });
}

// ---- phone action bar: hidden while the hero's own buttons are on screen ----
const bar = document.querySelector('[data-actionbar]');
const ownActions = document.querySelectorAll('.hero__actions, .close__actions');
if (bar && ownActions.length && 'IntersectionObserver' in window) {
  // hidden only while the hero's or the closing scene's own buttons are on screen; on a short phone
  // where the hero buttons sit below the fold, the bar is there from the first paint
  const seen = new Map();
  bar.classList.add('is-away');
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => seen.set(e.target, e.isIntersecting));
    const away = [...seen.values()].some(Boolean);
    bar.classList.toggle('is-away', away);
    bar.toggleAttribute('inert', away);
  });
  ownActions.forEach((el) => io.observe(el));
}

// ---- in-page links glide; keyboard focus and everything else scrolls instantly ----
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

// ---- smooth scroll (Lenis, vendored) + the entrance intro ----
// Lenis drives the real scroll position, so the sticky scenes and the lit titles below keep reading
// getBoundingClientRect exactly as they did on native scroll. Without the library, or under reduced
// motion, nothing here runs and the page scrolls natively.
let lenis = null;
if (!reduce.matches && typeof window.Lenis === 'function') {
  lenis = new Lenis({ lerp: 0.1 });
  const rafLoop = (time) => { lenis.raf(time); requestAnimationFrame(rafLoop); };
  requestAnimationFrame(rafLoop);
}
const navOffset = (parseFloat(getComputedStyle(html).getPropertyValue('--nav-h')) || 76) + 12;

// The intro overlay (markup and CSS animation live in page.mjs/styles.css). It has already played
// this session, or reduced motion is on: the head script marked the page .intro-off before first
// paint, so here it is only removed. Otherwise it ends on its own at 1.16s; any tap, click, scroll
// or keypress skips straight past it. While it is up the page cannot scroll away underneath it.
const introEl = document.querySelector('[data-intro]');
if (introEl) {
  if (reduce.matches || html.classList.contains('intro-off')) {
    introEl.remove();
  } else {
    try { sessionStorage.setItem('ap2-intro', '1'); } catch { /* storage blocked: it replays next visit, nothing breaks */ }
    html.classList.add('intro-on');
    if (lenis) lenis.stop();
    let introDone = false;
    const endIntro = () => {
      if (introDone) return;
      introDone = true;
      introEl.classList.add('is-out');
      html.classList.remove('intro-on');
      if (lenis) lenis.start();
      setTimeout(() => introEl.remove(), 420);
    };
    setTimeout(endIntro, 1160);
    ['pointerdown', 'wheel', 'touchstart', 'keydown'].forEach((ev) =>
      addEventListener(ev, endIntro, { passive: true, once: true }));
  }
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const id = a.getAttribute('href').slice(1);
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  e.preventDefault();
  if (lenis) lenis.scrollTo(target, { offset: -navOffset });
  else target.scrollIntoView({ behavior: reduce.matches ? 'auto' : 'smooth', block: 'start' });
  history.pushState(null, '', '#' + id);
  // move focus to the section for keyboard and screen reader users, without a second jump
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
});

// ---- services: six tabs over six panels ----
// The panels are in the page as plain articles; with script the tab row appears and shows one at a time.
// Arrow keys move between tabs (and select, as the panels are already loaded), Home and End jump.
const svc = document.querySelector('[data-services]');
if (svc) {
  const tabs = [...svc.querySelectorAll('[data-tab]')];
  const panels = new Map([...svc.querySelectorAll('[data-panel]')].map((p) => [p.dataset.panel, p]));
  const row = svc.querySelector('[data-tabs]');
  row.hidden = false;
  row.setAttribute('role', 'tablist');
  tabs.forEach((b) => {
    const p = panels.get(b.dataset.tab);
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-controls', p.id);
    p.setAttribute('role', 'tabpanel');
    p.setAttribute('aria-labelledby', b.id);
    p.tabIndex = 0;
  });
  const select = (b, focus) => {
    tabs.forEach((x) => {
      const on = x === b;
      x.setAttribute('aria-selected', String(on));
      x.tabIndex = on ? 0 : -1;
      const p = panels.get(x.dataset.tab);
      if (on && p.hidden) {
        p.hidden = false;
        p.classList.remove('is-entering');
        void p.offsetWidth; // restart the entrance when tabs are switched quickly
        p.classList.add('is-entering');
      } else if (!on) { p.hidden = true; p.classList.remove('is-entering'); }
    });
    if (focus) b.focus();
    // keep the chosen chip in view on phones, without moving the page
    if (row.scrollWidth > row.clientWidth) row.scrollTo({ left: b.offsetLeft - row.clientWidth / 2 + b.offsetWidth / 2, behavior: reduce.matches ? 'auto' : 'smooth' });
  };
  panels.forEach((p) => { p.hidden = true; });
  select(tabs[0], false);
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => select(b, false));
    b.addEventListener('keydown', (e) => {
      const k = e.key;
      const n = tabs.length;
      const to = k === 'ArrowRight' || k === 'ArrowDown' ? (i + 1) % n : k === 'ArrowLeft' || k === 'ArrowUp' ? (i - 1 + n) % n : k === 'Home' ? 0 : k === 'End' ? n - 1 : -1;
      if (to < 0) return;
      e.preventDefault();
      select(tabs[to], true);
    });
  });
}

// ---- scroll scenes: the wheels set straight, and the reel ----
// Every value is derived from where the scene sits on screen, never from scroll history, so a fast
// fling or a jump lands on the right frame. Without script or under reduced motion the classes never
// land and the scenes stand still: parallel tracks with both captions, and a contact sheet of photographs.
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ease = (t) => 1 - Math.pow(1 - t, 3); // ease-out cubic, the settle of a car let down off the lift
const span = (p, a, b) => clamp01((p - a) / (b - a));
const stickyTop = new WeakMap(); // read once per layout, not on every frame
const progress = (el) => {
  const r = el.getBoundingClientRect();
  const stage = el.firstElementChild;
  if (!stickyTop.has(el)) stickyTop.set(el, parseFloat(getComputedStyle(stage).top) || 0);
  const travel = r.height - stage.offsetHeight;
  return travel > 0 ? clamp01((stickyTop.get(el) - r.top) / travel) : 0;
};

const scenes = [];

const sig = document.querySelector('[data-sig]');
if (sig) {
  // Toe as drawn (exaggerated so the eye sees it) and as read out (a believable small angle); both reach
  // zero at 78% of the hold, the rest of the hold sits on the straight wheels.
  const DRAW = { l: -13, r: 10 };
  const READ = { l: 0.42, r: -0.31 };
  const parts = [...sig.querySelectorAll('.sig__wheel, .sig__toe')].map((g) => ({
    g, side: g.classList.contains('sig__wheel--l') || g.classList.contains('sig__toe--l') ? 'l' : 'r', cx: g.dataset.cx,
  }));
  const refs = [...sig.querySelectorAll('.sig__ref')];
  const readout = sig.querySelector('.sig__readout');
  const read = { l: readout.querySelector('[data-toe="l"]'), r: readout.querySelector('[data-toe="r"]') };
  const deg = (v) => `${Math.abs(v) < 0.005 ? '0.00' : v.toFixed(2).replace('-', '\u2212')}°`;
  const easeInOut = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t); // the even push-and-settle of turning a tie rod
  let last = -1;
  scenes.push({
    el: sig,
    on() { last = -1; sig.classList.add('is-live'); },
    off() {
      sig.classList.remove('is-live');
      parts.forEach(({ g }) => g.removeAttribute('transform'));
      refs.forEach((r) => r.removeAttribute('style'));
      read.l.textContent = deg(0); read.r.textContent = deg(0);
      readout.classList.add('is-set');
    },
    draw(p) {
      if (Math.abs(p - last) < 0.0005) return;
      last = p;
      const t = clamp01(p / 0.78);
      const c = easeInOut(t);
      parts.forEach(({ g, side, cx }) => g.setAttribute('transform', `rotate(${(DRAW[side] * (1 - c)).toFixed(3)} ${cx} 210)`));
      const ref = String(0.35 + 0.65 * span(p, 0.6, 0.8));
      refs.forEach((r) => { r.style.opacity = ref; });
      read.l.textContent = deg(READ.l * (1 - t));
      read.r.textContent = deg(READ.r * (1 - t));
      readout.classList.toggle('is-set', t >= 1);
    },
  });
}

const reel = document.querySelector('[data-reel]');
if (reel) {
  const frames = [...reel.querySelectorAll('.reel__frame')];
  const pics = frames.map((f) => f.querySelector('picture'));
  const imgs = frames.map((f) => f.querySelector('img'));
  const caps = frames.map((f) => f.querySelector('.reel__cap'));
  const bar = reel.querySelector('.reel__bar span');
  const track = reel.querySelector('.reel__track');
  const n = frames.length;
  scenes.push({
    el: track,
    on() { reel.style.setProperty('--frames', n); reel.classList.add('is-live'); },
    off() { reel.classList.remove('is-live'); [...pics, ...imgs, bar].forEach((x) => x.removeAttribute('style')); frames.forEach((f) => f.classList.remove('is-on')); },
    draw(p) {
      // each photograph holds, then the next one comes up over it in the last stretch of its turn
      const pos = p * (n - 1 + 0.35);
      const up = frames.map((f, i) => (i === 0 ? 1 : span(pos - (i - 1), 0.55, 1)));
      // the photographs crossfade with the scroll; the caption belongs to whichever photograph is
      // mostly up and changes on a short timed fade, so a stop anywhere leaves exactly one to read
      let on = 0;
      up.forEach((u, i) => { if (u >= 0.5) on = i; });
      frames.forEach((f, i) => {
        f.classList.toggle('is-on', i === on);
        if (i > 0) pics[i].style.opacity = String(up[i]);
        imgs[i].style.transform = `scale(${1.06 - 0.06 * clamp01((pos - Math.max(0, i - 1) - (i ? 0.55 : 0)) / 1.2)})`;
      });
      bar.style.transform = `scaleX(${p})`;
    },
  });
}

if (scenes.length) {
  const live = new Set();
  let raf = 0;
  const frame = () => { raf = 0; live.forEach((s) => s.draw(progress(s.el))); };
  const ask = () => { if (!raf && live.size) raf = requestAnimationFrame(frame); };
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        const s = scenes.find((x) => x.el === e.target);
        if (e.isIntersecting) live.add(s); else { s.draw(progress(s.el)); live.delete(s); }
      });
      ask();
    }, { rootMargin: '25% 0px' })
    : null;
  const start = () => {
    scenes.forEach((s) => { s.on(); stickyTop.delete(s.el); s.draw(progress(s.el)); if (io) io.observe(s.el); else live.add(s); });
  };
  const stop = () => {
    if (io) io.disconnect();
    live.clear();
    scenes.forEach((s) => s.off());
  };
  if (!reduce.matches) start();
  reduce.addEventListener('change', (e) => (e.matches ? stop() : start()));
  addEventListener('scroll', ask, { passive: true });
  addEventListener('resize', () => { scenes.forEach((x) => stickyTop.delete(x.el)); ask(); });
}

// ---- section titles lit by the scroll ----
// Each title's progress comes from where it sits on screen right now: 0 while its top is below 88% of the
// viewport, 1 once its top has risen to 40%. Word i takes its share of that progress in reading order,
// overlapping its neighbours a little so the light travels rather than steps, and its colour is mixed
// from dim to lit. Above the screen a title is lit; below it, dim but readable. Nothing depends on scroll
// history, so a fling, an anchor jump or a resize lands on the right state.
const titles = [...document.querySelectorAll('[data-lit]')].map((el) => ({ el, words: [...el.querySelectorAll('.lw')], last: [], on: null, off: null }));
if (titles.length) {
  const rgb = (v) => { const m = v.trim().match(/^#(..)(..)(..)$/); return m ? m.slice(1).map((h) => parseInt(h, 16)) : [242, 242, 238]; };
  let raf = 0;
  const paint = () => {
    raf = 0;
    const vh = innerHeight;
    titles.forEach((t) => {
      if (!t.on) { const cs = getComputedStyle(t.el); t.on = rgb(cs.getPropertyValue('--lit-on')); t.off = rgb(cs.getPropertyValue('--lit-off')); }
      const p = clamp01((vh * 0.88 - t.el.getBoundingClientRect().top) / (vh * 0.48));
      const n = t.words.length;
      t.words.forEach((w, i) => {
        const f = Math.round(clamp01((p * (n + 0.6) - i) / 1.6) * 100) / 100;
        if (t.last[i] === f) return;
        t.last[i] = f;
        w.dataset.f = f;
        w.style.color = `rgb(${t.off.map((o, k) => Math.round(o + (t.on[k] - o) * f)).join(',')})`;
      });
    });
  };
  const ask = () => { if (!raf) raf = requestAnimationFrame(paint); };
  const on = () => { html.classList.add('lit-live'); titles.forEach((t) => { t.last = []; }); paint(); };
  const off = () => { html.classList.remove('lit-live'); titles.forEach((t) => { t.words.forEach((w) => { w.style.removeProperty('color'); delete w.dataset.f; }); t.last = []; }); };
  if (!reduce.matches) on();
  reduce.addEventListener('change', (e) => (e.matches ? off() : on()));
  addEventListener('scroll', () => { if (html.classList.contains('lit-live')) ask(); }, { passive: true });
  addEventListener('resize', () => { if (html.classList.contains('lit-live')) ask(); });
}
