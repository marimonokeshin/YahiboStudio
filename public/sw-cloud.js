/* Scenario Writer：保存先のクラウド（MatsukoEditor の docs/account-plan.md の段階 5-2・5-3・5-5）
   - 管理者が「保存先」に OneDrive・Google ドライブを選ぶと、プロジェクトの中身（snap() の JSON）を、
     その管理者のクラウドの「Yahibo Studio」フォルダーに「<名前>.json」で保存する。決めたことはサーバーの stores の表（中身は置かない）
   - 保存するのは、保存先を決めた人（owner）の画面だけ。開いているあいだ、変わっていれば 2 分ごとと、画面を閉じる・切りかえるときに保存する
   - 中身の受け渡しは今までどおり同時編集とサーバーで行う。サーバーの中身（D1・同時編集）は消さない（D1 の写しを送る間隔だけ延ばす：collab.js）
   - 「このサーバー」に戻すと、クラウドへの保存をやめる。クラウドのファイルは消さない
   - ログインの鍵は Matsuko Editor のブラウザ版と同じ（localStorage の matsuko.od・matsuko.gd）。サーバーには置かない
   - 画面（index.html）は、メンバーのページで YSWS.card(adm) を呼ぶだけ。保存・読み込み・同期の処理（snap・apply など）は変えない */
