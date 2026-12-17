const root = document.documentElement;
const KEY = 'intentsutra-theme';
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } }
};

// Docs-site analytics only. The CLI still sends nothing.
// GTM-KMNBCNR2 and GA4 G-KT1XQJ5YPN load after Accept. Decline keeps them off.
const GTM_ID = 'GTM-KMNBCNR2';
const GA_ID = 'G-KT1XQJ5YPN';
const CONSENT_KEY = 'is-docs-analytics';
let tagsLoaded = false;

function loadAnalytics() {
  if (tagsLoaded) return;
  tagsLoaded = true;
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag('consent', 'update', {
    analytics_storage: 'granted',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  });
  gtag('js', new Date());
  (function (w, d, s, l, i) {
    w[l] = w[l] || [];
    w[l].push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
    const f = d.getElementsByTagName(s)[0];
    const j = d.createElement(s);
    const dl = l !== 'dataLayer' ? `&l=${l}` : '';
    j.async = true;
    j.src = `https://www.googletagmanager.com/gtm.js?id=${i}${dl}`;
    f.parentNode.insertBefore(j, f);
  })(window, document, 'script', 'dataLayer', GTM_ID);
  const ga = document.createElement('script');
  ga.async = true;
  ga.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  document.head.appendChild(ga);
  gtag('config', GA_ID, { anonymize_ip: true });
}

(function initConsent() {
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = window.gtag || gtag;
  gtag('consent', 'default', {
    analytics_storage: 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    wait_for_update: 500,
  });
  const box = document.getElementById('consent');
  const choice = store.get(CONSENT_KEY);
  if (choice === 'accepted') {
    loadAnalytics();
    if (box) box.hidden = true;
    return;
  }
  if (choice === 'rejected') {
    if (box) box.hidden = true;
    return;
  }
  if (box) box.hidden = false;
})();

document.addEventListener('click', (e) => {
  if (e.target.closest?.('#consent-accept')) {
    store.set(CONSENT_KEY, 'accepted');
    loadAnalytics();
    const box = document.getElementById('consent');
    if (box) box.hidden = true;
    return;
  }
  if (e.target.closest?.('#consent-decline')) {
    store.set(CONSENT_KEY, 'rejected');
    const box = document.getElementById('consent');
    if (box) box.hidden = true;
    return;
  }
  if (e.target.closest?.('#consent-reopen')) {
    e.preventDefault();
    const box = document.getElementById('consent');
    if (box) box.hidden = false;
  }
});

const CHOICES = ['auto', 'light', 'dark', 'mix'];
function resolve(choice) {
  if (choice === 'auto') return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  return CHOICES.includes(choice) ? choice : 'light';
}
function applyTheme(choice) {
  const theme = resolve(choice);
  root.setAttribute('data-theme', theme);
  root.setAttribute('data-theme-choice', choice);
  document.querySelectorAll('.theme-choice').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.getAttribute('data-choice') === choice));
  });
  document.querySelectorAll('.theme-btn').forEach((b) => {
    b.setAttribute('aria-pressed', String(theme === 'dark' || theme === 'mix'));
    b.setAttribute('aria-label', 'Theme is ' + choice + '. Activate to change it.');
  });
  const chrome = theme === 'dark' || theme === 'mix' ? '#170B12' : '#FDF8FA';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', chrome);
}
let choice = store.get(KEY) || 'auto';
if (!CHOICES.includes(choice)) choice = 'auto';
applyTheme(choice);
document.querySelectorAll('.theme-btn').forEach((b) => b.addEventListener('click', () => {
  choice = CHOICES[(CHOICES.indexOf(choice) + 1) % CHOICES.length];
  applyTheme(choice);
  store.set(KEY, choice);
}));
document.querySelectorAll('.theme-choice').forEach((b) => b.addEventListener('click', () => {
  choice = b.getAttribute('data-choice') || 'auto';
  applyTheme(choice);
  store.set(KEY, choice);
}));

// Mobile drawer
const menu = document.querySelector('.menu-btn');
const sidebar = document.getElementById('sidebar');
const scrim = document.querySelector('.scrim');
function setDrawer(open) {
  if (!sidebar) return;
  sidebar.classList.toggle('open', open);
  if (scrim) { scrim.hidden = !open; requestAnimationFrame(() => scrim.classList.toggle('on', open)); }
  menu?.setAttribute('aria-expanded', String(open));
  menu?.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
  document.body.style.overflow = open ? 'hidden' : '';
}
menu?.addEventListener('click', () => setDrawer(!sidebar?.classList.contains('open')));
scrim?.addEventListener('click', () => setDrawer(false));
sidebar?.addEventListener('click', (e) => { if (e.target.closest('a')) setDrawer(false); });
matchMedia('(min-width: 861px)').addEventListener?.('change', (e) => { if (e.matches) setDrawer(false); });

