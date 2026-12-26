// お知らせのベル（作る順番の8-1。画面見本_お知らせ_01 を2026年12月27日 1時17分 Kenさん承認）。
// ・未読があれば、ベルに件数（10件以上は 9+）と、上の帯の下に帯を出す。どの画面でも同じ。
// ・一覧を開いた時に既読にする。開いている間は、どれが新しいかが分かるよう「未読」の印を残す。
// ・消すのは自分の一覧からだけ（お知らせ自体は残る）。
// ・言葉を変える時は api の docs/承認された言葉.md を見て、承認を受ける。
(function () {
  'use strict';
  var FAIL = 'お知らせを読み込めませんでした。\nお手数ですが、時間をおいて、もう一度お試しください。';
  var data = null;   // { asOf, unread, items }
  var failed = false;
  var box = null;    // 開いている一覧
  var marks = {};    // 開いた時に未読だった物
  var picked = {};   // 選んだ物
  var busy = false;
  var turn = 0;
  var ready = false; // ログインが済んだか（上の帯を描いた時に load が呼ばれる）
  var shown = {};    // この画面で一度見せた物（既読を書く前に読んだ答えで、件数を戻さない）
  var WAIT_MS = 30000;
  function limit(p) { return Promise.race([p, new Promise(function (ok) { setTimeout(function () { ok({ status: 0, json: {} }); }, WAIT_MS); })]); }

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  // 言葉の途中で折れないように、切れてよい所に印（wbr）を入れて書く。中身は文字として出す（HTML として扱わない）
  var KEEP = /(取り消|使い切|焼き上|これ以上|その分|引き続|恐れ入|問い合|受け付)/;
  function write(e, text) {
    var t = String(text);
    var from = 0;
    for (var i = 1; i < t.length; i++) {
      var a = t[i - 1];
      var ok = /[ぁ-んー、。）」：]/.test(a) && (/[一-龠ァ-ヶA-Za-z0-9「（]/.test(t[i]) && !(/[おご]/.test(a) && !/[ぁ-ん]/.test(t[i - 2] || '') ) || /^[おご][一-龠]/.test(t.slice(i, i + 2)));
      if (ok && /[おご]/.test(a) && /[一-龠]/.test(t[i])) ok = false; // 「お支払い」「ご利用」の途中
      if (ok && a === 'ー' && /[ァ-ヶ]/.test(t[i])) ok = false; // 「サービス」「カード」の途中
      if (ok && KEEP.test(t.slice(Math.max(0, i - 2), i + 2))) ok = false;
      if (!ok) continue;
      e.appendChild(document.createTextNode(t.slice(from, i)));
      e.appendChild(document.createElement('wbr'));
      from = i;
    }
    e.appendChild(document.createTextNode(t.slice(from)));
    return e;
  }
  function when(ms) {
    var d = new Date(ms + 9 * 3600000);
    return d.getUTCFullYear() + '年' + (d.getUTCMonth() + 1) + '月' + d.getUTCDate() + '日 ' + d.getUTCHours() + ':' + ('0' + d.getUTCMinutes()).slice(-2);
  }

  function drawBell() {
    var n = data ? data.unread : 0;
    MP.setBellCount(n);
    var band = $('notice-band');
    band.hidden = !n;
    $('notice-band-text').textContent = '';
    if (n) write($('notice-band-text'), '🔔 未読のお知らせが' + n + '件あります。');
  }

  // 読み直す。答えが前後した時は、後から聞いた方だけを使う
  function load() {
    ready = true;
    var my = ++turn;
    return limit(MPAPI.get('/notices')).then(function (r) {
      if (my !== turn || busy) return;
      if (r.status !== 200 || !r.json.ok || !Array.isArray(r.json.items)) {
        failed = !data;
        if (box && !data) draw();
        return;
      }
      failed = false;
      data = r.json;
      data.items.forEach(function (n) { if (shown[n.id]) n.unread = false; });
      data.unread = data.items.filter(function (n) { return n.unread; }).length;
      if (box) seen(); else drawBell();
      if (box) draw();
    });
  }
  // 開いている一覧を既読にする（書けなくても、次に読んだ時にまた未読で出るだけ）
  function seen() {
    if (!data) return;
    data.items.forEach(function (n) { if (n.unread) marks[n.id] = true; n.unread = false; shown[n.id] = true; });
    if (data.unread) MPAPI.post('/notices/read', { asOf: data.asOf });
    data.unread = 0;
    drawBell();
  }

  function open() {
    if (box || !ready) return;
    marks = {};
    picked = {};
    box = el('div', 'nt');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'お知らせ');
    var p = el('div', 'nt-panel');
    var h = el('div', 'nt-head');
    var b = el('b');
    b.appendChild(document.querySelector('#header-bell svg').cloneNode(true));
    b.appendChild(document.createTextNode('お知らせ'));
    var x = el('button', '', '× 閉じる');
    x.type = 'button';
    x.addEventListener('click', close);
    h.appendChild(b);
    h.appendChild(x);
    p.appendChild(h);
    p.appendChild(el('div', 'nt-main'));
    box.appendChild(p);
    box.addEventListener('click', function (ev) { if (ev.target === box) close(); });
    document.body.appendChild(box);
    seen();
    draw();
    load();
  }
  function close() {
    if (!box || busy) return;
    box.remove();
    box = null;
  }

  function ids() { return data ? data.items.filter(function (n) { return picked[n.id]; }).map(function (n) { return n.id; }) : []; }
  function tool(text, cls, off, fn) {
    var b = el('button', cls, text);
    b.type = 'button';
    b.disabled = off || busy;
    b.addEventListener('click', fn);
    return b;
  }
  function tools() {
    var n = ids().length;
    var t = el('div', 'nt-tools');
    t.appendChild(tool('全選択', '', n === data.items.length, function () { data.items.forEach(function (i) { picked[i.id] = true; }); draw(); }));
    t.appendChild(tool('全解除', '', !n, function () { picked = {}; draw(); }));
    t.appendChild(tool(n ? '削除（' + n + '件）' : '削除', 'del', !n, remove));
    return t;
  }
  function draw(msg) {
    if (!box) return;
    var main = box.querySelector('.nt-main');
    var old = main.querySelector('.nt-list');
    var top = old ? old.scrollTop : 0;
    main.textContent = '';
    if (!data || !data.items.length) {
      write(main.appendChild(el('div', 'nt-empty')), !data ? (failed ? FAIL : '読み込んでいます…') : 'お知らせはありません。');
      return;
    }
    main.appendChild(tools());
    if (msg) write(main.appendChild(el('div', 'nt-msg')), msg);
    var list = main.appendChild(el('div', 'nt-list'));
    data.items.forEach(function (n) {
      var d = list.appendChild(el('div', 'nt-item' + (marks[n.id] ? ' new' : '') + (picked[n.id] ? ' picked' : '')));
      var c = d.appendChild(el('div', 'nt-chips'));
      if (marks[n.id]) c.appendChild(el('span', 'un', '未読'));
      c.appendChild(el('span', n.admin ? 'admin' : 'you', n.admin ? '運営' : 'あなたへ'));
      var l = c.appendChild(el('label', '', '選択'));
      var k = l.appendChild(el('input'));
      k.type = 'checkbox';
      k.checked = !!picked[n.id];
      k.disabled = busy;
      k.addEventListener('change', function () {
        picked[n.id] = k.checked;
        d.classList.toggle('picked', k.checked);
        main.replaceChild(tools(), main.querySelector('.nt-tools'));
      });
      write(d.appendChild(el('h3')), n.title);
      d.appendChild(el('time', '', when(n.at)));
      write(d.appendChild(el('p')), n.body);
    });
    list.scrollTop = top;
  }

  function remove() {
    var gone = ids();
    if (!gone.length || busy) return;
    MP.ask({ title: 'お知らせ' + gone.length + '件を\u200b削除しますか？', note: '削除した\u200bお知らせは、\u200b元に\u200b戻せません。', ok: '削除する', cancel: '戻る', danger: true }).then(function (ok) {
      if (!ok || !box) return;
      busy = true;
      draw();
      limit(MPAPI.post('/notices/hide', { ids: gone })).then(function (r) {
        busy = false;
        turn++;
        if (r.status === 503 && r.json.maintenance) { MP.showCover('maintenance', r.json.message); return; }
        if (r.status !== 200 || !r.json.ok) { draw('お知らせを削除できませんでした。お手数ですが、もう一度お試しください。'); return; }
        if (Array.isArray(r.json.items)) data = r.json;
        else data.items = data.items.filter(function (n) { return gone.indexOf(n.id) < 0; });
        picked = {};
        seen();
        draw();
      });
    });
  }

  $('header-bell').addEventListener('click', open);
  $('notice-band').addEventListener('click', open);
  window.MPNotice = Object.freeze({ load: load });
  window.MPText = Object.freeze({ write: write }); // ほかの画面（AIサポート）でも同じ折り返しで書く
})();
