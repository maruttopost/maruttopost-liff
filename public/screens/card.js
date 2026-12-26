// お支払い方法の変更・お支払いができなかった時の案内（作る順番の6-5。画面見本_お支払い_02 を2026年12月26日 Kenさん承認）。
// ・案内は、どの画面でも一番上（#pay-bar）に出す。上の帯と同じ値（/me）から描く。
// ・「お支払い方法を変更する」は、Stripe の画面をブラウザで開く。戻ってきた時に、済んだかを処理に聞く。途中でやめた時は何も出さない。
// ・言葉は、他社の書き方を調べて Kenさんが承認した物。変える時は api の docs/承認された言葉.md を見て、承認を受ける。
(function () {
  'use strict';
  var WAIT_MS = 30000;
  var KEEP = 'mp_card_going';
  var KEEP_MS = 40 * 60 * 1000;
  // 途中の変更 { id, at }。「まるっとポストに戻る」で開き直された時も続きを確かめられるように、端末にも残す
  var going = null;
  try { going = JSON.parse(localStorage.getItem(KEEP)); } catch (e) { /* 残せない端末では、開いたままの時だけ */ }
  if (!going || typeof going.id !== 'string' || !(Date.now() - going.at < KEEP_MS)) going = null;
  var reopened = !!going;
  function keep(v) {
    going = v;
    try { if (v) localStorage.setItem(KEEP, JSON.stringify(v)); else localStorage.removeItem(KEEP); } catch (e) { /* 同上 */ }
  }
  var checking = false;
  var opening = false;
  var listeners = [];

  function b(s) { return String(s).replace(/\^/g, '<wbr>'); }
  function yen(n) { return Number(n).toLocaleString('ja-JP') + '円'; }
  function day(s) { var m = /^\d{4}-(\d{2})-(\d{2})$/.exec(s || ''); return m ? Number(m[1]) + '月' + Number(m[2]) + '日' : ''; }
  function nw(s) { return '<span class="nowrap">' + s + '</span>'; }
  function limit(p) { return Promise.race([p, new Promise(function (ok) { setTimeout(function () { ok({ status: 0, json: {} }); }, WAIT_MS); })]).catch(function () { return { status: 0, json: {} }; }); }

  function sheet(icon, title, note, foot) {
    var w = document.createElement('div');
    w.className = 'sheet-wrap pl-sheet open';
    w.setAttribute('role', 'dialog');
    w.setAttribute('aria-modal', 'true');
    w.innerHTML = '<div class="sheet"><div class="sheet-handle"></div><div class="sheet-scroll"><div class="sheet-title ic"><i>' + icon + '</i><span>' + b(title) + '</span></div><div class="sheet-note pl-wrap">' + note + '</div></div><div class="sheet-foot">' + foot + '</div></div>';
    document.body.appendChild(w);
    w.addEventListener('click', function (ev) { if (ev.target === w || ev.target.closest('[data-no]')) w.remove(); });
    return w;
  }
  var CLOSE = '<button type="button" class="sheet-btn sheet-btn-primary" data-no>閉じる</button>';

  // Stripe の画面を開く。btn：押したボタン（準備の間は止める）
  function change(btn) {
    if (opening) return;
    opening = true;
    var label = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = '準備しています…';
    limit(MPAPI.post('/card', {})).then(function (r) {
      opening = false;
      btn.disabled = false;
      btn.innerHTML = label;
      if (r.status === 503 && r.json.maintenance) { MP.showCover('maintenance', r.json.message); return; }
      if (r.status === 200 && r.json.ok && /^https:\/\/checkout\.stripe\.com\//.test(r.json.url || '')) {
        keep({ id: r.json.id, at: Date.now() });
        liff.openWindow({ url: r.json.url, external: true });
        return;
      }
      MP.notice(r.json.message || 'お支払いの画面を開けませんでした。お手数ですが、時間をおいて、もう一度お試しください。');
    });
  }

  // ブラウザから戻ってきた時。まだなら何も出さない（少し後にもう1回だけ聞く）
  function check(again) {
    if (!going || checking) return;
    checking = true;
    var id = going.id;
    limit(MPAPI.post('/card/check', { id: id })).then(function (r) {
      checking = false;
      var x = r.json;
      if (r.status === 503 && x.maintenance) { MP.showCover('maintenance', x.message); return; }
      if (r.status === 400) { if (going && going.id === id) keep(null); return; }
      if (r.status !== 200 || !x.ok || x.state === 'open') {
        if (again) setTimeout(function () { check(false); }, 4000);
        return;
      }
      if (going && going.id === id) keep(null);
      if (x.state === 'expired') return;
      var end = function () {
        listeners.forEach(function (f) { f(); });
        if (x.state === 'paid' && MP.current().screen === 'plan') MP.go('plan'); // プランを変えられるように描き直す
        result(x);
      };
      limit(MPAPI.quietMe()).then(end, end);
    });
  }
  function result(x) {
    var old = document.querySelector('.pl-sheet');
    if (old) old.remove();
    if (x.state === 'changed') sheet('✅', 'お支払い方法を^変更しました', b('次回から、^新しい^カードに^ご請求します。'), CLOSE);
    if (x.state === 'paid') sheet('✅', 'お支払いが^完了しました', b('ご利用料金^（' + yen(x.amount) + '）の^お支払いを^確認しました。^引き続き、^' + x.plan + 'プランを^ご利用^いただけます。'), CLOSE);
    if (x.state === 'failed') {
      var w = sheet('⚠️', 'お支払いが^できませんでした', b('変更後の^カードでも、^ご利用料金を^決済できませんでした。^カードの^有効期限や^ご利用限度額を^ご確認いただくか、^別の^カードを^ご利用ください。'),
        '<button type="button" class="sheet-btn sheet-btn-primary" data-ok>お支払い方法を<wbr>変更する</button><button type="button" class="sheet-btn sheet-btn-cancel" data-no>閉じる</button>');
      var ok = w.querySelector('[data-ok]');
      ok.addEventListener('click', function () { change(ok); });
    }
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(true); });

  // 一番上の案内。me：/me の答え
  function drawBar(me) {
    if (me && reopened) { reopened = false; setTimeout(function () { check(true); }, 0); } // 開き直された時：ログインが済んでから1回だけ
    var box = document.getElementById('pay-bar');
    if (!box) return;
    box.textContent = '';
    var u = me && me.unpaid;
    var d = me && me.downgraded;
    box.hidden = !(u || d);
    if (box.hidden) return;
    var c = document.createElement('div');
    c.className = 'py-bar' + (u ? '' : ' ok');
    if (u) {
      c.innerHTML = (u.final
        ? '<b class="t">⚠️ ' + b('お支払い期限：^') + nw(day(u.until) + ' 12:00') + '</b>' + b('ご利用料金^（' + yen(u.amount) + '）の^お支払いを^確認^できておりません。^期限までに^お支払いが^ない場合、^FREEプランに^自動的に^変更されます。')
        : '<b class="t">⚠️ ' + b('お支払いが^できませんでした') + '</b>' + b('ご登録の^カードで、^ご利用料金^（' + yen(u.amount) + '）を^決済できませんでした。^お支払い方法を^ご確認ください。') + (u.retryOn ? '<wbr>' + nw(day(u.retryOn)) + b('に^再度^ご請求します。') : '')) +
        '<button type="button" class="sheet-btn sheet-btn-primary">お支払い方法を<wbr>変更する</button>';
      c.lastChild.addEventListener('click', function () { change(this); });
    } else {
      c.innerHTML = '<b class="t">' + b('FREEプランに^変更されました') + '</b>' + b('お支払いを^確認^できなかった^ため、^') + nw(day(d.on)) + b('に^' + (d.from ? d.from + 'プランから^' : '') + 'FREEプランへ^変更されました。^予約は^残って^いますが、^FREEプランの^対象外の^もの^（Xへの^投稿など）は^投稿されません。') +
        '<button type="button" class="sheet-btn sheet-btn-cancel">閉じる</button>';
      c.lastChild.addEventListener('click', function () {
        box.hidden = true;
        MPAPI.post('/billing/notice', {}).then(function () { return MPAPI.quietMe(); }).catch(function () {});
      });
    }
    box.appendChild(c);
  }

  var BRANDS = { visa: 'Visa', mastercard: 'Mastercard', jcb: 'JCB', amex: 'American Express', diners: 'Diners Club', discover: 'Discover', unionpay: 'UnionPay' };
  // 登録タブの「お支払い方法」「お支払い履歴」。読めない時は枠ごと出さない
  function drawCard(box) {
    var load = function () {
      if (!document.body.contains(box)) { listeners = listeners.filter(function (f) { return f !== load; }); return; }
      limit(MPAPI.get('/billing')).then(function (r) {
        var x = r.json;
        if (!document.body.contains(box) || r.status !== 200 || !x.ok) return;
        var list = Array.isArray(x.history) ? x.history : [];
        box.hidden = !(x.canChange || list.length);
        if (box.hidden) return;
        var c = x.canChange && x.card;
        box.innerHTML = (x.canChange ? '<div class="card-title">お支払い方法</div>' +
          (c ? '<div class="info-row"><span class="info-key">ご登録のカード</span><span class="info-val">' + (BRANDS[c.brand] || 'カード') + ' ' + nw('•••• ' + c.last4) + '</span></div><div class="info-row"><span class="info-key">有効期限</span><span class="info-val">' + c.year + '年' + c.month + '月</span></div>' : '') +
          '<button type="button" class="btn btn-line" data-card>お支払い方法を<wbr>変更する</button>' : '') +
          (list.length ? '<div class="' + (x.canChange ? 'py-h' : 'card-title') + '">お支払い履歴</div><div class="py-list"></div>' : '') +
          '<p class="py-n">' + b('カード情報は^決済代行会社^（Stripe）が^管理し、^まるっとポストでは^保持しません。') + '</p>';
        list.forEach(function (h) {
          var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(h.on) || [];
          var d = document.createElement('div');
          d.className = 'py-r';
          d.innerHTML = '<span>' + m[1] + '年' + Number(m[2]) + '月' + Number(m[3]) + '日</span><b>' + yen(h.amount) + '</b>' + (h.error ? '<em>お支払いエラー</em>' : h.url ? '<button type="button">領収書</button>' : '');
          var a = d.querySelector('button');
          if (a) a.addEventListener('click', function () { liff.openWindow({ url: h.url, external: true }); });
          box.querySelector('.py-list').appendChild(d);
        });
        var go = box.querySelector('[data-card]');
        if (go) go.addEventListener('click', function () { change(go); });
      });
    };
    listeners.push(load);
    load();
  }

  window.MPCard = Object.freeze({ change: change, drawBar: drawBar, drawCard: drawCard });
})();
