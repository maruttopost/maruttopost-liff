// AIサポート（作る順番の8-2。画面見本_問い合わせ_02 と言葉を2026年12月27日 3時45分、_改行と言葉_04 を5時35分 Kenさん承認）。
// ・よくある質問：言葉で探す（全角・半角・大文字・小文字は同じとみなす。空白で区切ると全部を含む物）。「Q11」で番号。1つ開くと前のは閉じる。
// ・お問い合わせ：書きかけは、別のタブ・画面へ移っても残す（アプリを閉じるまで）。同じ内容の送り直しは、処理が1件だけにする。
// ・「入力内容を確認する」の後、内容の近い回答（よくある質問と、一覧に出さない回答集）があれば先に見せる（8-4。画面見本_お問い合わせとメンテナンス_03 の5枚目・_04 を2026年12月28日 1時11分・2時50分 承認）。無い時・選べない時・「ご意見・ご要望」は、書いた内容を確かめる窓を出す。
// ・文字はすべて文字として出す（HTML として扱わない）。言葉を変える時は api の docs/承認された言葉.md を見て、承認を受ける。
(function () {
  'use strict';
  var KINDS = [['🛠️', '不具合のご報告'], ['❓', '使い方のご質問'], ['💡', 'ご意見・ご要望'], ['💬', 'その他']];
  var NO_REPLY = 'ご意見・ご要望';
  var MAX = 1000;
  var WAIT_MS = 45000;
  var SUGGEST_MS = 9000;
  var FAIL = '送信できませんでした。お手数ですが、時間をおいて、もう一度お試しください。';
  var faqs = null;                      // 読めた質問（この画面を開いている間は使い回す）
  var word = '';                        // 探している言葉
  var draft = { kind: '', text: '' };   // 書きかけ。stop：一緒に送信する、予約できなかった投稿 { id, reason, text, sns }（8-9-1）
  var request = null;                   // { id, key }：同じ内容を送り直す時は同じ印を使う
  var sending = false;
  var checking = false;                 // 近い質問を探している間
  var found = null;                     // { key, hits }：その内容で見つけた近い回答
  var error = '';
  var view = 0;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) MPText.write(e, text); return e; }
  function button(cls, text) { var b = el('button', cls, text); b.type = 'button'; return b; }
  function limit(p, ms) { return Promise.race([p, new Promise(function (ok) { setTimeout(function () { ok({ status: 0, json: {} }); }, ms || WAIT_MS); })]); }
  function plain(s) { s = String(s); return (s.normalize ? s.normalize('NFKC') : s).toLowerCase(); }
  function count(s) { return Array.from(s.trim()).length; }
  function newId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.from(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }

  // ── よくある質問 ──
  function faq(box) {
    var my = ++view;
    if (faqs) { drawFaq(box); }
    else box.appendChild(el('div', 'loading', '読み込んでいます…'));
    limit(MPAPI.get('/support/faq')).then(function (r) {
      if (r.status === 503 && r.json.maintenance) { if (my === view) MP.showCover('maintenance', r.json.message); return; }
      var ok = r.status === 200 && r.json.ok && Array.isArray(r.json.items);
      var had = faqs;
      if (ok) faqs = r.json.items;
      if (my !== view || had) return; // 前に読めた物を出している時は、読んでいる途中で描き直さない（次に開いた時から新しい）
      box.textContent = '';
      if (ok) { drawFaq(box); return; }
      var c = el('div', 'card');
      c.appendChild(el('div', 'sp-none', 'よくある質問を読み込めませんでした。お手数ですが、もう一度お試しください。'));
      var again = button('sheet-btn sheet-btn-primary', 'もう一度読み込む');
      again.addEventListener('click', function () { box.textContent = ''; faq(box); });
      c.appendChild(again);
      box.appendChild(c);
    });
  }
  function find(w) {
    var t = plain(w).trim();
    if (!t) return faqs;
    var no = t.match(/^q\s*(\d+)$/);
    if (no) return faqs.filter(function (f) { return f.no === Number(no[1]); });
    var ws = t.split(/\s+/);
    return faqs.filter(function (f) { var a = plain(f.q + '\n' + f.a); return ws.every(function (x) { return a.indexOf(x) !== -1; }); });
  }
  function drawFaq(box) {
    var i = document.createElement('input');
    i.type = 'search'; i.className = 'sp-find'; i.placeholder = 'キーワードで検索（例：予約）'; i.value = word; i.maxLength = 50;
    i.setAttribute('aria-label', 'キーワードで検索'); i.setAttribute('enterkeyhint', 'search');
    var lead = el('div', 'sp-lead', '質問を押すと、回答が表示されます。解決しない場合は、「お問い合わせ」タブからご連絡ください。');
    var list = el('div');
    function draw() {
      var hits = find(word);
      list.textContent = '';
      lead.hidden = !hits.length;
      if (!hits.length) {
        list.appendChild(el('div', 'sp-none', faqs.length ? '「' + word.trim() + '」に一致する質問は見つかりませんでした。\n別のキーワードでお試しいただくか、「お問い合わせ」タブからご連絡ください。' : 'よくある質問は、ただいま準備中です。'));
        return;
      }
      hits.forEach(function (f) { list.appendChild(item(f, list)); });
    }
    i.addEventListener('input', function () { word = i.value; draw(); });
    i.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && !ev.isComposing) i.blur(); });
    box.appendChild(i); box.appendChild(lead); box.appendChild(list);
    draw();
  }
  // near：送る前の窓。番号は出さず（一覧に無い回答集も混ざるため）、回答は文を続けて出す
  function item(f, list, near) {
    var c = el('div', 'sp-item');
    var q = button('sp-q');
    q.setAttribute('aria-expanded', 'false');
    q.appendChild(el('i', '', near ? 'Q' : 'Q' + f.no)); MPText.flow(q.appendChild(el('span')), f.q); /* 折り方は text.js の flow（2026年12月29日 Kenさん）*/ q.appendChild(el('b', '', '▼'));
    c.appendChild(q);
    q.addEventListener('click', function () {
      var open = q.getAttribute('aria-expanded') === 'true';
      var top = q.getBoundingClientRect().top;
      Array.prototype.forEach.call(list.querySelectorAll('.sp-q[aria-expanded="true"]'), function (x) { x.setAttribute('aria-expanded', 'false'); x.nextSibling.remove(); });
      if (!open) { q.setAttribute('aria-expanded', 'true'); MPText.flow(c.appendChild(el('div', near ? 'sp-a near' : 'sp-a')), f.a, true); }
      window.scrollBy(0, q.getBoundingClientRect().top - top); // 上の質問が閉じても、押した質問の場所を動かさない
    });
    return c;
  }

  // ── お問い合わせ ──
  function inquiry(box) {
    view++;
    var c = el('div', 'card');
    c.appendChild(el('div', 'sp-title', 'お問い合わせ'));
    c.appendChild(el('div', 'sp-label', '① お問い合わせの種類'));
    var kinds = el('div', 'sp-kinds');
    var note = el('div', 'sp-note');
    var buttons = KINDS.map(function (k) {
      var b = button('');
      b.appendChild(document.createTextNode(k[0] + ' '));
      k[1].replace(/([の・])(ご)/, "$1\n$2").split("\n").forEach(function (t, n) { if (n) b.appendChild(document.createElement('wbr')); b.appendChild(document.createTextNode(t)); });
      b.addEventListener('click', function () { if (sending) return; draft.kind = k[1]; error = ''; paint(); });
      kinds.appendChild(b);
      return b;
    });
    c.appendChild(kinds); c.appendChild(note);
    if (draft.stop) {
      var w = withBox(draft.stop), del = button('sp-with-del', '削除');
      del.addEventListener('click', function () { if (sending) return; draft.stop = null; w.remove(); });
      w.firstChild.appendChild(del); c.appendChild(w);
    }
    c.appendChild(el('div', 'sp-label', '② お問い合わせの内容'));
    var t = document.createElement('textarea');
    t.className = 'sp-text'; t.placeholder = 'できるだけ詳しくご記入ください。'; t.value = draft.text;
    t.setAttribute('aria-label', 'お問い合わせの内容');
    t.addEventListener('input', function () { draft.text = t.value; error = ''; paint(); });
    var n = el('div', 'sp-count');
    c.appendChild(t); c.appendChild(n);
    c.appendChild(el('div', 'sp-note warn', '⚠️ カード番号やパスワードは、入力しないようお願いいたします。'));
    var e = el('div', 'sp-error');
    e.setAttribute('role', 'alert');
    var go = button('sheet-btn sheet-btn-primary sp-send');
    go.addEventListener('click', function () { t.blur(); before(); });
    c.appendChild(e); c.appendChild(go);
    c.appendChild(el('div', 'sp-foot', 'お問い合わせは、1日10件まで承ります。'));
    box.appendChild(c);
    function paint() {
      var len = count(draft.text);
      buttons.forEach(function (b, i) { b.setAttribute('aria-pressed', String(KINDS[i][1] === draft.kind)); b.disabled = sending; });
      note.hidden = !draft.kind;
      note.className = 'sp-note ' + (draft.kind === NO_REPLY ? 'none' : 'reply');
      note.textContent = '';
      if (draft.kind) MPText.flow(note, draft.kind === NO_REPLY ? 'いただいたご意見は、今後のサービス改善の参考にさせていただきます。恐れ入りますが、個別のご返信はいたしかねますので、あらかじめご了承ください。' : '回答は、画面右上のベル🔔にお届けします。回答が届くと、ベルに赤い数字が付きます。');
      if (t.value !== draft.text) t.value = draft.text;
      t.disabled = sending;
      n.textContent = len.toLocaleString('ja-JP') + ' / 1,000字';
      n.classList.toggle('over', len > MAX);
      e.textContent = ''; e.hidden = !error;
      if (error) MPText.write(e, error);
      go.textContent = checking ? '確認しています…' : sending ? '送信しています…' : '入力内容を確認する';
      go.disabled = sending || !draft.kind || !len || len > MAX;
    }
    repaint = function () { if (document.body.contains(c)) paint(); };
    paint();
  }
  // 一緒に送信する内容（画面見本_投稿の確認_02）
  function withBox(s) {
    var c = el('div', 'sp-with'), h = c.appendChild(el('div', 'sp-with-h'));
    h.appendChild(el('b', '', '一緒に送信する内容'));
    [['予約できなかった理由', s.reason], ['投稿文', s.text], ['投稿先', s.sns]].forEach(function (x) { var r = c.appendChild(el('div', 'sp-with-r')); r.appendChild(el('i', '', x[0])); r.appendChild(document.createElement('p')).textContent = x[1]; });
    return c;
  }
  var repaint = function () {};

  // 「入力内容を確認する」：近い回答があれば見せ、無い時・探せない時は、書いた内容を見せる。どちらも、窓の「送信する」を押すまで送らない
  function before() {
    var len = count(draft.text);
    if (sending || !draft.kind || !len || len > MAX) return;
    var key = draft.kind + '\n' + draft.text.trim();
    if (draft.kind === NO_REPLY || draft.stop) { confirm([]); return; } // 止まった画面から来た時は、近い回答をもう見せている
    if (found && found.key === key) { confirm(found.hits); return; } // 同じ内容は、探し直さない
    sending = checking = true; error = ''; repaint();
    limit(MPAPI.post('/support/suggest', { kind: draft.kind, text: draft.text.trim() }), SUGGEST_MS).then(function (r) {
      sending = checking = false; repaint();
      if (r.status === 503 && r.json.maintenance) return;
      var ok = r.status === 200 && r.json.ok && Array.isArray(r.json.items);
      if (ok) found = { key: key, hits: r.json.items };
      var here = MP.current();
      if (here.screen !== 'support' || here.tab !== 'inquiry') return; // 探している間にほかの画面へ移った時は、何もしない（書いた内容は残る）
      confirm(ok ? r.json.items : []);
    });
  }
  function nearList(sc, hits) {
    var list = el('div');
    sc.appendChild(el('div', 'sheet-title', 'お問い合わせに近い回答があります'));
    hits.forEach(function (f) { list.appendChild(item(f, list, true)); });
    list.querySelector('.sp-q').click(); // いちばん近い物は、回答を開いておく
    sc.appendChild(list);
  }
  // 止まった画面から：近い回答を見せる。o：{ ok, onOk, no, onNo }
  function near(hits, o) {
    var w = el('div', 'sheet-wrap open pl-sheet');
    w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true');
    var s = el('div', 'sheet'), sc = el('div', 'sheet-scroll'), ft = el('div', 'sheet-foot');
    nearList(sc, hits);
    [['sheet-btn-primary', o.ok, o.onOk], ['sheet-btn-cancel', o.no, o.onNo]].forEach(function (x) { var b = button('sheet-btn ' + x[0], x[1]); b.addEventListener('click', function () { w.remove(); x[2](); }); ft.appendChild(b); });
    w.addEventListener('click', function (ev) { if (ev.target === w) w.remove(); });
    s.appendChild(el('div', 'sheet-handle')); s.appendChild(sc); s.appendChild(ft); w.appendChild(s); document.body.appendChild(w);
  }
  function confirm(hits) {
    var w = el('div', 'sheet-wrap open pl-sheet');
    w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true');
    var s = el('div', 'sheet'), sc = el('div', 'sheet-scroll'), ft = el('div', 'sheet-foot');
    function add(cls, text, fn) { var b = button('sheet-btn ' + cls, text); b.addEventListener('click', function () { w.remove(); if (fn) fn(); }); ft.appendChild(b); }
    if (hits.length) {
      nearList(sc, hits);
      // うっかり送らないように、送る方を下の目立たないボタンにする
      add('sheet-btn-primary', '解決したので、送信しない', function () { draft = { kind: '', text: '' }; request = found = null; repaint(); });
      add('sheet-btn-cancel', '解決しないので、送信する', send);
    } else {
      var c = el('div', 'sp-item sp-check');
      [['種類', draft.kind], ['内容', draft.text.trim()]].forEach(function (x) { c.appendChild(el('b', '', x[0])); c.appendChild(document.createElement('p')).textContent = x[1]; });
      if (draft.stop) c.appendChild(withBox(draft.stop));
      sc.appendChild(el('div', 'sheet-title', 'この内容で送信しますか？')); sc.appendChild(c);
      add('sheet-btn-primary', '送信する', send);
      add('sheet-btn-cancel', '戻って修正する');
    }
    w.addEventListener('click', function (ev) { if (ev.target === w) w.remove(); }); // 外を押した時は、書いた内容に戻る
    s.appendChild(el('div', 'sheet-handle')); s.appendChild(sc); s.appendChild(ft); w.appendChild(s); document.body.appendChild(w);
  }

  function send() {
    var len = count(draft.text);
    if (sending || !draft.kind || !len || len > MAX) return;
    var kind = draft.kind, text = draft.text.trim(), stopId = draft.stop ? draft.stop.id : undefined, key = kind + '\n' + text + '\n' + (stopId || '');
    if (!request || request.key !== key) request = { id: newId(), key: key };
    sending = true; error = ''; repaint();
    limit(MPAPI.post('/support/inquiry', { requestId: request.id, kind: kind, text: text, stopId: stopId })).then(function (r) {
      sending = false;
      if (r.status === 200 && r.json.ok) {
        request = found = null; draft = { kind: '', text: '' }; repaint();
        done(r.json);
        return;
      }
      if (r.status === 503 && r.json.maintenance) { repaint(); MP.showCover('maintenance', r.json.message); return; }
      error = r.json.message || (r.status === 0 ? '通信エラーが発生しました。お手数ですが、もう一度お試しください。' : FAIL);
      repaint();
      var here = MP.current();
      if (here.screen !== 'support' || here.tab !== 'inquiry') MP.notice(error); // ほかの画面へ移っていた時
    });
  }
  function done(x) {
    var w = el('div', 'sheet-wrap open');
    w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true');
    var s = el('div', 'sheet sp-done');
    s.appendChild(el('div', 'sheet-handle'));
    s.appendChild(el('div', 'mark', '✅'));
    s.appendChild(el('div', 'sheet-title', x.willReply ? 'お問い合わせを受け付けました' : '送信が完了しました'));
    s.appendChild(el('div', 'sheet-note', x.willReply
      ? 'お問い合わせいただき、ありがとうございます。内容を確認のうえ、回答いたします。回答は、画面右上のベル🔔にお届けします。'
      : '貴重なご意見をいただき、ありがとうございます。今後のサービス改善の参考にさせていただきます。'));
    s.appendChild(el('div', 'sp-receipt', '受付番号：' + x.receipt + (x.willReply ? '\n内容と回答は、「お問い合わせ履歴」でもご確認いただけます。' : '')));
    var b = button('sheet-btn sheet-btn-cancel', '閉じる');
    b.addEventListener('click', function () { w.remove(); });
    w.addEventListener('click', function (ev) { if (ev.target === w) w.remove(); });
    s.appendChild(b); w.appendChild(s); document.body.appendChild(w);
  }

  // ── お問い合わせ履歴（_05 を2026年12月28日 3時37分 承認）── 開くたびに読み直す。target：ベルから開く時の番号
  var target = 0;
  function when(ms) {
    var d = new Date(ms + 9 * 3600000);
    return d.getUTCFullYear() + '年' + (d.getUTCMonth() + 1) + '月' + d.getUTCDate() + '日 ' + d.getUTCHours() + ':' + ('0' + d.getUTCMinutes()).slice(-2);
  }
  function log(box) {
    var my = ++view, want = target, list = el('div'), more = el('div'), last = null, pages = 0;
    target = 0;
    box.appendChild(list); box.appendChild(more);
    load();
    function load() {
      more.textContent = '';
      more.appendChild(el('div', 'loading', '読み込んでいます…'));
      limit(MPAPI.get('/support/history' + (last ? '?before=' + last : ''))).then(function (r) {
        if (my !== view || !document.body.contains(box)) return;
        if (r.status === 503 && r.json.maintenance) { MP.showCover('maintenance', r.json.message); return; }
        more.textContent = '';
        if (r.status !== 200 || !r.json.ok || !Array.isArray(r.json.items)) {
          var c = more.appendChild(el('div', 'card'));
          c.appendChild(el('div', 'sp-none', 'お問い合わせ履歴を読み込めませんでした。お手数ですが、もう一度お試しください。'));
          next(c, 'sheet-btn-primary', 'もう一度読み込む');
          return;
        }
        var items = r.json.items, hit = null;
        if (!last && !items.length) { list.appendChild(el('div', 'sp-none', 'お問い合わせはまだありません。')); return; }
        if (!last) list.appendChild(el('div', 'sp-lead', 'お問い合わせを押すと、内容と回答が表示されます。'));
        items.forEach(function (x) { var i = entry(x); list.appendChild(i); if (x.id === want) hit = i; last = x.id; });
        if (hit) { want = 0; hit.firstChild.click(); hit.scrollIntoView({ block: 'center' }); }
        if (!r.json.more) return;
        if (want && ++pages < 10) { load(); return; } // ベルから開いた物が古い時は、出てくるまで続きを読む
        next(more, 'sheet-btn-cancel', 'もっと見る');
      });
    }
    function next(c, cls, text) { var b = button('sheet-btn ' + cls, text); b.addEventListener('click', load); c.appendChild(b); }
  }
  function entry(x) {
    var c = el('div', 'sp-item'), h = button('sp-log'), top = h.appendChild(document.createElement('span'));
    top.className = 'top';
    top.appendChild(el('span', 'sp-st' + (x.state === '回答済み' ? ' done' : x.state === '確認中' ? ' wait' : ''), x.state));
    top.appendChild(document.createElement('span')).textContent = when(x.at);
    top.appendChild(document.createElement('i')).textContent = '▼';
    var one = h.appendChild(document.createElement('span')); one.className = 'one'; one.textContent = x.text.replace(/\s+/g, ' ');
    h.setAttribute('aria-expanded', 'false');
    c.appendChild(h);
    function part(box, title, text) { box.appendChild(document.createElement('b')).textContent = title; box.appendChild(document.createElement('p')).textContent = text; }
    h.addEventListener('click', function () {
      var open = h.getAttribute('aria-expanded') === 'true';
      h.setAttribute('aria-expanded', String(!open));
      if (open) { h.nextSibling.remove(); return; }
      var f = c.appendChild(el('div', 'sp-full'));
      part(f, 'お問い合わせ内容（' + x.kind + '）', x.text);
      x.replies.forEach(function (r) { part(f.appendChild(el('div', 'sp-re')), '回答　' + when(r.at), r.text); });
      f.appendChild(el('div', 'sp-no')).textContent = '受付番号：' + x.no;
    });
    return c;
  }
  // ベルから開く
  window.MPInquiry = Object.freeze({ near: near, withStop: function (stop) { // 種類は「その他」を選んでおく（変えられる）
    draft.stop = stop || null;
    if (!draft.kind || draft.kind === NO_REPLY) draft.kind = 'その他';
    error = '';
    MP.navigate('support', 'inquiry');
  }, show: function (id) {
    target = id;
    var here = MP.current();
    if (here.screen === 'gate') { MP.openFromGate('support', 'log'); return; } // 確認が済むまでの画面からも、回答は読める（8-7）
    if (here.screen === 'support' && here.tab === 'log') MP.go('support', 'log'); else MP.navigate('support', 'log');
  } });

  // メンテナンスの案内の「再読み込み」などで画面を読み直しても、書きかけを残す（アプリを閉じると消える）
  var KEEP = 'mp-inquiry';
  try { var k0 = JSON.parse(sessionStorage.getItem(KEEP) || 'null'); if (k0 && typeof k0.text === 'string') draft = { kind: String(k0.kind || ''), text: k0.text.slice(0, 5000), stop: k0.stop && k0.stop.id ? k0.stop : null }; sessionStorage.removeItem(KEEP); } catch (e) { /* 残せないスマホでは、残さないまま動く */ }
  window.addEventListener('pagehide', function () { try { if (draft.text.trim() || draft.stop) sessionStorage.setItem(KEEP, JSON.stringify(draft)); } catch (e) { /* 同じ */ } });

  MP.register('support/faq', faq);
  MP.register('support/inquiry', inquiry);
  MP.register('support/log', log);
})();
