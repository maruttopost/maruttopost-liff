// 文字の折り返し（画面見本_改行と言葉_04・_注意書きと量の説明_05 を2026年12月27日 5時35分 Kenさん承認）。全画面で同じ決まりにする。
// ・上の行に入りきらなくなってから、次の行へ送る。言葉の途中・句読点の前では折らない。「。」の後は、新しい行から始める。
// ・絵文字で始まる文は、2行目を絵文字の右の文字にそろえる（絵文字の下に入れない）。
// ・write(箱, 文)：その場で書く。それ以外の画面は、印（wbr）のある所と OURS の箱を、描かれた時に自動で整える。
//   お客様が書いた文（投稿文など）は触らない。新しい画面の文は write で書くか、OURS に足す。
(function () {
  'use strict';
  var START = /^(?:いくつ|いたし|いただ|いる|います|いたい|くださ|ござい|あらかじめ|あらためて|また|もう|すぐ|はじめ|これ|それ|この|その|どの|ほか|そのまま|まとめ|できます|できる|できません|でき|なります|なり|あります|ありま|ください|お|ご|よく|さらに|およそ|たい|かか|しばら|はい|いいえ|ため|ある|なぜ)/;
  var KEEP = /(繰り越|乗っ取|働く場所|取り込|手に入|決まった形|最も短い|お店に合った|もう一度|まるっとポスト|取り消|使い切|焼き上|これ以上|その分|引き続|恐れ入|問い合|受け付|申し込|読み取|組み合|差し引|見つか|含まれ|選ばれ|お手数|切れた|続ける|いくつまで|AIの使用量|画像の読み取り|のうえ、|ごとの目安|月〜日)/;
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
    if (!e || e.nodeType !== 1 || /^(SCRIPT|STYLE|TEXTAREA|INPUT|SELECT|OPTION|svg)$/.test(e.nodeName) || e.closest('#rc-ex')) return;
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
  window.MPText = Object.freeze({ write: write });
})();
