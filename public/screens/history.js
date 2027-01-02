// 予約確認の画面・投稿履歴タブ（作る順番の5-3。デモの liff_reservation.html の投稿履歴と同じ決まり・同じ文）
// ・何を投稿し、SNSごとにうまく出たかを確かめる所（反応の数は出さない。分析の画面で見る）。
// ・今月と過去12か月。LITE プラン以上（FREE とお試しは出さない）。
// ・スマホには覚えさせず、タブを開くたびに取る（デモは端末に覚えていた。2026-12-24 Kenさん承認）。
// ・投稿削除で消した投稿も「投稿しました」と出す（デモで「成功」と出していたのと同じ。Kenさん決定 2026-10-12）。
// ・文字はすべて textContent で入れる（HTML として扱わない）。
(function () {
  'use strict';

  var SNS_ORDER = ['X', 'Instagram', 'Threads'];
  var SNS_TAG = { X: { cls: 'rs-tag-x', label: 'X' }, Instagram: { cls: 'rs-tag-ig', label: 'IG' }, Threads: { cls: 'rs-tag-th', label: 'TH' } };
  var DAY_NAMES = ['日', '月', '火', '水', '木', '金', '土'];

  var ST = { view: 'list', items: null, now: 0, cal: { y: 0, m: 0, sel: null }, gen: 0 };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function japanParts(ms) {
    var d = new Date(ms + 9 * 3600000);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes() };
  }
  function ymd(y, m, d) { return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d; }
  function dayKey(ms) { var p = japanParts(ms); return ymd(p.y, p.m, p.d); }
  function dateLabel(key, withYear) {
    var p = key.split('-').map(Number);
    var dow = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
    return (withYear ? p[0] + '年' : '') + p[1] + '月' + p[2] + '日（' + DAY_NAMES[dow] + '）';
  }
  function timeLabel(ms) { var p = japanParts(ms); return p.h + ':' + (p.mi < 10 ? '0' : '') + p.mi; }

  // 結果の言葉（2026-12-24 Kenさん指摘：ていねいな言い方にそろえる。「〜せず」「〜できず」は使わず「〜できませんでした」）
  function resultLabel(r) {
    if (!r) return { ok: false, text: '' };
    if (r.result === '成功' || r.result === '削除済み') return { ok: true, text: '投稿しました。' };
    var c = r.code || '';
    if (r.result === '中止') return { ok: false, text: '投稿できませんでした。' }; // 理由は、行の下にまとめて書く（8-9-1。画面見本_投稿の確認_04）
    if (r.result === '除外') {
      if (c === 'url') return { ok: false, text: '本文にURLが含まれていたため、投稿できませんでした。' };
      if (c === 'too_long') return { ok: false, text: '文字数が上限を超えていたため、投稿できませんでした。' };
      if (c === 'no_image') return { ok: false, text: '画像がなかったため、投稿できませんでした。' };
      if (c.indexOf('plan:') === 0) return { ok: false, text: c.slice(5) + 'プランの対象外のため、投稿できませんでした。' };
      return { ok: false, text: '投稿できませんでした。' };
    }
    if (r.result === '不明') return { ok: false, text: '送信中に通信が途切れました。お手数ですが、SNSで投稿されたかご確認ください。' };
    if (c === 'policy') return { ok: false, text: 'SNSのルールに合わない内容と判断され、投稿できませんでした。' };
    if (c === 'no_credit') return { ok: false, text: 'システム障害により、投稿できませんでした。' };
    return { ok: false, text: '投稿できませんでした。お手数ですが、設定画面の「SNS連携」で連携の状態をご確認ください。' };
  }

  function card(item) {
    var c = el('div', 'rs-card hs-card');
    var targets = SNS_ORDER.filter(function (n) { return item.results && item.results[n]; });
    var labels = targets.map(function (n) { return resultLabel(item.results[n]); });
    var allOk = labels.length > 0 && labels.every(function (l) { return l.ok; });
    var head = el('div', 'rs-card-head');
    head.appendChild(el('span', 'rs-dot ' + (allOk ? 'hs-dot-ok' : 'hs-dot-ng')));
    head.appendChild(el('span', 'rs-date', timeLabel(item.postedAt)));
    head.appendChild(el('span', 'rs-time', item.stopped ? 'の予約' : 'に投稿'));
    c.appendChild(head);
    var rows = el('div', 'hs-results');
    if (!targets.length) rows.appendChild(el('div', 'hs-row hs-none', '投稿先の記録がありません。'));
    targets.forEach(function (n, i) {
      var row = el('div', 'hs-row');
      row.appendChild(el('span', 'rs-tag ' + SNS_TAG[n].cls, SNS_TAG[n].label));
      row.appendChild(el('span', labels[i].ok ? 'hs-ok' : 'hs-ng', labels[i].text));
      rows.appendChild(row);
    });
    if (item.why) MPText.flow(rows.appendChild(el('div', 'hs-why')), item.why);
    c.appendChild(rows);
    var body = el('div', 'rs-card-body');
    var col = el('div', 'hs-col');
    var text = el('div', 'rs-card-text', item.text);
    col.appendChild(text);
    var more = el('div', 'hs-more', 'タップで全文を表示');
    col.appendChild(more);
    body.appendChild(col);
    if (item.image) {
      var t = el('div', 'rs-thumb hs-thumb');
      var img = el('img');
      img.alt = '';
      img.loading = 'lazy';
      img.src = item.image;
      img.onerror = function () { t.remove(); };
      t.appendChild(img);
      body.appendChild(t);
    }
    c.appendChild(body);
    // 本文が見た目で3行より長い時だけ、押して全文を出せる（デモの liff_reservation.html70 と同じ）
    c.addEventListener('click', function () { if (c.classList.contains('hs-can')) c.classList.toggle('hs-open'); });
    requestAnimationFrame(function () { if (text.scrollHeight > text.clientHeight + 1) c.classList.add('hs-can'); });
    return c;
  }

  function stale(gen) { var c = MP.current(); return gen !== ST.gen || c.screen !== 'reservation' || c.tab !== 'history'; }
  function render(box) {
    var gen = ++ST.gen;
    ST.items = null;
    box.appendChild(el('div', 'loading', '読み込んでいます。'));
    MPAPI.get('/posts/history').then(function (r) {
      if (stale(gen)) return;
      box.textContent = '';
      if (r.status === 503 && r.json && r.json.maintenance) { MP.showCover('maintenance', r.json.message); return; }
      if (r.status === 403 && r.json && r.json.error === 'plan_required') { gate(box); return; }
      if (r.status !== 200 || !r.json || !Array.isArray(r.json.items)) { fail(box); return; }
      ST.items = r.json.items;
      ST.now = typeof r.json.now === 'number' ? r.json.now : Date.now();
      build(box);
    }, function () {
      if (stale(gen)) return;
      box.textContent = '';
      fail(box);
    });
  }
  function fail(box) { box.appendChild(el('div', 'card error-card', '投稿履歴を取得できませんでした。お手数ですが、「🔄 更新」を押して、もう一度お試しください。')); }
  function gate(box) {
    var c = el('div', 'card rs-gate');
    c.appendChild(el('div', 'rs-gate-text', '投稿履歴は、LITEプラン以上でご利用いただけます。'));
    var b = el('button', 'btn btn-primary', 'プランを見る');
    b.type = 'button';
    b.addEventListener('click', function () { MP.go('plan'); });
    c.appendChild(b);
    box.appendChild(c);
  }

  function build(box) {
    box.textContent = '';
    var n = japanParts(ST.now);
    var monthCount = ST.items.filter(function (it) { var p = japanParts(it.postedAt); return !it.stopped && p.y === n.y && p.m === n.m; }).length;
    var from = new Date(Date.UTC(n.y, n.m - 1 - 12, 1));
    var count = el('div', 'card rs-count');
    var num = el('div', 'rs-count-num');
    num.appendChild(el('span', 'rs-count-n', String(monthCount)));
    num.appendChild(el('span', 'rs-count-u', '件'));
    count.appendChild(num);
    count.appendChild(el('div', 'rs-count-label', '今月の投稿件数'));
    count.appendChild(el('div', 'rs-count-sub', 'SNSへの投稿が行われた予約の件数です。'));
    count.appendChild(el('div', 'rs-count-sub', '表示期間：' + from.getUTCFullYear() + '年' + (from.getUTCMonth() + 1) + '月〜' + n.y + '年' + n.m + '月（今月と過去12か月）'));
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
    box.appendChild(main);
    if (ST.view === 'list') buildList(main); else buildCalendar(main);
  }

  // 一覧：新しい順・日付ごと（今年でない日は年を付ける）
  function buildList(main) {
    if (!ST.items.length) { main.appendChild(el('div', 'rs-empty', 'まだ投稿はありません。予約した投稿が行われると、ここに表示されます。')); return; }
    var year = japanParts(ST.now).y;
    var last = '';
    ST.items.forEach(function (it) {
      var key = dayKey(it.postedAt);
      if (key !== last) {
        last = key;
        main.appendChild(el('div', 'rs-section-label', dateLabel(key, Number(key.slice(0, 4)) !== year)));
      }
      main.appendChild(card(it));
    });
  }

  function byDate() {
    var m = {};
    ST.items.forEach(function (it) { var k = dayKey(it.postedAt); (m[k] = m[k] || []).push(it); });
    return m;
  }
  function buildCalendar(main) {
    var n = japanParts(ST.now);
    var max = n.y * 12 + n.m - 1;
    var min = max - 12;
    if (!ST.cal.y) { ST.cal.y = n.y; ST.cal.m = n.m; }
    var idx = Math.min(Math.max(ST.cal.y * 12 + ST.cal.m - 1, min), max);
    ST.cal.y = Math.floor(idx / 12); ST.cal.m = idx % 12 + 1;
    var c = el('div', 'card rs-cal');
    var head = el('div', 'tg-cal-head');
    var prev = el('button', 'tg-cal-nav', '‹');
    prev.type = 'button';
    prev.disabled = idx <= min;
    prev.addEventListener('click', function () { ST.cal.m -= 1; if (ST.cal.m < 1) { ST.cal.m = 12; ST.cal.y -= 1; } ST.cal.sel = null; redraw(main); });
    var next = el('button', 'tg-cal-nav', '›');
    next.type = 'button';
    next.disabled = idx >= max;
    next.addEventListener('click', function () { ST.cal.m += 1; if (ST.cal.m > 12) { ST.cal.m = 1; ST.cal.y += 1; } ST.cal.sel = null; redraw(main); });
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
    var lastDay = new Date(Date.UTC(ST.cal.y, ST.cal.m, 0)).getUTCDate();
    var map = byDate();
    var today = ymd(n.y, n.m, n.d);
    for (var i = 0; i < first; i++) dates.appendChild(el('div', 'tg-cal-date blank'));
    for (var d = 1; d <= lastDay; d++) {
      var key = ymd(ST.cal.y, ST.cal.m, d);
      var dow = (first + d - 1) % 7;
      var cls = 'tg-cal-date';
      if (dow === 0) cls += ' sun';
      if (dow === 6) cls += ' sat';
      if (key === today) cls += ' today';
      if (key === ST.cal.sel) cls += ' sel';
      var cell = el('div', cls);
      cell.appendChild(el('span', '', String(d)));
      if (map[key]) {
        var ok = map[key].every(function (it) {
          var t = SNS_ORDER.filter(function (s) { return it.results && it.results[s]; });
          return t.length > 0 && t.every(function (s) { return resultLabel(it.results[s]).ok; }); // カードの点と同じ決め方
        });
        cell.appendChild(el('span', 'hs-cal-dot ' + (ok ? 'hs-dot-ok' : 'hs-dot-ng')));
      }
      cell.addEventListener('click', (function (k) { return function () { ST.cal.sel = k; redraw(main); }; })(key));
      dates.appendChild(cell);
    }
    grid.appendChild(dates);
    c.appendChild(grid);
    main.appendChild(c);

    if (!ST.cal.sel) {
      var e = el('div', 'rs-cal-empty');
      e.appendChild(el('div', 'rs-cal-empty-icon', '📌'));
      e.appendChild(el('div', 'rs-cal-empty-title', '日付をタップしてください'));
      e.appendChild(el('div', 'rs-cal-empty-sub', '投稿した日には点が付きます（緑：すべてのSNSに投稿できた日・赤：投稿できなかったSNSがある日）。'));
      main.appendChild(e);
      return;
    }
    var list = map[ST.cal.sel] || [];
    var p = ST.cal.sel.split('-').map(Number);
    main.appendChild(el('div', 'rs-section-label', (p[0] !== n.y ? p[0] + '年' : '') + p[1] + '月' + p[2] + '日の投稿（' + list.length + '件）'));
    if (!list.length) { main.appendChild(el('div', 'rs-empty', 'この日の投稿はありません。')); return; }
    list.forEach(function (it) { main.appendChild(card(it)); });
  }
  function redraw(main) { main.textContent = ''; buildCalendar(main); }

  MP.register('reservation/history', render);
})();
