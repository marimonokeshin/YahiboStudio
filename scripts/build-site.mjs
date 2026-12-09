// Yahibo Studio のサイトのページ（トップ・ダウンロード）を public/ に作る。
// 使い方：node scripts/build-site.mjs [最新のリリースの JSON]
//   JSON は GitHub の API（repos/marimonokeshin/MatsukoEditor/releases/latest）の返事。なければ、ダウンロードは GitHub のリリースのページへのリンクだけにする
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const REL_PAGE = 'https://github.com/marimonokeshin/MatsukoEditor/releases/latest';
const GITHUB = 'https://github.com/marimonokeshin/MatsukoEditor';

const h = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const mb = (n) => Math.round(n / 1048576) + ' MB';

/* ---------- リリース ---------- */
export function readRelease(j) {
  if (!j || !Array.isArray(j.assets)) return null;
  const find = (re) => {
    const a = j.assets.find((x) => re.test(x.name));
    return a ? { url: a.browser_download_url, size: mb(a.size), name: a.name } : null;
  };
  const ver = String(j.tag_name || '').replace(/^v/, '');
  const d = new Date(j.published_at || Date.now());
  const date = d.toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'long', day: 'numeric' });
  return {
    ver, date, notes: j.html_url || REL_PAGE,
    win: find(/_x64-setup\.exe$/),
    macArm: find(/_aarch64\.dmg$/),
    macIntel: find(/_x64\.dmg$/),
    appimage: find(/\.AppImage$/),
    deb: find(/\.deb$/),
  };
}

/* 使っている OS ごとの大きなカード（site.js が選ぶ） */
export function cards(r) {
  const c = {};
  if (r.win) c.win = { t: 'Windows 版をダウンロード', ds: 'Windows 10・11（64 ビット）・' + r.win.size, bs: [{ label: 'ダウンロード', url: r.win.url }] };
  if (r.macArm || r.macIntel) c.mac = { t: 'Mac 版をダウンロード', ds: 'macOS 11 以降', bs: [r.macArm && { label: 'Apple シリコン', url: r.macArm.url }, r.macIntel && { label: 'Intel', url: r.macIntel.url }].filter(Boolean) };
  if (r.appimage || r.deb) c.linux = { t: 'Linux 版をダウンロード', ds: '64 ビット（x86_64）', bs: [r.appimage && { label: 'AppImage', url: r.appimage.url }, r.deb && { label: '.deb', url: r.deb.url }].filter(Boolean) };
  c.mobile = { t: 'ブラウザーで使う', ds: 'iPhone・iPad・Android はブラウザー版で使えます', bs: [{ label: 'アプリを開く', url: '/app/' }] };
  return c;
}

