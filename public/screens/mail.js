// 連絡先メールアドレスの確認の案内（作る順番の8-7。画面見本_メールアドレスの必須化_04 の⑦を2026年12月31日 18時13分 Kenさん承認）。
// ・確認が済むまで利用できない（2026年12月31日 18時55分 Kenさん決定）：どの画面を開いても「確認のお願い」だけを出す（画面見本_メールアドレスの必須化_06 の④⑤。19時28分 承認）。
//   予約の投稿・お問い合わせ・プランの変更・退会は止めない。断るのは処理の側（この画面は見せ方だけ）。
// ・確認済みのアドレスを変えた時（state が change）は止めず、前と同じく一番上（#mail-bar）に案内を出す。どちらも /me の mail から描く。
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
  // 答えが来ないまま待ち続けないように、20秒で区切る（届いていたかは、次に送った時に処理が答える）
  function limit(p) { return Promise.race([p, new Promise(function (ok) { setTimeout(function () { ok({ status: 0, json: {} }); }, 20000); })]); }
  // パソコンなど、ほかの端末でメールのボタンを押した時のために、出している間は15秒ごとに見に行く（10分まで。前面に戻した時は、いつでも見に行く）
  function watch(alive, look) {
    var n = 0, t = setInterval(function () {
      if (!alive() || ++n > 40) { clearInterval(t); return; }
      if (!document.hidden) look();
    }, 15000);
  }
  // onNone：もう確認が済んでいた時にすること
  function resend(btn, onNone) {
    if (sending) return;
    sending = true;
    var label = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = '送信中です…';
    limit(MPAPI.post('/profile/email/resend', {})).catch(function () { return { status: 0, json: {} }; }).then(function (r) {
      sending = false;
      btn.disabled = false;
      btn.innerHTML = label;
      if (r.status === 503 && r.json.maintenance) { MP.showCover('maintenance', r.json.message); return; }
      if (r.status === 200 && r.json.ok) {
        if (r.json.result === 'none') { if (onNone) onNone(); else again().then(tell); return; } // ほかの端末などで、もう確認が済んでいた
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
    var lock = !!now && now.state !== 'change';
    var same = (before && before.to + before.state) === (now && now.to + now.state);
    if (!lock && before && before.state !== 'change' && !now && me && me.plan && me.plan.code !== 'TRIAL') MP.toast('メールアドレスの確認が完了しました。');
    if (!same) editing = false;
    MP.setGate(lock ? gate : null);
    if (lock && !same && view && document.body.contains(view)) fill();
    if (!same) tell();
    var box = document.getElementById('mail-bar');
    if (!box) return;
    box.textContent = '';
    box.hidden = !now || lock;
    if (box.hidden) return;
    var c = document.createElement('div');
    c.className = 'py-bar ok';
    c.innerHTML = '<b class="t">✉️ ' + b('メールアドレス確認の^お願い') + '</b>' + b('確認メールを^ご確認^ください。') + '<div>送信先：<span></span></div>' +
      '<button type="button" class="sheet-btn sheet-btn-primary">' + b('確認メールを^再送信する') + '</button><button type="button" class="sheet-btn sheet-btn-cancel two">' + b('メールアドレスを^変更する') + '</button>';
    c.querySelector('div span').textContent = now.to;
    c.querySelector('.sheet-btn-primary').addEventListener('click', function () { resend(this); });
    c.querySelector('.two').addEventListener('click', function () {
      var cur = MP.current();
      if (cur.screen !== 'settings' || cur.tab !== 'account') MP.navigate('settings', 'account');
      show(0);
    });
    box.appendChild(c);
  }

  // ── 確認が済むまでの画面 ──
  var view = null;
  var editing = false; // 「メールアドレスを変更する」を押した後
  var FIELD = '<div class="form-group"><label class="form-label" for="ml-input">連絡先メールアドレス（必須）</label><input type="email" class="form-input" id="ml-input" maxlength="254" placeholder="例：info@example.com" autocomplete="email">' +
    '<p class="form-note">障害などの<wbr>重要な<wbr>お知らせを<wbr>お送りします。</p></div>';
  function note(t) { return '<div class="sheet-note pl-wrap left">' + t + '</div>'; }
  // 確認メールを送った後の説明と送信先。can：確認が完了するとできること
  function waitHtml(can, more) {
    return note('メールのボタンを押して、メールアドレスの確認を完了してください。確認が完了すると、' + can) + (more || '') +
      '<div class="ap-list mail-to"><div><b>送信先</b><span data-mail></span></div></div>' + note('メールが届かない場合は、迷惑メールフォルダをご確認ください。');
  }
  function gate(box) { view = document.createElement('div'); view.className = 'pl-sheet gate'; box.appendChild(view); fill(); var v = view; watch(function () { return document.body.contains(v); }, again); }
  function fill() {
    if (!now) return;
    var keep = note('ご予約の投稿は、予定どおり行われます。'), form = !now.state || editing, use = 'まるっとポストをご利用いただけます。';
    view.innerHTML = '<div class="card"><div class="sheet-title ic"><i>✉️</i><span>' + b(now.state ? 'メールアドレス確認の^お願い' : 'メールアドレス登録の^お願い') + '</span></div>' +
      (form ? note('確認が完了すると、' + use) + keep + FIELD + '<div class="pl-error center" role="alert"></div><button type="button" class="sheet-btn sheet-btn-primary" data-send>' + b('確認メールを^送信する') + '</button>' + (editing ? '<button type="button" class="sheet-btn sheet-btn-cancel" data-back>戻る</button>' : '')
        : waitHtml(use, keep) + '<button type="button" class="sheet-btn sheet-btn-primary" data-again>' + b('確認メールを^再送信する') + '</button><button type="button" class="sheet-btn sheet-btn-cancel" data-edit>' + b('メールアドレスを^変更する') + '</button>') +
      '</div><div class="gate-links"><button type="button" class="safe-b" data-ask>お問い合わせ</button><button type="button" class="safe-b" data-plan>' + b('プランの変更・^退会') + '</button></div>';
    var on = function (q, f) { var e = view.querySelector('[' + q + ']'); if (e) e.addEventListener('click', f); };
    var to = view.querySelector('[data-mail]');
    if (to) to.textContent = now.to;
    var input = view.querySelector('input');
    if (input) input.value = now.to;
    on('data-ask', function () { MP.openFromGate('support', 'inquiry'); });
    on('data-plan', function () { MP.openFromGate('plan'); });
    on('data-again', function () { resend(this); });
    on('data-edit', function () { editing = true; fill(); });
    on('data-back', function () { editing = false; fill(); });
    on('data-send', function () {
      var err = view.querySelector('.pl-error');
      err.classList.remove('show');
      send(input, this).then(function (r) {
        if (r.error) { err.textContent = r.error; err.classList.add('show'); return; }
        if (!r.state) return;
        editing = false;
        if (r.state === 'yet') { now = { state: 'yet', to: r.to }; if (document.body.contains(view)) fill(); if (r.sent) MP.toast('確認メールを送信しました。'); else MP.notice(FAILED); }
        again();
      });
    });
  }
  // 入力したアドレスを登録して、確認メールを送る。答え：{ error }／{ state, to, sent }／{}（覆いを出した時）
  function send(input, btn) {
    var v = input.value.normalize('NFKC').replace(/\s/g, '');
    var bad = !v ? 'メールアドレスをご入力ください。' : /^[^@]+@[^@]+\.[^@]+$/.test(v) ? '' : 'メールアドレスをご確認ください。';
    if (bad) { input.focus({ preventScroll: true }); return Promise.resolve({ error: bad }); }
    if (sending) return Promise.resolve({});
    sending = true;
    var label = btn.innerHTML;
    btn.disabled = input.disabled = true;
    btn.textContent = '送信中です…';
    return limit(MPAPI.put('/profile/email', { email: v }).then(function (r) {
      // 登録済みと同じアドレスの時は、処理は何も送らないので、ここで送り直す（wait は、いま送ったばかり）
      if (r.status === 200 && r.json.ok && r.json.emailState !== 'ok' && !r.json.sent) return MPAPI.post('/profile/email/resend', {}).then(function (x) { r.json.sent = x.json.result === 'wait' ? 'sent' : x.json.result || 'fail'; if (x.json.result === 'none') r.json.emailState = 'ok'; return r; });
      return r;
    })).catch(function () { return { status: 0, json: {} }; }).then(function (r) {
      sending = false;
      btn.disabled = input.disabled = false;
      btn.innerHTML = label;
      if (r.status === 200 && r.json.ok) return { state: r.json.emailState, to: v, sent: r.json.sent === 'sent' };
      if ((r.status === 503 && r.json.maintenance) || (r.status === 403 && r.json.error === 'suspended')) return {};
      return { error: r.json.error === 'email' ? 'メールアドレスをご確認ください。' : FAILED };
    });
  }

  // 登録タブの連絡先メールアドレスの欄まで動かす（画面を読み終わるまで少し待つ）
  function show(n) {
    var e = document.getElementById('f-email');
    if (e) { e.scrollIntoView({ block: 'center' }); e.focus({ preventScroll: true }); return; }
    if (n < 40) setTimeout(function () { show(n + 1); }, 150);
  }

  function tell() { listeners.slice().forEach(function (f) { f(); }); }
  function again() { return MPAPI.quietMe().catch(function () {}); }
  document.addEventListener('visibilitychange', function () { if (document.hidden) return; if (now) again(); else tell(); });

  window.MPMail = Object.freeze({ FIELD: FIELD, FAILED: FAILED, waitHtml: waitHtml, watch: watch, send: send, draw: draw, resend: resend, on: function (f) { listeners.push(f); }, off: function (f) { listeners = listeners.filter(function (x) { return x !== f; }); } });
})();
