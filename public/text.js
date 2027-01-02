// 文字の折り返し（画面見本_改行と言葉_04・_注意書きと量の説明_05 を2026年12月27日 5時35分 Kenさん承認）。全画面で同じ決まりにする。
// ・上の行に入りきらなくなってから、次の行へ送る。言葉の途中・句読点の前では折らない。「。」の後は、新しい行から始める。
// ・絵文字で始まる文は、2行目を絵文字の右の文字にそろえる（絵文字の下に入れない）。
// ・write(箱, 文)：その場で書く。それ以外の画面は、印（wbr）のある所と OURS の箱を、描かれた時に自動で整える。
//   お客様が書いた文（投稿文など）は触らない。新しい画面の文は write で書くか、OURS に足す。
(function () {
  'use strict';
  var START = /^(?:いくつ|いたし|いただ|いる|います|いたい|くださ|ござい|あらかじめ|あらためて|また|もう|すぐ|はじめ|これ|それ|この|その|どの|ほか|そのまま|まとめ|できます|できる|できません|でき|なります|なり|あります|ありま|ください|お|ご|よく|さらに|およそ|たい|かか|しばら|はい|いいえ|ため|ある|なぜ)/;
  var KEEP = /(完了してくだ|再送信してくだ|ボタンを押し|繰り越|乗っ取|働く場所|取り込|手に入|決まった形|最も短い|お店に合った|もう一度|まるっとポスト|取り消|使い切|焼き上|これ以上|その分|引き続|恐れ入|問い合|受け付|申し込|読み取|組み合|差し引|見つか|含まれ|選ばれ|お手数|切れた|続ける|いくつまで|AIの使用量|画像の読み取り|のうえ、|ごとの目安|月〜日)/;
  var KANA = /[ぁ-ん]/, WORD = /[一-龠々ァ-ヶA-Za-z0-9０-９「（『【約]/;
  function canBreak(t, i) {
    var a = t[i - 1], b = t[i], rest = t.slice(i, i + 8);
    var q = t.lastIndexOf('「', i - 1), z = q < 0 ? -1 : t.indexOf('」', q);
    if (z >= i && z - q <= 9) return -1;                                    // 短い「…」の中では折らない
    if (a === 'て' && /^い(?:る|ます|ない|ません)/.test(rest)) return -1;
    if (/[）」』】]/.test(a) && /[はがをにでとのもへやからだ]/.test(b)) return -1;  // 「…」で、
    if (b === '（' && a !== '。') return t.slice(i, i + 7).indexOf('）') < 0 ? 1 : -1; // 短い（…）は、前の言葉から離さない
    if (/[、。）」』】！？!?]/.test(a)) return /[、。）」』】！？!?ー〜・]/.test(b) ? -1 : 1;
    if (/[、。）」』】！？!?ー〜・ぁぃぅぇぉっゃゅょ]/.test(b)) return -1;
    for (var k = Math.max(0, i - 6); k < i; k++) { var m = t.slice(k, i + 7).match(KEEP); if (m && k + m.index < i && k + m.index + m[0].length > i) return -1; }
    if (/[おご]/.test(a) && /[一-龠]/.test(b)) return -1;                      // 「ご返信」「お支払い」
    if (/[「（『【〜約：]/.test(a) || /(?:この|その|どの)$/.test(t.slice(0, i))) return -1;
    if (/[\uD83C-\uD83E]/.test(b)) return KANA.test(a) ? 1 : -1;
    if (KANA.test(a)) {
      if (WORD.test(b) || /^[おご][一-龠]/.test(rest)) return 1;
      if (/[はがをにでともてへやのらりるけ]/.test(a) && START.test(rest)) {
        if (/^[おご](?![一-龠])/.test(rest)) return -1;
        if (/(?:して|られ|され)$/.test(t.slice(0, i)) && /^(?:いる|います|いただ|くださ)/.test(rest)) return /^(?:いただ|くださ)/.test(rest) ? 1 : -1;
        return 1;
      }
    }
    return 0;
  }

  // 画面が勝手に折る所（」や絵文字の前後）で、折ってほしくない所
  function mustJoin(t, i) { var a = t[i - 1], b = t[i]; if (/[、。）」』】！？]/.test(b)) return false; return /[）」』】]/.test(a) || b === '（' || /[\uDC00-\uDFFF]/.test(a) || /[\uD83C-\uD83E]/.test(b); }

  var OURS = '.sheet-title,.rs-count-sub,.rs-empty,.rs-cal-empty-title,.rs-cal-empty-sub,.error-card,.placeholder,.tip-box > span,.form-label,.pl-error,#pl-error,.tg-g-head,.sheet-note,.card-lead,.form-note,.sns-state,.dl-warn-title,#cover-msg,.rs-gate-text,.rs-e-note,.rs-done-text,.tg-modal-title,.tg-block-advice,.tg-jw-note,' +
    '.tg-photo-status,.tg-caution,.tg-time-past,.tg-time-note,.tg-cf-note,.ri-summary,#tg-sns-plan-note,#tg-sns-unconnected-note,#rc-reg-ng-title,#rc-reg-ng-text,#rre-reg-ng-title,#rre-reg-ng-text,#ri-note,#ri-upload-text,#ri-error,#rs-d-lock';
  var ICON = /^(\S{1,3}) ?(?=\S)/;
  var MARK = /^[\u203C-\u2BFF\uD83C-\uD83E]/;

  function wbr() { var w = document.createElement('wbr'); w.mp = 1; return w; }
  // t を、折ってよい所に印を入れて入れる。hints：手書きの印があった所（短い言葉は、それだけを使う）
  function put(parent, before, t, hints) {
    var short = hints && t.length < 14 && !/[、。]/.test(t), cut = [0];
    for (var i = 1; i < t.length; i++) {
      var c = canBreak(t, i), h = !!hints && hints.indexOf(i) >= 0;
      if (short ? h : (c > 0 || (h && c === 0))) cut.push(i);
    }
    cut.push(t.length);
    function words(k) { return t.slice(cut[k], cut[k + 1]); }
    function text(box, at, k) {
      var from = cut[k], end = cut[k + 1];
      for (var n = from + 1; n < end; n++) if (mustJoin(t, n) && !/\s/.test(t[n - 1] + t[n])) { box.insertBefore(document.createTextNode(t.slice(from, n) + '\u2060'), at); from = n; }
      // 画面が狭くて途中で折れる時も、「）。」「」を」などだけが次の行に落ちないように、終わりの3字は離さない
      if (end - from >= 9 && /[、。）」』]/.test(t.slice(end - 3, end))) {
        box.insertBefore(document.createTextNode(t.slice(from, end - 3)), at);
        var tail = document.createElement('span');
        tail.className = 'nowrap'; tail.textContent = t.slice(end - 3, end); box.insertBefore(tail, at);
      } else box.insertBefore(document.createTextNode(t.slice(from, end)), at);
    }
    for (var k = 0; k < cut.length - 1; k++) {
      if (k) parent.insertBefore(wbr(), before);
      var last = k;
      if (!short) {
        // （…）は、1行に入る長さなら、途中で折らずに丸ごと次の行へ送る
        if (words(k)[0] === '（') while (last < cut.length - 2 && t.slice(cut[k], cut[last + 1]).indexOf('）') < 0) last++;
        // 「…は、Xには｜投稿されません」のように、「、」の後の短い言葉だけを行の終わりに残さない
        else if (k && t[cut[k] - 1] === '、' && words(k).length <= 4 && k < cut.length - 2 && words(k).length + words(k + 1).length <= 14) last = k + 1;
      }
      if (last === k) { text(parent, before, k); continue; }
      var box = document.createElement('span');
      box.className = 'mp-k';
      for (var m = k; m <= last; m++) { if (m > k) box.appendChild(wbr()); text(box, null, m); }
      parent.insertBefore(box, before);
      k = last;
    }
  }
  // 「。」の後で分ける（かっこの中の「。」では分けない）
  function sentences(l) {
    var out = [], from = 0, deep = 0;
    for (var i = 1; i < l.length; i++) {
      if (/[「『（]/.test(l[i - 1])) deep++;
      else if (/[」』）]/.test(l[i - 1])) deep = Math.max(0, deep - 1);
      if (l[i - 1] === '。' && !deep) { out.push(l.slice(from, i)); from = i; }
    }
    out.push(l.slice(from));
    return out;
  }
  // 文を1行ずつの箱に分けて入れる
  function fill(e, t, hints) {
    var at = 0, gap = false, list = [];
    t.split('\n').forEach(function (l) {
      if (!l) list.push(null);
      else sentences(l).forEach(function (x) { list.push([at, x]); at += x.length; });
      at += 1; // 改行の分
    });
    var one = list.filter(Boolean).length === 1;
    list.forEach(function (x) {
      if (!x) { gap = true; return; }
      var hs = hints && hints.map(function (h) { return h - x[0]; }).filter(function (h) { return h > 0 && h < x[1].length; });
      if (one) { put(e, null, x[1], hs); return; }
      var l = document.createElement('span');
      l.className = 'mp-s' + (gap ? ' gap' : '') + (x[1][0] === '・' ? ' dot' : '');
      gap = false;
      put(l, null, x[1], hs); e.appendChild(l);
    });
  }
  // 見えない印（折ってよい所の U+200B・折らない所の U+2060）を、場所に直して取りのぞく
  function clean(t, hints) {
    var out = '', map = [], hs = [];
    for (var i = 0; i <= t.length; i++) {
      map[i] = out.length;
      if (t[i] === '\u200b') hs.push(out.length);
      else if (i < t.length && t[i] !== '\u2060') out += t[i];
    }
    return { t: out, hints: (hints || []).map(function (h) { return map[h]; }).concat(hs) };
  }
  function write(e, text, marks) {
    var r = clean(String(text), marks), t = r.t, hints = marks || r.hints.length ? r.hints : null, m = t.match(ICON);
    e.classList.add('mp-t');
    // 横に並べる箱（flex）では、文がばらばらに並ばないように、1つにまとめる
    var out = e;
    if (e.isConnected && /flex|grid/.test(getComputedStyle(e).display)) e = e.appendChild(document.createElement('span'));
    if (m && MARK.test(m[1]) && (/ $/.test(m[0]) || /[\uFE0F\uDC00-\uDFFF]$/.test(m[1]))) {
      var box = document.createElement('span'), i = document.createElement('i'), s = document.createElement('span');
      box.className = 'mp-ic'; i.textContent = m[1];
      box.appendChild(i); box.appendChild(s); e.appendChild(box);
      var cut = m[0].length;
      fill(s, t.slice(cut), hints && hints.map(function (h) { return h - cut; }).filter(function (h) { return h > 0; }));
    } else fill(e, t, hints);
    return out;
  }

  // ── 文を続けて出す折り方（ベルのお知らせの本文・よくある質問。2026年12月29日 0時26分 Kenさん承認。画面見本_利用停止と強制退会_03） ──
  // ・入りきらなくなってから折る（「。」では折らない）。1行の中の決まりは、次の順で当てはめる。
  //   1 行の頭が句読点などになる時：その前の1文字だけを、一緒に次の行へ送る。
  //   2 行の終わりに、次の言葉が1〜2文字だけ入る時：その言葉ごと次の行へ送る。
  // ・英語・数字・URL の並びは、途中で折らない。元の文に入っている改行はそのまま使う。
  var HEAD = /[、。，．・：；！？!?）」』】〉》”’ー〜ぁぃぅぇぉっゃゅょァィゥェォッャュョ]/, OPEN = /[（「『【〈《“‘]/, RUN = /[A-Za-z0-9@._\-\/:%,+~#&=?]/;
  // 絵文字1つの途中か（肌の色・国旗・家族・数字の絵文字など、いくつかの文字でできた物を割らない）
  function inEmoji(t, i) {
    var a = t[i - 1], b = t[i], k = i, n = 0;
    if (/[\uDC00-\uDFFF]/.test(b) && /[\uD800-\uDBFF]/.test(a)) return true;
    if (/[\uFE0E\uFE0F\u20E3\u200D]/.test(b) || a === '\u200D' || /^\uD83C[\uDFFB-\uDFFF]/.test(t.slice(i, i + 2))) return true;
    if (!/^\uD83C[\uDDE6-\uDDFF]/.test(t.slice(i, i + 2))) return false;
    while (/^\uD83C[\uDDE6-\uDDFF]/.test(t.slice(Math.max(0, k - 2), k)) && k >= 2) { n++; k -= 2; }
    return n % 2 === 1;
  }
  // x[i]：i文字目の左端（x[t.length] は終わり）・W：行の幅・first：1行目だけ広い分
  function lines(t, x, W, first) {
    var out = [], s = 0, n = t.length;
    while (s < n) {
      var w = W + (out.length ? 0 : first || 0) + 0.5, i = s + 1, e, k;
      while (i < n && x[i + 1] - x[s] <= w) i++;
      if (i >= n) { out.push(t.slice(s)); break; }
      e = i;
      if (HEAD.test(t[i])) { e = i - 1; while (e > s + 1 && HEAD.test(t[e])) e--; }
      if (RUN.test(t[e]) && RUN.test(t[e - 1])) { k = e; while (k > s && RUN.test(t[k - 1])) k--; if (k > s) e = k; }
      // 句読点・閉じかっこで折った時は、1 の決まりだけにする（1文字だけ送る）
      if (!/[、。，．！？!?）」』】]/.test(t[i]) && canBreak(t, e) !== 1) {
        for (k = 1; k <= 2 && e - k > s; k++) if (canBreak(t, e - k) === 1 || OPEN.test(t[e - k])) { e -= k; break; }
      }
      while (e - 1 > s && OPEN.test(t[e - 1])) e--;
      while (e > s && inEmoji(t, e)) e--;
      if (e <= s) { e = i; while (e < n && inEmoji(t, e)) e++; }
      out.push(t.slice(s, e)); s = e;
    }
    // 3 最後の行が「い。」のような1〜2文字だけになる時：その前の言葉も一緒に、最後の行へ送る（2027年1月2日。設計書【8-9-1 の見本：投稿履歴】）
    var z = out.length - 1, last = out[z], up = out[z - 1];
    if (z > 0 && Array.from(last).length <= 2 && up.length > 6) {
      var b = n - last.length, to = 0;
      for (k = 1; k <= Math.min(7, up.length - 3) && !to; k++) if (last.length + k >= 3 && (canBreak(t, b - k) === 1 || /^(?:くださ|いただ|ました|ません)/.test(t.slice(b - k)))) to = k;
      if (!to) { to = 3; while (to < 9 && (HEAD.test(t[b - to]) || OPEN.test(t[b - to - 1]) || (RUN.test(t[b - to]) && RUN.test(t[b - to - 1])) || inEmoji(t, b - to))) to++; }
      if (up.length - to >= 3) { out[z - 1] = up.slice(0, up.length - to); out[z] = t.slice(b - to); }
    }
    return out;
  }
  var flows = new Map(), wide = window.ResizeObserver && new ResizeObserver(function (es) { es.forEach(function (x) { layout(x.target); }); });
  function layout(e) {
    var f = flows.get(e);
    if (!f) return;
    if (!e.isConnected) { if (f.shown) { flows.delete(e); if (wide) wide.unobserve(e); } return; }
    f.shown = true;
    var probe = document.createElement('span'); probe.style.cssText = 'display:block;height:0;overflow:hidden'; e.appendChild(probe);
    var W = probe.getBoundingClientRect().width; probe.remove();
    var size = getComputedStyle(e).fontSize;
    if (!W || (f.W && Math.abs(f.W - W) < 0.5 && f.size === size)) return; // 隠れている間は、出た時に折る
    f.W = W; f.size = size;
    f.rows.forEach(function (r) {
      if (!r.text) return;
      r.box.style.whiteSpace = 'pre'; r.box.style.width = 'max-content'; r.box.style.maxWidth = 'none'; r.box.style.paddingLeft = r.box.style.textIndent = '0'; r.box.textContent = r.text;
      var n = r.box.firstChild, g = document.createRange(), x = [], i, q, one = 0;
      for (i = 0; i < r.text.length; i++) { g.setStart(n, i); g.setEnd(n, i + 1); q = g.getBoundingClientRect(); x.push(q.left); if (i === r.text.length - 1) x.push(q.right); }
      if (r.dot) one = x[1] - x[0];
      var L = lines(r.text, x, W - one, one);
      r.box.style.width = r.box.style.maxWidth = '';
      if (r.dot) { r.box.style.paddingLeft = '1em'; r.box.style.textIndent = '-1em'; }
      r.box.textContent = L.join('\n');
    });
  }
  // e に文を書く。dots：「・」で始まる行の2行目を、「・」の右にそろえる
  function flow(e, text, dots) {
    e.textContent = '';
    var rows = String(text).split('\n').map(function (l) {
      var b = document.createElement('span'); b.className = 'mp-f' + (l ? '' : ' gap'); b.textContent = l; e.appendChild(b);
      return { box: b, text: l, dot: !!dots && l[0] === '・' };
    });
    flows.set(e, { rows: rows, W: 0, shown: false });
    if (e.isConnected) layout(e);
    if (wide) wide.observe(e); // 画面の幅・文字の大きさが変わった時と、後から画面に出た時
    return e;
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { flows.forEach(function (f, e) { f.W = 0; layout(e); }); });

  function japanese(t) { return /[ぁ-んァ-ヶ一-龠]/.test(t); }
  // 文字・wbr・br の並びを、文と、手書きの印の場所に直す
  function read(nodes) {
    var t = '', hints = [], fresh = false;
    nodes.forEach(function (n) {
      if (n.nodeType === 3) t += n.data;
      else if (n.nodeName === 'BR') t += '\n';
      else { hints.push(t.length); if (!n.mp) fresh = true; }
    });
    return { t: t, hints: hints, fresh: fresh };
  }
  function tidy(e) {
    if (!e || e.nodeType !== 1 || /^(SCRIPT|STYLE|TEXTAREA|INPUT|SELECT|OPTION|svg)$/.test(e.nodeName) || e.closest('#rc-ex') || flows.has(e)) return;
    var kids = Array.prototype.slice.call(e.childNodes);
    var plain = kids.every(function (n) { return n.nodeType === 3 || n.nodeName === 'WBR' || n.nodeName === 'BR'; });
    if (plain) {
      if (!kids.length) return;
      var r = read(kids);
      if (!japanese(r.t) || !(r.fresh || e.matches(OURS))) return;
      e.textContent = '';
      write(e, r.t, r.fresh ? r.hints : null);
      return;
    }
    // 太字やボタンと並ぶ文：並びごとに、折る所だけを直す
    var run = [];
    function done(next) {
      var r = read(run), fresh = r.fresh;
      r = clean(r.t, r.hints);
      if (fresh && japanese(r.t)) {
        var from = 0;
        r.t.split('\n').forEach(function (l, n) {
          if (n) e.insertBefore(document.createElement('br'), next);
          var parts = sentences(l), p = from;
          parts.forEach(function (x, k) {
            if (k && x) e.insertBefore(document.createElement('br'), next);
            put(e, next, x, r.hints.map(function (h) { return h - p; }).filter(function (h) { return h > 0 && h < x.length; }));
            p += x.length;
          });
          // 並びの終わり・始まりにある印は残す
          from += l.length + 1;
        });
        if (r.hints.indexOf(0) >= 0) e.insertBefore(wbr(), run[0]);
        if (next && r.hints.indexOf(r.t.length) >= 0) e.insertBefore(wbr(), next);
        run.forEach(function (n) { e.removeChild(n); });
        if (next && /。$/.test(r.t) && next.classList && next.classList.contains('nowrap')) e.insertBefore(document.createElement('br'), next); // 次の文が日にちなどの箱で始まる時
      }
      run = [];
    }
    kids.forEach(function (n) { if (n.nodeType === 3 || n.nodeName === 'WBR' || n.nodeName === 'BR') run.push(n); else { if (run.length) done(n); tidy(n); } });
    if (run.length) done(null);
  }
  function safe(e) { try { tidy(e); } catch (x) { if (window.console) console.error('text', x); } } // 整えられない時も、文はそのまま出す
  var watch = new MutationObserver(function (ms) {
    var seen = [];
    ms.forEach(function (m) { if (seen.indexOf(m.target) < 0) seen.push(m.target); });
    seen.forEach(function (e) { if (e.isConnected) safe(e); });
    watch.takeRecords(); // 自分で直した分は見ない
  });
  watch.observe(document.body, { childList: true, subtree: true });
  safe(document.body);
  watch.takeRecords();
  window.MPText = Object.freeze({ write: write, flow: flow, lines: lines });
})();
