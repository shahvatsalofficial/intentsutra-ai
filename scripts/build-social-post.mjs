#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Builds an offline HTML page from docs/launch/ with copy buttons and sign-up and posting steps.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from './lib/osc-root.mjs';

const REPO = 'https://github.com/shahvatsalofficial/intentsutra-ai';
const DOCS = 'https://shahvatsalofficial.github.io/intentsutra-ai/';

export const IMAGES = [
  { source: 'assets/brand/icon-512-maskable.png', name: 'logo-512.png', label: 'Logo for thumbnails and profile pictures' },
  { source: 'assets/brand/social-card-1200x630.png', name: 'social-card-1200x630.png', label: 'Cover image for posts and galleries' },
  { source: 'assets/brand/github-social-preview-1280x640.png', name: 'social-preview-1280x640.png', label: 'Wide preview image' },
];

export const PLATFORMS = [
  {
    id: 'hacker-news',
    name: 'Hacker News',
    file: 'show-hn.md',
    fields: [['Title', 80], ['URL'], ['Text']],
    signupUrl: 'https://news.ycombinator.com/login',
    postUrl: 'https://news.ycombinator.com/submit',
    rulesUrl: 'https://news.ycombinator.com/showhn.html',
    signup: [
      'Open the Hacker News sign-up page.',
      'Under Create Account, enter a username and a password.',
      'Click create account and complete the captcha if one appears.',
      'Optional: click your username at the top right and add an email address so you can recover the account.',
    ],
    post: [
      'Read the Show HN rules first.',
      'Open the submit page.',
      'Paste Title into the title box.',
      'Paste URL into the url box.',
      'Paste Text into the text box.',
      'Click submit.',
      'Stay around for a few hours and answer questions in the comments.',
    ],
    tips: [
      'Post once. Do not ask friends or coworkers to upvote.',
      'A new account may be limited. If Hacker News blocks the submission, take part in other discussions first and try later.',
    ],
  },
  {
    id: 'reddit',
    name: 'Reddit',
    file: 'reddit.md',
    fields: [['Title', 300], ['Body']],
    signupUrl: 'https://www.reddit.com/register/',
    postUrl: 'https://www.reddit.com/submit',
    rulesUrl: 'https://redditinc.com/policies/reddit-rules',
    signup: [
      'Open the Reddit sign-up page.',
      'Enter your email address, or continue with Google or Apple.',
      'Enter the verification code sent to your email.',
      'Choose a username and password, then finish the short setup.',
    ],
    post: [
      'Pick one community that allows project posts, such as r/opensource, r/SideProject or r/node.',
      'Join that community and read its rules in the sidebar.',
      'Open the create post page and choose that community.',
      'Paste Title into the title box.',
      'Paste Body into the body box.',
      'Add a flair if the community asks for one.',
      'Click Post and reply to comments.',
    ],
    tips: [
      'Many communities remove posts from brand-new accounts. Comment helpfully for a while before posting.',
      'Post in one community at a time. Do not paste the same text into many communities on the same day.',
    ],
  },
  {
    id: 'devto',
    name: 'dev.to',
    file: 'devto.md',
    fields: [['Title', 128], ['Body']],
    signupUrl: 'https://dev.to/enter?state=new-user',
    postUrl: 'https://dev.to/new',
    rulesUrl: 'https://dev.to/code-of-conduct',
    signup: [
      'Open the dev.to sign-up page.',
      'Choose Sign up with GitHub, Google or email.',
      'Confirm your email if asked.',
      'Fill in your name and username and finish the welcome steps.',
    ],
    post: [
      'Open the new post page.',
      'Optional: click Add a cover image and upload images/social-card-1200x630.png.',
      'Paste Title into the title box.',
      'Add up to four tags, such as opensource, node, testing and productivity.',
      'Paste Body into the content box.',
      'Click Preview to check the formatting.',
      'Click Publish.',
    ],
    tips: [
      'The body uses Markdown, so the command in backticks shows as code.',
      'You can add a short walkthrough of the commands later to make the article longer.',
    ],
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    file: 'linkedin.md',
    fields: [['Post', 3000]],
    signupUrl: 'https://www.linkedin.com/signup',
    postUrl: 'https://www.linkedin.com/feed/',
    rulesUrl: 'https://www.linkedin.com/legal/professional-community-policies',
    signup: [
      'Open the LinkedIn sign-up page.',
      'Enter your email and a password, or continue with Google.',
      'Enter your first and last name and complete the security check.',
      'Confirm your email and fill in your location and job title.',
    ],
    post: [
      'Open the LinkedIn feed.',
      'Click Start a post.',
      'Paste Post into the box.',
      'Wait for the link preview, or attach images/social-card-1200x630.png.',
      'Check that the audience is set to Anyone.',
      'Click Post and reply to comments.',
    ],
    tips: ['Post from your personal profile, since the text is written in the first person.'],
  },
  {
    id: 'product-hunt',
    name: 'Product Hunt',
    file: 'product-hunt.md',
    fields: [['Name', 40], ['Tagline', 60], ['Description', 260], ['Link']],
    signupUrl: 'https://www.producthunt.com/login',
    postUrl: 'https://www.producthunt.com/posts/new',
    rulesUrl: 'https://www.producthunt.com/launch',
    signup: [
      'Open the Product Hunt sign-in page.',
      'Choose one of the sign-in options shown, such as Google or LinkedIn.',
      'Choose a username and add your real name, a photo and a short headline.',
      'If Product Hunt asks you to verify the account or wait before launching, follow that prompt.',
    ],
    post: [
      'Read the Product Hunt launch guide.',
      'Open the new launch page.',
      'Paste Link into the product URL box and continue.',
      'Paste Name, Tagline and Description into the matching boxes.',
      'Choose launch tags such as Developer Tools, Open Source and Productivity.',
      'Upload images/logo-512.png as the thumbnail and images/social-card-1200x630.png to the gallery.',
      'Set pricing to Free and confirm that you are the maker.',
      'Schedule the launch. Product Hunt days start at 12:01 AM Pacific Time.',
      'On launch day, answer comments on the product page.',
    ],
    tips: ['Do not ask people directly for upvotes. Ask for feedback instead.'],
  },
];