(function () {
  if (!window.YSW) return;
  var W = window, DIR = 'Yahibo Studio', EVERY = 2 * 60 * 1000;
  var NAME = { od: 'OneDrive', gd: 'Google ドライブ' };
  var CFG = null, ST = undefined, last = '', lastAt = 0, busy = false, warned = false, err = '';

  function now() { return Math.floor(Date.now() / 1000); }
  function J(n) { return /[A-Za-z]$/.test(n) ? n + ' ' : n; }
  function e(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function toast(m) { if (typeof W.toast === 'function') W.toast(m); }
  function rerender() { if (typeof W.render === 'function' && typeof W.CB !== 'undefined' && W.CB && W.CB.on) try { W.render(); } catch (x) { } }
  function rnd(n) { var c = 'abcdefghijkmnpqrstuvwxyz23456789', a = new Uint8Array(n), s = ''; crypto.getRandomValues(a); for (var i = 0; i < n; i++) s += c[a[i] % c.length]; return s; }
  function b64u(buf) { var s = '', b = new Uint8Array(buf); for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function load(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (x) { return null; } }
  function store(k, v) { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch (x) { } }
  function redir() { return location.origin + '/scenario/'; }
  function cfg() {
    if (CFG) return Promise.resolve(CFG);
    return fetch('/api/ping', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) { CFG = { od: j.clientId || '', gd: j.googleId || '' }; return CFG; });
  }

  /* ---------- ログイン（ポップアップ。Matsuko Editor の onedrive.ts・gdrive.ts と同じ形） ---------- */
  function popup(w, url, st) {
    return Promise.resolve(url).then(function (u) {
      w.location.href = u;
      return new Promise(function (ok, ng) {
        var t = setInterval(function () {
          if (w.closed) { clearInterval(t); ng(new Error('cancel')); return; }
          var href = ''; try { href = w.location.href; } catch (x) { return; }
          if (!href || href.indexOf(location.origin) !== 0) return;
          var hs = new URLSearchParams((w.location.hash || '').replace(/^#/, ''));
          if (hs.get('state') !== st) return;
          clearInterval(t); try { w.close(); } catch (x) { }
          if (hs.get('error')) ng(new Error(hs.get('error_description') || hs.get('error'))); else ok(hs);
        }, 100);
      });
    });
  }
  var OD_AUTH = 'https://login.microsoftonline.com/common/oauth2/v2.0/', OD_SCOPE = 'openid profile offline_access User.Read Files.ReadWrite';
  function odToken(p) {
    var body = new URLSearchParams(Object.assign({ client_id: CFG.od, scope: OD_SCOPE }, p));
    return fetch(OD_AUTH + 'token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: body }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.access_token) throw new Error(j.error_description || j.error || 'token');
      var old = load('matsuko.od') || {}, id = {};
      try { if (j.id_token) id = JSON.parse(decodeURIComponent(escape(atob(j.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))); } catch (x) { }
      store('matsuko.od', { at: j.access_token, rt: j.refresh_token || old.rt, exp: now() + (j.expires_in || 3600), name: id.name || old.name || '', email: id.preferred_username || old.email || '' });
      return j.access_token;
    });
  }
  function login(prov) {
    var st = prov + rnd(20);
    /* ポップアップは押した直後に開く（ブラウザが止めないように）。アドレスはあとで入れる */
    var w = W.open('', 'ysw-cloud', 'width=520,height=680');
    if (!w) { toast('ポップアップを許可してください'); return Promise.reject(new Error('popup')); }
    if (!CFG) { try { w.close(); } catch (x) { } return Promise.reject(new Error('設定を読み込めませんでした')); }
    if (prov === 'gd') {
      var q = new URLSearchParams({ client_id: CFG.gd, response_type: 'token', redirect_uri: redir(), scope: 'openid email profile https://www.googleapis.com/auth/drive.file', state: st, include_granted_scopes: 'true', prompt: 'select_account' });
      return popup(w, 'https://accounts.google.com/o/oauth2/v2/auth?' + q, st).then(function (hs) {
        if (!/drive\.file/.test(hs.get('scope') || '')) throw new Error('Google ドライブへのアクセスが許可されていません');
        var at = hs.get('access_token'), exp = now() + (+hs.get('expires_in') || 3600);
        return fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + at } }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }).then(function (u) {
          var old = load('matsuko.gd') || {};
          store('matsuko.gd', { at: at, exp: exp, name: u.name || old.name || '', email: u.email || old.email || '' });
        });
      });
    }
    var ver = rnd(64);
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver)).then(function (dg) {
      var q2 = new URLSearchParams({ client_id: CFG.od, response_type: 'code', redirect_uri: redir(), response_mode: 'fragment', scope: OD_SCOPE, state: st, code_challenge: b64u(dg), code_challenge_method: 'S256', prompt: 'select_account' });
      return popup(w, OD_AUTH + 'authorize?' + q2, st);
    }).then(function (hs) { return odToken({ grant_type: 'authorization_code', code: hs.get('code'), redirect_uri: redir(), code_verifier: ver }); });
  }
  function user(prov) { var t = load(prov === 'gd' ? 'matsuko.gd' : 'matsuko.od'); return t && (prov === 'gd' ? t.email : t.rt) ? { name: t.name || '', email: t.email || '' } : null; }
  function ready(prov) { var t = load(prov === 'gd' ? 'matsuko.gd' : 'matsuko.od'); return prov === 'gd' ? !!(t && t.at && t.exp - 60 > now()) : !!(t && t.rt); }
  function token(prov) {
    var t = load(prov === 'gd' ? 'matsuko.gd' : 'matsuko.od');
    if (t && t.at && t.exp - 60 > now()) return Promise.resolve(t.at);
    if (prov === 'od' && t && t.rt) return cfg().then(function () { return odToken({ grant_type: 'refresh_token', refresh_token: t.rt }); });
    return Promise.reject(new Error('LOGIN'));
  }
  function ensure(prov) { return ready(prov) ? Promise.resolve() : login(prov); }

  /* ---------- クラウドに書く ---------- */
  function jsonOrThrow(r) { if (r.ok) return r.json(); return r.json().catch(function () { return {}; }).then(function (j) { if (r.status === 401) throw new Error('LOGIN'); throw new Error((j.error && j.error.message) || 'HTTP ' + r.status); }); }
  function q(v) { return "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"; }
  /** 中身を保存する。fid があれば、そのファイルを書き換える。返すのは { fid } */
  function put(prov, fid, name, text) {
    return token(prov).then(function (at) {
      var A = { Authorization: 'Bearer ' + at };
      if (prov === 'od') {
        var url = fid ? 'https://graph.microsoft.com/v1.0/me/drive/items/' + encodeURIComponent(fid) + '/content'
          : 'https://graph.microsoft.com/v1.0/me/drive/root:/' + encodeURIComponent(DIR) + '/' + encodeURIComponent(name) + ':/content?@microsoft.graph.conflictBehavior=rename';
        return fetch(url, { method: 'PUT', headers: Object.assign({ 'content-type': 'application/json' }, A), body: text }).then(jsonOrThrow).then(function (j) { return { fid: j.id, name: j.name }; });
      }
      var API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
      if (fid) return fetch(UP + '/files/' + encodeURIComponent(fid) + '?uploadType=media&fields=id,name', { method: 'PATCH', headers: Object.assign({ 'content-type': 'application/json' }, A), body: text }).then(jsonOrThrow).then(function (j) { return { fid: j.id, name: j.name }; });
      return fetch(API + '/files?q=' + encodeURIComponent('name=' + q(DIR) + " and mimeType='application/vnd.google-apps.folder' and 'root' in parents and trashed=false") + '&fields=files(id)', { headers: A }).then(jsonOrThrow).then(function (j) {
        if (j.files && j.files.length) return j.files[0].id;
        return fetch(API + '/files?fields=id', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, A), body: JSON.stringify({ name: DIR, mimeType: 'application/vnd.google-apps.folder', parents: ['root'] }) }).then(jsonOrThrow).then(function (f) { return f.id; });
      }).then(function (dir) {
        var bd = 'ysw' + rnd(16);
        var body = '--' + bd + '\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify({ name: name, parents: [dir], mimeType: 'application/json' }) + '\r\n--' + bd + '\r\ncontent-type: application/json\r\n\r\n' + text + '\r\n--' + bd + '--';
        return fetch(UP + '/files?uploadType=multipart&fields=id,name', { method: 'POST', headers: Object.assign({ 'content-type': 'multipart/related; boundary=' + bd }, A), body: body }).then(jsonOrThrow).then(function (f) { return { fid: f.id, name: f.name }; });
      });
    });
  }
  function content() { return typeof W.snap === 'function' ? JSON.stringify(W.snap()) : ''; }
  function fileName() { var t = (W.S && W.S.plan && W.S.plan.title) || YSW.pj || 'project'; return String(t).replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 80) + '.json'; }

  /* ---------- 保存先（サーバーの stores） ---------- */
  function refresh() { return YSW.api('store').then(function (j) { ST = j.store || null; rerender(); }).catch(function () { }); }
  function saveNow(force) {
    if (!ST || !ST.mine || busy) return Promise.resolve();
    var txt = content(); if (!txt || (!force && txt === last)) return Promise.resolve();
    if (!ready(ST.prov)) { err = 'LOGIN'; if (!warned) { warned = true; toast('保存先の ' + J(NAME[ST.prov]) + 'に、もう一度ログインしてください（メンバーのページ）'); rerender(); } return Promise.resolve(); }
    busy = true;
    return put(ST.prov, ST.fid, ST.name || fileName(), txt).then(function (r) {
      busy = false; last = txt; lastAt = Date.now(); err = ''; warned = false;
      var nf = r.fid !== ST.fid; ST.fid = r.fid; ST.saved = Date.now();
      return YSW.api('store', { saved: true, fid: nf ? r.fid : undefined }).catch(function () { });
    }).catch(function (x) { busy = false; err = String(x && x.message || x); if (err === 'LOGIN') store(ST.prov === 'gd' ? 'matsuko.gd' : 'matsuko.od', Object.assign(load(ST.prov === 'gd' ? 'matsuko.gd' : 'matsuko.od') || {}, { exp: 0 })); rerender(); });
  }
  function choose(prov) {
    if (!prov) {
      if (!confirm('保存先を「このサーバー」に戻します。クラウドのファイルは削除しません。')) { rerender(); return; }
      YSW.api('store', { prov: null }).then(function () { ST = null; toast('保存先をこのサーバーに戻しました'); rerender(); }).catch(function (x) { toast(String(x.message || x)); rerender(); });
      return;
    }
    busy = true;
    ensure(prov).then(function () {
      var txt = content(), nm = fileName();
      return put(prov, null, nm, txt).then(function (r) {
        var u = user(prov) || {};
        return YSW.api('store', { prov: prov, fid: r.fid, name: r.name || nm, email: u.email || '' }).then(function () { last = txt; lastAt = Date.now(); err = ''; return refresh(); }).then(function () { toast(J(NAME[prov]) + 'の「' + DIR + '」に「' + (r.name || nm) + '」を保存しました'); });
      });
    }).catch(function (x) { var m = String(x && x.message || x); if (m !== 'cancel' && m !== 'popup') toast('保存先を変えられませんでした：' + m); }).then(function () { busy = false; rerender(); });
  }

  /** メンバーのページのカード */
  function card(adm) {
    if (ST === undefined || !W.CB || !W.CB.on || W.CB.guest) return '';
    var who = ST && W.CB.mem && W.CB.mem[ST.owner] ? W.CB.mem[ST.owner].name : '';
    var cur = ST ? ST.prov : '';
    var h = '<div class="card"><b>保存先</b><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px">';
    if (adm) h += '<select data-sws-prov aria-label="保存先" style="width:auto">' + [['', 'このサーバー'], ['od', 'OneDrive'], ['gd', 'Google ドライブ']].filter(function (o) { return !o[0] || (CFG && CFG[o[0]]); }).map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === cur ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
    else h += '<span>' + (ST ? e(NAME[ST.prov]) : 'このサーバー') + '</span>';
    if (busy) h += '<span style="color:var(--mu)">保存しています…</span>';
    h += '</div>';
    if (ST) {
      h += '<div style="color:var(--mu);margin-top:6px">' + e(NAME[ST.prov]) + ' › ' + DIR + ' › ' + e(ST.name) + '</div>';
      h += '<div style="color:var(--mu)">保存する人：' + e(ST.mine ? '自分' + (ST.email ? '（' + ST.email + '）' : '') : who || '管理者') + (ST.saved ? '・最後の保存：' + e(new Date(ST.saved).toLocaleString()) : '') + '</div>';
      if (ST.mine) {
        h += '<div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">' + (ready(ST.prov) ? '<button class="b" data-sws-save>今すぐ保存</button>' : '<button class="b" data-sws-login>' + e(J(NAME[ST.prov])) + 'にログイン</button>') + '</div>';
        if (err && err !== 'LOGIN') h += '<div style="color:var(--er,#e5484d);margin-top:6px">保存できませんでした：' + e(err) + '</div>';
      }
    }
    return h + '</div>';
  }

  document.addEventListener('change', function (ev) {
    var s = ev.target.closest && ev.target.closest('[data-sws-prov]'); if (!s) return;
    if (typeof W.hasR !== 'function' || !W.hasR('管理者')) return;
    choose(s.value);
  });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-sws-save],[data-sws-login]'); if (!b || !ST || !ST.mine) return;
    if (b.hasAttribute('data-sws-login')) { login(ST.prov).then(function () { err = ''; warned = false; rerender(); return saveNow(true); }).catch(function (x) { var m = String(x && x.message || x); if (m !== 'cancel' && m !== 'popup') toast('ログインできませんでした：' + m); }); return; }
    saveNow(true).then(function () { if (!err) toast('保存しました'); rerender(); });
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden) saveNow(false); });
  addEventListener('pagehide', function () { saveNow(false); });

  /* 共同作業が始まったら、保存先を読む。そのあと、変わっていれば 2 分ごとに保存する */
  var started = false;
  setInterval(function () {
    if (!W.CB || !W.CB.on || W.CB.guest) return;
    if (!started) { started = true; cfg().catch(function () { }); refresh(); setInterval(refresh, 5 * 60 * 1000); return; }
    if (ST && ST.mine && Date.now() - lastAt >= EVERY) saveNow(false);
  }, 5000);

  W.YSWS = {
    card: card,
    /** 保存先がクラウドか（collab.js が、D1 の写しを送る間隔を延ばすのに使う） */
    cloud: function () { return !!ST; }
  };
})();