/* ---------- 共通の部品 ---------- */
const ICON = '<link rel="icon" href="/favicon.svg" type="image/svg+xml">\n<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">';
/* ロゴ（site/logo/）。見出しのマークは、ライトでは黒い背景、ダークでは白い背景（色は site.css） */
const TILE = readFileSync(join(root, 'site', 'logo', 'yahibo-tile.svg'), 'utf8').trim();
const MARK = TILE.replace('<svg ', '<svg class="mk" aria-hidden="true" focusable="false" ');
/* Yahibo Studio Portal のアイコン（サイトのロゴと同じ） */
const PO = '<span class="lg ys" aria-hidden="true">' + TILE.replace('<svg ', '<svg focusable="false" ') + '</span>';
function page({ title, desc, cur, body }) {
  const link = (href, name, key) => `<a href="${href}"${cur === key ? ' aria-current="page"' : ''}>${name}</a>`;
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${h(title)}</title>
<meta name="description" content="${h(desc)}">
<meta property="og:title" content="${h(title)}">
<meta property="og:description" content="${h(desc)}">
<meta name="theme-color" content="#141414">
${ICON}
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700;900&display=swap">
<link rel="stylesheet" href="/site.css">
</head>
<body>
<!-- 生成物：scripts/build-site.mjs で作る。直接編集しない（元は scripts/build-site.mjs と site/） -->
<header class="nav"><div class="wrap">
  <a class="brand" href="/">${MARK}Yahibo Studio</a>
  <nav class="links" aria-label="サイト">${link('/#apps', 'アプリ', 'top')}${link('/downloads/', 'ダウンロード', 'downloads')}<a href="${REL_PAGE}">リリースノート</a></nav>
  <span class="sp"></span>
  <div class="acct" id="acct"><a class="b pri" href="/app/">アプリを開く</a></div>
</div></header>
${body}
<footer class="foot"><div class="wrap">
  <div><b>Yahibo Studio</b>© Yahibo Studio</div>
  <div><b>アプリ</b><a href="/scenario/">Scenario Writer</a><a href="/editor/">Matsuko Editor</a><a href="/app/">Yahibo Studio Portal</a></div>
  <div><b>サポート</b><a href="/downloads/">ダウンロード</a><a href="${REL_PAGE}">リリースノート</a></div>
  <div><b>開発</b><a href="${GITHUB}">GitHub</a></div>
</div></footer>
<script src="/site.js"></script>
</body>
</html>
`;
}

/* ---------- トップ ---------- */
function top() {
  return page({
    title: 'Yahibo Studio',
    desc: '企画書・構成・台本を共同で書き、そのまま動画編集へ。ブラウザーでも、パソコンのアプリでも使えます。',
    cur: 'top',
    body: `<main>
<section class="hero"><div class="wrap">
  <h1>企画から編集まで、<br>チームで番組をつくる。</h1>
  <p>企画書・構成・台本を共同で書き、そのまま動画編集へ。ブラウザーでも、パソコンのアプリでも使えます。</p>
  <div class="cta"><a class="b pri xl" href="/app/">ブラウザーで始める</a><a class="b xl" href="/downloads/">デスクトップ版をダウンロード</a></div>
  <div class="shot" aria-hidden="true"><div class="bar"><i></i><i></i><i></i></div><div class="in"><div class="side"><span></span><span></span><span></span><span style="width:60%"></span></div><div class="main"><div></div><div></div><div></div></div></div></div>
</div></section>
<section class="sec" id="apps"><div class="wrap">
  <h2>アプリ</h2><p class="lead">1 つのアカウントで、すべてのアプリを使えます</p>
  <div class="apps">
    <div class="app"><span class="lg sw" aria-hidden="true">S</span><h3>Scenario Writer</h3><p>企画書・構成・絵コンテ・台本。チームで同じ欄を同時に書けます。</p><div class="r"><a class="b pri" href="/scenario/">ブラウザーで開く</a></div></div>
    <div class="app"><span class="lg me" aria-hidden="true">M</span><h3>Matsuko Editor</h3><p>動画編集。台本の行とつながり、字幕・音声もまとめて仕上げます。</p><div class="r"><a class="b pri" href="/editor/">ブラウザーで開く</a><a class="b" href="/downloads/">ダウンロード</a></div></div>
    <div class="app">${PO}<h3>Yahibo Studio Portal</h3><p>アプリとプロジェクトの入り口。更新もここからまとめて。</p><div class="r"><a class="b pri" href="/app/">開く</a></div></div>
  </div>
</div></section>
<section class="sec band"><div class="wrap">
  <h2>はじめかた</h2><p class="lead">授業や部活動でも、すぐに始められます</p>
  <div class="flow"><div><b>ログイン</b><span>学校・職場・個人の Microsoft アカウント</span></div><div><b>プロジェクトを作る</b><span>招待コードでメンバーを呼ぶ</span></div><div><b>台本を書く</b><span>同時編集・役割ごとの権限</span></div><div><b>動画にする</b><span>Matsuko Editor に読み込む</span></div></div>
</div></section>
</main>`,
  });
}

/* ---------- ダウンロード ---------- */
function downloads(r) {
  const row = (label, a) => (a ? `<a href="${h(a.url)}">${label}<span>${a.size}</span></a>` : '');
  let inner;
  if (!r) {
    inner = `<div class="big" id="big"><span class="lg me" aria-hidden="true">M</span><div class="g"><div class="t">Matsuko Editor をダウンロード</div><div class="ds">Windows・Mac・Linux</div></div><div class="bs"><a class="b pri xl" href="${REL_PAGE}">ダウンロード</a></div></div>`;
  } else {
    const c = cards(r);
    const first = c.win || c.mac || c.linux;
    inner = `<div class="ver">バージョン ${h(r.ver)}・${h(r.date)}・<a href="${h(r.notes)}">リリースノート</a></div>
  <div class="big" id="big"><span class="lg me" aria-hidden="true">M</span><div class="g"><div class="t">${h(first ? first.t : '')}</div><div class="ds">${h(first ? first.ds : '')}</div></div><div class="bs">${first ? first.bs.map((b, i) => `<a class="b xl${i ? '' : ' pri'}" href="${h(b.url)}">${h(b.label)}</a>`).join('') : ''}</div></div>
  <div class="inc"><div><span class="lg me" aria-hidden="true">M</span>Matsuko Editor</div><div><span class="lg sw" aria-hidden="true">S</span>Scenario Writer</div><div>${PO}Yahibo Studio Portal</div></div>
  <div class="os">
    <div><h3>Windows</h3>${row('インストーラー（.exe）', r.win)}</div>
    <div><h3>Mac</h3>${row('Apple シリコン（.dmg）', r.macArm)}${row('Intel（.dmg）', r.macIntel)}</div>
    <div><h3>Linux</h3>${row('AppImage', r.appimage)}${row('Debian・Ubuntu（.deb）', r.deb)}</div>
  </div>
  <p class="note">1 回のインストールで 3 つのアプリが入ります。インストールしたあとの更新は、Yahibo Studio Portal の「更新」から行えます。ブラウザー版はインストールなしで使えます。</p>
  <script type="application/json" id="rel">${JSON.stringify({ cards: c }).replace(/</g, '\\u003c')}</script>`;
  }
  return page({
    title: 'ダウンロード - Yahibo Studio',
    desc: 'Matsuko Editor（Scenario Writer・Yahibo Studio Portal つき）のデスクトップ版のダウンロード。Windows・Mac・Linux。',
    cur: 'downloads',
    body: `<main><div class="wrap dl">
  <h1>ダウンロード</h1>
  ${inner}
</div></main>`,
  });
}


if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const f = process.argv[2];
  const rel = f && existsSync(f) ? readRelease(JSON.parse(readFileSync(f, 'utf8'))) : null;
  mkdirSync(join(pub, 'downloads'), { recursive: true });
  writeFileSync(join(pub, 'index.html'), top());
  writeFileSync(join(pub, 'downloads', 'index.html'), downloads(rel));
  copyFileSync(join(root, 'site', 'site.css'), join(pub, 'site.css'));
  copyFileSync(join(root, 'site', 'site.js'), join(pub, 'site.js'));
  copyFileSync(join(root, 'site', 'logo', 'favicon.svg'), join(pub, 'favicon.svg'));
  copyFileSync(join(root, 'site', 'logo', 'apple-touch-icon.png'), join(pub, 'apple-touch-icon.png'));
  console.log('build-site: public/index.html・public/downloads/index.html' + (rel ? `（${rel.ver}）` : '（リリースなし）'));
}