export const LISTINGS = {
  'awesome-list': {
    url: 'https://github.com/sindresorhus/awesome',
    steps: [
      'Find an awesome list on GitHub that fits CLI tools, testing or requirements.',
      'Read its contributing guide. Some lists require a minimum number of stars.',
      'Edit the README of that list, add this line in the same format as the other entries, and open a pull request.',
    ],
  },
  AlternativeTo: {
    url: 'https://alternativeto.net/',
    steps: [
      'Create an account and confirm your email.',
      'Open the user menu and choose the option to suggest a new application.',
      'Enter the name, the link and this description, set the license to Open Source, and submit for review.',
    ],
  },
  StackShare: {
    url: 'https://stackshare.io/',
    steps: [
      'Sign in with GitHub.',
      'Look for the option to add a tool.',
      'Enter the name, the link and this description, then submit.',
    ],
  },
  newsletter: {
    url: 'https://nodeweekly.com/',
    steps: [
      'Find a newsletter about Node.js, testing or developer tools.',
      'Use its submission link or contact address and send this text with the repository link.',
    ],
  },
  podcast: {
    url: 'https://changelog.com/',
    steps: [
      'Find a podcast about developer tools or software quality.',
      'Use its guest or contact form and send this text with the repository link.',
    ],
  },
};

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function splitDraft(text, fields) {
  const parts = text.replace(/\r\n/g, '\n').trim().split(/\n\s*\n/);
  if (parts.length < fields.length || !parts[0]) throw new Error(`draft needs ${fields.length} paragraphs`);
  const head = parts.slice(0, fields.length - 1);
  const tail = parts.slice(fields.length - 1).join('\n\n');
  return [...head, tail].map((value, i) => {
    const [label, limit] = fields[i];
    if (limit && value.length > limit) throw new Error(`${label} is ${value.length} characters, over ${limit}`);
    return { label, limit, value };
  });
}

export function parseListings(text) {
  return text.split(/\r?\n/)
    .filter((line) => line.startsWith('| '))
    .map((line) => line.split('|').map((cell) => cell.trim()).filter(Boolean))
    .filter(([name, status]) => Object.hasOwn(LISTINGS, name) && status === 'ready')
    .map(([name, , value]) => ({ name, value, ...LISTINGS[name] }));
}

const link = (url, label) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
const steps = (items) => `<ol>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ol>`;

function field(id, { label, limit, value }) {
  const count = limit ? `${value.length} / ${limit} characters` : `${value.length} characters`;
  return `<div class="field">
<div class="field-head"><span class="label">${escapeHtml(label)}</span><span class="count">${count}</span><button type="button" class="copy" data-target="${id}" aria-label="Copy ${escapeHtml(label)}">Copy</button></div>
<pre id="${id}">${escapeHtml(value)}</pre>
</div>`;
}

