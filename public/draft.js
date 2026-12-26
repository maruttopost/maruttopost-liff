// 投稿文作成の入力中の内容を、このスマホの中だけに残す（2026年12月27日 7時57分 Kenさん承認。画面見本_下書き_02）。
// ・LINE の×で閉じても、次に開いた時に続きから編集できるようにする。処理（サーバー）には送らない。
// ・残すのは最後の1つだけ。期間は決めない。別の LINE の人が使った時は、前の人の分を消す。
// ・スマホが保存を断る時（空きが無い など）は、何も言わずに、残さないまま動く。
(function () {
  'use strict';
  var DB = 'maruttopost', STORE = 'draft', WAIT_MS = 3000;
  var opened = null;

  function user() {
    try { var t = window.liff.getDecodedIDToken(); return t && typeof t.sub === 'string' ? t.sub : ''; } catch (e) { return ''; }
  }
  function open() {
    if (opened) return opened;
    opened = new Promise(function (ok, ng) {
      if (!window.indexedDB) { ng(new Error('no_idb')); return; }
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE); };
      r.onsuccess = function () {
        var db = r.result;
        db.onclose = db.onversionchange = function () { try { db.close(); } catch (e) { /* 閉じてある */ } opened = null; };
        ok(db);
      };
      r.onerror = r.onblocked = function () { ng(r.error || new Error('blocked')); };
    });
    opened.catch(function () { opened = null; });
    return opened;
  }
  function once(mode, work) {
    return open().then(function (db) {
      return new Promise(function (ok, ng) {
        var tx = db.transaction(STORE, mode), req = work(tx.objectStore(STORE));
        tx.oncomplete = function () { ok(req ? req.result : undefined); };
        tx.onerror = tx.onabort = function () { ng(tx.error || new Error('abort')); };
      });
    });
  }
  // work(置き場所) を1つのまとまりで行う。頼んだ順に1つずつ（残すと消すの順番が入れ替わらないように）。
  // iPhone では、ほかのアプリから戻った後などに、つながりが切れたままになることがあるので、1回だけ開き直してやり直す
  var line = Promise.resolve();
  function run(mode, work) {
    var p = line.then(function () {
      return once(mode, work).catch(function (e) {
        if (e && e.name === 'QuotaExceededError') throw e;
        opened = null;
        return once(mode, work);
      });
    });
    line = limit(p).catch(function () { return null; });
    return p;
  }
  function limit(p) { return Promise.race([p, new Promise(function (ok, ng) { setTimeout(function () { ng(new Error('slow')); }, WAIT_MS); })]); }

  window.MPDraft = Object.freeze({
    // name：form（入力）・photo（今の画像）・gen（投稿文を作った時の画像）・trim（SNSごとに切り取った画像）
    put: function (name, value) {
      var u = user();
      if (!u) return Promise.reject(new Error('no_user'));
      return run('readwrite', function (s) { s.put({ user: u, value: value }, name); });
    },
    get: function (name) {
      var u = user();
      if (!u) return Promise.resolve(null);
      return limit(run('readonly', function (s) { return s.get(name); })).then(function (r) { return r && r.user === u ? r.value : null; });
    },
    remove: function (name) { return run('readwrite', function (s) { s.delete(name); }).catch(function () { return null; }); },
    clear: function () { return run('readwrite', function (s) { s.clear(); }).catch(function () { return null; }); },
    // 別の人の分が残っていたら消す
    tidy: function () {
      var u = user();
      return limit(run('readonly', function (s) { return s.get('form'); })).then(function (r) { return r && u && r.user !== u ? window.MPDraft.clear() : null; });
    },
  });
})();
