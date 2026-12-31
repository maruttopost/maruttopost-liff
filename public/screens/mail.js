// 連絡先メールアドレスの確認の案内（作る順番の8-7。画面見本_メールアドレスの必須化_04 の⑦を2026年12月31日 18時13分 Kenさん承認）。
// ・確認が済むまで、どの画面でも一番上（#mail-bar）に出す。機能は止めない。上の帯と同じ値（/me の mail）から描く。
// ・メールのボタンはブラウザで開く。まるっとポストに戻ってきた時に読み直し、済んでいれば案内を消す。
// ・言葉は、他社の書き方を調べて Kenさんが承認した物。変える時は api の docs/承認された言葉.md を見て、承認を受ける。
(function () {
  'use strict';
  var now = null; // { state, to }。null は案内が要らない時
  var listeners = [];
  var sending = false;
  var FAILED = '送信できませんでした。お手数ですが、時間をおいて、もう一度お試しください。';

  function b(s) { return String(s).replace(/\^/g, '<wbr>'); }

  // 確認メールをもう一度送る。btn：押したボタン（送る間は止める）
  function resend(btn) {
    if (sending) return;
    sending = true;
    var label = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = '送信中です…';
    MPAPI.post('/profile/email/resend', {}).catch(function () { return { status: 0, json: {} }; }).then(function (r) {
      sending = false;
      btn.disabled = false;
      btn.innerHTML = label;
      if (r.status === 503 && r.json.maintenance) { MP.showCover('maintenance', r.json.message); return; }
      if (r.status === 200 && r.json.ok) {
        if (r.json.result === 'none') { again().then(tell); return; } // ほかの端末などで、もう確認が済んでいた
        MP.toast('確認メールを送信しました。');
        return;
      }
      if (r.status !== 403) MP.notice(FAILED);
    });
  }

  function draw(me) {
    var m = me && me.mail;
    var before = now;
    now = m && typeof m.to === 'string' ? { state: m.state, to: m.to } : null;
    if ((before && before.to + before.state) !== (now && now.to + now.state)) tell();
    var box = document.getElementById('mail-bar');
    if (!box) return;
    box.textContent = '';
    box.hidden = !now;
    if (!now) return;
    var c = document.createElement('div');
    c.className = 'py-bar ok';
    if (now.state) {
      c.innerHTML = '<b class="t">✉️ ' + b('メールアドレス確認の^お願い') + '</b>' + b('確認メールを^ご確認^ください。') + '<div>送信先：<span></span></div>' +
        '<button type="button" class="sheet-btn sheet-btn-primary">' + b('確認メールを^再送信する') + '</button><button type="button" class="sheet-btn sheet-btn-cancel two">' + b('メールアドレスを^変更する') + '</button>';
      c.querySelector('div span').textContent = now.to;
      c.querySelector('.sheet-btn-primary').addEventListener('click', function () { resend(this); });
    } else { // 必須になる前に申し込んだ人で、まだ登録が無い時
      c.innerHTML = '<b class="t">✉️ ' + b('メールアドレス登録の^お願い') + '</b>' + b('障害などの^重要な^お知らせを^お送りします。') + '<button type="button" class="sheet-btn sheet-btn-primary two">' + b('メールアドレスを^登録する') + '</button>';
    }
    c.querySelector('.two').addEventListener('click', function () {
      var cur = MP.current();
      if (cur.screen !== 'settings' || cur.tab !== 'account') MP.navigate('settings', 'account');
      show(0);
    });
    box.appendChild(c);
  }
  // 登録タブの連絡先メールアドレスの欄まで動かす（画面を読み終わるまで少し待つ）
  function show(n) {
    var e = document.getElementById('f-email');
    if (e) { e.scrollIntoView({ block: 'center' }); e.focus({ preventScroll: true }); return; }
    if (n < 40) setTimeout(function () { show(n + 1); }, 150);
  }

  function tell() { listeners.slice().forEach(function (f) { f(); }); }
  function again() { return MPAPI.quietMe().catch(function () {}); }
  document.addEventListener('visibilitychange', function () { if (document.hidden) return; if (now && now.state) again(); else tell(); });

  window.MPMail = Object.freeze({ draw: draw, resend: resend, on: function (f) { listeners.push(f); }, off: function (f) { listeners = listeners.filter(function (x) { return x !== f; }); } });
})();