function platformSection(platform, fields) {
  return `<section class="card" id="${platform.id}">
<div class="card-head"><h2>${escapeHtml(platform.name)}</h2><label class="done"><input type="checkbox" data-done="${platform.id}"> Posted</label></div>
<p class="actions">${link(platform.signupUrl, 'Sign up')}${link(platform.postUrl, 'Create post')}${link(platform.rulesUrl, 'Rules')}</p>
<div class="grid">
<div><h3>Copy these fields</h3>${fields.map((f, i) => field(`${platform.id}-${i}`, f)).join('\n')}</div>
<div><h3>How to sign up</h3>${steps(platform.signup)}<h3>How to post</h3>${steps(platform.post)}<h3>Good to know</h3><ul>${platform.tips.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul></div>
</div>
</section>`;
}

function listingSection(listing, i) {
  const id = `listing-${i}`;
  return `<div class="listing">
<div class="card-head"><h3>${escapeHtml(listing.name)}</h3><label class="done"><input type="checkbox" data-done="${id}"> Done</label></div>
<p class="actions">${link(listing.url, 'Open site')}</p>
<div class="grid"><div>${field(`${id}-text`, { label: 'Text', value: listing.value })}</div><div>${steps(listing.steps)}</div></div>
</div>`;
}

const STYLE = `:root{--rose:#9F1A55;--magenta:#D6336C;--blush:#FFC7DC;--ink:#1F1218;--paper:#FDF8FA;--deep:#170B12;--fog:#F8ECF1;--line:#E8D3DD}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
header{background:var(--deep);color:#fff;padding:32px 20px}
.wrap{max-width:1120px;margin:0 auto}
.brand{display:flex;gap:16px;align-items:center}
.brand svg{width:56px;height:56px;flex:none}
h1{margin:0;font-size:28px;line-height:1.2}
header p{margin:6px 0 0;color:var(--fog)}
nav{position:sticky;top:0;z-index:2;background:#fff;border-bottom:1px solid var(--line)}
nav .wrap{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 20px}
nav a{color:var(--rose);text-decoration:none;font-weight:600;padding:4px 10px;border-radius:999px;background:var(--fog)}
#progress{margin-left:auto;font-weight:600}
main{padding:20px}
.card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:22px;margin:0 0 20px;scroll-margin-top:80px}
.card.posted{border-color:#2f7d4f;background:#f6fbf8}
.card-head{display:flex;justify-content:space-between;align-items:center;gap:12px}
h2{margin:0;font-size:22px;color:var(--rose)}
h3{margin:16px 0 8px;font-size:16px}
.card-head h3{margin:0}
.actions{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 4px}
.actions a{color:var(--rose);border:1px solid var(--rose);border-radius:8px;padding:4px 12px;text-decoration:none;font-weight:600}
.actions a:hover{background:var(--fog)}
.grid{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:28px}
.field{margin:0 0 14px}
.field-head{display:flex;align-items:center;gap:10px;margin-bottom:6px}
.label{font-weight:700}
.count{color:#6b5560;font-size:13px}
.copy{margin-left:auto;background:var(--rose);color:#fff;border:0;border-radius:8px;padding:6px 16px;font:inherit;font-weight:600;cursor:pointer}
.copy:hover{background:#7f1343}
.copy.ok{background:#2f7d4f}
pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;background:var(--fog);border-radius:10px;padding:12px 14px;font:15px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
ol,ul{margin:0;padding-left:22px}
li{margin:4px 0}
.done{display:flex;gap:6px;align-items:center;font-weight:600;cursor:pointer}
.done input{width:18px;height:18px;accent-color:var(--rose)}
.listing{border-top:1px solid var(--line);padding:16px 0 4px}
.images{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px}
figure{margin:0}
figure img{width:100%;height:150px;object-fit:contain;background:var(--fog);border-radius:10px}
figcaption{font-size:14px;margin-top:6px}
a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid var(--magenta);outline-offset:2px}
footer{padding:0 20px 32px;color:#6b5560;font-size:14px}
#status{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media (max-width:820px){nav{position:static}.card{scroll-margin-top:12px}.grid{grid-template-columns:1fr;gap:4px}#progress{margin-left:0}}`;

