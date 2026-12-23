// 予約確認の画面・予約タブ（作る順番の5-1。デモの liff_reservation.html と同じ決まり・同じ文）
// ・これから投稿される予約の件数・一覧／カレンダー・予約の詳細・キャンセル（1件・まとめて）。
// ・修正とキャンセルは投稿予定時刻の5分前まで（処理の側でも確かめる）。キャンセルすると予約枠が戻る。
// ・修正（本文・求人・画像）は 5-2、投稿履歴は 5-3、投稿削除は 5-4 で作る。
// ・文字はすべて textContent で入れる（HTML として扱わない）。
(function () {
  'use strict';

  var EDIT_CUTOFF_MINUTES = 5;
  var SNS_ORDER = ['X', 'Instagram', 'Threads'];
  var SNS_TAG = { X: { cls: 'rs-tag-x', label: 'X' }, Instagram: { cls: 'rs-tag-ig', label: 'IG' }, Threads: { cls: 'rs-tag-th', label: 'TH' } };
  var DAY_NAMES = ['日', '月', '火', '水', '木', '金', '土'];

  var ST = { view: 'list', items: null, clockOffset: 0, sel: {}, cal: { y: 0, m: 0, sel: null }, detail: null, busy: false, asking: false, gen: 0 };
  var BULK_CHUNK = 50; // デモの BULK_CANCEL_CHUNK と同じ（50件ずつ順に送る）
  var root = null;

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function show(id, on) { var e = $(id); if (e) e.style.display = on ? '' : 'none'; }

  // 日本の今（端末の時計のずれを直す）
  function nowMs() { return Date.now() + ST.clockOffset; }
  function japanParts(ms) {
    var d = new Date(ms + 9 * 3600000);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), dow: d.getUTCDay() };
  }
  function ymd(y, m, d) { return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d; }
  function dateLabel(key) {
    var p = key.split('-').map(Number);
    var dow = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
    return p[1] + '月' + p[2] + '日（' + DAY_NAMES[dow] + '）';
  }
  function whenLabel(r) { return dateLabel(r.date) + r.hour + '時ごろ'; }
  function scheduledMs(r) { var p = r.date.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2], r.hour - 9); }
  function isEditable(r) { return scheduledMs(r) - nowMs() > EDIT_CUTOFF_MINUTES * 60000; }

  function snsTags(list) {
    var box = el('div', 'rs-tags');
    SNS_ORDER.forEach(function (n) {
      if (list.indexOf(n) === -1) return;
      box.appendChild(el('span', 'rs-tag ' + SNS_TAG[n].cls, SNS_TAG[n].label));
    });
    return box;
  }
  function firstImage(r) {
    var urls = r.images || {};
    for (var i = 0; i < SNS_ORDER.length; i++) if (urls[SNS_ORDER[i]]) return urls[SNS_ORDER[i]];
    return '';
  }
  function card(r) {
    var c = el('div', 'rs-card');
    var head = el('div', 'rs-card-head');
    head.appendChild(el('span', 'rs-dot'));
    head.appendChild(el('span', 'rs-date', dateLabel(r.date)));
    head.appendChild(el('span', 'rs-time', r.hour + '時ごろ'));
    head.appendChild(snsTags(r.sns));
    c.appendChild(head);
    var body = el('div', 'rs-card-body');
    body.appendChild(el('div', 'rs-card-text', r.text));
    var url = firstImage(r);
    if (url) {
      var t = el('div', 'rs-thumb');
      var img = el('img');
      img.alt = '';
      img.loading = 'lazy';
      img.src = url;
      img.onerror = function () { t.textContent = '🖼️'; };
      t.appendChild(img);
      body.appendChild(t);
    } else {
      var n = el('div', 'rs-thumb rs-noimg');
      n.appendChild(document.createTextNode('画像'));
      n.appendChild(el('br'));
      n.appendChild(document.createTextNode('なし'));
      body.appendChild(n);
    }
    c.appendChild(body);
    c.addEventListener('click', function () { openDetail(r.id); });
    return c;
  }

  // ── 画面 ──
  // 読み込みの途中でほかの画面・タブに移った時は、届いた答えを使わない
  function stale(gen) { var c = MP.current(); return gen !== ST.gen || c.screen !== 'reservation' || c.tab !== 'res'; }
  function render(box) {
    root = box;
    var gen = ++ST.gen;
    ST.sel = {};
    ST.items = null;
    updateBar();
    box.appendChild(el('div', 'loading', '読み込んでいます。'));
    var sent = Date.now();
    Promise.all([MPAPI.me(), MPAPI.get('/reservations')]).then(function (res) {
      if (stale(gen)) return;
      var me = res[0];
      var r = res[1];
      box.textContent = '';
      var code = me && me.plan ? me.plan.code : '';
      if ((r.status === 403 && r.json && r.json.error === 'plan_required') || code === 'TRIAL') { gate(box); return; }
      if (r.status !== 200 || !r.json || !Array.isArray(r.json.items)) {
        box.appendChild(el('div', 'card error-card', '予約一覧を取得できませんでした。「🔄 更新」を押して、もう一度お試しください。'));
        return;
      }
      // 端末の時計のずれ（行きと帰りの真ん中で比べる）
      if (typeof r.json.now === 'number') ST.clockOffset = r.json.now - Math.round((sent + Date.now()) / 2);
      ST.items = r.json.items;
      if (typeof r.json.maxChars === 'number') ST.maxChars = r.json.maxChars;
      build(box);
    }, function () {
      if (stale(gen)) return;
      box.textContent = '';
      box.appendChild(el('div', 'card error-card', '予約一覧を取得できませんでした。「🔄 更新」を押して、もう一度お試しください。'));
    });
  }

  function gate(box) {
    var c = el('div', 'card rs-gate');
    c.appendChild(el('div', 'rs-gate-text', '予約の確認は、プランのお申し込み後にご利用いただけます。'));
    var b = el('button', 'btn btn-primary', 'プランを申し込む');
    b.type = 'button';
    b.addEventListener('click', function () { MP.go('plan'); });
    c.appendChild(b);
    box.appendChild(c);
  }

  function build(box) {
    box.textContent = '';
    var count = el('div', 'card rs-count');
    var num = el('div', 'rs-count-num');
    num.appendChild(el('span', 'rs-count-n', String(ST.items.length)));
    num.appendChild(el('span', 'rs-count-u', '件'));
    count.appendChild(num);
    count.appendChild(el('div', 'rs-count-label', '予約中の件数'));
    count.appendChild(el('div', 'rs-count-sub', 'これから投稿される予約の件数です。'));
    box.appendChild(count);

    var sw = el('div', 'rs-switch');
    [['list', '📋 一覧'], ['cal', '📆 カレンダー']].forEach(function (v) {
      var b = el('button', 'rs-switch-btn' + (ST.view === v[0] ? ' active' : ''), v[1]);
      b.type = 'button';
      b.addEventListener('click', function () { ST.view = v[0]; build(box); });
      sw.appendChild(b);
    });
    box.appendChild(sw);

    var main = el('div', '');
    main.id = 'rs-main';
    box.appendChild(main);
    if (ST.view === 'list') buildList(main); else buildCalendar(main);
    buildBar();
  }

  function buildList(main) {
    main.appendChild(el('div', 'rs-section-label', '予約中（' + ST.items.length + '件）'));
    if (!ST.items.length) { main.appendChild(el('div', 'rs-empty', '現在、予約中の投稿はありません。')); return; }
    ST.items.forEach(function (r) {
      var row = el('div', 'rs-row');
      var lb = el('label', 'rs-chk');
      var cb = el('input');
      cb.type = 'checkbox';
      cb.disabled = !isEditable(r); // 5分前を過ぎた予約は選べない
      if (cb.disabled) delete ST.sel[r.id];
      cb.checked = !!ST.sel[r.id];
      var c = card(r);
      if (cb.checked) c.classList.add('selected');
      cb.addEventListener('change', function () {
        if (ST.busy) { cb.checked = !cb.checked; return; }
        if (cb.checked) ST.sel[r.id] = true; else delete ST.sel[r.id];
        c.classList.toggle('selected', cb.checked);
        updateBar();
      });
      lb.appendChild(cb);
      row.appendChild(lb);
      row.appendChild(c);
      main.appendChild(row);
    });
  }

  // ── カレンダー（予約がある月の範囲で動かす） ──
  function byDate() {
    var m = {};
    ST.items.forEach(function (r) { (m[r.date] = m[r.date] || []).push(r); });
    return m;
  }
  function monthRange() {
    var n = japanParts(nowMs());
    var min = n.y * 12 + n.m - 1;
    var max = min;
    ST.items.forEach(function (r) { var p = r.date.split('-').map(Number); max = Math.max(max, p[0] * 12 + p[1] - 1); });
    return { min: min, max: max };
  }
  function buildCalendar(main) {
    var n = japanParts(nowMs());
    if (!ST.cal.y) { ST.cal.y = n.y; ST.cal.m = n.m; }
    var r = monthRange();
    var idx = Math.min(Math.max(ST.cal.y * 12 + ST.cal.m - 1, r.min), r.max);
    ST.cal.y = Math.floor(idx / 12); ST.cal.m = idx % 12 + 1;
    var c = el('div', 'card rs-cal');
    var head = el('div', 'tg-cal-head');
    var prev = el('button', 'tg-cal-nav', '‹');
    prev.type = 'button';
    prev.disabled = idx <= r.min;
    prev.addEventListener('click', function () { moveMonth(-1, main); });
    var next = el('button', 'tg-cal-nav', '›');
    next.type = 'button';
    next.disabled = idx >= r.max;
    next.addEventListener('click', function () { moveMonth(1, main); });
    head.appendChild(prev);
    head.appendChild(el('div', 'tg-cal-title', ST.cal.y + '年' + ST.cal.m + '月'));
    head.appendChild(next);
    c.appendChild(head);
    var grid = el('div', 'tg-cal-grid');
    var days = el('div', 'tg-cal-days');
    DAY_NAMES.forEach(function (d) { days.appendChild(el('div', '', d)); });
    grid.appendChild(days);
    var dates = el('div', 'tg-cal-dates');
    var first = new Date(Date.UTC(ST.cal.y, ST.cal.m - 1, 1)).getUTCDay();
    var last = new Date(Date.UTC(ST.cal.y, ST.cal.m, 0)).getUTCDate();
    var map = byDate();
    var today = ymd(n.y, n.m, n.d);
    for (var i = 0; i < first; i++) dates.appendChild(el('div', 'tg-cal-date blank'));
    for (var d = 1; d <= last; d++) {
      var key = ymd(ST.cal.y, ST.cal.m, d);
      var dow = (first + d - 1) % 7;
      var cls = 'tg-cal-date';
      if (dow === 0) cls += ' sun';
      if (dow === 6) cls += ' sat';
      if (key === today) cls += ' today';
      if (key === ST.cal.sel) cls += ' sel';
      var cell = el('div', cls);
      cell.appendChild(el('span', '', String(d)));
      if (map[key]) cell.appendChild(el('span', 'tg-cal-count', map[key].length + '件'));
      cell.addEventListener('click', selectDay.bind(null, key, main));
      dates.appendChild(cell);
    }
    grid.appendChild(dates);
    c.appendChild(grid);
    main.appendChild(c);

    var list = ST.cal.sel ? map[ST.cal.sel] || [] : null;
    if (!list) {
      var e = el('div', 'rs-cal-empty');
      e.appendChild(el('div', 'rs-cal-empty-icon', '📌'));
      e.appendChild(el('div', 'rs-cal-empty-title', ST.items.length ? '日付をタップしてください' : '現在、予約中の投稿はありません'));
      e.appendChild(el('div', 'rs-cal-empty-sub', ST.items.length ? '投稿予約がある日には件数が表示されます。' : '予約すると、投稿予定の日に件数が表示されます。'));
      main.appendChild(e);
      return;
    }
    var p = ST.cal.sel.split('-').map(Number);
    main.appendChild(el('div', 'rs-section-label', p[1] + '月' + p[2] + '日の予約（' + list.length + '件）'));
    if (!list.length) { main.appendChild(el('div', 'rs-empty', 'この日の予約はありません。')); return; }
    list.forEach(function (r) { main.appendChild(card(r)); });
  }
  function moveMonth(delta, main) {
    var r = monthRange();
    var idx = ST.cal.y * 12 + ST.cal.m - 1 + delta;
    if (idx < r.min || idx > r.max) return;
    ST.cal.y = Math.floor(idx / 12); ST.cal.m = idx % 12 + 1; ST.cal.sel = null;
    main.textContent = ''; buildCalendar(main);
  }
  function selectDay(key, main) { ST.cal.sel = key; main.textContent = ''; buildCalendar(main); }

  // ── まとめてキャンセルの帯（一覧を出している時だけ） ──
  function buildBar() {
    var bar = $('rs-bar');
    if (!bar) {
      bar = el('div', 'rs-bar');
      bar.id = 'rs-bar';
      var all = el('button', 'rs-bar-btn', '全選択'); all.type = 'button'; all.id = 'rs-bar-all';
      var clr = el('button', 'rs-bar-btn', '全解除'); clr.type = 'button'; clr.id = 'rs-bar-clear';
      var go = el('button', 'rs-bar-btn rs-bar-danger', '選んだ予約を取り消す'); go.type = 'button'; go.id = 'rs-bar-go';
      all.addEventListener('click', function () { if (ST.busy) return; ST.items.forEach(function (r) { if (isEditable(r)) ST.sel[r.id] = true; }); syncChecks(); });
      clr.addEventListener('click', function () { if (ST.busy) return; ST.sel = {}; syncChecks(); });
      go.addEventListener('click', bulkCancel);
      bar.appendChild(all); bar.appendChild(clr); bar.appendChild(go);
      document.body.appendChild(bar);
    }
    updateBar();
  }
  function selectedIds() { return ST.items ? ST.items.filter(function (r) { return ST.sel[r.id] && isEditable(r); }).map(function (r) { return r.id; }) : []; }
  function updateBar() {
    var bar = $('rs-bar');
    if (!bar) return;
    var here = MP.current();
    var on = !!$('rs-main') && here.screen === 'reservation' && here.tab === 'res' && ST.view === 'list' && !!ST.items && ST.items.length > 0;
    bar.classList.toggle('show', on);
    document.body.classList.toggle('rs-bar-open', on);
    var n = selectedIds().length;
    $('rs-bar-all').disabled = !ST.items || n === ST.items.filter(isEditable).length || ST.busy;
    $('rs-bar-clear').disabled = n === 0 || ST.busy;
    $('rs-bar-go').textContent = n ? '選んだ予約を取り消す\n（' + n + '件）' : '選んだ予約を取り消す';
    $('rs-bar-go').disabled = n === 0 || ST.busy;
  }
  function syncChecks() {
    if (root) Array.prototype.forEach.call(root.querySelectorAll('.rs-row'), function (row, i) {
      var r = ST.items[i];
      var on = !!(r && ST.sel[r.id]);
      row.querySelector('input').checked = on;
      row.querySelector('.rs-card').classList.toggle('selected', on);
    });
    updateBar();
  }

  // ── 予約の詳細 ──
  function ensureModals() {
    if ($('rs-detail')) return;
    var html =
      '<div class="tg-modal" id="rs-detail"><div class="tg-modal-box"><div class="tg-modal-handle"></div>' +
      '<div id="rs-d-view"><div class="tg-modal-title">予約の詳細</div><div class="tg-confirm-tbl">' +
      '<div class="tg-confirm-row"><span>投稿予定</span><b id="rs-d-when"></b></div>' +
      '<div class="tg-confirm-row"><span>投稿先SNS</span><b id="rs-d-sns"></b></div></div>' +
      '<div class="rs-d-label">本文とハッシュタグ</div><div id="rs-d-posts"></div>' +
      '<div class="rs-d-lock" id="rs-d-lock"></div>' +
      '<button type="button" class="tg-modal-btn tg-modal-primary" id="rs-d-edit">投稿文を<wbr>修正する</button>' +
      '<button type="button" class="tg-modal-btn tg-modal-primary" id="rs-d-image"></button>' +
      '<button type="button" class="tg-modal-btn rs-danger-btn" id="rs-d-cancel">この予約を<wbr>取り消す</button>' +
      '<button type="button" class="tg-modal-btn tg-modal-cancel" id="rs-d-close">閉じる</button></div>' +
      // 投稿文の修正（5-2。デモの detail-edit と同じ文）
      '<div id="rs-e-view" style="display:none"><div class="tg-modal-title">投稿文の修正</div>' +
      '<div class="rs-e-note">修正できるのは本文のみです。ハッシュタグ・投稿日時・投稿先は変わりません。本文とハッシュタグを合わせて<span id="rs-e-max"></span>字までです。</div>' +
      '<textarea class="tg-in rs-e-text" id="rs-e-text" rows="7"></textarea>' +
      '<div class="rs-e-count" id="rs-e-count"></div><div class="rs-e-error" id="rs-e-error"></div>' +
      '<div class="rs-e-btns"><button type="button" class="tg-modal-btn tg-modal-cancel" id="rs-e-back">やめる</button>' +
      '<button type="button" class="tg-modal-btn tg-modal-primary" id="rs-e-save">保存する</button></div></div>' +
      // 画像の変更（5-2 後半。デモの detail-imgedit と同じ文。トリミングの画面は投稿文作成と同じ物を使う）
      '<div id="rs-i-view" style="display:none"><div class="tg-modal-title" id="ri-title"></div>' +
      '<div class="rs-e-note" id="ri-note"></div>' +
      '<div class="tg-off" id="ri-retrim-area"><button type="button" class="tg-img-main-btn" id="ri-retrim">✂️ 今の画像で<wbr>トリミングし直す</button>' +
      '<div class="ri-or">または、<wbr>新しい画像を<wbr>選んでください。</div></div>' +
      '<div class="tg-img-upload" id="ri-upload"><div class="tg-img-upload-icon">🖼️</div>' +
      '<div class="tg-img-upload-text" id="ri-upload-text"></div>' +
      '<div class="tg-photo-btns"><button type="button" class="tg-photo-btn" id="ri-pick">📁 フォルダから<wbr>選ぶ</button><button type="button" class="tg-photo-btn tg-photo-cam" id="ri-shoot">📷 写真を<wbr>撮る</button></div>' +
      '<p class="tg-img-limit">JPG・PNG対応　5MBまで</p>' +
      '<input type="file" id="ri-file" accept="image/jpeg,image/png" hidden><input type="file" id="ri-cam" accept="image/*" capture="environment" hidden></div>' +
      '<div class="tg-img-preview tg-off" id="ri-preview"><div class="tg-img-src" id="ri-src"><img id="ri-big" alt="選んだ画像"></div>' +
      '<div class="ri-result" id="ri-result" style="display:none"><div class="ri-result-t">トリミングした画像<span class="tg-tag">（この形で<wbr>投稿されます）</span></div><div id="ri-grid"></div></div>' +
      '<button type="button" class="tg-img-main-btn" id="ri-trim">✂️ SNSごとに<wbr>トリミングする</button>' +
      '<button type="button" class="tg-small-btn tg-img-wide tg-off" id="ri-redo">✂️ トリミングを<wbr>やり直す</button>' +
      '<button type="button" class="tg-small-btn tg-img-wide" id="ri-raw">トリミングせずに<wbr>そのまま<wbr>使う</button>' +
      '<button type="button" class="tg-small-btn tg-img-wide" id="ri-reselect">📁 別の画像を<wbr>選び直す</button></div>' +
      '<button type="button" class="tg-small-btn tg-img-wide tg-off" id="ri-remove">🚫 画像なしで<wbr>投稿する</button>' +
      '<div class="ri-summary tg-off" id="ri-summary"></div><div class="rs-e-error" id="ri-error"></div>' +
      '<div class="rs-e-btns"><button type="button" class="tg-modal-btn tg-modal-cancel" id="ri-back">やめる</button>' +
      '<button type="button" class="tg-modal-btn tg-modal-primary" id="ri-save">保存する</button></div></div>' +
      '<div class="tg-reserving tg-off" id="ri-busy"><div class="tg-reserving-box"><div class="tg-spin"></div><div class="rs-pre" id="ri-busy-text"></div></div></div>' +
      // 人材募集の予約の修正（5-2 中。デモの detail-rcedit・投稿文作成の人材募集と同じ並べ方）
      '<div id="rs-r-view" style="display:none"><div class="tg-modal-title">求人の内容の修正</div>' +
      '<div class="rs-r-sec">登録している<wbr>情報</div>' +
      '<div class="rc-row"><span class="rc-k">店名・社名</span><span class="rc-v" id="rre-shop">確認中…</span></div>' +
      '<div class="rc-row"><span class="rc-k">所在地</span><span class="rc-v" id="rre-addr">確認中…</span></div>' +
      '<div class="rc-row"><span class="rc-k">連絡先</span><span class="rc-v" id="rre-contact">確認中…</span></div>' +
      '<div class="rc-note" id="rre-reg-ok">変更は、<wbr>設定画面で<wbr>行ってください。</div>' +
      '<div class="rc-ng tg-off" id="rre-reg-ng"><b id="rre-reg-ng-title"></b><span id="rre-reg-ng-text"></span></div>' +
      '<div class="rs-r-sec">求人の<wbr>内容</div>' +
      '<div class="rc-meter rs-r-meter" id="rre-meter"><div class="rc-meter-t"><span>投稿文の文字数</span><span><b id="rre-used">0</b>／<span id="rre-lim">140</span>字<wbr>（<span id="rre-rest-label">残り</span><b id="rre-rest">140</b>字）</span></div><div class="rc-bar"><i id="rre-bar"></i></div></div>' +
      '<div class="tg-lbl">仕事の内容<span class="tg-tag">（必須）</span></div>' +
      '<input type="text" class="tg-in rc-free" id="rre-job">' +
      '<div class="rc-left">あと<b class="rre-rest2">140</b>字まで<wbr>入力できます</div>' +
      '<div class="rc-blk"><div class="tg-lbl">雇用形態<span class="tg-tag">（必須・<wbr>いくつでも）</span></div>' +
      '<div class="rc-chips" id="rre-employ"><button type="button" class="rc-chip" data-v="正社員">正社員</button><button type="button" class="rc-chip" data-v="契約社員">契約社員</button><button type="button" class="rc-chip" data-v="パート・アルバイト">パート・<wbr>アルバイト</button></div></div>' +
      '<div class="rc-blk"><div class="tg-lbl">賃金<span class="tg-tag">（必須）</span></div>' +
      '<div class="rc-line"><select class="tg-in rc-sel" id="rre-wage-type"><option value="時給">時給</option><option value="日給">日給</option><option value="月給">月給</option><option value="年収">年収</option></select>' +
      '<input type="text" class="tg-in rc-num" id="rre-wage-min" inputmode="decimal"><span id="rre-unit-1">円</span><span>〜</span><input type="text" class="tg-in rc-num" id="rre-wage-max" inputmode="decimal"><span id="rre-unit-2">円</span></div>' +
      '<div class="rc-note" style="margin-top:3px;">時給・日給は<wbr>円、<wbr>月給・年収は<wbr>万円で<wbr>入力します。<wbr>数字だけを<wbr>入力してください。<wbr>「〜」の右は<wbr>空欄でもかまいません。</div></div>' +
      '<div class="rc-blk"><div class="tg-lbl">働く場所<span class="tg-tag">（必須）</span></div>' +
      '<button type="button" class="tg-check checked" id="rre-place-same"><span class="tg-box17">✓</span>所在地と<wbr>同じ</button>' +
      '<div class="tg-off" id="rre-place-wrap" style="margin-top:6px;"><input type="text" class="tg-in rc-free" id="rre-place"><div class="rc-left">あと<b class="rre-rest2">140</b>字まで<wbr>入力できます</div></div></div>' +
      '<div class="rc-blk"><div class="tg-lbl">勤務時間<span class="tg-tag">（任意）</span></div>' +
      '<div class="rc-line"><select class="tg-in rc-sel" id="rre-time-from"></select><span>〜</span><select class="tg-in rc-sel" id="rre-time-to"></select></div>' +
      '<button type="button" class="tg-check" id="rre-shift"><span class="tg-box17"></span>シフト制</button></div>' +
      '<div class="rc-blk"><div class="tg-lbl">ひとこと<span class="tg-tag">（任意）</span></div>' +
      '<input type="text" class="tg-in rc-free" id="rre-comment">' +
      '<div class="rc-left">あと<b class="rre-rest2">140</b>字まで<wbr>入力できます</div>' +
      '<div class="rc-ex" id="rre-ex"><button type="button">一緒に働ける仲間を募集しています。</button><button type="button">お気軽にご応募ください。</button><button type="button">ご応募をお待ちしています。</button></div></div>' +
      '<div class="rs-r-sec">投稿文<span class="tg-tag">（この形で<wbr>投稿されます）</span></div>' +
      '<div class="tg-pv-text rs-r-preview" id="rre-preview"></div>' +
      '<div class="rs-e-error" id="rre-error"></div>' +
      '<div class="rs-e-btns"><button type="button" class="tg-modal-btn tg-modal-cancel" id="rre-back">やめる</button>' +
      '<button type="button" class="tg-modal-btn tg-modal-primary" id="rre-save">保存する</button></div></div></div></div>' +
      // 投稿前の確認の結果（デモの pc-modal と同じ文）
      '<div class="tg-modal" id="rs-pc"><div class="tg-modal-box"><div class="tg-modal-handle"></div><div class="tg-modal-title" id="rs-pc-title"></div>' +
      '<div id="rs-pc-body"></div><div class="tg-block-advice" id="rs-pc-advice"></div>' +
      '<button type="button" class="tg-modal-btn tg-modal-primary" id="rs-pc-go">このまま保存する</button>' +
      '<button type="button" class="tg-modal-btn tg-modal-cancel" id="rs-pc-back"></button></div></div>' +
      '<div class="tg-modal" id="rs-done"><div class="tg-modal-box tg-modal-done"><div class="tg-modal-handle"></div><div class="tg-done-icon">✅</div>' +
      '<div class="tg-modal-title" id="rs-done-title"></div><div class="rs-done-text" id="rs-done-text"></div>' +
      '<button type="button" class="tg-modal-btn tg-modal-cancel" id="rs-done-close">閉じる</button></div></div>';
    var w = document.createElement('div');
    w.innerHTML = html; // 固定の文だけ（中身は textContent で入れる）
    while (w.firstChild) document.body.appendChild(w.firstChild);
    $('rs-d-close').addEventListener('click', closeDetail);
    $('rs-d-cancel').addEventListener('click', cancelOne);
    $('rs-d-edit').addEventListener('click', startEdit);
    $('rs-e-back').addEventListener('click', function () { if (!ST.saving) setEditMode(false); });
    $('rs-e-text').addEventListener('input', updateEdit);
    $('rs-e-save').addEventListener('click', saveEdit);
    rreWire();
    riWire();
    $('rs-pc-back').addEventListener('click', function () { ST.pcGo = null; $('rs-pc').classList.remove('open'); });
    $('rs-pc-go').addEventListener('click', function () { var go = ST.pcGo; ST.pcGo = null; $('rs-pc').classList.remove('open'); if (go) go(); });
    $('rs-done-close').addEventListener('click', function () { $('rs-done').classList.remove('open'); });
    $('rs-detail').addEventListener('click', function (ev) {
      // 直している途中（本文・求人・画像）は、外側を押しても閉じない（入れた物が消えないように）
      if (ev.target !== $('rs-detail') || ST.busy || ST.saving || RI.saving || $('rs-d-view').style.display === 'none') return;
      closeDetail();
    });
  }
  function openDetail(id) {
    var r = ST.items.filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    ensureModals();
    ST.detail = r;
    $('rs-d-when').textContent = whenLabel(r);
    $('rs-d-sns').textContent = SNS_ORDER.filter(function (n) { return r.sns.indexOf(n) !== -1; }).join('・');
    var posts = $('rs-d-posts');
    posts.textContent = '';
    SNS_ORDER.forEach(function (n) {
      if (r.sns.indexOf(n) === -1) return;
      var c = el('div', 'tg-pv-card');
      c.appendChild(el('div', 'tg-pv-head', n));
      var url = r.images && r.images[n];
      if (url) {
        var iw = el('div', 'tg-pv-img');
        var img = el('img'); img.alt = ''; img.src = url;
        iw.appendChild(img);
        c.appendChild(iw);
      } else {
        c.appendChild(el('div', 'tg-pv-noimg', '画像なし'));
      }
      var t = el('div', 'tg-pv-text', r.text);
      var tags = (r.hashtags && r.hashtags[n]) || [];
      if (tags.length) {
        t.appendChild(document.createTextNode('\n\n'));
        t.appendChild(el('span', 'tg-pv-tags', tags.map(function (x) { return '#' + x; }).join(' ')));
      }
      c.appendChild(t);
      posts.appendChild(c);
    });
    var ok = isEditable(r);
    setEditMode(false);
    show('rs-d-cancel', ok);
    show('rs-d-edit', ok); // 人材募集の予約は、人材募集の入力欄で直す
    $('rs-d-image').textContent = r.hasImage ? '画像を変更する' : '画像を掲載する';
    show('rs-d-image', ok);
    $('rs-d-lock').textContent = ok ? '' : '投稿予定時刻の' + EDIT_CUTOFF_MINUTES + '分前を過ぎたため、取り消し・修正はできません。';
    show('rs-d-lock', !ok);
    $('rs-detail').classList.add('open');
  }
  function closeDetail() { if (ST.busy || ST.saving || RI.saving) return; riReset(); $('rs-detail').classList.remove('open'); ST.detail = null; }

  // ── 投稿文の修正（5-2。デモの startEditReservation・updateEditCounts・saveEditReservation と同じ決まり・同じ文） ──
  var JOB_WORDS = ['求人', 'スタッフ募集', '従業員募集', 'アルバイト', 'パート募集', 'パートさん', 'パートスタッフ', '正社員', '契約社員', '時給', '日給', '月給', '採用情報', '採用中', '応募資格', '未経験歓迎', '一緒に働'];
  // X の数え方（半角と改行は1・ほかは2。2で割って切り上げると字数）
  function weight(text) {
    var cps = Array.from(String(text).normalize('NFC'));
    var w = 0;
    for (var i = 0; i < cps.length; i++) {
      var cp = cps[i].codePointAt(0);
      if (cp === 0x0D && i + 1 < cps.length && cps[i + 1].codePointAt(0) === 0x0A) { w += 1; i++; continue; }
      w += (cp >= 0x20 && cp <= 0x7E) || cp === 0x0A ? 1 : 2;
    }
    return w;
  }
  function withTags(text, tags) { return tags && tags.length ? text + '\n\n' + tags.map(function (t) { return '#' + t; }).join(' ') : text; }
  function maxChars() { return ST.maxChars || 140; }
  // on：false＝詳細・true／'text'＝本文の修正・'recruit'＝求人の内容の修正
  function setEditMode(on) {
    if (!$('rs-d-view')) return;
    var mode = on === true ? 'text' : on;
    $('rs-d-view').style.display = mode ? 'none' : '';
    $('rs-e-view').style.display = mode === 'text' ? '' : 'none';
    $('rs-r-view').style.display = mode === 'recruit' ? '' : 'none';
    $('rs-i-view').style.display = mode === 'image' ? '' : 'none';
    ST.editError = '';
    if (mode) $('rs-detail').querySelector('.tg-modal-box').scrollTop = 0;
  }
  function startEdit() {
    var r = ST.detail;
    if (!r) return;
    if (!isEditable(r)) { MP.notice('投稿予定時刻の' + EDIT_CUTOFF_MINUTES + '分前を過ぎたため修正できません。'); show('rs-d-edit', false); return; }
    if (r.purpose === 'recruit') { rreStart(r); return; }
    $('rs-e-max').textContent = String(maxChars());
    $('rs-e-text').value = r.text;
    setEditMode(true);
    updateEdit();
  }
  function updateEdit() {
    var r = ST.detail;
    if (!r) return;
    var text = $('rs-e-text').value.trim();
    var mw = 0;
    r.sns.forEach(function (n) { mw = Math.max(mw, weight(withTags(text, (r.hashtags || {})[n]))); });
    var total = Math.ceil(mw / 2);
    var over = total > maxChars();
    var c = $('rs-e-count');
    c.className = 'rs-e-count ' + (over ? 'ng' : 'ok');
    c.textContent = over ? '本文とハッシュタグを合わせると' + maxChars() + '字を超えています（' + total + '字）。本文を短くしてください。'
      : '本文とハッシュタグ：' + total + '字／' + maxChars() + '字';
    var problem = '';
    if (/https?:\/\//.test(text) && r.sns.indexOf('X') !== -1) problem = 'Xへの投稿には、URLを含められません。';
    if (!problem && /[#＃][^\s#＃]/.test(text)) problem = '本文にハッシュタグ（#）は入れられません。ハッシュタグは予約の時のハッシュタグ欄で設定してください。';
    if (!problem && text === '') problem = '本文を入力してください。';
    $('rs-e-error').textContent = problem || ST.editError || '';
    $('rs-e-save').disabled = !!problem || over || text === r.text || !!ST.saving;
  }
  function saveEdit(override) {
    var r = ST.detail;
    if (!r || ST.saving) return;
    var text = typeof override === 'string' ? override : $('rs-e-text').value.trim();
    var words = r.purpose === 'recruit' ? [] : JOB_WORDS.filter(function (w) { return text.indexOf(w) !== -1; });
    var asked = words.length ? MP.ask({
      title: '⚠️ 求人の内容が含まれているようです',
      note: '投稿文に「' + words.slice(0, 3).join('」「') + '」があります。\n求人の投稿には、店名・社名、所在地、連絡先、仕事の内容、働く場所、賃金を載せる必要があります。求人は、この予約を取り消して、投稿文作成の目的「人材募集」から作成してください。',
      ok: '求人ではないので保存する', cancel: 'やめる',
    }) : Promise.resolve(true);
    ST.saving = true;
    lockEdit(true);
    asked.then(function (go) {
      if (!go) lockEdit(false);
      if (!go) { ST.saving = false; return; }
      var btn = r.purpose === 'recruit' ? $('rre-save') : $('rs-e-save');
      btn.disabled = true;
      btn.textContent = '確認中…';
      // 投稿前の確認（直している予約は比べる相手から外す）。確かめられなかった時はそのまま保存する
      MPAPI.post('/reserve/check', { text: text, sns: r.sns, date: r.date, hour: r.hour, excludeId: r.id }).then(function (res) {
        return res.status === 200 && res.json && res.json.ok ? res.json : null;
      }, function () { return null; }).then(function (check) {
        ST.saving = false;
        lockEdit(false);
        btn.textContent = '保存する';
        btn.disabled = false;
        if (r.purpose !== 'recruit') updateEdit();
        if (showCheck(check, function () { doSave(r, text); })) return;
        doSave(r, text);
      });
    });
  }
  // 確かめた結果の窓。止める時・注意がある時は true
  function line(parent, text, sub) { var d = el('div', 'tg-chk-line' + (sub ? ' sub' : ''), '・' + text); parent.appendChild(d); return d; }
  function showCheck(check, proceed) {
    if (!check) return false;
    var body = $('rs-pc-body');
    body.textContent = '';
    var sns = check.sns || [];
    var common = check.common || { blocks: [], warnings: [] };
    var wording = function (g, w) { var d = line(g, w.message); if (w.suggestion) d.appendChild(el('div', 'tg-chk-sug', '言い換えの例：' + w.suggestion)); };
    if (check.blocked) {
      var cb = !!(common.blocks && common.blocks.length);
      sns.forEach(function (x) {
        var blocked = x.blocks && x.blocks.length > 0;
        if (!blocked && cb) return;
        var g = el('div', 'tg-blk-group');
        g.appendChild(el('div', 'tg-blk-name ' + (blocked ? 'ng' : 'ok'), (blocked ? '⛔ ' : '✅ ') + x.name));
        if (blocked) x.blocks.forEach(function (b) { line(g, b); }); else line(g, 'このまま予約できます。', true);
        body.appendChild(g);
      });
      if (cb || (common.warnings && common.warnings.length)) {
        var g2 = el('div', 'tg-blk-group');
        g2.appendChild(el('div', 'tg-blk-name ' + (cb ? 'ng' : 'warn'), (cb ? '⛔ ' : '⚠️ ') + '共通（すべてのSNS）'));
        (common.blocks || []).forEach(function (b) { line(g2, b); });
        (common.warnings || []).forEach(function (w) { wording(g2, w); });
        body.appendChild(g2);
      }
      if (sns.some(function (x) { return (x.blocks || []).some(function (b) { return b.indexOf('文と同じです') !== -1; }); })) body.appendChild(el('div', 'tg-chk-note', '同じ文をくり返し投稿すると、SNSの決まりに反するおそれがあります。'));
      body.className = 'rs-pc-ng';
      $('rs-pc-title').textContent = 'このままでは保存できません';
      $('rs-pc-advice').textContent = check.advice || '';
      show('rs-pc-advice', true);
      show('rs-pc-go', false);
      $('rs-pc-back').textContent = '閉じる';
      ST.pcGo = null;
    } else {
      sns.forEach(function (x) {
        if (!x.warnings || !x.warnings.length) return;
        var g = el('div', 'tg-blk-group');
        g.appendChild(el('div', 'tg-blk-name warn', x.name));
        x.warnings.forEach(function (w) { line(g, w); });
        body.appendChild(g);
      });
      if (common.warnings && common.warnings.length) {
        var g3 = el('div', 'tg-blk-group');
        g3.appendChild(el('div', 'tg-blk-name warn', '共通（すべてのSNS）'));
        common.warnings.forEach(function (w) { wording(g3, w); });
        body.appendChild(g3);
      }
      if (!body.firstChild) return false;
      body.className = 'tg-chk-box';
      $('rs-pc-title').textContent = '気をつけたいことがあります';
      show('rs-pc-advice', false);
      show('rs-pc-go', true);
      $('rs-pc-back').textContent = '直す';
      ST.pcGo = proceed;
    }
    $('rs-pc').classList.add('open');
    return true;
  }
  // 確かめ・保存の間は、入力欄を触れないようにする（送った文と画面の文がずれないように）
  function lockEdit(on) {
    if ($('rs-e-text')) $('rs-e-text').disabled = on;
    if ($('rs-r-view')) $('rs-r-view').classList.toggle('rs-locked', on);
  }
  function doSave(r, text) {
    if (ST.saving) return;
    ST.saving = true;
    lockEdit(true);
    var rec = r.purpose === 'recruit';
    var btn = rec ? $('rre-save') : $('rs-e-save');
    var back = rec ? $('rre-back') : $('rs-e-back');
    btn.disabled = true;
    btn.textContent = '保存中…';
    back.disabled = true;
    MPAPI.post('/reservations/text', { id: r.id, text: text }).then(function (res) {
      if (res.status === 200 && res.json && res.json.ok) {
        r.text = res.json.text;
        ST.saving = false;
        setEditMode(false);
        $('rs-detail').classList.remove('open');
        ST.detail = null;
        done('投稿文を修正しました。', '修正した投稿文で投稿されます。');
        reload();
        return;
      }
      ST.editError = (res.json && res.json.message) || '投稿文を修正できませんでした。もう一度お試しください。';
    }, function () {
      ST.editError = '通信エラーが発生しました。もう一度お試しください。';
    }).then(function () {
      ST.saving = false;
      lockEdit(false);
      btn.textContent = '保存する';
      btn.disabled = false;
      back.disabled = false;
      if ($('rs-e-view').style.display !== 'none') updateEdit();
      if ($('rs-r-view').style.display !== 'none') $('rre-error').textContent = ST.editError || '';
    });
  }

  // ── 画像の変更（5-2 後半。デモの startImageReplace・updateReplaceSummary・saveImageReplace と同じ決まり・同じ文） ──
  // ・トリミングの画面は投稿文作成と同じ共通の部品（trim.js）。元の画像は予約の時に残している（2026-12-23 Kenさん決定 A）。
  var IMAGE_MAX = 5 * 1024 * 1024;
  var CHOICE_LABEL = { trim: 'トリミング', original: '元画像のまま', none: '画像なし' };
  var RI = { file: null, url: '', img: null, fromCurrent: false, currentData: '', state: null, results: {}, choice: {}, token: 0, saving: false };
  function riWire() {
    $('rs-d-image').addEventListener('click', riStart);
    $('ri-pick').addEventListener('click', function () { $('ri-file').click(); });
    $('ri-shoot').addEventListener('click', function () { $('ri-cam').click(); });
    $('ri-reselect').addEventListener('click', function () { $('ri-file').click(); });
    ['ri-file', 'ri-cam'].forEach(function (id) { $(id).addEventListener('change', riOnFile); });
    $('ri-raw').addEventListener('click', function () { if (!RI.img) return; RI.results = {}; RI.choice = {}; RI.state = 'raw'; riSummary(); });
    $('ri-trim').addEventListener('click', riTrim);
    $('ri-redo').addEventListener('click', riTrim);
    $('ri-retrim').addEventListener('click', riFromCurrent);
    $('ri-remove').addEventListener('click', function () { riReset(); RI.state = 'none'; riSummary(); });
    $('ri-back').addEventListener('click', function () { if (!RI.saving) { riReset(); setEditMode(false); } });
    $('ri-save').addEventListener('click', riSave);
  }
  function riReset() {
    if (RI.url) { try { URL.revokeObjectURL(RI.url); } catch (e) { /* 無くてよい */ } }
    RI.file = null; RI.url = ''; RI.img = null; RI.fromCurrent = false; RI.currentData = ''; RI.state = null; RI.results = {}; RI.choice = {};
    RI.token++;
    if (window.MPTrim && MPTrim.isOpen()) MPTrim.cancel();
    show('ri-preview', false);
    show('ri-upload', true);
    $('ri-error').textContent = '';
  }
  function riStart() {
    var r = ST.detail;
    if (!r) return;
    if (!isEditable(r)) { MP.notice('投稿予定時刻の' + EDIT_CUTOFF_MINUTES + '分前を過ぎたため変更できません。'); show('rs-d-image', false); return; }
    var hasIg = r.sns.indexOf('Instagram') !== -1;
    riReset();
    $('ri-title').textContent = r.hasImage ? '画像の変更' : '画像の掲載';
    $('ri-note').textContent = 'この予約の投稿先：' + r.sns.join('・') + '。' + (r.hasImage ? '今の画像でトリミングし直すか、新しい画像' : '掲載する画像') +
      'を選んでください（投稿先ごとにトリミング・元画像・画像なしを選べます）。' + (hasIg && r.hasImage ? 'Instagramは画像が必須のため、画像を外すことはできません。' : '');
    $('ri-upload-text').textContent = '画像を1枚選ぶと、SNSごとに合う形にトリミングできます。';
    $('ri-retrim-area').className = r.hasOriginal ? '' : 'tg-off';
    $('ri-remove').className = 'tg-small-btn tg-img-wide' + (hasIg || !r.hasImage ? ' tg-off' : '');
    ['ri-file', 'ri-cam'].forEach(function (id) { $(id).value = ''; });
    riSummary();
    setEditMode('image');
  }
  function riLoaded(img, url) {
    RI.img = img;
    $('ri-big').src = url;
    show('ri-upload', false);
    $('ri-preview').className = 'tg-img-preview';
    show('ri-preview', true);
    riSummary();
  }
  function riOnFile(ev) {
    var f = ev.target.files && ev.target.files[0];
    ev.target.value = ''; // 同じ写真をもう一度選んでも、ここを通るようにする
    if (!f) return;
    if (f.size > IMAGE_MAX) { MP.notice('この写真は大きすぎるため、使えません。\n選んだ写真：' + (f.size / 1024 / 1024).toFixed(1) + 'MB（5MBまで使えます）\n別の写真を選んでください。'); return; }
    riReset();
    var token = RI.token;
    RI.file = f;
    RI.url = URL.createObjectURL(f);
    var img = new Image();
    img.onload = function () { if (token === RI.token) riLoaded(img, RI.url); };
    img.onerror = function () { if (token === RI.token) { riReset(); MP.notice('画像を開けませんでした。別の画像を選んでください。'); } };
    img.src = RI.url;
  }
  // 今の画像（予約の時に残した元の画像）を受け取って、SNSごとのトリミングをやり直す
  function riFromCurrent() {
    var r = ST.detail;
    if (!r || RI.saving) return;
    riReset();
    var token = RI.token;
    riBusy('今の画像を読み込んでいます…');
    MPAPI.get('/reservations/original?id=' + encodeURIComponent(r.id)).then(function (res) {
      if (token !== RI.token) return;
      var d = res.status === 200 && res.json && typeof res.json.dataUrl === 'string' ? res.json.dataUrl : '';
      if (!/^data:image\/(jpeg|png);base64,/.test(d)) { riBusy(''); $('ri-error').textContent = (res.json && res.json.message) || '今の画像を読み込めませんでした。もう一度お試しください。'; return; }
      var img = new Image();
      img.onload = function () {
        if (token !== RI.token) return;
        riBusy('');
        RI.fromCurrent = true;
        RI.currentData = d;
        riLoaded(img, d);
        riTrim();
      };
      img.onerror = function () { if (token === RI.token) { riBusy(''); $('ri-error').textContent = '今の画像を読み込めませんでした。もう一度お試しください。'; } };
      img.src = d;
    }, function () { if (token === RI.token) { riBusy(''); $('ri-error').textContent = '今の画像を読み込めませんでした。通信の状態を確認して、もう一度お試しください。'; } });
  }
  function riTrim() {
    var r = ST.detail;
    if (!r || !RI.img || RI.saving) return;
    var token = RI.token;
    MPTrim.open({
      img: RI.img,
      queue: r.sns,
      isAlive: function () { return token === RI.token && !!RI.img; },
      onDone: function (results, choice) { RI.results = results; RI.choice = choice; RI.state = 'trimmed'; riSummary(); },
      onCancel: function () { RI.results = {}; RI.choice = {}; if (RI.state === 'trimmed') RI.state = null; riSummary(); },
    });
  }
  function kindFor(sns) { return RI.state === 'raw' ? 'original' : RI.state === 'trimmed' ? (RI.choice[sns] || 'none') : 'none'; }
  function riAllNone() { var r = ST.detail; return RI.state === 'trimmed' && !!r && r.sns.every(function (k) { return kindFor(k) === 'none'; }); }
  function riSummary() {
    var r = ST.detail;
    var box = $('ri-summary');
    var text = '';
    var ok = false;
    var warn = false;
    if (RI.state === 'none') { text = '🚫 画像を外して、画像なしで投稿します。'; ok = true; }
    else if (RI.state === 'raw') { text = '🖼️ ' + (r && !r.hasImage ? '選んだ画像' : '新しい画像') + 'をトリミングせずに使います。'; ok = true; }
    else if (RI.state === 'trimmed' && r) {
      text = r.sns.map(function (k) { return MPTrim.CONFIG[k].label + '：' + CHOICE_LABEL[kindFor(k)]; }).join('\n');
      ok = true;
      var none = r.sns.filter(function (k) { return kindFor(k) === 'none'; });
      if (none.indexOf('Instagram') !== -1) { text += '\nInstagram宛ての予約は画像が必要です。Instagramは「トリミングする」か「元画像」を選んでください。'; ok = false; warn = true; }
      else if (none.length) { text += '\n' + none.map(function (k) { return MPTrim.CONFIG[k].label; }).join('・') + ' は画像なしで投稿されます。'; warn = true; }
    }
    // トリミングし終わった後は、元の画像の代わりに、SNSごとに切り取った画像を見せる（投稿文作成の⑨と同じ並べ方）
    var trimmed = RI.state === 'trimmed' && !!r;
    show('ri-src', !trimmed);
    show('ri-result', trimmed);
    var g = $('ri-grid');
    g.textContent = '';
    if (trimmed) g.appendChild(riGrid(r.sns));
    box.textContent = text;
    box.className = 'ri-summary ' + (warn ? 'warn' : 'ok') + (text ? '' : ' tg-off');
    // 選び終わった後は、同じことをもう一度するボタンを出さない
    show('ri-trim', RI.state !== 'trimmed');
    $('ri-redo').className = 'tg-small-btn tg-img-wide' + (RI.state === 'trimmed' ? '' : ' tg-off');
    show('ri-raw', RI.state !== 'raw');
    $('ri-save').disabled = !ok || RI.saving || !r;
  }
  function riGrid(list) {
    var grid = el('div', 'tg-img-grid');
    list.forEach(function (k) {
      var kind = kindFor(k);
      var src = kind === 'trim' ? (RI.results[k] || '') : kind === 'original' ? $('ri-big').src : '';
      var cell = el('div', 'tg-img-cell');
      cell.appendChild(el('div', 'tg-img-cell-name', k));
      var box = el('div', 'tg-img-box' + (src ? '' : ' none'));
      if (src) { var img = el('img'); img.src = src; img.alt = ''; box.appendChild(img); } else box.textContent = '画像なし';
      cell.appendChild(box);
      cell.appendChild(el('div', 'tg-img-cell-kind', CHOICE_LABEL[kind]));
      grid.appendChild(cell);
    });
    return grid;
  }
  function riBusy(text) {
    $('ri-busy-text').textContent = text;
    $('ri-busy').className = 'tg-reserving' + (text ? '' : ' tg-off');
  }
  // 元の画像のデータ（JPG・PNG で5MBまでなら、そのまま。ほかは長い辺4096pxまでの JPEG にする。投稿文作成の originalData と同じ）
  function riOriginalData() {
    if (RI.fromCurrent) return Promise.resolve(RI.currentData);
    var f = RI.file;
    // 3MBまでの JPG・PNG はそのまま。ほかは小さくする（投稿文作成と同じ）
    if (f && (f.type === 'image/jpeg' || f.type === 'image/png') && f.size <= 3 * 1024 * 1024) {
      return new Promise(function (ok, ng) { var fr = new FileReader(); fr.onload = function () { ok(String(fr.result)); }; fr.onerror = ng; fr.readAsDataURL(f); });
    }
    var img = RI.img;
    var sc = Math.min(1, 4096 / Math.max(img.naturalWidth, img.naturalHeight));
    var c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    var d = c.toDataURL('image/jpeg', 0.85);
    if (d.length > 3 * 1024 * 1024 * 4 / 3) d = c.toDataURL('image/jpeg', 0.7);
    return Promise.resolve(d);
  }
  function fingerprintOf(dataUrl) {
    try {
      var m = String(dataUrl || '').match(/^data:[^;]+;base64,(.+)$/);
      if (!m || !window.crypto || !crypto.subtle) return Promise.resolve('');
      var bin = atob(m[1]);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return crypto.subtle.digest('SHA-256', bytes).then(function (d) {
        return Array.prototype.map.call(new Uint8Array(d), function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
      }).catch(function () { return ''; });
    } catch (e) { return Promise.resolve(''); }
  }
  // AIに見せる画像（長い辺1024pxの JPEG。投稿文作成の resizePhotoForAi と同じ）
  function riSmall() {
    var img = RI.img;
    var sc = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * sc)); c.height = Math.max(1, Math.round(img.naturalHeight * sc));
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  }
  // 「保存する」：新しい画像の時は、先に投稿の内容を確かめる（同じ画像のくり返しなど。直している予約は比べる相手から外す）
  function riSave() {
    var r = ST.detail;
    if (!r || RI.saving || !RI.state) return;
    var newImage = RI.state !== 'none' && !riAllNone() && !RI.fromCurrent && !!RI.img;
    if (!newImage) { riDoSave(); return; }
    RI.saving = true;
    var btn = $('ri-save');
    btn.disabled = true;
    btn.textContent = '確認中…';
    riOriginalData().then(fingerprintOf).catch(function () { return ''; }).then(function (fp) {
      var small = '';
      try { small = riSmall(); } catch (e) { small = ''; }
      return MPAPI.post('/reserve/check', { text: r.text, sns: r.sns, date: r.date, hour: r.hour, fingerprint: fp, image: small, excludeId: r.id }).then(function (res) {
        return res.status === 200 && res.json && res.json.ok ? res.json : null;
      }, function () { return null; });
    }).then(function (check) {
      RI.saving = false;
      btn.textContent = '保存する';
      riSummary();
      if (showCheck(check, riDoSave)) return;
      riDoSave();
    });
  }
  function riDoSave() {
    var r = ST.detail;
    if (!r || RI.saving || !RI.state) return;
    RI.saving = true;
    riSummary();
    $('ri-back').disabled = true;
    riBusy('画像を保存しています…\n画面を閉じずにお待ちください。');
    var allNone = RI.state === 'none' || riAllNone();
    var kinds = r.sns.map(kindFor);
    var needOriginal = !allNone && !RI.fromCurrent;
    var origP = needOriginal ? riOriginalData() : Promise.resolve(null);
    var fpP = needOriginal ? origP.then(fingerprintOf).catch(function () { return ''; }) : Promise.resolve('');
    Promise.all([origP, fpP]).then(function (res) {
      var body = {
        id: r.id,
        mode: allNone ? 'none' : (RI.state === 'raw' ? 'raw' : 'trimmed'),
        keepOriginal: !allNone && RI.fromCurrent,
        original: needOriginal ? res[0] : undefined,
        fingerprint: res[1] || undefined,
        posts: r.sns.map(function (k, i) {
          var kind = allNone ? 'none' : kinds[i];
          return { sns: k, image: kind === 'none' ? null : kind === 'original' ? 'original' : RI.results[k] };
        }),
      };
      return MPAPI.post('/reservations/image', body);
    }).then(function (res) {
      if (res && res.status === 200 && res.json && res.json.ok) {
        var had = r.hasImage;
        var has = !!res.json.hasImage;
        RI.saving = false;
        riBusy('');
        $('ri-back').disabled = false;
        riReset();
        $('rs-detail').classList.remove('open');
        ST.detail = null;
        MP.notice(has ? (had ? '画像を変更しました。' : '画像を掲載しました。') : (had ? '画像を外しました。' : '画像なしのまま保存しました。'));
        reload();
        return;
      }
      $('ri-error').textContent = (res && res.json && res.json.message) || '画像を変更できませんでした。もう一度お試しください。';
    }, function () {
      $('ri-error').textContent = '通信エラーが発生しました。もう一度お試しください。';
    }).then(function () {
      if (!RI.saving) return;
      RI.saving = false;
      riBusy('');
      $('ri-back').disabled = false;
      riSummary();
    });
  }

  // ── 人材募集の予約の修正（5-2 中。デモの rre*・投稿文作成の rc* と同じ決まり・同じ文） ──
  var RRE_WAGE_UNIT = { '時給': '円', '日給': '円', '月給': '万円', '年収': '万円' };
  var RRE_EMPLOY = ['正社員', '契約社員', 'パート・アルバイト'];
  var RRE = { profile: null, seq: 0 };
  function rv(id) { return String($(id).value || '').trim(); }
  function isOn(id) { return $(id).classList.contains('checked'); }
  function setCheck(b, on) { b.classList.toggle('checked', on); b.querySelector('.tg-box17').textContent = on ? '✓' : ''; }
  function rreEmploy() { return Array.prototype.filter.call($('rre-employ').children, function (b) { return b.classList.contains('on'); }).map(function (b) { return b.getAttribute('data-v'); }); }
  function rreCount(t) { return Math.ceil(weight(t) / 2); }
  function rreMoney(v, unit) { if (!v) return ''; var n = Number(v); if (!isFinite(n)) return v; return unit === '円' ? n.toLocaleString('ja-JP') : String(n); }
  function rreCleanMoney(v, unit) {
    v = String(v || '').replace(/[０-９．]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
    if (unit === '円') return v.replace(/[^0-9]/g, '').slice(0, 7);
    v = v.replace(/[^0-9.]/g, '');
    var i = v.indexOf('.');
    if (i !== -1) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, '').slice(0, 1);
    return v.slice(0, 6);
  }
  // 予約の投稿文を読み取る（投稿文作成が作った形だけ）。読み取れない時は null
  function rreParse(text) {
    var lines = String(text || '').split('\n');
    if (lines[0] !== '【スタッフ募集】') return null;
    var f = { job: '', employ: [], wageType: '', wageMin: '', wageMax: '', timeFrom: '', timeTo: '', shift: false, placeSame: true, place: '', comment: '' };
    var i = 1;
    var take = function (prefix) { if (i < lines.length && lines[i].indexOf(prefix) === 0) { var v = lines[i].slice(prefix.length); i++; return v; } return null; };
    var job = take('仕事：');
    if (!job) return null;
    f.job = job;
    var emp = take('雇用形態：');
    if (!emp) return null;
    while (emp) {
      var hit = RRE_EMPLOY.filter(function (o) { return emp.indexOf(o) === 0; })[0];
      if (!hit || f.employ.indexOf(hit) !== -1) return null;
      f.employ.push(hit);
      emp = emp.slice(hit.length);
      if (emp.indexOf('・') === 0) emp = emp.slice(1); else if (emp !== '') return null;
    }
    var wage = take('賃金：');
    var wm = wage === null ? null : /^(時給|日給|月給|年収)([0-9][0-9,]*(?:\.[0-9])?)(円|万円)(?:〜([0-9][0-9,]*(?:\.[0-9])?)(円|万円))?$/.exec(wage);
    if (!wm || wm[3] !== RRE_WAGE_UNIT[wm[1]] || (wm[5] && wm[5] !== wm[3])) return null;
    f.wageType = wm[1]; f.wageMin = wm[2].replace(/,/g, ''); f.wageMax = wm[4] ? wm[4].replace(/,/g, '') : '';
    var time = take('勤務時間：');
    if (time !== null) {
      var tm = /^(?:([0-9]{1,2}:[0-9]{2})〜([0-9]{1,2}:[0-9]{2}))?(（シフト制）|シフト制)?$/.exec(time);
      if (!tm || (!tm[1] && tm[3] !== 'シフト制') || (tm[1] && tm[3] === 'シフト制')) return null;
      f.timeFrom = tm[1] || ''; f.timeTo = tm[2] || ''; f.shift = !!tm[3];
    }
    if (take('所在地・勤務地：') !== null) {
      f.placeSame = true;
    } else {
      var place = take('勤務地：');
      if (!place) return null;
      f.placeSame = false; f.place = place;
      if (take('所在地：') === null) return null;
    }
    if (i >= lines.length) return null;
    i++; // 店名・社名の行
    if (take('連絡先：') === null) return null;
    if (i < lines.length) { f.comment = lines[i]; i++; }
    if (i < lines.length) return null;
    return f;
  }
  function rreBuildText() {
    var pf = RRE.profile && RRE.profile.ok ? RRE.profile : {};
    var lines = ['【スタッフ募集】'];
    var job = rv('rre-job');
    if (job) lines.push('仕事：' + job);
    var emp = rreEmploy();
    if (emp.length) lines.push('雇用形態：' + emp.join('・'));
    var wt = rv('rre-wage-type') || '時給';
    var unit = RRE_WAGE_UNIT[wt] || '円';
    var wmin = rv('rre-wage-min'), wmax = rv('rre-wage-max');
    if (wmin) lines.push('賃金：' + wt + rreMoney(wmin, unit) + unit + (wmax ? '〜' + rreMoney(wmax, unit) + unit : ''));
    var tf = rv('rre-time-from'), tt = rv('rre-time-to'), shift = isOn('rre-shift');
    if (tf && tt) lines.push('勤務時間：' + tf + '〜' + tt + (shift ? '（シフト制）' : ''));
    else if (shift) lines.push('勤務時間：シフト制');
    if (isOn('rre-place-same')) {
      if (pf.address) lines.push('所在地・勤務地：' + pf.address);
    } else {
      var pl = rv('rre-place');
      if (pl) lines.push('勤務地：' + pl);
      if (pf.address) lines.push('所在地：' + pf.address);
    }
    if (pf.shopName) lines.push(pf.shopName);
    if (pf.contact) lines.push('連絡先：' + pf.contact);
    var cm = rv('rre-comment');
    if (cm) lines.push(cm);
    return lines.join('\n');
  }
  function rreWire() {
    ['rre-time-from', 'rre-time-to'].forEach(function (id) {
      var sel = $(id);
      sel.appendChild(new Option('－', ''));
      for (var m = 0; m < 24 * 60; m += 30) { var t = Math.floor(m / 60) + ':' + (m % 60 === 0 ? '00' : '30'); sel.appendChild(new Option(t, t)); }
      sel.addEventListener('change', function () { rreUpdate(); });
    });
    ['rre-job', 'rre-place', 'rre-comment'].forEach(function (id) { $(id).addEventListener('input', rreOnInput); $(id).addEventListener('compositionend', rreOnInput); });
    Array.prototype.forEach.call($('rre-employ').children, function (b) { b.addEventListener('click', function () { b.classList.toggle('on'); rreUpdate(); }); });
    $('rre-wage-type').addEventListener('change', function () {
      var unit = RRE_WAGE_UNIT[rv('rre-wage-type')] || '円';
      $('rre-unit-1').textContent = unit; $('rre-unit-2').textContent = unit;
      ['rre-wage-min', 'rre-wage-max'].forEach(function (id) { $(id).value = rreCleanMoney($(id).value, unit); });
      rreUpdate();
    });
    ['rre-wage-min', 'rre-wage-max'].forEach(function (id) {
      $(id).addEventListener('input', function () { var c = rreCleanMoney($(id).value, RRE_WAGE_UNIT[rv('rre-wage-type')] || '円'); if (c !== $(id).value) $(id).value = c; rreUpdate(); });
    });
    $('rre-place-same').addEventListener('click', function () { setCheck($('rre-place-same'), !isOn('rre-place-same')); show('rre-place-wrap', !isOn('rre-place-same')); rreUpdate(); });
    $('rre-shift').addEventListener('click', function () { setCheck($('rre-shift'), !isOn('rre-shift')); rreUpdate(); });
    Array.prototype.forEach.call($('rre-ex').children, function (b) {
      b.addEventListener('click', function () {
        var c = $('rre-comment'); var old = c.value; c.value = b.textContent;
        if (rreCount(rreBuildText()) > maxChars()) { c.value = old; MP.notice('残りの字数が足りないため、入れられません。\nほかの項目を短くしてください。'); return; }
        rreUpdate();
      });
    });
    $('rre-back').addEventListener('click', function () { if (!ST.saving) setEditMode(false); });
    $('rre-save').addEventListener('click', rreSave);
  }
  function rreStart(r) {
    var f = rreParse(r.text);
    if (!f) { MP.notice('この予約は直せません。\n予約を取り消して、投稿文作成で作り直してください。'); return; }
    $('rre-job').value = f.job;
    Array.prototype.forEach.call($('rre-employ').children, function (b) { b.classList.toggle('on', f.employ.indexOf(b.getAttribute('data-v')) !== -1); });
    $('rre-wage-type').value = f.wageType;
    var unit = RRE_WAGE_UNIT[f.wageType] || '円';
    $('rre-unit-1').textContent = unit; $('rre-unit-2').textContent = unit;
    $('rre-wage-min').value = f.wageMin; $('rre-wage-max').value = f.wageMax;
    setCheck($('rre-place-same'), f.placeSame);
    $('rre-place').value = f.place;
    show('rre-place-wrap', !f.placeSame);
    $('rre-time-from').value = f.timeFrom; $('rre-time-to').value = f.timeTo;
    setCheck($('rre-shift'), f.shift);
    $('rre-comment').value = f.comment;
    $('rre-lim').textContent = String(maxChars());
    $('rre-error').textContent = '';
    setEditMode('recruit');
    // 登録している情報（店名・所在地・連絡先）を読み直す
    var seq = ++RRE.seq;
    RRE.profile = null;
    rreRenderReg();
    rreUpdate();
    MPAPI.get('/textgen/status').then(function (res) {
      if (seq !== RRE.seq) return;
      var j = res.status === 200 && res.json ? res.json : null;
      RRE.profile = j && !j.recruitContactError ? { ok: true, shopName: j.shopName || '', address: j.address || '', contact: j.recruitContact || '' } : { ok: false };
      rreRenderReg();
      rreUpdate();
    }, function () { if (seq === RRE.seq) { RRE.profile = { ok: false }; rreRenderReg(); rreUpdate(); } });
  }
  function rreMissing() {
    if (!RRE.profile || !RRE.profile.ok) return null;
    var m = [];
    if (!RRE.profile.shopName) m.push('店名・社名');
    if (!RRE.profile.address) m.push('所在地');
    if (!RRE.profile.contact) m.push('連絡先');
    return m;
  }
  function rreRenderReg() {
    var pf = RRE.profile;
    var set = function (id, v) { var e = $(id); e.textContent = v === null ? '確認中…' : (v || '未登録'); e.classList.toggle('rc-none', v === ''); };
    set('rre-shop', !pf || !pf.ok ? null : pf.shopName);
    set('rre-addr', !pf || !pf.ok ? null : pf.address);
    set('rre-contact', !pf || !pf.ok ? null : pf.contact);
    var missing = rreMissing();
    var failed = !!pf && !pf.ok;
    var ng = failed || !!(missing && missing.length);
    show('rre-reg-ng', ng); show('rre-reg-ok', !ng);
    $('rre-reg-ng').className = ng ? 'rc-ng' : 'rc-ng tg-off';
    $('rre-reg-ng-title').textContent = failed ? '⚠️ 登録している情報を確認できませんでした' : '⚠️ 登録が必要です';
    $('rre-reg-ng-text').textContent = failed ? '画面を開き直してから、もう一度お試しください。' : '求人の投稿には、店名・社名、所在地、連絡先を載せる必要があります。設定画面で登録してください。';
  }
  function rreOnInput(e) {
    var t = e && e.target;
    if (t && !(e && e.isComposing) && /[#＃]/.test(t.value)) t.value = t.value.replace(/[#＃]/g, '');
    rreUpdate(e && e.isComposing ? null : t);
  }
  function rreUpdate(trimEl) {
    var limit = maxChars();
    var text = rreBuildText();
    if (trimEl && trimEl.value) {
      var chars = Array.from(trimEl.value);
      while (chars.length && rreCount(text) > limit) { chars.pop(); trimEl.value = chars.join(''); text = rreBuildText(); }
    }
    $('rre-preview').textContent = text;
    var used = rreCount(text);
    var rest = limit - used;
    $('rre-meter').classList.toggle('over', rest < 0);
    $('rre-used').textContent = used;
    $('rre-rest-label').textContent = rest < 0 ? 'オーバー' : '残り';
    $('rre-rest').textContent = Math.abs(rest);
    $('rre-bar').style.width = Math.min(100, used / limit * 100) + '%';
    Array.prototype.forEach.call(document.querySelectorAll('.rre-rest2'), function (b) { b.textContent = Math.max(0, rest); });
    $('rre-error').textContent = '';
  }
  function rreSave() {
    var r = ST.detail;
    if (!r || ST.saving) return;
    if (!RRE.profile) { MP.notice('登録している情報を確認しています。\n少し待ってから、もう一度押してください。'); return; }
    if (!RRE.profile.ok) { MP.notice('登録している情報を確認できませんでした。\n画面を開き直してから、もう一度お試しください。'); return; }
    var missing = rreMissing();
    if (missing.length) { MP.notice(missing.join('・') + 'が未登録です。\n設定画面の「登録」タブで登録してください。'); return; }
    var need = [];
    if (!rv('rre-job')) need.push('仕事の内容');
    if (!rreEmploy().length) need.push('雇用形態');
    if (!rv('rre-wage-min')) need.push('賃金');
    if (!isOn('rre-place-same') && !rv('rre-place')) need.push('働く場所');
    if (need.length) { MP.notice('「' + need.join('」「') + '」を入力してください。'); return; }
    var wmin = Number(rv('rre-wage-min')), wmax = rv('rre-wage-max') ? Number(rv('rre-wage-max')) : null;
    if (!(wmin > 0) || (wmax !== null && !(wmax > wmin))) { MP.notice('賃金の金額を確認してください。\n「〜」の右に入れる時は、左より大きい金額にしてください。'); return; }
    if (!!rv('rre-time-from') !== !!rv('rre-time-to')) { MP.notice('勤務時間は、始まりと終わりの両方を選んでください。'); return; }
    var text = rreBuildText();
    var used = rreCount(text);
    if (used > maxChars()) { MP.notice('投稿文が' + maxChars() + '字を超えています（' + used + '字）。\n「仕事の内容」「勤務時間」「ひとこと」などを短くしてください。'); return; }
    if (text === r.text) { MP.notice('求人の内容が変わっていません。'); return; }
    saveEdit(text);
  }

  // ── キャンセル（デモの executeCancel・executeBulkCancel と同じ文） ──
  function askCancel(o) {
    if (ST.busy || ST.asking) return Promise.resolve(false);
    ST.asking = true;
    return MP.ask(o).then(function (yes) { ST.asking = false; return yes && !ST.busy; });
  }
  function cancelOne() {
    var r = ST.detail;
    if (!r || ST.busy || ST.asking) return;
    if (!isEditable(r)) { MP.notice('投稿予定時刻の' + EDIT_CUTOFF_MINUTES + '分前を過ぎたため変更できません。'); return; }
    askCancel({ title: 'この予約を取り消しますか？', note: whenLabel(r) + 'の予約を取り消します。\n取り消した予約は元に戻せません（予約枠は1件戻ります）。', ok: '予約を取り消す', cancel: 'やめる（予約は残す）', danger: true }).then(function (yes) {
      if (!yes) return;
      send([r.id]).then(function (res) {
        if (res.cancelled.length === 1) {
          $('rs-detail').classList.remove('open'); ST.detail = null;
          done('予約を取り消しました。', '予約枠が1件戻りました。');
        } else if (res.stopped) {
          MP.notice('通信エラーが発生しました。もう一度お試しください。');
        } else {
          MP.notice(res.messages[0] || '予約を取り消せませんでした。もう一度お試しください。');
        }
      });
    });
  }
  // まとめて取り消す時の確かめ：取り消す予約の日時を並べる。予約中の全部を選んでいる時は、そのことをはっきり書く
  function bulkAsk(ids) {
    var list = ST.items.filter(function (r) { return ids.indexOf(r.id) !== -1; });
    var all = ids.length === ST.items.filter(isEditable).length && ids.length > 1;
    var lines = list.slice(0, 5).map(function (r) { return '・' + whenLabel(r); });
    if (list.length > 5) lines.push('ほか' + (list.length - 5) + '件');
    return {
      title: all ? '予約中のすべての予約（' + ids.length + '件）を取り消しますか？' : '選んだ' + ids.length + '件の予約を取り消しますか？',
      note: lines.join('\n') + '\n\n取り消した予約は元に戻せません（予約枠は' + ids.length + '件戻ります）。',
      ok: ids.length + '件の予約を取り消す', cancel: 'やめる（予約は残す）', danger: true,
    };
  }
  function bulkCancel() {
    var ids = selectedIds();
    if (!ids.length || ST.busy || ST.asking) return;
    askCancel(bulkAsk(ids)).then(function (yes) {
      if (!yes) return;
      send(ids).then(function (res) {
        var n = res.cancelled.length;
        if (n === ids.length) { done('予約を取り消しました。', n + '件の予約を取り消しました。\n予約枠が' + n + '件戻りました。'); return; }
        var lines = [];
        if (res.stopped) lines.push('通信エラーが発生しました。');
        if (n) lines.push(n + '件の予約を取り消しました。');
        if (res.stopped) lines.push('残りの予約は、取り消せていない可能性があります。一覧を確認してから、もう一度お試しください。');
        if (res.failedCount) {
          lines.push(res.failedCount + '件は取り消せませんでした。');
          res.messages.forEach(function (m) { lines.push(m); });
        }
        MP.notice(lines.join('\n'));
      });
    });
  }
  // 50件ずつ順に送る（自動の再試行はしない。送れなかった時はそこで止める）。
  // 答え：{ cancelled:[id], failedCount, messages:[重ならない理由], stopped }
  function send(ids) {
    ST.busy = true;
    updateBar();
    var cover = el('div', 'tg-reserving');
    var cb = el('div', 'tg-reserving-box');
    cb.appendChild(el('div', 'tg-spin'));
    cb.appendChild(el('div', 'rs-pre', '予約を取り消しています…\n画面を閉じずにお待ちください。'));
    cover.appendChild(cb);
    document.body.appendChild(cover);
    var out = { cancelled: [], failedCount: 0, messages: [], stopped: false };
    var chunks = [];
    for (var i = 0; i < ids.length; i += BULK_CHUNK) chunks.push(ids.slice(i, i + BULK_CHUNK));
    var chain = Promise.resolve();
    chunks.forEach(function (part) {
      chain = chain.then(function () {
        if (out.stopped) return;
        return MPAPI.post('/reservations/cancel', { ids: part }).then(function (r) {
          if (!r || r.status !== 200 || !r.json || !Array.isArray(r.json.cancelled)) { out.stopped = true; return; }
          out.cancelled = out.cancelled.concat(r.json.cancelled);
          (Array.isArray(r.json.failed) ? r.json.failed : []).forEach(function (f) {
            out.failedCount++;
            if (f && f.message && out.messages.indexOf(f.message) === -1) out.messages.push(f.message);
          });
        });
      });
    });
    return chain.then(function () {
      ST.busy = false;
      cover.remove();
      ST.sel = {};
      // キャンセルできた時・断られた時・途中で止まった時は、一覧と残り予約枠を取り直す（投稿済みなどの予約を外すため）
      reload();
      return out;
    });
  }
  function done(title, text) {
    ensureModals();
    $('rs-done-title').textContent = title;
    $('rs-done-text').textContent = text;
    $('rs-done').classList.add('open');
  }
  // 一覧と上の帯（残り予約枠）を取り直す
  function reload() {
    var here = MP.current();
    if (here.screen === 'reservation' && here.tab === 'res') MP.go('reservation', 'res'); // 画面を作り直す時に上の帯も読み直す
    else MPAPI.me();
  }

  // ほかの画面・タブに移ったら（中身が入れ替わったら）帯を隠す
  var contentBox = document.getElementById('content');
  if (contentBox && window.MutationObserver) new MutationObserver(function () { updateBar(); }).observe(contentBox, { childList: true });

  MP.register('reservation/res', render);
})();