// Copy buttons for code blocks and the install command
document.querySelectorAll('.copy').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const code = btn.parentElement?.querySelector('code')?.textContent ?? '';
    try { await navigator.clipboard.writeText(code); btn.textContent = 'Copied'; }
    catch { btn.textContent = 'Select the code'; }
    setTimeout(() => { btn.textContent = 'Copy'; }, 1600);
  });
});
document.querySelectorAll('.copy-inline').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const label = btn.querySelector('span');
    const code = btn.parentElement?.querySelector('code')?.textContent ?? '';
    try { await navigator.clipboard.writeText(code); if (label) label.textContent = 'Copied'; }
    catch { if (label) label.textContent = 'Select it'; }
    setTimeout(() => { if (label) label.textContent = 'Copy'; }, 1600);
  });
});

// Highlight the current section in the table of contents
const links = [...document.querySelectorAll('.toc a')];
if (links.length && 'IntersectionObserver' in window) {
  const map = new Map(links.map((a) => [a.getAttribute('href')?.slice(1), a]));
  const io = new IntersectionObserver((entries) => {
    const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (!visible) return;
    links.forEach((l) => l.classList.remove('on'));
    map.get(visible.target.id)?.classList.add('on');
  }, { rootMargin: '-80px 0px -65% 0px', threshold: [0.1, 0.5] });
  map.forEach((_a, id) => { const el = id ? document.getElementById(id) : null; if (el) io.observe(el); });
}

// Search
const index = Array.isArray(window.__DOCS_INDEX__) ? window.__DOCS_INDEX__ : [];
const q = document.getElementById('q');
const results = document.getElementById('results');
let active = -1;
function hideResults() { if (!results) return; results.hidden = true; results.replaceChildren(); active = -1; q?.setAttribute('aria-expanded', 'false'); }
function showResults(items) {
  if (!results) return;
  results.replaceChildren();
  active = -1;
  if (!items.length) {
    const li = document.createElement('li');
    const span = document.createElement('span');
    span.textContent = 'No page matches that.';
    span.style.cssText = 'display:block;padding:.6rem .75rem;color:var(--muted);font-size:.92rem';
    li.append(span);
    results.append(li);
    results.hidden = false;
    return;
  }
  for (const item of items) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = item.u;
    a.setAttribute('role', 'option');
    a.textContent = item.t;
    li.append(a);
    results.append(li);
  }
  results.hidden = false;
  q?.setAttribute('aria-expanded', 'true');
}
q?.addEventListener('input', () => {
  const term = q.value.trim().toLowerCase();
  if (term.length < 2) { hideResults(); return; }
  const words = term.split(/\s+/);
  const scored = index.map((item) => {
    const title = item.t.toLowerCase();
    const body = item.x.toLowerCase();
    if (!words.every((w) => title.includes(w) || body.includes(w))) return null;
    return { item, score: words.reduce((n, w) => n + (title.includes(w) ? 5 : 0) + (body.includes(w) ? 1 : 0), 0) };
  }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 8).map((s) => s.item);
  showResults(scored);
});
q?.addEventListener('keydown', (event) => {
  const opts = [...(results?.querySelectorAll('a') ?? [])];
  if (event.key === 'Escape') { hideResults(); return; }
  if (!opts.length) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    active = event.key === 'ArrowDown' ? Math.min(active + 1, opts.length - 1) : Math.max(active - 1, 0);
    opts.forEach((a, i) => a.setAttribute('aria-selected', String(i === active)));
    opts[active]?.scrollIntoView({ block: 'nearest' });
  }
  if (event.key === 'Enter') { event.preventDefault(); (opts[active >= 0 ? active : 0]).click(); }
});
document.addEventListener('click', (event) => { if (!event.target.closest('.search')) hideResults(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/intentsutra-ai/sw.js').catch(() => {});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') setDrawer(false);
  if (event.key === '/' && document.activeElement !== q && !event.metaKey && !event.ctrlKey && !event.altKey && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '')) {
    event.preventDefault();
    q?.focus();
  }
});