const SCRIPT = `const status = document.getElementById('status');
async function copyText(text, node) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    return document.execCommand('copy');
  }
}
for (const button of document.querySelectorAll('.copy')) {
  button.addEventListener('click', async () => {
    const node = document.getElementById(button.dataset.target);
    const ok = await copyText(node.textContent, node);
    button.textContent = ok ? 'Copied' : 'Press Ctrl+C';
    button.classList.toggle('ok', ok);
    status.textContent = ok ? 'Copied to clipboard' : 'Text selected. Press Ctrl+C to copy.';
    setTimeout(() => { button.textContent = 'Copy'; button.classList.remove('ok'); }, 1800);
  });
}
const boxes = [...document.querySelectorAll('[data-done]')];
const key = 'intentsutra-social-posts';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(key) || '{}'); } catch { saved = {}; }
function refresh() {
  for (const box of boxes) box.closest('.listing, .card').classList.toggle('posted', box.checked);
  document.getElementById('progress').textContent = boxes.filter((b) => b.checked).length + ' of ' + boxes.length + ' done';
}
for (const box of boxes) {
  box.checked = saved[box.dataset.done] === true;
  box.addEventListener('change', () => {
    saved[box.dataset.done] = box.checked;
    try { localStorage.setItem(key, JSON.stringify(saved)); } catch { /* storage may be off for local files */ }
    refresh();
  });
}
refresh();`;

export function buildSocialPost(root) {
  const read = (file) => readFileSync(join(root, file), 'utf8');
  const sections = PLATFORMS.map((p) => platformSection(p, splitDraft(read(`docs/launch/${p.file}`), p.fields)));
  const listings = parseListings(read('docs/launch/listings.md'));
  const logo = read('assets/brand/logo-mark.svg').trim();
  const images = IMAGES.map((img) => `<figure><a href="images/${img.name}" target="_blank" rel="noopener"><img src="images/${img.name}" alt="${escapeHtml(img.label)}"></a><figcaption>${escapeHtml(img.label)}<br><code>images/${img.name}</code></figcaption></figure>`).join('');
  return `<!doctype html>
<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Copyright 2026 Vatsal Shah -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>IntentSutra AI social posts</title>
<style>${STYLE}</style>
</head>
<body>
<header><div class="wrap brand">${logo}<div><h1>IntentSutra AI social posts</h1><p>Copy each field, follow the steps, and post from your own account.</p></div></div></header>
<nav aria-label="Sites"><div class="wrap">${PLATFORMS.map((p) => `<a href="#${p.id}">${escapeHtml(p.name)}</a>`).join('')}<a href="#listings">Listings</a><span id="progress"></span></div></nav>
<main class="wrap">
<p id="status" role="status" aria-live="polite"></p>
<section class="card" id="start">
<h2>Before you start</h2>
<ul>
<li>Click Copy next to a field, then paste it into the matching box on the site.</li>
<li>Tick Posted when you finish. This browser remembers your ticks.</li>
<li>Use your own real account. Do not buy stars, trade stars, join vote rings or use fake accounts.</li>
<li>Site layouts change from time to time, so a button name may differ slightly.</li>
</ul>
<h3>Project links</h3>
${field('link-repo', { label: 'Repository', value: REPO })}
${field('link-docs', { label: 'Docs', value: DOCS })}
<h3>Images</h3>
<div class="images">${images}</div>
</section>
${sections.join('\n')}
<section class="card" id="listings">
<h2>Other listings</h2>
<p>Optional places to list IntentSutra AI. Use the repository link above with each one.</p>
${listings.map(listingSection).join('\n')}
</section>
</main>
<footer class="wrap">Generated from docs/launch/ by scripts/build-social-post.mjs. This page sends nothing anywhere.</footer>
<script>${SCRIPT}</script>
</body>
</html>
`;
}

export function writeSocialPost(root, out) {
  if (typeof out !== 'string' || !out || out.length > 1024 || extname(out).toLowerCase() !== '.html') {
    throw new Error('usage: node scripts/build-social-post.mjs --out=<path/to/page.html>');
  }
  const target = resolve(out);
  const html = buildSocialPost(root);
  const imageDir = join(dirname(target), 'images');
  mkdirSync(imageDir, { recursive: true });
  writeFileSync(target, html);
  for (const img of IMAGES) copyFileSync(join(root, img.source), join(imageDir, img.name));
  return target;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const arg = process.argv.find((a) => a.startsWith('--out='));
  try {
    console.log(`social post page written: ${writeSocialPost(repoRoot(), arg?.slice(6))}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
