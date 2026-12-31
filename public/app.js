// ログイン（設計書 第6章）と、開いた時の読み込み。画面の枠は frame.js（作る順番の1-3）。
// LINE の ID トークンを処理に送り、処理が LINE に確かめてから通行証を返す。
// 通行証の期限が切れたら、自動でもう一度確かめる。
(function () {
  'use strict';
  var cfg = window.MARUTTOPOST_CONFIG;
  var RETRY_FLAG = 'mp_login_retry';
  var sessionToken = null; // 通行証はこの画面の中だけで持つ（端末には残さない）

  // 開き直しても、メールのボタンなどで決まった行き先（?screen=…&tab=…）に着くように残す。最初の画面を出した後は付けない
  var openQuery = '';
  function cleanUrl() {
    return window.location.origin + window.location.pathname + openQuery;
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
        return { ok: false, status: res.status, json: j };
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

  // 画面の中身から処理を呼ぶ道具（通行証を付ける・利用停止なら覆いを出す）。{ status, json } を返す
  function api(method, path, body) {
    var o = { method: method };
    if (body !== undefined) {
      o.headers = { 'Content-Type': 'application/json' };
      o.body = JSON.stringify(body);
    }
    return authFetch(path, o).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (j) {
        if (res.status === 403 && j && j.error === 'suspended') showStopped(j);
        if (res.status === 503 && j && j.maintenance) MP.showCover('maintenance', j.message); // どの問い合わせでも同じ（8-4）
        if (res.status === 403 && j && j.error === 'email_unconfirmed') MPAPI.quietMe(); // 確認が済むまで利用できない（8-7）。今の状態を読み、確認のお願いの画面にする
        return { status: res.status, json: j || {} };
      });
    }, function () { return { status: 0, json: {} }; });
  }
  window.MPAPI = Object.freeze({
    get: function (path) { return api('GET', path); },
    put: function (path, body) { return api('PUT', path, body); },
    post: function (path, body) { return api('POST', path, body); },
    // 本人の情報を読み直して、サブバーも新しくする（読めない時は null）
    me: function () { return loadMe().catch(function () { return null; }); },
    // 裏で読み直す（読めなくても、今の画面の中身は消さない）
    quietMe: function () {
      return api('GET', '/me').then(function (r) {
        if (r.status === 200 && r.json.ok) { MP.setSubbar(r.json); return r.json; }
        if (r.status === 503 && r.json.maintenance) MP.showCover('maintenance', r.json.message);
        return null;
      });
    },
  });

  // 利用停止・強制退会の画面（画面見本_利用停止と強制退会_01 の5枚目。2026年12月29日 0時26分 Kenさん承認）。kind：stop・out（deleteOn：データを消す日）・gone（消した後）
  function showStopped(j) {
    var k = (j && j.kind) || 'stop', d = /^(\d{4})-(\d{2})-(\d{2})$/.exec((j && j.deleteOn) || '');
    var ask = 'ご不明な点がございましたら、下記までお問い合わせください。\nsupport@maruttopost.jp', bad = '利用規約に違反する行為が確認されたため、';
    MP.showCover('suspended', (k === 'gone' ? bad + 'まるっとポストをご利用いただけません。\n'
      : k === 'out' ? bad + 'ご利用を停止し、ご契約を終了しました。\n今後、ご利用料金の請求はありません。\n' + (d ? 'データは、' + d[1] + '年' + Number(d[2]) + '月' + Number(d[3]) + '日に削除されます。\n' : '')
        : '利用規約に違反している可能性があるため、ご利用を一時的に停止しております。\n停止中、ご予約の投稿は行われません。\nご利用料金も請求されません。\nデータは残っています。\n') + ask,
    k === 'stop' ? 'ご利用を停止しております' : 'ご利用いただけません');
  }

  // 本人の情報（プラン・残り予約枠・連携状況）を読んで、サブバーに出す
  function loadMe() {
    return authFetch('/me').then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (j) {
        if (res.status === 200 && j && j.ok) {
          MP.setSubbar(j);
          if (j.plan && j.plan.code === 'TRIAL') MPDraft.clear(); // 退会した後は、残していた入力も消す
          return j;
        }
        if (res.status === 503 && j && j.maintenance) {
          MP.showCover('maintenance', j.message);
          return null;
        }
        if (res.status === 403) {
          showStopped(j);
          return null;
        }
        MP.showMessage('情報を読み込めませんでした（' + res.status + '）。\nお手数ですが、右上の「🔄 更新」を押してください。', true);
        return null;
      });
    });
  }

  function start() {
    if (!window.liff) {
      MP.showMessage('ログインできませんでした。\nLINEの情報を読み込めませんでした。', true);
      return;
    }
    var route = MP.initialRoute(); // LINE から「?screen=」付きで開いた時は、初期化の前は liff.state に入っている
    if (route.query) openQuery = '?screen=' + route.screen + (route.tab ? '&tab=' + encodeURIComponent(route.tab) : '');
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
            showStopped(r.json);
            return null;
          }
          MP.showMessage('ログインできませんでした。\n' + (r.status
            ? 'ご本人の確認ができませんでした（' + r.status + '）。'
            : 'LINEからご本人の情報を受け取れませんでした。'), true);
          return null;
        }
        return loadMe().then(function (me) {
          openQuery = '';
          // お申し込みの途中でメールアドレスの確認をして戻ってきた人は、プランの画面から続ける（8-7）
          var back = me && !route.query && me.plan && me.plan.code === 'TRIAL' && MPPlan.waiting();
          if (me) MP.go(back ? 'plan' : route.screen, back ? undefined : route.tab);
        });
      })
      .catch(function () {
        MP.showMessage('ログインできませんでした。\n通信エラーが発生しました。', true);
      });

    // 「🔄 更新」：本人の情報を読み直して、今の画面を出し直す
    MP.onRefresh(function () {
      if (!sessionToken) { location.reload(); return; }
      var now = MP.current();
      MP.confirmLeave().then(function (ok) {
        if (!ok) return null;
        return loadMe();
      }).then(function (me) {
        if (me) MP.go(now.screen, now.tab);
      }).catch(function () {
        MP.notice('通信エラーが発生しました。お手数ですが、もう一度お試しください。');
      });
    });
  }

  start();
})();
