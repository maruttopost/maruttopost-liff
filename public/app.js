// 作る順番の1-1・1-2：ログインの確かめ（設計書 第6章）と、利用者の表とのつながりの確かめ（第4章）。
// LINE の ID トークンを処理に送り、処理が LINE に確かめてから通行証を返す。
// 通行証の期限が切れたら、自動でもう一度確かめる。
(function () {
  'use strict';
  var cfg = window.MARUTTOPOST_CONFIG;
  var statusEl = document.getElementById('status');
  var detailEl = document.getElementById('detail');
  var RETRY_FLAG = 'mp_login_retry';
  var sessionToken = null; // 通行証はこの画面の中だけで持つ（端末には残さない）

  function show(text, detail) {
    statusEl.textContent = text;
    detailEl.textContent = detail || '';
  }

  function cleanUrl() {
    return window.location.origin + window.location.pathname;
  }

  // ID トークンを取り直す（LINE の中では1回だけ開き直す。外のブラウザではログインし直す）
  function refreshLogin() {
    if (liff.isInClient()) {
      if (sessionStorage.getItem(RETRY_FLAG)) return false;
      sessionStorage.setItem(RETRY_FLAG, '1');
      window.location.replace(cleanUrl());
      return true;
    }
    liff.logout();
    liff.login({ redirectUri: cleanUrl() });
    return true;
  }

  function idTokenExpired() {
    var d = liff.getDecodedIDToken();
    return !d || typeof d.exp !== 'number' || d.exp * 1000 <= Date.now() + 30000;
  }

  // 処理から通行証をもらう。結果：{ ok, status, name }
  function signIn() {
    if (idTokenExpired()) {
      if (refreshLogin()) return Promise.resolve(null);
    }
    var idToken = liff.getIDToken();
    if (!idToken) return Promise.resolve({ ok: false, status: 0 });
    // ミニアプリは「名前を見る許可」を、初めて名前を使う時に聞く（同意の簡略化）。
    // ここで LINE の名前を一度読んで、許可の画面を出す。断られてもログインは続ける。
    // 名前そのものは送らない（処理が LINE から直接もらう）。
    return liff.getProfile().catch(function () { return null; }).then(function () {
      return postAuth(idToken);
    });
  }

  function postAuth(idToken) {
    return fetch(cfg.apiBase + '/auth/line', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: idToken, accessToken: liff.getAccessToken() || '' }),
      credentials: 'omit',
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (j) {
        if (res.status === 200 && j && j.ok) {
          sessionToken = j.token;
          sessionStorage.removeItem(RETRY_FLAG);
          return { ok: true, status: 200, name: j.name || '' };
        }
        if (res.status === 401 && refreshLogin()) return null;
        return { ok: false, status: res.status };
      });
    });
  }

  // 通行証を付けて処理に問い合わせる。期限切れ（401）なら1回だけ取り直す
  function authFetch(path, opts, retried) {
    var o = opts || {};
    var headers = Object.assign({}, o.headers || {}, { Authorization: 'Bearer ' + sessionToken });
    return fetch(cfg.apiBase + path, Object.assign({}, o, { headers: headers, credentials: 'omit' }))
      .then(function (res) {
        if (res.status !== 401 || retried) return res;
        return signIn().then(function (r) {
          if (!r || !r.ok) return res;
          return authFetch(path, opts, true);
        });
      });
  }

  function start() {
    if (!window.liff) {
      show('ログインできませんでした。', 'LINE の部品を読み込めませんでした。');
      return;
    }
    liff.init({ liffId: cfg.liffId })
      .then(function () {
        if (!liff.isLoggedIn()) {
          liff.login({ redirectUri: cleanUrl() });
          return null;
        }
        return signIn();
      })
      .then(function (r) {
        if (!r) return null;
        if (!r.ok) {
          if (r.status === 403) {
            show('ご利用を停止しています。', '');
            return null;
          }
          show('ログインできませんでした。', r.status
            ? '処理が本人の確かめを断りました（' + r.status + '）。'
            : 'LINE から本人の証明を受け取れませんでした。');
          return null;
        }
        show((r.name ? r.name + 'さん' : 'あなた') + 'として入りました。', '通行証を確かめています。');
        return authFetch('/me').then(function (res) {
          if (res.status !== 200) {
            detailEl.textContent = '通行証を確かめられませんでした（' + res.status + '）。';
            return null;
          }
          return res.json().then(function (j) {
            var plan = j && j.plan && j.plan.name ? j.plan.name : '';
            detailEl.textContent = '通行証も確かめました。' + (plan ? 'プラン：' + plan : '');
          });
        });
      })
      .catch(function () {
        show('ログインできませんでした。', '通信がうまくいきませんでした。');
      });
  }

  start();
})();
