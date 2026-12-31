// 退会の窓（作る順番の6-4。画面見本_退会_03 を2026年12月26日 Kenさん承認）。設定の「登録」タブとプラン画面の両方から使う。
// ・窓は1つだけ（引き止めの画面は出さない）。理由は、退会の手続きが済んだ後に任意で1つ。
// ・答えが届かなかった時は「できませんでした」と言わず、番号で確かめてもらう（プランの変更と同じ）。
// o：{ code, yen（税込の料金）, last（使える最後の日）, next（退会する日）, today, paid, pending（予定のプラン）, after()（変わった後に、後ろの画面を新しくする） }
(function () {
  'use strict';
  var WAIT_MS = 20000;
  var REASONS = ['料金が合わなかった', '機能が不足していた', '使いこなせなかった', '他のサービスに移行する', '必要なくなった', 'その他'];
  var busy = false;

  function b(s) { return String(s).replace(/\^/g, '<wbr>'); }
  function day(s) { var m = /^\d{4}-(\d{2})-(\d{2})$/.exec(s || ''); return m ? '<span class="nowrap">' + Number(m[1]) + '月' + Number(m[2]) + '日</span>' : ''; }
  function heading(icon, html) { return '<div class="sheet-title ic"><i>' + icon + '</i><span>' + b(html) + '</span></div>'; }
  function row(k, v) { return '<div><b>' + b(k) + '</b><span>' + v + '</span></div>'; }
  function item(icon, t, v) { return '<div><div class="ck-t ic"><i>' + icon + '</i><span>' + b(t) + '</span></div><div class="ck-b">' + v + '</div></div>'; }
  function note(html) { return '<div class="sheet-note pl-wrap">' + html + '</div>'; }
  function two(no, ok, cls) {
    return '<div class="pl-error center" role="alert"></div><div class="sheet-two"><button type="button" class="sheet-btn sheet-btn-cancel" data-no>' + no + '</button><button type="button" class="sheet-btn ' + (cls || 'sheet-btn-primary') + '" data-ok>' + b(ok) + '</button></div>';
  }
  function sheet(html, foot) {
    var w = document.createElement('div');
    w.className = 'sheet-wrap pl-sheet open';
    w.setAttribute('role', 'dialog');
    w.setAttribute('aria-modal', 'true');
    w.innerHTML = '<div class="sheet"><div class="sheet-handle"></div><div class="sheet-scroll">' + html + '</div><div class="sheet-foot">' + foot + '</div></div>';
    document.body.appendChild(w);
    var close = function () { if (!busy) w.remove(); };
    w.addEventListener('click', function (ev) { if (ev.target === w) close(); });
    var no = w.querySelector('[data-no]');
    if (no) no.addEventListener('click', close);
    return w;
  }
  function error(w, msg) { var e = w.querySelector('.pl-error'); if (e) { e.textContent = msg || ''; e.classList.toggle('show', !!msg); } }
  function newId() {
    var a = crypto.getRandomValues(new Uint8Array(16));
    a[6] = (a[6] & 15) | 64;
    a[8] = (a[8] & 63) | 128;
    return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  }
  // 送る。時間で区切り、届かなかった時は status 0。押している間はボタンを止める
  function send(w, btn, busyText, path, body, done) {
    if (busy) return;
    busy = true;
    var label = btn.innerHTML;
    var all = w.querySelectorAll('button');
    var lock = function (v) { Array.prototype.forEach.call(all, function (x) { x.disabled = v; }); };
    lock(true);
    btn.textContent = busyText;
    error(w, '');
    Promise.race([MPAPI.post(path, body), new Promise(function (ok) { setTimeout(function () { ok({ status: 0, json: {} }); }, WAIT_MS); })])
      .catch(function () { return { status: 0, json: {} }; }).then(function (r) {
        busy = false;
        lock(false);
        btn.innerHTML = label;
        if (r.status === 503 && r.json.maintenance) { w.remove(); MP.showCover('maintenance', r.json.message); return; }
        done(r);
      });
  }
  // 後ろの画面と上の帯を新しくしてから、続きを出す
  function refresh(o, then) {
    busy = true;
    var end = function () { busy = false; o.after(); if (then) then(); };
    Promise.race([MPAPI.quietMe(), new Promise(function (ok) { setTimeout(ok, 5000); })]).then(end, end);
  }

  function apply(o, w, to, busyText) {
    var sentAt = Date.now();
    var id = newId();
    send(w, w.querySelector('[data-ok]'), busyText, '/withdraw', { id: id, to: to, today: o.today }, function (r) {
      if (r.status === 200 && r.json.ok) {
        w.remove();
        if (r.json.state === 'done') finished(o, r.json, to); else checking(o, r.json.id || id, sentAt, to);
        return;
      }
      if (r.status === 0 || (r.status >= 500 && !r.json.error)) { w.remove(); checking(o, id, sentAt, to); return; }
      if (r.status === 409 && r.json.error === 'changed') { w.remove(); refresh(o); MP.notice(r.json.message); return; }
      error(w, r.json.message || 'お手続きを完了できませんでした。お手数ですが、時間をおいて、もう一度お試しください。');
    });
  }
  function finished(o, x, to) {
    refresh(o, function () {
      var kind = x.kind || to;
      if (kind === 'withdraw' && x.withdraw) askReason(x.withdraw);
      else if (kind === 'resume') MP.notice('退会を取り消しました。');
      else MP.notice('先にお受けした別のお手続きが完了しています。退会の手続きは行われていません。お手数ですが、内容をご確認ください。');
    });
  }
  function checking(o, id, sentAt, to) {
    var name = to === 'withdraw' ? '退会の^手続き' : '退会の^取り消し';
    var w = sheet(heading('⏱', name + 'を^確認できませんでした') + note(b('通信が^途切れたため、^手続きが^完了しているか^確認できませんでした。^お手数ですが、^下の^ボタンで^ご確認ください。')),
      '<div class="pl-error center" role="alert"></div><button type="button" class="sheet-btn sheet-btn-primary" data-ok>状況を確認する</button><button type="button" class="sheet-btn sheet-btn-cancel" data-no>閉じる</button>');
    w.querySelector('[data-ok]').addEventListener('click', function () {
      send(w, this, '確認しています…', '/withdraw/check', { id: id, waited: Date.now() - sentAt }, function (r) {
        var x = r.json;
        if (r.status !== 200 || !x.ok) { error(w, r.status === 429 && x.message ? x.message : '確認できませんでした。お手数ですが、もう一度お試しください。'); return; }
        if (x.state === 'checking') { error(w, 'まだ確認が取れていません。お手数ですが、3分ほどおいて、もう一度お試しください。'); return; }
        w.remove();
        if (x.state === 'done') { finished(o, x, to); return; }
        refresh(o, function () {
          sheet(heading('－', name + 'は^完了していません') + note(b('ご契約の^内容は^変わっていません。^お手数ですが、もう^一度お手続きを^お願いいたします。')), '<button type="button" class="sheet-btn sheet-btn-primary" data-no>閉じる</button>');
        });
      });
    });
  }

  // 済んだ後の窓。理由は任意（選ばずに閉じても、退会の手続きは済んでいる）
  function askReason(d) {
    var w = sheet(heading('✅', '退会の^手続きが^済みました。') + note(day(d.last) + b('まで^ご利用^いただけます。^それまでは、^' + (document.body.classList.contains('gated') ? '「プランの変更・退会」から' : '設定画面の^「登録」から') + '^取り消し^できます。')) +
      '<div class="wd-q"><b>' + b('よろしければ、^退会の^理由を^お聞かせください。') + '</b><small>' + b('任意です。^1つだけ^選べます。') + '</small>' +
      REASONS.map(function (t, i) { return '<label><input type="radio" name="wd-reason" value="' + i + '"><span>' + t + '</span></label>'; }).join('') + '</div>',
      two('閉じる', '送信する'));
    var ok = w.querySelector('[data-ok]');
    var picked = function () { return w.querySelector('input:checked'); };
    ok.disabled = true;
    w.addEventListener('change', function () {
      Array.prototype.forEach.call(w.querySelectorAll('.wd-q label'), function (l) { l.classList.toggle('on', l.firstChild.checked); });
      ok.disabled = !picked();
    });
    ok.addEventListener('click', function () {
      send(w, ok, '送信しています…', '/withdraw/reason', { reason: REASONS[Number(picked().value)] }, function (r) {
        if (r.status === 200 && r.json.ok) { w.remove(); MP.toast('送信しました。ありがとうございました。'); return; }
        error(w, '送信できませんでした。退会の手続きは完了しています。お手数ですが、もう一度お試しください。');
      });
    });
  }

  function open(o) {
    if (busy || document.querySelector('.pl-sheet')) return;
    var w = sheet(heading('📄', '退会の^手続き') +
      '<div class="ap-list">' + row('退会する日', day(o.next)) + row('それまで', b(o.code + 'プランの^まま^ご利用^いただけます。')) +
      (o.paid ? row('お支払い', b('次回からの^お支払いはありません。^恐れ入りますが、^残りの^日数分の^返金はいたしかねます。')) : '') +
      (o.pending ? row('プラン変更', b('予定していた^プラン変更は^取り消されます。')) : '') + '</div>' +
      '<div class="ck-cap">' + day(o.next) + b('から^変わること') + '</div><div class="ck">' +
      item('🗂️', 'データ', b('店舗情報・投稿履歴・分析データ・画像・SNS連携を^削除いたします。^削除した^データは^元に^戻せませんので、^ご注意ください。')) +
      item('📅', '予約', day(o.next) + b('以降の^予約は^取り消されます。')) +
      item('📱', 'SNSの^投稿', b('投稿済みの^投稿は、^SNSに^残ります。')) + '</div>',
      two('やめる', '退会する', 'sheet-btn-danger') + '<div class="ap-foot under">' + day(o.last) + b('まで、^退会を^取り消す^ことが^できます。') + '</div>');
    w.querySelector('[data-ok]').addEventListener('click', function () { apply(o, w, 'withdraw', '手続きしています…'); });
  }
  function openResume(o) {
    if (busy || document.querySelector('.pl-sheet')) return;
    var w = sheet(heading('↩️', '退会を^取り消しますか？') +
      // 無料の人（8-5）：始まる予定の人は無料が始まり、無料が終わる人は FREE になる
      note(o.free && o.free.soon ? day(o.next) + b('から、^予定どおり、^' + o.free.plan + 'プランを^無料で^ご利用いただけます。')
        : o.free && !o.free.keep && o.free.until && o.next > o.free.until ? b('無料期間の^終了後は、^') + day(o.next) + b('に^FREEプランへ^変更されます。')
        : b(o.code + 'プランの^まま、^') + day(o.next) + b('に^更新します') + (o.paid && o.yen > 0 ? b('^（' + Number(o.yen).toLocaleString('ja-JP') + '円）') : '') + '。'), two('戻る', '退会を^取り消す'));
    w.querySelector('[data-ok]').addEventListener('click', function () { apply(o, w, 'resume', '取り消しています…'); });
  }

  window.MPWithdraw = Object.freeze({ open: open, openResume: openResume });
})();
