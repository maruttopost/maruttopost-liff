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
      var go = el('button', 'rs-bar-btn rs-bar-danger', 'キャンセル'); go.type = 'button'; go.id = 'rs-bar-go';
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
    $('rs-bar-go').textContent = n ? 'キャンセル（' + n + '件）' : 'キャンセル';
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
      '<div class="tg-modal-title">予約の詳細</div><div class="tg-confirm-tbl">' +
      '<div class="tg-confirm-row"><span>投稿予定</span><b id="rs-d-when"></b></div>' +
      '<div class="tg-confirm-row"><span>投稿先SNS</span><b id="rs-d-sns"></b></div></div>' +
      '<div class="rs-d-label">本文とハッシュタグ</div><div id="rs-d-posts"></div>' +
      '<div class="rs-d-lock" id="rs-d-lock"></div>' +
      '<button type="button" class="tg-modal-btn rs-danger-btn" id="rs-d-cancel">予約を<wbr>キャンセルする</button>' +
      '<button type="button" class="tg-modal-btn tg-modal-cancel" id="rs-d-close">閉じる</button></div></div>' +
      '<div class="tg-modal" id="rs-done"><div class="tg-modal-box tg-modal-done"><div class="tg-modal-handle"></div><div class="tg-done-icon">✅</div>' +
      '<div class="tg-modal-title" id="rs-done-title"></div><div class="rs-done-text" id="rs-done-text"></div>' +
      '<button type="button" class="tg-modal-btn tg-modal-cancel" id="rs-done-close">閉じる</button></div></div>';
    var w = document.createElement('div');
    w.innerHTML = html; // 固定の文だけ（中身は textContent で入れる）
    while (w.firstChild) document.body.appendChild(w.firstChild);
    $('rs-d-close').addEventListener('click', closeDetail);
    $('rs-d-cancel').addEventListener('click', cancelOne);
    $('rs-done-close').addEventListener('click', function () { $('rs-done').classList.remove('open'); });
    $('rs-detail').addEventListener('click', function (ev) { if (ev.target === $('rs-detail') && !ST.busy) closeDetail(); });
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
    show('rs-d-cancel', ok);
    $('rs-d-lock').textContent = ok ? '' : '投稿予定時刻の' + EDIT_CUTOFF_MINUTES + '分前を過ぎたため、キャンセルはできません。';
    show('rs-d-lock', !ok);
    $('rs-detail').classList.add('open');
  }
  function closeDetail() { if (ST.busy) return; $('rs-detail').classList.remove('open'); ST.detail = null; }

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
    askCancel({ title: '予約をキャンセルしますか？', note: whenLabel(r) + 'の予約をキャンセルします。\n予約枠が1件戻ります。', ok: '予約をキャンセルする', danger: true }).then(function (yes) {
      if (!yes) return;
      send([r.id]).then(function (res) {
        if (res.cancelled.length === 1) {
          $('rs-detail').classList.remove('open'); ST.detail = null;
          done('予約をキャンセルしました。', '予約枠が1件戻りました。');
        } else if (res.stopped) {
          MP.notice('通信エラーが発生しました。もう一度お試しください。');
        } else {
          MP.notice(res.messages[0] || 'キャンセルに失敗しました。もう一度お試しください。');
        }
      });
    });
  }
  function bulkCancel() {
    var ids = selectedIds();
    if (!ids.length || ST.busy || ST.asking) return;
    askCancel({ title: '予約をキャンセルしますか？', note: '選んだ' + ids.length + '件の予約をキャンセルします。\n予約枠が' + ids.length + '件戻ります。', ok: '予約をキャンセルする', danger: true }).then(function (yes) {
      if (!yes) return;
      send(ids).then(function (res) {
        var n = res.cancelled.length;
        if (n === ids.length) { done('予約をキャンセルしました。', n + '件の予約をキャンセルしました。\n予約枠が' + n + '件戻りました。'); return; }
        var lines = [];
        if (res.stopped) lines.push('通信エラーが発生しました。');
        if (n) lines.push(n + '件の予約をキャンセルしました。');
        if (res.stopped) lines.push('残りの予約は、キャンセルできていない可能性があります。一覧を確認してから、もう一度お試しください。');
        if (res.failedCount) {
          lines.push(res.failedCount + '件はキャンセルできませんでした。');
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
    cb.appendChild(el('div', 'rs-pre', 'キャンセルしています…\n画面を閉じずにお待ちください。'));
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
