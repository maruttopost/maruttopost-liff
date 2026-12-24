// 予約確認の画面・投稿削除タブ（作る順番の5-4。デモの liff_reservation.html の投稿削除の最後の形と同じ並び）
// ・まるっとポストから投稿した X の投稿を X から消す（今月と過去12か月・「投稿しました。」の物だけ）。Threads は Meta をつないでから足す。
// ・Instagram は今のつなぎ方では消せないので出さない。SNS の切り替えは、つながっている SNS だけ出す。
// ・LITE プラン以上（FREE・お試しではタブを出さない）。
// ・言葉は 5-1 の取り消し・5-3 の結果と同じ決まり（何を消すかをはっきり・全部の時ははっきり書く・やめる方は「戻る」・
//   「〜できませんでした」のていねいな言い方）。2026-12-24 Kenさん承認。
// ・文字はすべて textContent で入れる（HTML として扱わない）。
(function () {
  'use strict';

  var DAY_NAMES = ['日', '月', '火', '水', '木', '金', '土'];
  var DELETE_MAX = 50; // X の「15分に50件まで」に合わせる
  var SNS_NAME = { X: 'X', Threads: 'Threads' };

  var ST = { view: 'list', sns: '', snsList: [], items: null, now: 0, sel: {}, cal: { y: 0, m: 0, sel: null }, busy: false, gen: 0, fail: {} };
  var root = null;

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
  function whenLabel(ms) {
    var p = japanParts(ms);
    return (p.y !== japanParts(ST.now).y ? p.y + '年' : '') + p.m + '月' + p.d + '日 ' + timeLabel(ms);
  }
  function head(text, n) { var t = String(text || '').replace(/\s+/g, ' '); return t.length > n ? t.slice(0, n) + '…' : t; }

  function shown() { return ST.items ? ST.items.filter(function (it) { return it.sns === ST.sns; }) : []; }
  function selectedIds() { return shown().filter(function (it) { return it.deletable && ST.sel[key(it)]; }).map(function (it) { return it.id; }); }
  function key(it) { return it.sns + ':' + it.id; }

  function stale(gen) { var c = MP.current(); return gen !== ST.gen || c.screen !== 'reservation' || c.tab !== 'delete'; }
  function render(box) {
    root = box;
    var gen = ++ST.gen;
    ST.items = null;
    ST.sel = {};
    ST.fail = {};
    box.appendChild(el('div', 'loading', '読み込んでいます。'));
    updateBar();
    MPAPI.get('/posts/deletable').then(function (r) {
      if (stale(gen)) return;
      box.textContent = '';
      if (r.status === 503 && r.json && r.json.maintenance) { MP.showCover('maintenance', r.json.message); return; }
      if (r.status === 403 && r.json && r.json.error === 'plan_required') { gate(box); return; }
      if (r.status !== 200 || !r.json || !Array.isArray(r.json.items) || !Array.isArray(r.json.sns)) { fail(box); return; }
      ST.items = r.json.items;
      ST.snsList = r.json.sns.filter(function (s) { return SNS_NAME[s]; });
      if (ST.snsList.indexOf(ST.sns) === -1) ST.sns = ST.snsList[0] || '';
      ST.now = typeof r.json.now === 'number' ? r.json.now : Date.now();
      build(box);
    }, function () {
      if (stale(gen)) return;
      box.textContent = '';
      fail(box);
    });
  }
  function fail(box) { box.appendChild(el('div', 'card error-card', '削除できる投稿を取得できませんでした。「🔄 更新」を押して、もう一度お試しください。')); }
  function gate(box) {
    var c = el('div', 'card rs-gate');
    c.appendChild(el('div', 'rs-gate-text', '投稿の削除は、LITEプラン以上でご利用いただけます。'));
    var b = el('button', 'btn btn-primary', 'プランを見る');
    b.type = 'button';
    b.addEventListener('click', function () { MP.go('plan'); });
    c.appendChild(b);
    box.appendChild(c);
  }

  function build(box) {
    box.textContent = '';
    var warn = el('div', 'card dl-warn');
    warn.appendChild(el('div', 'dl-warn-title', '⚠️ SNSから削除した投稿は、元に戻せません。'));
    warn.appendChild(el('div', 'dl-warn-text', '削除できるのは、まるっとポストから投稿した X の投稿です（今月と過去12か月）。Instagram・Threadsの投稿は、それぞれのアプリから削除してください。'));
    box.appendChild(warn);
    if (!ST.snsList.length) {
      box.appendChild(el('div', 'rs-empty', 'X が連携されていないため、削除できる投稿はありません。'));
      updateBar();
      return;
    }
    var list = shown();
    var cannot = list.filter(function (it) { return !it.deletable; }).length;
    var count = el('div', 'card rs-count');
    var num = el('div', 'rs-count-num');
    num.appendChild(el('span', 'rs-count-n', String(list.length - cannot)));
    num.appendChild(el('span', 'rs-count-u', '件'));
    count.appendChild(num);
    count.appendChild(el('div', 'rs-count-label', '削除できる ' + SNS_NAME[ST.sns] + ' の投稿'));
    if (cannot) count.appendChild(el('div', 'rs-count-sub', 'ほかに、削除できない投稿が' + cannot + '件あります。'));
    box.appendChild(count);

    if (ST.snsList.length > 1) {
      var ss = el('div', 'rs-switch');
      ST.snsList.forEach(function (s) {
        var b = el('button', 'rs-switch-btn' + (ST.sns === s ? ' active' : ''), SNS_NAME[s]);
        b.type = 'button';
        b.addEventListener('click', function () { if (ST.busy) return; ST.sns = s; ST.cal.sel = null; build(box); });
        ss.appendChild(b);
      });
      box.appendChild(ss);
    }
    var sw = el('div', 'rs-switch');
    [['list', '📋 一覧'], ['cal', '📆 カレンダー']].forEach(function (v) {
      var b = el('button', 'rs-switch-btn' + (ST.view === v[0] ? ' active' : ''), v[1]);
      b.type = 'button';
      b.addEventListener('click', function () { if (ST.busy) return; ST.view = v[0]; build(box); });
      sw.appendChild(b);
    });
    box.appendChild(sw);
    var main = el('div', '');
    main.id = 'dl-main';
    box.appendChild(main);
    if (ST.view === 'list') buildList(main); else buildCalendar(main);
    buildBar();
  }

  function row(it) {
    var r = el('div', 'rs-row');
    var lb = el('label', 'rs-chk');
    var cb = el('input');
    cb.type = 'checkbox';
    cb.disabled = !it.deletable;
    cb.checked = !!ST.sel[key(it)];
    var c = el('div', 'rs-card dl-card' + (cb.checked ? ' selected' : ''));
    var h = el('div', 'rs-card-head');
    h.appendChild(el('span', 'rs-date', timeLabel(it.postedAt)));
    h.appendChild(el('span', 'rs-time', 'に投稿'));
    c.appendChild(h);
    var body = el('div', 'rs-card-body');
    body.appendChild(el('div', 'rs-card-text', it.text));
    if (it.image) {
      var t = el('div', 'rs-thumb hs-thumb');
      var img = el('img');
      img.alt = '';
      img.loading = 'lazy';
      img.src = it.image;
      img.onerror = function () { t.remove(); };
      t.appendChild(img);
      body.appendChild(t);
    }
    c.appendChild(body);
    if (!it.deletable) c.appendChild(el('div', 'dl-note', 'この投稿は、まるっとポストから削除できません（SNSの投稿の記録がありません）。'));
    if (ST.fail[key(it)]) c.appendChild(el('div', 'dl-fail', ST.fail[key(it)]));
    cb.addEventListener('change', function () {
      if (ST.busy) { cb.checked = !cb.checked; return; }
      if (cb.checked) ST.sel[key(it)] = true; else delete ST.sel[key(it)];
      c.classList.toggle('selected', cb.checked);
      if (ST.view === 'cal' && $('dl-main')) redraw($('dl-main')); // 「この日をすべて選ぶ」の言葉を合わせる
      else updateBar();
    });
    lb.appendChild(cb);
    r.appendChild(lb);
    r.appendChild(c);
    return r;
  }

  function buildList(main) {
    var list = shown();
    if (!list.length) { main.appendChild(el('div', 'rs-empty', '削除できる ' + SNS_NAME[ST.sns] + ' の投稿はありません。')); return; }
    var year = japanParts(ST.now).y;
    var last = '';
    list.forEach(function (it) {
      var k = dayKey(it.postedAt);
      if (k !== last) { last = k; main.appendChild(el('div', 'rs-section-label', dateLabel(k, Number(k.slice(0, 4)) !== year))); }
      main.appendChild(row(it));
    });
  }

  function byDate() {
    var m = {};
    shown().forEach(function (it) { var k = dayKey(it.postedAt); (m[k] = m[k] || []).push(it); });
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
    var hd = el('div', 'tg-cal-head');
    var prev = el('button', 'tg-cal-nav', '‹');
    prev.type = 'button';
    prev.disabled = idx <= min;
    prev.addEventListener('click', function () { ST.cal.m -= 1; if (ST.cal.m < 1) { ST.cal.m = 12; ST.cal.y -= 1; } ST.cal.sel = null; redraw(main); });
    var next = el('button', 'tg-cal-nav', '›');
    next.type = 'button';
    next.disabled = idx >= max;
    next.addEventListener('click', function () { ST.cal.m += 1; if (ST.cal.m > 12) { ST.cal.m = 1; ST.cal.y += 1; } ST.cal.sel = null; redraw(main); });
    hd.appendChild(prev);
    hd.appendChild(el('div', 'tg-cal-title', ST.cal.y + '年' + ST.cal.m + '月'));
    hd.appendChild(next);
    c.appendChild(hd);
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
      var k = ymd(ST.cal.y, ST.cal.m, d);
      var dow = (first + d - 1) % 7;
      var cls = 'tg-cal-date';
      if (dow === 0) cls += ' sun';
      if (dow === 6) cls += ' sat';
      if (k === today) cls += ' today';
      if (k === ST.cal.sel) cls += ' sel';
      var cell = el('div', cls);
      cell.appendChild(el('span', '', String(d)));
      var cnt = (map[k] || []).filter(function (it) { return it.deletable; }).length;
      if (cnt) cell.appendChild(el('span', 'dl-cal-n', cnt + '件'));
      cell.addEventListener('click', (function (kk) { return function () { ST.cal.sel = kk; redraw(main); }; })(k));
      dates.appendChild(cell);
    }
    grid.appendChild(dates);
    c.appendChild(grid);
    main.appendChild(c);
    if (!ST.cal.sel) {
      var e = el('div', 'rs-cal-empty');
      e.appendChild(el('div', 'rs-cal-empty-title', '日付をタップしてください'));
      e.appendChild(el('div', 'rs-cal-empty-sub', '削除できる投稿がある日には、件数が出ます。'));
      main.appendChild(e);
      return;
    }
    var list = map[ST.cal.sel] || [];
    var p = ST.cal.sel.split('-').map(Number);
    main.appendChild(el('div', 'rs-section-label', (p[0] !== n.y ? p[0] + '年' : '') + p[1] + '月' + p[2] + '日の投稿（' + list.length + '件）'));
    if (!list.length) { main.appendChild(el('div', 'rs-empty', 'この日の投稿はありません。')); return; }
    var ok = list.filter(function (it) { return it.deletable; });
    if (ok.length) {
      var allOn = ok.every(function (it) { return ST.sel[key(it)]; });
      var b = el('button', 'btn dl-day-all', allOn ? 'この日の選択を外す' : 'この日をすべて選ぶ');
      b.type = 'button';
      b.addEventListener('click', function () {
        if (ST.busy) return;
        ok.forEach(function (it) { if (allOn) delete ST.sel[key(it)]; else ST.sel[key(it)] = true; });
        redraw(main);
      });
      main.appendChild(b);
    }
    list.forEach(function (it) { main.appendChild(row(it)); });
  }
  function redraw(main) { main.textContent = ''; buildCalendar(main); updateBar(); }

  // ── 下の帯（5-1 の取り消しと同じ形） ──
  function buildBar() {
    var bar = $('dl-bar');
    if (!bar) {
      bar = el('div', 'rs-bar');
      bar.id = 'dl-bar';
      var all = el('button', 'rs-bar-btn', '全選択'); all.type = 'button'; all.id = 'dl-bar-all';
      var clr = el('button', 'rs-bar-btn', '全解除'); clr.type = 'button'; clr.id = 'dl-bar-clear';
      var go = el('button', 'rs-bar-btn rs-bar-danger', '選んだ投稿を削除する'); go.type = 'button'; go.id = 'dl-bar-go';
      all.addEventListener('click', function () { if (ST.busy) return; pool().forEach(function (it) { ST.sel[key(it)] = true; }); rebuild(); });
      clr.addEventListener('click', function () { if (ST.busy) return; ST.sel = {}; rebuild(); });
      go.addEventListener('click', bulkDelete);
      bar.appendChild(all); bar.appendChild(clr); bar.appendChild(go);
      document.body.appendChild(bar);
    }
    updateBar();
  }
  // 「全選択」で選ぶ物：一覧では消せる投稿すべて、カレンダーでは選んだ日の消せる投稿だけ
  function pool() {
    return shown().filter(function (it) { return it.deletable && (ST.view === 'list' || (ST.cal.sel && dayKey(it.postedAt) === ST.cal.sel)); });
  }
  function rebuild() { if (root && ST.items) build(root); }
  function updateBar() {
    var bar = $('dl-bar');
    if (!bar) return;
    var here = MP.current();
    var on = !!$('dl-main') && here.screen === 'reservation' && here.tab === 'delete' && !!ST.items && shown().length > 0;
    bar.classList.toggle('show', on);
    if (on) document.body.classList.add('rs-bar-open');
    else if (!($('rs-bar') && $('rs-bar').classList.contains('show'))) document.body.classList.remove('rs-bar-open');
    var n = selectedIds().length;
    var p = pool();
    $('dl-bar-all').disabled = !ST.items || !p.length || p.every(function (it) { return ST.sel[key(it)]; }) || ST.busy;
    $('dl-bar-clear').disabled = n === 0 || ST.busy;
    $('dl-bar-go').textContent = n ? '選んだ投稿を削除する\n（' + n + '件）' : '選んだ投稿を削除する';
    $('dl-bar-go').disabled = n === 0 || ST.busy;
  }

  function askDelete(ids) {
    var name = SNS_NAME[ST.sns];
    var list = shown().filter(function (it) { return ids.indexOf(it.id) !== -1; });
    var all = ids.length > 1 && ids.length === shown().filter(function (it) { return it.deletable; }).length;
    var lines = list.slice(0, 5).map(function (it) { return '・' + whenLabel(it.postedAt) + '「' + head(it.text, 14) + '」'; });
    if (list.length > 5) lines.push('ほか' + (list.length - 5) + '件');
    return {
      title: all ? '削除できるすべての投稿（' + ids.length + '件）を' + name + 'から削除しますか？' : '選んだ' + ids.length + '件の投稿を' + name + 'から削除しますか？',
      note: lines.join('\n') + '\n\n削除した投稿は元に戻せません。',
      ok: ids.length + '件の投稿を削除する', cancel: '戻る', danger: true,
    };
  }
  function bulkDelete() {
    var ids = selectedIds();
    if (!ids.length || ST.busy) return;
    if (ids.length > DELETE_MAX) {
      MP.notice('一度に削除できるのは' + DELETE_MAX + '件までです。\n選ぶ投稿を' + DELETE_MAX + '件までにして、もう一度お試しください。');
      return;
    }
    var sns = ST.sns;
    MP.ask(askDelete(ids)).then(function (yes) {
      if (!yes || ST.busy) return;
      ST.busy = true;
      updateBar();
      var cover = el('div', 'tg-reserving');
      var cb = el('div', 'tg-reserving-box');
      cb.appendChild(el('div', 'tg-spin'));
      cb.appendChild(el('div', 'rs-pre', SNS_NAME[sns] + 'から投稿を削除しています…\n画面を閉じずにお待ちください。'));
      cover.appendChild(cb);
      document.body.appendChild(cover);
      MPAPI.post('/posts/delete', { sns: sns, ids: ids }).then(function (r) {
        cover.remove();
        ST.busy = false;
        var j = r.json || {};
        if (r.status !== 200 || !Array.isArray(j.deleted) || !Array.isArray(j.failed)) {
          MP.notice((j && j.message) || '投稿を削除できませんでした。お手数ですが、少し時間をおいてもう一度お試しください。');
          updateBar();
          return;
        }
        if (!ST.items) { MP.notice('一覧を読み直しました。削除できたかは、一覧でご確認ください。'); return; }
        var gone = {};
        j.deleted.forEach(function (id) { gone[id] = true; delete ST.sel[sns + ':' + id]; });
        ST.items = ST.items.filter(function (it) { return !(it.sns === sns && gone[it.id]); });
        j.failed.forEach(function (f) { if (f && f.id) ST.fail[sns + ':' + f.id] = f.message || '削除できませんでした。お手数ですが、少し時間をおいてもう一度お試しください。'; });
        rebuild();
        var msg = j.deleted.length ? j.deleted.length + '件の投稿を' + SNS_NAME[sns] + 'から削除しました。' : '';
        if (j.failed.length) msg += (msg ? '\n' : '') + j.failed.length + '件は削除できませんでした。理由は一覧に出ています。';
        MP.notice(msg);
      }, function () {
        cover.remove();
        ST.busy = false;
        updateBar();
        MP.notice('通信が途切れたため、削除できたか確かめられませんでした。\nお手数ですが、「🔄 更新」を押して一覧を確かめてください。');
      });
    });
  }

  var contentBox = document.getElementById('content');
  if (contentBox && window.MutationObserver) new MutationObserver(function () { updateBar(); }).observe(contentBox, { childList: true });
  MP.register('reservation/delete', render);
})();
