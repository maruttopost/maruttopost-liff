// 投稿前の確認の結果の窓（8-9-1。画面見本_投稿の確認_01・02・04 を2027年1月1日 21時07分・1月2日 5時57分・12時53分 Kenさん承認）。
// ・投稿文作成と予約確認で、同じ物を使う。言葉を変える時は api の docs/承認された言葉.md を見て、承認を受ける。
// ・文字はすべて文字として出す（HTML として扱わない）。
(function () {
  'use strict';
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

  // 投稿文に URL があるか。api の src/url.js と同じ決まり（片方を直したら、もう片方も同じに直す）
  var NAME = '(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+';
  var WIDE = 'com|net|org|info|biz|jp|co|io|app|dev|shop|store|site|online|website|xyz|club|cafe|page|link|blog|tokyo|osaka|kyoto|nagoya|okinawa|asia|tv|salon|restaurant|beauty|life|world|space|tech|cloud|live|news|menu|coffee|art|hair|studio|kitchen|design|style|fashion|flowers|garden|bar|pub|beer|wine|pizza|recipes|catering|fitness|yoga|dental|clinic|health|care|spa|house|photo|photography|gallery|music|games|pet|dog|toys|travel|tours|hotel|events|party|school|academy|education|jobs|works|company|business|market|sale|discount|boutique|jewelry|shoes|clothing|plus|center|guide|today|love|fun|top|vip|one';
  var PLAIN = new RegExp('(?:^|[^@a-z0-9._-])' + NAME + '(?:' + WIDE + ')(?![a-z0-9-])', 'i');
  var PATH = new RegExp('(?:^|[^@a-z0-9._-])' + NAME + '[a-z]{2,}/[a-z0-9@]', 'i');
  var WWW = new RegExp('(?:^|[^@a-z0-9._-])www\\.' + NAME + '[a-z]{2,}', 'i');
  function hasUrl(text) { var t = String(text || ''); return /https?:\/\//i.test(t) || WWW.test(t) || PLAIN.test(t) || PATH.test(t); }

  function line(parent, text, sub, sug) {
    var d = el('div', 'tg-chk-line fl' + (sub ? ' sub' : ''));
    MPText.flow(d.appendChild(el('div')), '・' + text, true);
    if (sug) MPText.flow(d.appendChild(el('div', 'tg-chk-sug')), '言い換えの例：' + sug);
    parent.appendChild(d);
    return d;
  }
  function group(body, cls, title) { var g = el('div', 'tg-blk-group'); g.appendChild(el('div', 'tg-blk-name ' + cls, title)); body.appendChild(g); return g; }

  // 止める時の中身。o：{ body, advice, foot（該当しないと思われる場合の案内とボタン）, ask（お問い合わせのボタン）, verb：'予約'か'保存' }
  function block(check, o) {
    var body = o.body, common = check.common || {}, words = check.words || [], mods = common.blocks || [];
    body.textContent = '';
    if (words.length) body.appendChild(MPText.flow(el('div', 'tg-blk-lead'), '以下に該当する表現が含まれているため、' + o.verb + 'できません。'));
    words.forEach(function (w) {
      var g = group(body, 'ng', '⛔ ' + w.title + (w.sns ? '（' + w.sns.join('・') + '）' : ''));
      (w.items || []).forEach(function (i) { line(g, '「' + i.phrase + '」', false, i.suggestion); });
    });
    (check.sns || []).forEach(function (s) {
      var ng = s.blocks && s.blocks.length > 0;
      if (ng) { var g = group(body, 'ng', '⛔ ' + s.name); s.blocks.forEach(function (b) { line(g, b); }); }
      else if (s.ok) line(group(body, 'ok', '✅ ' + s.name), 'このまま' + o.verb + 'できます。', true);
    });
    if (mods.length) { var m = group(body, 'ng', '⛔ 共通（すべてのSNS）'); mods.forEach(function (b) { line(m, b); }); }
    if (check.note) body.appendChild(MPText.flow(el('div', 'tg-chk-note'), check.note));
    MPText.flow(o.advice, check.advice || '');
    MPText.flow(o.foot, check.ask ? '該当しないと思われる場合は、お問い合わせください。' : '');
    o.foot.classList.toggle('tg-off', !check.ask);
    o.ask.classList.toggle('tg-off', !check.ask);
  }
  // 注意だけの時の中身。出す物が無ければ false
  function warn(check, box) {
    var any = false;
    (check && check.sns || []).forEach(function (s) {
      if (!s.warnings || !s.warnings.length) return;
      any = true;
      box.appendChild(el('div', 'tg-chk-name', s.name));
      s.warnings.forEach(function (w) { line(box, w.message || w, false, w.suggestion); });
    });
    return any;
  }

  // 止まった画面の「お問い合わせ」：理由に合う回答を先に見せ、解決しない時は、止めた投稿を付けてお問い合わせの画面へ
  var asking = false;
  // leave：お問い合わせへ移る時に閉じる物（予約の詳細など）。close：「修正する」の時に閉じる物
  function ask(check, close, leave) {
    if (asking) return;
    asking = true;
    var go = function (stop) { close(); if (leave) leave(); MPInquiry.withStop(stop); };
    (check.stopId ? MPAPI.post('/support/stop', { id: check.stopId }) : Promise.resolve({ status: 0 })).catch(function () { return { status: 0 }; }).then(function (r) {
      asking = false;
      var ok = r.status === 200 && r.json && r.json.ok;
      if (!ok) { go(null); return; } // 引き継げない時も、お問い合わせはできる
      if (!r.json.items.length) { go(r.json.stop); return; }
      MPInquiry.near(r.json.items, { ok: '修正する', onOk: close, no: '解決しないので、お問い合わせする', onNo: function () { go(r.json.stop); } });
    });
  }
  window.MPCheck = Object.freeze({ hasUrl: hasUrl, block: block, warn: warn, ask: ask });
})();
