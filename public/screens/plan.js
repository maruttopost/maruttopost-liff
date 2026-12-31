// プランの画面（作る順番の6-1。画面見本_プラン_01 を2026年12月25日 Kenさん承認）。
// ・上：お申し込み前の案内／ご利用期間と次回更新日。中：4プランの表。下：注意とご利用期間の説明。
// ・料金・予約枠・作成できる量などの数は、処理（/plan）から受け取る（ここに書かない。設計書 第5章）。
// ・有料プランは、お申し込み前・FREE の人が申し込める（6-2。支払いは Stripe の画面）。
// ・有料プランの人の変更（上のプランはすぐ・下のプランは次回更新日から・取り消し）は 6-3。変更できない間は「準備中」。
// ・表は決まった文字と、処理からの数字だけで作る（利用者の入力は入れない）。
(function () {
  'use strict';

  var OK = '<span class="pl-ok">✓</span>';
  var NO = '<span class="pl-no">－</span>';
  var CODES = ['FREE', 'LITE', 'STANDARD', 'PRO'];
  var WAIT_MS = 20000;
  var busy = false;
  var helpOpen = false;
  var barWatch = null;

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  // 答えが来ないまま待ち続けないように、時間で区切る（間に合わない時は「届かなかった」と同じに扱う）
  function limit(promise) {
    return Promise.race([promise, new Promise(function (ok) { setTimeout(function () { ok({ status: 0, json: {}, late: true }); }, WAIT_MS); })]);
  }
  function japanToday() { return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); }
  function num(v) { return typeof v === 'number' && isFinite(v) ? v.toLocaleString('ja-JP') : '－'; }
  // 「^」と「・」の後でだけ折る
  function w(s) { return String(s).replace(/\^/g, '<wbr>').replace(/・/g, '・<wbr>'); }
  function sub(s) { return '<br><span class="pl-sub">（' + w(s) + '）</span>'; }

  // 表の行。f(p)：プランごとの中身／on：✓ を付けるプラン
  function from(code) { var i = CODES.indexOf(code); return function (p) { return CODES.indexOf(p.code) >= i ? OK : NO; }; }
  function snsCount(p) { return num(p.maxSns) + 'つ' + (p.xAllowed ? '' : sub('Xは^不可')); }
  function years(m) { return !m ? NO : (m % 12 === 0 ? m / 12 + '年' : m + 'か月'); }
  var ROWS = [
    { sec: '■ 投稿' },
    { k: '投稿先^SNS数', f: snsCount },
    { k: 'SNS連携', f: snsCount },
    { k: '予約枠', s: '実質^予約枠', f: function (p) { return num(p.slots) + '件' + sub('実質^' + num(p.slots * p.maxSns) + '件'); } },
    { k: '本文^文字数^上限', f: function (p) { return num(p.maxChars) + '字' + sub('全角'); } },
    { k: '投稿文^修正・画像^変更', f: from('FREE') },
    { k: '予約^一括^取り消し', f: from('FREE') },
    { k: '投稿^履歴', s: '画像つき', f: function (p) { return years(p.historyMonths); } },
    { k: '投稿文^一括^削除', s: 'X・Threads', f: from('LITE') },
    { sec: '■ AI投稿文作成' },
    { k: '作成^できる量', help: true, f: function (p) { return w('約^' + num(p.generations) + '^回分'); } },
    { k: 'ハッシュタグ^作成', f: from('FREE') },
    { sec: '■ 画像' },
    { k: '画像^アップ^ロード・SNSごとの^トリミング', f: from('FREE') },
    { sec: '■ 分析' },
    { k: '分析^データの^取得', f: function (p) { return p.code === 'FREE' ? NO : w(p.code === 'PRO' ? '3・6・24^時間後' : '24^時間後'); } },
    { k: '最新の^状況・直近^投稿の^状況', f: from('LITE') },
    { k: '投稿^日別^データ・フォロワー^推移', f: from('LITE') },
    { k: '先週・先月の^まとめ・次回の^投稿^おすすめ', f: from('LITE') },
    { k: '月ごとの^レポート', f: from('LITE') },
    { k: '過去の^月との^比較・合算・表に^出す', f: from('PRO') },
    { k: '投稿^平均との^比較', f: from('STANDARD') },
    { k: '目的別の^反応', f: from('STANDARD') },
    { k: '初速^スコア', f: from('PRO') },
    { sec: '■ コメント' },
    { k: 'コメント^感情^分析', f: from('STANDARD') },
    { k: 'ネガティブな^コメントの^通知', f: from('STANDARD') },
    { k: '先月の^コメントの^まとめ', f: from('STANDARD') },
    { k: 'コメントを^確認する^上限', f: function (p) { return p.commentsPerPost ? w('1投稿^' + num(p.commentsPerPost) + '件^月' + num(p.commentsPerPeriod) + '件') : NO; } },
  ];
  var NOTES = '※ 予約1件で、<wbr>選んだSNSに<wbr>まとめて<wbr>投稿できます。<br>※ Xへの<wbr>投稿・連携は、<wbr>STANDARDプラン以上で<wbr>ご利用いただけます。<br>※ 投稿履歴は、<wbr>今月と<wbr>過去12か月分を<wbr>保存します。<br>' +
    '※ STANDARD以上は、<wbr>投稿後3日間、<wbr>AIが<wbr>コメントを<wbr>確認します。<wbr>ネガティブな<wbr>コメントが<wbr>あれば<wbr>通知します。<wbr>上限を<wbr>超えた分は、<wbr>件数だけ<wbr>通知します。';
  var ABOUT = '<div class="pl-card-title ic"><i>⚠️</i><span>ご利用期間と<wbr>プラン変更に<wbr>ついて</span></div><div class="pl-about">ご利用期間は、<wbr>お申し込み日から<wbr>1か月です。<wbr>予約枠と<wbr>作成できる量は、<wbr>ご利用期間ごとに<wbr>数えます。<br>' +
    '上位プランへの<wbr>変更は<wbr>すぐに<wbr>適用され、<wbr>ご利用期間も<wbr>その日から<wbr>始まります。<br>下位プランへの<wbr>変更は、<wbr>次回更新日に<wbr>適用されます。</div>';
  var LEAD = '<div class="pl-card-title ic"><i>🌱</i><span>プランの<wbr>お申し込み前です</span></div>プランを<wbr>お申し込みいただくと、<wbr>投稿文の<wbr>作成や<wbr>予約が<wbr>できます。<wbr>FREEプランは<wbr>無料で、<wbr>カードの<wbr>登録も<wbr>不要です。';

  // 'YYYY-MM-DD' → { y, m, d }（読めない時は null）
  function ymd(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? { y: +m[1], m: +m[2], d: +m[3] } : null; }
  function longDate(s) { var p = ymd(s); return p ? p.y + '年' + p.m + '月' + p.d + '日' : ''; }
  function shortDate(s) { var p = ymd(s); return p ? p.m + '月' + p.d + '日' : ''; }

  // ── 画面を出す ──
  function render(box) {
    helpOpen = false;
    box.appendChild(el('div', 'loading', '読み込んでいます。'));
    limit(MPAPI.get('/plan')).then(function (r) {
      if (!document.body.contains(box) || MP.current().screen !== 'plan') return;
      if (r.status === 503 && r.json.maintenance) { MP.showCover('maintenance', r.json.message); return; }
      if (r.status === 403 && r.json.error === 'suspended') return; // 覆いは app.js が出す
      box.textContent = '';
      if (r.status !== 200 || !r.json.ok || !valid(r.json)) {
        box.appendChild(el('div', 'card error-card', 'プランの情報を取得できませんでした。お手数ですが、「🔄 更新」を押して、もう一度お試しください。'));
        return;
      }
      build(box, r.json);
      // ほかの端末でお申し込みが済んでいた時は、上の帯も新しくする
      if (r.json.current.code !== MP.planCode()) MPAPI.quietMe();
    });
  }
  function valid(j) {
    return Array.isArray(j.plans) && j.plans.length === 4 && j.current && typeof j.current.code === 'string'
      && (!j.canPay || (j.ifToday && ymd(j.ifToday.today) && ymd(j.ifToday.last) && ymd(j.ifToday.next)))
      && (!j.free || (ymd(j.free.from) && (j.free.until === null || ymd(j.free.until))))
      && (!j.change || (ymd(j.change.today) && ymd(j.change.last) && ymd(j.change.next) && j.change.up && j.change.ifUp))
      && CODES.every(function (c, i) { return j.plans[i] && j.plans[i].code === c; });
  }

  function build(box, j) {
    savedMail = typeof j.email === 'string' ? j.email : '';
    mailState = j.emailState || '';
    mailUntil = j.emailUntil || 0;
    mailLeft = j.emailLeft || {};
    var cur = j.current;
    var trial = cur.code === 'TRIAL';
    if (trial) {
      box.appendChild(el('div', 'pl-card lead', cur.canApply ? LEAD : '恐れ入りますが、この<wbr>アカウントでは、<wbr>プランを<wbr>お申し込みいただけません。'));
    } else if (cur.period && ymd(cur.period.start) && ymd(cur.period.end)) {
      var wd = j.withdraw; // 退会の予定（6-4）
      var fr = j.free && !j.free.soon ? j.free : null; // 無料でご利用中（8-5 の3。画面見本_プラン変更と無料_01 の5枚目を2026年12月28日 6時18分 Kenさん承認）
      var paid = cur.code !== 'FREE' && (!fr || fr.keep);
      var ends = !!(j.change && j.change.pending === 'FREE') || !!(j.free && j.free.soon); // 次の更新は無い
      if (wd) {
        var bye = el('div', 'pl-card lead', heading('pl-card-title', '📄', '退会の^予定が^あります') + day(wd.last) + b('まで^ご利用いただけます。^プランを^変更する^場合は、^先に^退会を^取り消してください。') +
          '<button type="button" class="sheet-btn sheet-btn-cancel ch-cancel">' + b('退会を^取り消す') + '</button>');
        bye.querySelector('.ch-cancel').addEventListener('click', function () {
          if (busy) return;
          MPWithdraw.openResume({ code: cur.code, yen: j.plans[CODES.indexOf(cur.code)].priceYenTaxIncluded, today: wd.today, paid: paid, free: j.free || null, last: wd.last, next: wd.on, after: function () { if (MP.current().screen === 'plan') MP.go('plan'); } });
        });
        box.appendChild(bye);
      } else if (j.change && j.change.checking) {
        box.appendChild(el('div', 'pl-card lead', heading('pl-card-title', '⏱', (j.change.checkingKind === 'withdraw' ? '退会の^手続き' : 'プラン変更') + 'を^確認しています') + b('お手数ですが、^3分ほどおいて、^右上の^「🔄 更新」を^押してください。')));
      } else if (j.change && j.change.pending) {
        var plan = el('div', 'pl-card lead', heading('pl-card-title', '🔁', 'プラン変更の^予定が^あります') + day(j.change.next) + b('から^' + j.change.pending + 'プランに^変更されます。') +
          '<button type="button" class="sheet-btn sheet-btn-cancel ch-cancel">' + b('プラン変更を^取り消す') + '</button>');
        plan.querySelector('.ch-cancel').addEventListener('click', function () { openCancelChange(j); });
        box.appendChild(plan);
      } else if (j.free && j.free.soon) {
        box.appendChild(el('div', 'pl-card lead', heading('pl-card-title', '🎁', '無料での^ご利用が^始まります') + day(j.free.from) + b('から、^' + j.free.plan + 'プランを^無料で^ご利用いただけます。^それまでは、^今の^プランを^ご利用いただけます。')));
      }
      // ご利用中のプランが一目で分かるように（画面見本_ご利用中のプラン_01 を2026年12月26日 Kenさん承認）
      var idx = CODES.indexOf(cur.code);
      var yen = j.plans[idx] ? j.plans[idx].priceYenTaxIncluded : 0;
      var card = el('div', 'pl-card', (idx < 0 ? '' : '<div class="nw-top"><small>ご利用中のプラン</small><span class="pl-badge b' + idx + '">' + CODES[idx] + '</span><b class="nowrap' + (fr ? ' free' : '') + '">' + (fr ? '無料でご利用中' : num(yen) + '円/月') + (!fr && yen > 0 ? '（税込）' : '') + '</b></div>') +
        (fr ? '' :
        '<div class="pl-row"><b>ご利用期間</b><span><span class="nowrap">' + longDate(cur.period.start) + '〜</span><wbr><span class="nowrap">' + longDate(cur.period.end) + '</span></span></div>' +
        '<div class="pl-row"><b>' + (wd ? '退会する日' : '次回更新日') + '</b><span class="nowrap">' + longDate(wd ? wd.on : cur.nextRenewal) + '</span></div>' +
        (paid && !ends && !wd ? '<div class="pl-row"><b>更新しない場合</b><span class="pl-stop">' + stopHtml(cur.period.end) + '</span></div>' : '')));
      if (fr) card.appendChild(freeNote(fr, cur, j));
      if (paid) wire(card, { last: cur.period.end, next: cur.nextRenewal, xAllowed: cur.code !== 'LITE' });
      box.appendChild(card);
    }
    // プラン名と料金の行を、上の帯のすぐ下に留める（帯の高さは文字の大きさで変わるため、測って渡す）
    var bar = document.querySelector('.topbar');
    box.appendChild(table(j.plans, cur, j));
    box.style.setProperty('--bar-h', bar.offsetHeight + 'px');
    if (window.ResizeObserver && !barWatch) { barWatch = new ResizeObserver(function () { box.style.setProperty('--bar-h', bar.offsetHeight + 'px'); }); barWatch.observe(bar); }
    box.appendChild(el('div', 'pl-notes', NOTES.split('<br>').map(function (t) { return '<div class="ic"><i>※</i><span>' + t.replace(/^※ /, '') + '</span></div>'; }).join('')));
    box.appendChild(el('div', 'pl-card', ABOUT));
    if (!trial && document.body.classList.contains('gated')) MPAccount.leave(box); // 確認が済むまでの画面から開いた時は、ここから退会できる（8-7）
    // メールアドレスの確認が済んで戻ってきた時は、押していたプランのお申し込みの窓を開く
    var want = trial && mailState === 'ok' ? waiting() : '';
    if (want) {
      setWaiting('');
      if (want === 'FREE') { if (cur.canApply) openApply(); } else if (j.canPay === true) openPaid(j.plans[CODES.indexOf(want)], j);
    }
  }

  // 無料でご利用中の案内。日付は「いつまで無料か」と「その後どうなるか」の2つだけ（画面見本_プラン変更と無料_03 を2026年12月28日 12時11分 Kenさん承認）
  // 終わりの7日前から、継続するためのボタンを出す
  function freeNote(fr, cur, j) {
    var n = el('div', 'pl-free');
    var code = cur.code, wd = j.withdraw, pend = j.change && j.change.pending;
    var step = function (head, body) { return '<li><b>' + head + '</b>' + body + '</li>'; };
    // 「^」の所だけで折る（「ください。」などだけが次の行に落ちない・「。」の後も同じ行に続ける。2026年12月28日 12時52分 Kenさん）
    var ph = function (t) { return t.split('^').map(function (x) { return '<span class="fr-w">' + x + '</span>'; }).join(''); };
    var use = ph(code + 'プランを^無料で^ご利用いただけます。');
    var yen = num(j.plans[CODES.indexOf(code)].priceYenTaxIncluded);
    var on = fr.until ? next1(fr.until) : null; // 無料が終わった次の日
    var h = '', foot = [];
    if (wd) h = step(day(wd.last) + 'まで', use);
    else if (!fr.until) h = step('期限なし', use + '<br>' + ph('終了する場合は、^7日前までに^お知らせします。'));
    else {
      h = step(day(fr.until) + 'まで', use) + step(day(on) + 'から',
        fr.keep && !pend ? ph(yen + '円/月（税込）で、^' + code + 'プランを^継続して^ご利用いただけます。^お支払いは' + shortDate(on) + 'からです。')
          : pend && pend !== 'FREE' ? ph(pend + 'プランに^変わります。')
          : ph('FREEプランに^変わります。^料金はかかりません。'));
      if (fr.keep && !pend) foot.push(ph('継続しない場合は、^' + shortDate(fr.until) + 'までに、^下の表の^「FREE」の列の^「変更する」を^押してください。^料金はかかりません。'));
    }
    // 予約枠と作成できる量は、無料の間も毎月新しくなる
    if (!wd && (!on || cur.nextRenewal < on)) foot.push(ph('予約枠と^作成できる量は、^' + shortDate(cur.nextRenewal) + 'に^新しくなります。'));
    n.innerHTML = '<ul class="fr-steps">' + h + '</ul>' + (wd ? '<div class="pl-row"><b>退会する日</b><span class="nowrap">' + longDate(wd.on) + '</span></div>' : '');
    if (!wd && !pend && j.canPay && ymd(fr.keepFrom)) {
      var k = el('button', 'sheet-btn sheet-btn-primary', b(code + 'プランを^継続する'));
      k.type = 'button'; k.id = 'pl-keep';
      k.addEventListener('click', function () { openKeep(j.plans[CODES.indexOf(code)], fr); });
      n.appendChild(k);
    }
    foot.forEach(function (t) { n.appendChild(el('div', 'fr-foot', t)); });
    return n;
  }
  function next1(s) { return new Date(Date.parse(s) + 24 * 3600 * 1000).toISOString().slice(0, 10); }

  function table(plans, cur, j) {
    var trial = cur.code === 'TRIAL';
    var now = function (p) { return p.code === cur.code ? ' class="now"' : ''; };
    var t = el('table', 'pl-table');
    var h = '<colgroup><col class="k"><col class="p"><col class="p"><col class="p"><col class="p"></colgroup><thead><tr><th></th>' + plans.map(function (p, i) {
      return '<th' + now(p) + '>' + (p.code === cur.code ? '<span class="nw-tag">ご利用中</span>' : '') + '<span class="pl-badge b' + i + '">' + CODES[i] + '</span><span class="pl-price">' + num(p.priceYenTaxIncluded) + '円<wbr><span>/月</span></span>' +
        (p.priceYenTaxIncluded > 0 ? '<span class="pl-tax">（税込）</span>' : '') + '</th>';
    }).join('') + '</tr></thead><tbody>';
    ROWS.forEach(function (r) {
      if (r.sec) { h += '<tr class="sec"><td colspan="5">' + r.sec + '</td></tr>'; return; }
      h += '<tr class="d"><td class="k">' + w(r.k) + (r.s ? sub(r.s) : '') +
        (r.help ? '<button type="button" class="help-btn" id="pl-help-btn" aria-label="作成できる量の説明">？</button>' : '') + '</td>' +
        plans.map(function (p) { return '<td' + now(p) + '>' + r.f(p) + '</td>'; }).join('') + '</tr>';
      if (r.help) h += '<tr id="pl-help" hidden><td colspan="5" class="pl-help">画像を<wbr>使わずに<wbr>作成した<wbr>場合の<wbr>目安です。<wbr>画像の内容を<wbr>文に使う場合は、<wbr>画像の読み取りにも<wbr>AIの使用量（トークン）を<wbr>消費するため、<wbr>作成できる回数が<wbr>少なくなります。</td></tr>';
    });
    h += '<tr class="b"><td class="k">' + (trial ? 'プランの<wbr>お申し込み' : 'プランの<wbr>変更') + '</td>' + plans.map(function (p) {
      if (p.code === cur.code) return '<td' + now(p) + '><button type="button" class="pl-btn off" disabled>ご利用中</button></td>';
      if (trial && p.code === 'FREE') return '<td><button type="button" class="pl-btn" id="pl-apply"' + (cur.canApply ? '' : ' disabled') + '>申し込む</button></td>';
      if (j.withdraw || j.unpaid || (j.free && (j.free.soon || (p.code === 'FREE' && !j.free.keep)))) return '<td><button type="button" class="pl-btn" disabled>変更する</button></td>';
      if (j.change && j.change.checking) return '<td><button type="button" class="pl-btn off" disabled>確認中</button></td>';
      if (j.change && p.code === j.change.pending) return '<td><button type="button" class="pl-btn off" disabled>予定</button></td>';
      if (j.change) return '<td><button type="button" class="pl-btn" data-change="' + p.code + '">変更する</button></td>';
      if (j.canPay === true && p.code !== 'FREE') return '<td><button type="button" class="pl-btn" data-pay="' + p.code + '">' + (trial ? '申し込む' : '変更する') + '</button></td>';
      return '<td><button type="button" class="pl-btn off" disabled>準備中</button></td>';
    }).join('') + '</tr></tbody>';
    t.innerHTML = h;
    t.querySelector('#pl-help-btn').addEventListener('click', function () {
      helpOpen = !helpOpen;
      t.querySelector('#pl-help').hidden = !helpOpen;
      this.classList.toggle('on', helpOpen);
    });
    var a = t.querySelector('#pl-apply');
    if (a) a.addEventListener('click', openApply);
    // 画面を開いたまま日付が変わった時は、窓に出す日付・金額を読み直す
    var fresh = function (btn, today, usable, open) {
      if (busy) return;
      if (today === japanToday()) { open(j); return; }
      busy = true;
      btn.disabled = true;
      limit(MPAPI.get('/plan')).catch(function () { return { status: 0, json: {} }; }).then(function (r) {
        busy = false;
        btn.disabled = false;
        if (!document.body.contains(t)) return;
        if (r.status !== 200 || !r.json.ok || !valid(r.json)) { MP.notice('プランの情報を取得できませんでした。お手数ですが、もう一度お試しください。'); return; }
        if (!usable(r.json)) { MP.go('plan'); return; }
        j = r.json;
        open(j);
      });
    };
    Array.prototype.forEach.call(t.querySelectorAll('[data-pay]'), function (x) {
      var i = CODES.indexOf(x.getAttribute('data-pay'));
      x.addEventListener('click', function () { fresh(x, j.ifToday.today, function (n) { return n.canPay === true; }, function (n) { openPaid(n.plans[i], n); }); });
    });
    Array.prototype.forEach.call(t.querySelectorAll('[data-change]'), function (x) {
      var i = CODES.indexOf(x.getAttribute('data-change'));
      x.addEventListener('click', function () { fresh(x, j.change.today, function (n) { return !!n.change && n.current.code === j.current.code && n.change.pending === j.change.pending; }, function (n) { openChange(i, n); }); });
    });
    return t;
  }

  // ── 窓の部品 ──
  // 見出し。アイコンと文字を分け、2行目がアイコンの下に入らないようにする
  function heading(cls, icon, html) { return '<div class="' + cls + ' ic"><i>' + icon + '</i><span>' + b(html) + '</span></div>'; }
  // 「^」の所だけで折る
  function b(s) { return String(s).replace(/\^/g, '<wbr>'); }
  function day(s) { return '<span class="nowrap">' + shortDate(s) + '</span>'; }
  // foot：ボタンの所。中身が長くても、いつも窓の一番下に出したままにする（2026年12月25日 Kenさん）
  function openSheet(html, foot) {
    var wrap = el('div', 'sheet-wrap pl-sheet open', '<div class="sheet"><div class="sheet-handle"></div><div class="sheet-scroll">' + html + '</div><div class="sheet-foot">' + foot + '</div></div>');
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    document.body.appendChild(wrap);
    return wrap;
  }
  // 更新しない場合の案内。last：ご利用期間の最後の日
  function stopHtml(last) {
    return day(last) + b('までに、^次の^どちらかを^お選びください。<ul><li>プラン画面の^「FREEプランに^変更」<br>→ データは^残ります^（投稿履歴と^分析は^ご覧いただけなくなります）。</li><li>設定画面の^「退会」<br>→ データは^削除されます。</li></ul>') +
      '<button type="button" class="safe-b left" data-more="data">' + b('データの^取り扱いを^詳しく^見る') + '</button>';
  }
  // 「ご確認ください」の枠。項目の見せ方を同じ形にそろえる。items：[見出しのアイコン, 見出し, 中身, 目立たせるか]
  function checkBox(items, cap) {
    return '<div class="ck-cap">' + (cap || 'ご確認ください') + '</div><div class="ck">' + items.map(function (x) {
      return '<div' + (x[3] ? ' class="safe"' : '') + '>' + heading('ck-t', x[0], x[1]) + '<div class="ck-b">' + x[2] + '</div></div>';
    }).join('') + '</div>';
  }
  var INFO_LINK = '<button type="button" class="safe-b left" data-more="info">' + b('お預かりする情報と^守り方を^見る') + '</button>';
  var SAFE_CARD = ['🔒', 'カード情報は^お預かりしません', b('カード番号は、^Stripe（決済サービス）の^画面で^ご入力いただきます。^当社に^届くことはありません。') + INFO_LINK, true];
  var SAFE_PASS = ['🔒', 'パスワードは^お預かりしません', b('SNSの^連携は、^各SNSの^画面で^許可していただきます。^パスワードが^当社に^届くことはありません。') + INFO_LINK, true];
  function usItem(paid) {
    return ['🌐', '米国の^事業者への^送信', '<ul class="usl">' + b('<li>投稿文の^作成の^ため、^入力内容・^画像・^店舗情報を^OpenAI^（米国）に^送信します。</li><li>投稿・^データの^保存' + (paid ? '・^お支払い' : '') + 'の^ため、^必要な^情報を^X・^Meta・^Google' + (paid ? '・^Stripe' : '') + '^（いずれも^米国）に^送信します。</li>') + '</ul>', false];
  }
  var AGREE = '<div class="ap-links"><button type="button" data-doc="terms">📄 利用規約を<wbr>読む</button><button type="button" data-doc="privacy">🔒 プライ<wbr>バシー<wbr><span class="nowrap">ポリシーを読む</span></button></div>' +
    '<label class="ap-check"><input type="checkbox" id="pl-agree"><span>利用規約と<wbr>プライバシーポリシーに<wbr>同意します。</span></label>';
  // お申し込みの窓の下。左に「やめる」、右に進むボタン
  function applyFoot(okHtml) {
    return '<div class="pl-error center" id="pl-error" role="alert"></div><div class="ap-foot" id="pl-hint"></div>' +
      '<div class="sheet-two"><button type="button" class="sheet-btn sheet-btn-cancel" id="pl-no">やめる</button><button type="button" class="sheet-btn sheet-btn-primary" id="pl-ok" disabled>' + okHtml + '</button></div>';
  }
  // 窓・画面の中の「詳しく見る」と規約のボタン。d：{ last, next, xAllowed }（更新しない場合の説明に使う）
  function wire(box, d) {
    Array.prototype.forEach.call(box.querySelectorAll('[data-doc]'), function (x) { x.addEventListener('click', function () { openReader(x.getAttribute('data-doc')); }); });
    Array.prototype.forEach.call(box.querySelectorAll('[data-more]'), function (x) { x.addEventListener('click', function () { if (x.getAttribute('data-more') === 'info') openInfo(); else openData(d); }); });
  }
  function listHtml(title, items) { return '<div class="inf"><div class="inf-t">' + b(title) + '</div><ul>' + items.map(function (i) { return '<li>' + b(i) + '</li>'; }).join('') + '</ul></div>'; }
  function openMore(html) {
    var wrap = openSheet(html, '<button type="button" class="sheet-btn sheet-btn-primary" data-back>戻る</button>');
    wrap.querySelector('[data-back]').addEventListener('click', function () { wrap.remove(); });
    wrap.addEventListener('click', function (ev) { if (ev.target === wrap) wrap.remove(); });
  }
  function openInfo() {
    openMore(heading('sheet-title', '🔒', 'お預かりする情報と^守り方') +
      listHtml('お預かりしないもの', ['クレジットカードの^番号', 'LINE・^SNSの^パスワード']) +
      listHtml('お預かりするもの', ['LINEの^表示名と^ユーザーID', '店名・^業種・^地域・^所在地', 'メールアドレス', '求人の^連絡先（登録した^場合）', '投稿文・^画像・^予約の^内容', 'SNS連携の^許可（投稿などに^使う^合鍵）', 'お支払いの^契約番号^（有料プランの^方）']) +
      listHtml('守り方', ['通信は^すべて^暗号化しています。', '所在地・^メールアドレス・^求人の^連絡先・^SNS連携の^合鍵は、^暗号化して^保管しています。', 'SNSの^連携は、^設定画面から^いつでも^解除できます。']) +
      '<div class="ap-foot">' + b('詳しくは、^プライバシーポリシーを^ご覧ください。') + '</div>');
  }
  function openData(d) {
    var keep = ['店舗情報と^予約は、^そのまま^残ります。', 'これまでの^投稿履歴は、^今月と^過去12か月分を^保存します。^FREEプランの^間は^表示されませんが、^LITEプラン以上に^戻すと^ご覧いただけます。', 'FREEプランの^間に^投稿した分の^履歴は^残りません。', '分析は^ご利用^いただけなくなります。'];
    if (d.xAllowed) keep.push('Xの^連携は^解除されます。^' + day(d.next) + '^以降の^予約は、^Xには^投稿されません。');
    openMore(heading('sheet-title', '🗂️', '更新しない^場合の^データ') +
      '<div class="sheet-note pl-wrap">' + day(d.last) + b('までは、^今の^プランの^まま^ご利用^いただけます。^それまでは、^取り消しも^できます。') + '</div>' +
      listHtml('FREEプランに^変更した^場合', keep) +
      listHtml('退会した^場合', ['店舗情報・^予約・^投稿履歴・^分析データ・^画像・^SNS連携の^許可を、^' + day(d.next) + 'に^削除します。^削除した^データは^元に^戻せません。', day(d.next) + '^以降の^予約は^取り消されます。', 'SNSに^投稿済みの^投稿は、^SNSに^残ります。', '退会の^記録^（1年）や^お支払いの^記録^（7年）など、^一部の^情報は、^決められた^期間^保管します。']) +
      '<div class="ap-foot">' + b('詳しくは、^利用規約と^プライバシーポリシーを^ご覧ください。') + '</div>');
  }

  // ── お申し込みの前の、メールアドレスの確認（8-7。画面見本_メールアドレスの必須化_06 の①〜③を2026年12月31日 19時28分 Kenさん承認） ──
  // 「申し込む」→ アドレスの入力 → 確認メール → ボタンを押して戻る → お申し込みの窓。確認が済むまで申し込めない（処理の側でも断る）。
  var savedMail = ''; // 登録済みのアドレス（確認が済んでいれば、それ）
  var mailLeft = {}; // 確認メールをあと何回送れるか（{ left, next }）
  var mailUntil = 0; // 確認メールのボタンが使える時刻（0：まだ送れていない）
  var mailState = ''; // ''（未登録）・'yet'（確認がまだ）・'ok'
  var WAIT_KEY = 'mp_apply_plan'; // 確認の途中のプラン。メールを押すとブラウザに移り、開き直されることがあるので、端末に残す
  function waiting() {
    try {
      var v = JSON.parse(localStorage.getItem(WAIT_KEY) || 'null');
      return v && CODES.indexOf(v.plan) >= 0 && Date.now() - v.at < 25 * 3600 * 1000 ? v.plan : ''; // 確認メールの期限は24時間
    } catch (e) { return ''; }
  }
  function setWaiting(code) { try { if (code) localStorage.setItem(WAIT_KEY, JSON.stringify({ plan: code, at: Date.now() })); else localStorage.removeItem(WAIT_KEY); } catch (e) { /* 残せない時は、戻った後にもう一度「申し込む」を押してもらう */ } }
  var MAIL_OK = '<div class="form-group"><div class="form-label">連絡先メールアドレス</div><div class="mail-okd"><span data-mail></span><b>✅ 確認済み</b></div></div>';
  function putMail(box) { var e = box.querySelector('[data-mail]'); if (e) e.textContent = savedMail; }
  // お申し込み済みで確認がまだの人には、有料プランへの変更・お支払いの窓を開かない（下のプランと退会は止めない）
  function mailFirst(code) {
    if (mailState === 'ok') return false;
    if (MP.planCode() === 'TRIAL') askMail(code);
    else MP.notice('メールアドレスの確認をお願いします。確認が完了すると、まるっとポストをご利用いただけます。');
    return true;
  }
  function askMail(code, edit) {
    if (mailState === 'yet' && !edit) { // ほかの端末で確認が済んでいることがあるので、読み直してから出す
      if (busy) return;
      busy = true;
      limit(MPAPI.get('/plan')).catch(function () { return { status: 0, json: {} }; }).then(function (r) {
        busy = false;
        if (MP.current().screen !== 'plan' || document.querySelector('.pl-sheet')) return;
        if (r.status === 503 && r.json.maintenance) return;
        if (r.status === 200 && r.json.ok && r.json.emailState === 'ok') { setWaiting(code); MP.go('plan'); return; }
        mailUntil = r.status === 200 && r.json.ok ? r.json.emailUntil || 0 : mailUntil;
        if (r.status === 200 && r.json.ok) mailLeft = r.json.emailLeft || {};
        mailWait(code, mailUntil);
      });
      return;
    }
    var wrap = openSheet(heading('sheet-title', '✉️', 'メールアドレスの^確認') + '<div class="sheet-note pl-wrap left">お申し込みの前に、メールアドレスの確認をお願いします。</div>' + MPMail.FIELD,
      '<div class="pl-error center" id="pl-error" role="alert"></div><div class="sheet-two"><button type="button" class="sheet-btn sheet-btn-cancel" id="pl-no">やめる</button><button type="button" class="sheet-btn sheet-btn-primary" id="pl-ok">確認メールを<wbr>送信する</button></div>');
    var close = function () { if (!busy) wrap.remove(); };
    wrap.querySelector('#pl-no').addEventListener('click', close);
    wrap.addEventListener('click', function (ev) { if (ev.target === wrap) close(); });
    var input = wrap.querySelector('input');
    input.value = savedMail;
    wrap.querySelector('#pl-ok').addEventListener('click', function () {
      if (busy) return;
      busy = true;
      showError(wrap, '');
      MPMail.send(input, this).then(function (r) {
        busy = false;
        if (r.error) { showError(wrap, r.error); return; }
        if (!r.state) return; // メンテナンス・利用停止（覆いは app.js が出す）
        savedMail = r.to; mailState = r.state === 'change' ? 'ok' : r.state;
        setWaiting(code);
        wrap.remove();
        if (mailState === 'ok') { MP.go('plan'); return; }
        mailUntil = r.sent ? r.until : 0;
        mailLeft = r.more || {};
        mailWait(code, mailUntil);
        if (!r.sent) MP.notice(r.why);
      });
    });
  }
  var mailSheet = null;
  function mailWait(code, until, again) { // 残りの回数は mailLeft
    setWaiting(code);
    var v = MPMail.waitView(until, 'お申し込みいただけます。', '', again, mailLeft);
    var wrap = mailSheet = openSheet(heading('sheet-title', v.icon, v.title) + v.html, '<button type="button" class="sheet-btn sheet-btn-cancel" id="pl-close">閉じる</button>');
    putMail(wrap);
    MPMail.watch(function () { return document.body.contains(wrap); }, checkMail);
    wrap.querySelector('[data-again]').addEventListener('click', function () { MPMail.resend(this, checkMail, function (t, more) { mailUntil = t; mailLeft = more || {}; if (document.body.contains(wrap)) { wrap.remove(); mailWait(code, t, true); } }, function (more) { mailLeft = more || {}; if (document.body.contains(wrap)) { wrap.remove(); mailWait(code, mailUntil); } }); });
    wrap.querySelector('[data-edit]').addEventListener('click', function () { wrap.remove(); askMail(code, true); });
    wrap.querySelector('#pl-close').addEventListener('click', function () { wrap.remove(); });
    wrap.addEventListener('click', function (ev) { if (ev.target === wrap) wrap.remove(); });
  }
  // メールのボタンを押して戻ってきた時：済んでいれば、お申し込みの窓へ進む（build が開く）
  function checkMail() {
    if (busy) return;
    limit(MPAPI.get('/plan')).then(function (r) {
      if (r.status !== 200 || !r.json.ok || MP.current().screen !== 'plan' || r.json.emailState !== 'ok') return;
      if (mailSheet) { mailSheet.remove(); mailSheet = null; }
      if (!document.querySelector('.pl-sheet')) MP.go('plan');
    });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || mailState === 'ok' || !waiting() || MP.current().screen !== 'plan' || MP.planCode() !== 'TRIAL') return;
    if ((mailSheet && document.body.contains(mailSheet)) || !document.querySelector('.pl-sheet')) checkMail();
  });
  window.MPPlan = Object.freeze({ waiting: waiting });

  // ── お申し込みの窓（同意のチェック・押せる／押せない・失敗の知らせは、無料と有料で同じ） ──
  // okHtml：押すボタンの文字。send()：押した時。済んだら true、窓に出す知らせがある時は文字を返す
  // hint：同意した後に、ボタンの上に出す短い案内
  function applySheet(html, okHtml, busyText, hint, d, send) {
    var wrap = openSheet(html, applyFoot(okHtml));
    var q = function (id) { return wrap.querySelector('#' + id); };
    var close = function () { if (!busy) wrap.remove(); };
    var draw = function () {
      q('pl-ok').disabled = busy || !q('pl-agree').checked;
      q('pl-ok').innerHTML = busy ? busyText : okHtml;
      q('pl-hint').innerHTML = q('pl-agree').checked ? hint : b('同意に^チェックを^入れると、^お進み^いただけます。');
      q('pl-agree').disabled = busy;
      q('pl-no').disabled = busy;
    };
    putMail(wrap);
    q('pl-agree').addEventListener('change', draw);
    draw();
    q('pl-no').addEventListener('click', close);
    wrap.addEventListener('click', function (ev) { if (ev.target === wrap) close(); });
    wire(wrap, d);
    q('pl-ok').addEventListener('click', function () {
      if (busy || !q('pl-agree').checked) return;
      busy = true;
      q('pl-error').classList.remove('show');
      draw();
      send().catch(function () { return 'お申し込みできませんでした。お手数ですが、もう一度お試しください。'; }).then(function (msg) {
        busy = false;
        if (msg === true) { wrap.remove(); return; }
        if (msg) { q('pl-error').textContent = msg; q('pl-error').classList.add('show'); }
        draw();
      });
    });
    return wrap;
  }
  function failText(r) { return r.json.message || (r.status === 0 ? '通信エラーが発生しました。お手数ですが、もう一度お試しください。' : 'お申し込みできませんでした。お手数ですが、時間をおいて、もう一度お試しください。'); }

  function openApply() {
    if (busy || document.querySelector('.pl-sheet')) return;
    if (mailFirst('FREE')) return;
    var today = shortDate(japanToday()); // 端末の時刻から（始まりの日は処理が決める）
    applySheet(heading('sheet-title', '📄', 'FREEプランの^お申し込み') +
      '<div class="sheet-note pl-wrap left">' + b('本日^<span class="nowrap">（' + today + '）</span>から^ご利用^いただけます。') + '<br><span class="nowrap">料金はかかりません。</span><wbr><span class="nowrap">カードの登録も不要です。</span></div>' + MAIL_OK +
      checkBox([SAFE_PASS, usItem(false)]) + AGREE, 'FREEプランを<wbr>申し込む', 'お申し込み中です…', '', null, function () {
      return limit(MPAPI.post('/plan/apply', { plan: 'FREE', agree: true })).then(function (r) {
        if (r.status === 200 && r.json.ok) return r.json.current;
        if (r.status === 503 && r.json.maintenance) { MP.showCover('maintenance', r.json.message); return ''; }
        // 答えが届かなかった・すでに済んでいる時は、今の状態を読んで決める（二重のお申し込みにはならない）
        return limit(MPAPI.get('/plan')).then(function (g) {
          return g.status === 200 && g.json.ok && g.json.current && g.json.current.code !== 'TRIAL' ? g.json.current : failText(r);
        });
      }).then(function (cur) {
        if (!cur || typeof cur === 'string') return cur;
        return limit(MPAPI.quietMe()).then(function () { setTimeout(function () { openDone(cur); }, 0); return true; });
      });
    });
  }

  // ── 有料プランのお申し込み（作る順番の6-2。画面見本_有料プラン_05 を2026年12月25日 Kenさん承認） ──
  // 支払いはブラウザの Stripe の画面。プランを切り替えるのは処理の側だけで、この画面は「済んだか」を聞くだけ。
  var paying = null; // 支払いの画面を開いている間：{ plan, trial, wrap, shown }
  function openPaid(p, j) {
    if (busy || document.querySelector('.pl-sheet')) return;
    if (mailFirst(p.code)) return;
    var trial = j.current.code === 'TRIAL';
    var d = { last: j.ifToday.last, next: j.ifToday.next, xAllowed: p.xAllowed };
    applySheet(heading('sheet-title', '📄', p.code + (trial ? 'プランの^お申し込み' : 'プランへの^変更')) +
      '<div class="ap-list"><div><b>料金</b><span class="big">' + num(p.priceYenTaxIncluded) + '円/月<wbr>（税込）</span></div>' +
      row('お支払い', b('クレジットカード^（本日と、^毎月の^更新日）')) +
      row('ご利用期間', b('本日^<span class="nowrap">（' + shortDate(j.ifToday.today) + '）</span>から^1か月' + (trial ? '' : '^<span class="nowrap">（お支払い後、</span>^すぐに^変更されます）'))) +
      row('次回更新日', day(d.next) + b('^（以降、^毎月^自動で^更新）')) +
      row('返金', b('恐れ入りますが、^途中で^プランの^変更や^退会をされた^場合も、^返金はいたしかねます。')) + '</div>' +
      (trial ? MAIL_OK : '') +
      checkBox((j.free ? [['🎁', '無料期間', b('お支払いが^完了すると、^無料期間は^終了します。^本日から^料金が^かかります。'), false]] : []).concat([['📅', '更新しない場合', stopHtml(d.last), false], SAFE_CARD, usItem(true)])) + AGREE,
      '💳 お支払いへ進む', '準備しています…', b('ブラウザで^Stripeの^画面が^開きます。'), d, function () { return goPay({ plan: p, trial: trial, sure: !!j.free }); });
  }
  // 無料の後も継続する：料金は、無料期間の終わりの翌日から（本日は0円）
  function openKeep(p, fr) {
    if (busy || document.querySelector('.pl-sheet') || mailFirst(p.code)) return;
    var on = fr.keepFrom, last = ymd(on), d = { last: prev1(oneMonth(on)), next: oneMonth(on), xAllowed: p.xAllowed };
    if (!last) return;
    applySheet(heading('sheet-title', '📄', p.code + 'プランの^継続の^お申し込み') +
      '<div class="ap-list"><div><b>料金</b><span class="big">' + num(p.priceYenTaxIncluded) + '円/月<wbr>（税込）</span></div>' +
      row('お支払い', b('クレジットカード^（') + day(on) + b('と、^毎月の^更新日）') + '<br>' + b('本日の^お支払いは^ありません。')) +
      row('無料期間', day(fr.until) + b('まで^（変わりません）')) +
      row('ご利用期間', day(on) + b('から^1か月^（以降、^毎月^自動で^更新）')) +
      row('返金', b('恐れ入りますが、^途中で^プランの^変更や^退会をされた^場合も、^返金はいたしかねます。')) + '</div>' +
      checkBox([['📅', '継続しない場合', stopHtml(fr.until), false], SAFE_CARD, usItem(true)]) + AGREE,
      '💳 カードの<wbr>登録へ<wbr>進む', '準備しています…', b('ブラウザで^Stripeの^画面が^開きます。'), d, function () { return goPay({ plan: p, trial: false, sure: true, keep: on }); });
  }
  function prev1(s) { return new Date(Date.parse(s) - 24 * 3600 * 1000).toISOString().slice(0, 10); }
  function oneMonth(s) { var p = ymd(s), last = new Date(Date.UTC(p.y, p.m + 1, 0)).getUTCDate(); return new Date(Date.UTC(p.y, p.m, Math.min(p.d, last))).toISOString().slice(0, 10); }
  // 支払いの画面を用意して開く。答え：true（開いた・もう済んでいた）／出す知らせ
  function goPay(t) {
    return limit(MPAPI.post('/plan/checkout', t.keep ? { plan: t.plan.code, agree: true, keep: t.keep } : { plan: t.plan.code, agree: true })).then(function (r) {
      if (r.status === 200 && r.json.ok && r.json.done) {
        setTimeout(function () { finishPay(r.json.current, t.keep); }, 0);
        return true;
      }
      if (r.status === 200 && r.json.ok && /^https:\/\/checkout\.stripe\.com\//.test(r.json.url || '')) {
        liff.openWindow({ url: r.json.url, external: true });
        paying = { plan: t.plan, trial: t.trial, wrap: null, sure: t.sure, keep: t.keep };
        setTimeout(function () { showPaying(); }, 0);
        return true;
      }
      if (r.status === 503 && r.json.maintenance) { MP.showCover('maintenance', r.json.message); return ''; }
      return failText(r);
    });
  }
  function swap(html, foot) {
    if (paying.wrap) paying.wrap.remove();
    paying.wrap = openSheet(html, foot);
    return paying.wrap;
  }
  function endPay() {
    if (paying && paying.wrap) paying.wrap.remove();
    paying = null;
  }
  function showPaying() {
    if (!paying) return;
    var wrap = swap(heading('sheet-title', '💳', 'お支払いの^画面を^開きました') +
      '<div class="sheet-note pl-wrap">' + b('お支払いが^完了すると、^プランは^自動で^変更されます。') + '</div>', '<div class="pl-error center" id="pl-error" role="alert"></div>' +
      '<button type="button" class="sheet-btn sheet-btn-primary" id="pl-check">お支払いの<wbr>状況を<wbr>確認する</button><button type="button" class="sheet-btn sheet-btn-cancel" id="pl-close">閉じる</button>');
    wrap.querySelector('#pl-check').addEventListener('click', checkPay);
    wrap.querySelector('#pl-close').addEventListener('click', function () { if (!busy) { endPay(); MP.go('plan'); } });
  }
  function showUnpaid() {
    var wrap = swap(heading('sheet-title', '－', 'お支払いは^完了していません') +
      '<div class="sheet-note pl-wrap">' + b('プランは^変わっていません。^お申し込みを^続ける^場合は、^もう一度^お支払いへ^お進みください。') + '</div>', '<div class="pl-error center" id="pl-error" role="alert"></div>' +
      '<button type="button" class="sheet-btn sheet-btn-primary" id="pl-check">💳 お支払いへ進む</button><button type="button" class="sheet-btn sheet-btn-cancel" id="pl-close">やめる</button>');
    var go = wrap.querySelector('#pl-check');
    go.addEventListener('click', function () {
      if (busy) return;
      busy = true;
      go.disabled = true;
      go.textContent = '準備しています…';
      goPay(paying).catch(function () { return 'お支払いの画面を開けませんでした。お手数ですが、もう一度お試しください。'; }).then(function (msg) {
        busy = false;
        if (msg === true) { wrap.remove(); return; }
        go.disabled = false;
        go.textContent = '💳 お支払いへ進む';
        payError(msg);
      });
    });
    wrap.querySelector('#pl-close').addEventListener('click', function () { if (!busy) { endPay(); MP.go('plan'); } });
  }
  function payError(msg) {
    var e = paying && paying.wrap && paying.wrap.querySelector('#pl-error');
    if (!e) return;
    e.textContent = msg || '';
    e.classList.toggle('show', !!msg);
  }
  // 支払いが済んだかを処理に聞く（ボタンを押した時・ブラウザから戻ってきた時）
  function checkPay() {
    if (busy || !paying || !paying.wrap) return;
    var mine = paying.wrap;
    var btn = mine.querySelector('#pl-check');
    if (!btn) return;
    var label = btn.innerHTML;
    busy = true;
    btn.disabled = true;
    btn.textContent = '確認しています…';
    payError('');
    limit(MPAPI.post('/plan/checkout/check', {})).catch(function () { return { status: 0, json: {} }; }).then(function (r) {
      busy = false;
      if (!paying || paying.wrap !== mine) return;
      btn.disabled = false;
      btn.innerHTML = label;
      if (r.status === 503 && r.json.maintenance) { endPay(); MP.showCover('maintenance', r.json.message); return; }
      if (r.status !== 200 || !r.json.ok || !r.json.current) {
        payError(r.status === 429 && r.json.message ? r.json.message : 'お支払いの状況を確認できませんでした。お手数ですが、もう一度お試しください。');
        return;
      }
      if (r.json.state === 'rejected') { showRejected(); return; }
      // sure：無料でご利用中の人は、もう有料プランの名前になっているので、済んだかは state だけで決める
      if (paying.sure ? r.json.state === 'done' : ['LITE', 'STANDARD', 'PRO'].indexOf(r.json.current.code) >= 0) { finishPay(r.json.current, paying.keep); return; }
      showUnpaid();
    });
  }
  // 二重のお申し込みなどで、今回の分を取り消した時
  function showRejected() {
    var wrap = swap(heading('sheet-title', '⚠️', 'お申し込みを^取り消しました') +
      '<div class="sheet-note pl-wrap">' + b('恐れ入りますが、この^アカウントでは、^今回の^お申し込みを^承ることができませんでした。^お支払いいただいた^分は、^運営で^確認のうえ、^返金いたします。') + '</div>',
      '<button type="button" class="sheet-btn sheet-btn-cancel" id="pl-close">閉じる</button>');
    wrap.querySelector('#pl-close').addEventListener('click', function () { endPay(); MP.go('plan'); });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') checkPay();
  });
  function finishPay(cur, keep) {
    endPay();
    if (busy) return;
    busy = true;
    limit(MPAPI.quietMe()).catch(function () {}).then(function () {
      busy = false;
      if (!keep) { openDone(cur); return; }
      MP.go('plan'); MP.notice('お申し込みが完了しました。\n無料期間の終了後も、' + cur.code + 'プランを継続してご利用いただけます。お支払いは' + shortDate(keep) + 'からです。');
    });
  }

  // 済んだ時の窓。上の帯がまだ古い時は、読み直してから移る
  function openDone(cur) {
    var started = cur.period && cur.period.start === japanToday();
    var next = cur.nextRenewal;
    var paid = cur.code !== 'FREE';
    // すでに有料プランだった時（ほかの端末で済んでいたなど）は、窓は出さずに画面だけ新しくする
    if (CODES.indexOf(cur.code) < 0 || (paid && !started)) { MP.go('plan'); return; }
    var wrap = openSheet(heading('sheet-title', '✅', cur.code + 'プランの^お申し込みが^完了しました。') +
      '<div class="sheet-note pl-wrap">' + b((started ? '本日から^ご利用^いただけます。' : 'ご利用^いただけます。') + (next ? '^次回更新日は^' + day(next) + 'です。' : '')) + '</div>' +
      (paid ? checkBox([['📅', '更新しない場合', stopHtml(cur.period.end), false]]) : ''),
      '<button type="button" class="sheet-btn sheet-btn-primary" id="pl-go">📝 投稿文を<wbr>作成する</button><button type="button" class="sheet-btn sheet-btn-cancel" id="pl-close">閉じる</button>');
    if (paid) wire(wrap, { last: cur.period.end, next: next, xAllowed: cur.code !== 'LITE' });
    var leave = function (screen) {
      if (busy) return;
      busy = true;
      var ready = MP.planCode() !== cur.code ? limit(MPAPI.quietMe()) : Promise.resolve();
      ready.then(function () {
        busy = false;
        wrap.remove();
        // 上の帯をまだ新しくできない時は、前のプランの画面に見えてしまうため、プラン画面に残る
        if (MP.planCode() !== cur.code && screen !== 'plan') {
          MP.go('plan');
          MP.notice('お申し込みは完了しています。\n情報を読み込めなかったため、お手数ですが、右上の「🔄 更新」を押してください。');
          return;
        }
        MP.go(screen);
      });
    };
    wrap.querySelector('#pl-go').addEventListener('click', function () { leave('textgen'); });
    wrap.querySelector('#pl-close').addEventListener('click', function () { leave('plan'); });
  }

  // ── プランの変更（作る順番の6-3。画面見本_プラン変更_01 を2026年12月25日 Kenさん承認） ──
  // 上のプランへ：登録済みのカードですぐ払う（支払いの画面は開かない）。下のプランへ：次回更新日に切り替わる予定。
  // 切り替えるのも、払えたかを決めるのも処理の側だけ。金額は処理が計算した物を出し、押した時に同じ金額かを処理が確かめる。
  function row(k, v) { return '<div><b>' + k + '</b><span>' + v + '</span></div>'; }
  function nw(s) { return '<span class="nowrap">' + s + '</span>'; }
  // hint：ボタンの上の案内。under：ボタンの下の案内（取り消しできること。2026年12月26日 Kenさん）
  function twoFoot(no, ok, hint, under) {
    return '<div class="pl-error center" id="pl-error" role="alert"></div><div class="ap-foot">' + b(hint || '') + '</div><div class="sheet-two"><button type="button" class="sheet-btn sheet-btn-cancel" id="pl-no">' + no + '</button><button type="button" class="sheet-btn sheet-btn-primary" id="pl-ok">' + b(ok) + '</button></div>' + (under ? '<div class="ap-foot under">' + b(under) + '</div>' : '');
  }
  function showError(wrap, msg) { var e = wrap.querySelector('#pl-error'); if (e) { e.textContent = msg || ''; e.classList.toggle('show', !!msg); } }

  function openChange(i, j) {
    if (busy || document.querySelector('.pl-sheet')) return;
    var p = j.plans[i];
    var now = j.plans[CODES.indexOf(j.current.code)];
    if (j.change.up[p.code]) openUp(p, now, j.change); else openDown(p, now, j.change, !!j.free);
  }
  function openUp(p, now, c) {
    if (mailFirst(p.code)) return;
    var q = c.up[p.code];
    var pay = num(q.amount) + '円';
    var d = { last: c.ifUp.last, next: c.ifUp.next, xAllowed: p.xAllowed };
    var wrap = openSheet(heading('sheet-title', '📄', p.code + 'プランへの^変更') +
      '<div class="ch-pay"><div><span>' + b(p.code + 'プラン^1か月分') + '</span><b>' + num(q.price) + '円</b></div>' + (q.credit > 0 ? '<div><span>' + b(now.code + 'プランの^残り' + q.restDays + '日分') + '</span><b>−' + num(q.credit) + '円</b></div>' : '') +
      '<div class="sum"><span>' + b('本日の^お支払い^（税込）') + '</span><b>' + pay + '</b></div></div>' +
      (q.credit > 0 ? '<div class="ap-foot">' + b('残り' + q.restDays + '日分は、^お支払い済みの^' + num(now.priceYenTaxIncluded) + '円を^日割りで^計算し、^差し引きます。') + '</div>' : '') +
      '<div class="ap-list">' + row('お支払い', b('登録済みの^クレジットカード')) +
      row('変更される日', '本日' + nw('（' + shortDate(c.today) + '）') + b('^お支払い後^すぐ')) +
      row('ご利用期間', nw(shortDate(c.today) + '〜') + '<wbr>' + nw(shortDate(d.last))) +
      row('次回更新日', day(d.next) + b('^（以降、^毎月^' + num(q.price) + '円で^自動更新）')) +
      row('返金', b('恐れ入りますが、^途中で^プランの^変更や^退会をされた^場合も、^返金はいたしかねます。')) + '</div>' +
      checkBox((c.pending ? [['🔁', 'プラン変更の^予定', b('予定していた^' + c.pending + 'プランへの^変更は^取り消されます。'), false]] : []).concat([
        ['🗓️', '予約枠と^作成できる量', b('本日から、^予約枠' + num(p.slots) + '件・^作成できる量100%で^始まります。^本日以降の^予約は、^新しい^予約枠に^数えます。'), false],
        ['📅', '更新しない場合', stopHtml(d.last), false]])),
      twoFoot('やめる', pay + 'を^支払って^変更する', '登録済みの^カードで、^すぐに^お支払いします。'));
    wire(wrap, d);
    changeButtons(wrap, { plan: p.code, today: c.today, amount: q.amount }, 'お支払い中です…');
  }
  // 下のプランにすると使えなくなる機能（プランの表の ROWS と同じ区切り）
  function lostFeatures(from, to) {
    var a = CODES.indexOf(from);
    var t = CODES.indexOf(to);
    var free = to === 'FREE';
    var out = free ? ['投稿履歴', '投稿の^削除', '分析'] : [];
    if (a === 3 && t < 3 && !free) out.push('初速スコア', '投稿後3・6時間の^分析', 'レポートの^比較と^合算');
    if (a >= 2 && t < 2) { if (!free) out.push('投稿平均との^比較', '目的別の^反応'); out.push('コメントの^確認と^まとめ'); }
    return out;
  }
  function openDown(p, now, c, noFee) { // noFee：無料でご利用中（「次回更新日」とは書かない）
    var free = p.code === 'FREE';
    var d = { last: c.last, next: c.next, xAllowed: now.xAllowed };
    var li = function (k, x, y, u) { return '<li>' + b(k + '：^' + x + u + '^ → ^' + y + u) + '</li>'; };
    var items = [['🗓️', '予約枠と^作成できる量', '<ul>' + li('予約枠', num(now.slots), num(p.slots), '件') + li('作成できる量', '約' + num(now.generations), '約' + num(p.generations), '回分') +
      (now.commentsPerPeriod && p.commentsPerPeriod ? li('コメントを^確認する^上限', '月' + num(now.commentsPerPeriod), '月' + num(p.commentsPerPeriod), '件') : '') + '</ul>', false]];
    if (now.xAllowed && !p.xAllowed) items.push(['🔗', 'Xの^連携と^予約', b('連携は^解除されます。^') + day(d.next) + b('以降の^予約は^残りますが、^Xには^投稿されません。'), false]);
    items.push(['📊', 'ご利用いただけなくなる^機能', b(lostFeatures(now.code, p.code).join('・^')), false]);
    if (free) items.push(['🗂️', 'データ', b('店舗情報・^予約・^これまでの^投稿履歴は^残ります。') + '<button type="button" class="safe-b left" data-more="data">' + b('データの^取り扱いを^詳しく^見る') + '</button>', false]);
    var wrap = openSheet(heading('sheet-title', '📄', p.code + 'プランへの^変更') +
      '<div class="ap-list">' + row('変更される日', day(d.next) + (noFee ? '' : b('^（次回更新日）'))) + row('それまで', b(now.code + 'プランの^まま^ご利用^いただけます。')) +
      (free ? row('お支払い', b('次回からの^お支払いは^ありません。')) : row('お支払い', b('本日の^お支払いは^ありません。')) + row('変更後の料金', b(num(p.priceYenTaxIncluded) + '円/月^（税込）'))) + '</div>' +
      checkBox(items, day(d.next) + b('から^変わること')), twoFoot('やめる', p.code + 'プランに^変更する', '', nw(shortDate(d.last)) + 'まで、^取り消しできます。'));
    wire(wrap, d);
    changeButtons(wrap, { plan: p.code, today: c.today }, '変更しています…');
  }
  function openCancelChange(j) {
    if (busy || document.querySelector('.pl-sheet')) return;
    var c = j.change;
    var now = j.plans[CODES.indexOf(j.current.code)];
    var wrap = openSheet(heading('sheet-title', '↩️', c.pending + 'プランへの^変更を^取り消しますか？') +
      '<div class="sheet-note pl-wrap">' + b(now.code + 'プランの^まま、^') + day(c.next) + b('に^更新します^（' + num(now.priceYenTaxIncluded) + '円）。') + '</div>', twoFoot('戻る', 'プラン変更を^取り消す'));
    changeButtons(wrap, { plan: '', today: c.today }, 'プラン変更を取り消しています…');
  }
  // 確認の窓の2つのボタン
  function changeButtons(wrap, body, busyText) {
    var ok = wrap.querySelector('#pl-ok');
    var no = wrap.querySelector('#pl-no');
    var label = ok.innerHTML;
    var close = function () { if (!busy) wrap.remove(); };
    no.addEventListener('click', close);
    wrap.addEventListener('click', function (ev) { if (ev.target === wrap) close(); });
    ok.addEventListener('click', function () { sendChange(wrap, ok, no, label, busyText, body); });
  }
  // 押すたびに新しい番号を付ける。答えが届かなかった時は、この番号で「済んだか」を聞く
  function newId() {
    var a = crypto.getRandomValues(new Uint8Array(16));
    a[6] = (a[6] & 15) | 64;
    a[8] = (a[8] & 63) | 128;
    return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  }
  function sendChange(wrap, ok, no, label, busyText, base) {
    if (busy) return;
    busy = true;
    var body = { plan: base.plan, today: base.today, amount: base.amount, id: newId() };
    var sentAt = Date.now();
    ok.disabled = no.disabled = true;
    ok.textContent = busyText;
    showError(wrap, '');
    limit(MPAPI.post('/plan/change', body)).catch(function () { return { status: 0, json: {} }; }).then(function (r) {
      busy = false;
      if (r.status === 503 && r.json.maintenance) { wrap.remove(); MP.showCover('maintenance', r.json.message); return; }
      if (r.status === 200 && r.json.ok) { wrap.remove(); changeResult(r.json, body, sentAt); return; }
      // 答えが届かなかった時は、済んだかもしれない。「できませんでした」とは出さずに確かめてもらう
      if (r.status === 0 || (r.status >= 500 && !r.json.error)) { wrap.remove(); openChecking(body, sentAt); return; }
      if (r.status === 409 && r.json.error === 'changed') { wrap.remove(); MP.go('plan'); MP.notice(r.json.message); return; }
      ok.disabled = no.disabled = false;
      ok.innerHTML = label;
      showError(wrap, r.json.message || 'プランを変更できませんでした。お手数ですが、時間をおいて、もう一度お試しください。');
    });
  }
  function changeResult(x, body, sentAt) {
    if (x.state === 'done') { afterChange(x); return; }
    if (x.state === 'card') { openCardFailed(body); return; }
    if (x.id) body.id = x.id; // ほかの変更の途中だった時は、そちらを確かめる
    openChecking(body, sentAt);
  }
  function openCardFailed(body) {
    var wrap = openSheet(heading('sheet-title', '⚠️', 'お支払いが^できませんでした') +
      '<div class="sheet-note pl-wrap">' + b('プランは^変わっていません。^カードの^有効期限や^ご利用限度額を^ご確認の^うえ、^もう一度^お試しください。') + '</div>',
      '<div class="pl-error center" id="pl-error" role="alert"></div><button type="button" class="sheet-btn sheet-btn-primary" id="pl-ok">' + b('もう一度^お支払いする') + '</button><button type="button" class="sheet-btn sheet-btn-cancel" id="pl-card">' + b('お支払い方法を^変更する') + '</button><button type="button" class="sheet-btn sheet-btn-cancel" id="pl-no">閉じる</button>');
    changeButtons(wrap, body, 'お支払い中です…');
    wrap.querySelector('#pl-card').addEventListener('click', function () { if (!busy) MPCard.change(this); });
  }
  // 済んだか分からない時（通信が切れたなど）。払えているかもしれないので、処理に確かめてもらう
  function openChecking(body, sentAt) {
    var up = body.amount !== undefined;
    var wrap = openSheet(heading('sheet-title', '⏱', up ? 'お支払いを^確認できませんでした' : '変更を^確認できませんでした') +
      '<div class="sheet-note pl-wrap">' + b('通信が^途切れたため、^' + (up ? 'お支払い' : '変更') + 'が^完了しているか^確認できませんでした。^お手数ですが、^下の^ボタンで^ご確認ください。') + '</div>',
      '<div class="pl-error center" id="pl-error" role="alert"></div><button type="button" class="sheet-btn sheet-btn-primary" id="pl-check">状況を確認する</button><button type="button" class="sheet-btn sheet-btn-cancel" id="pl-close">閉じる</button>');
    var go = wrap.querySelector('#pl-check');
    wrap.querySelector('#pl-close').addEventListener('click', function () { if (!busy) { wrap.remove(); MP.go('plan'); } });
    go.addEventListener('click', function () {
      if (busy) return;
      busy = true;
      go.disabled = true;
      go.textContent = '確認しています…';
      showError(wrap, '');
      limit(MPAPI.post('/plan/change/check', { id: body.id, waited: Date.now() - sentAt })).catch(function () { return { status: 0, json: {} }; }).then(function (r) {
        busy = false;
        go.disabled = false;
        go.textContent = '状況を確認する';
        if (r.status === 503 && r.json.maintenance) { wrap.remove(); MP.showCover('maintenance', r.json.message); return; }
        var x = r.json;
        if (r.status !== 200 || !x.ok) { showError(wrap, r.status === 429 && x.message ? x.message : '確認できませんでした。お手数ですが、もう一度お試しください。'); return; }
        if (x.state === 'checking') { showError(wrap, 'まだ確認が取れていません。お手数ですが、3分ほどおいて、もう一度お試しください。'); return; }
        wrap.remove();
        if (x.state === 'done') { afterChange(x); return; }
        if (x.state === 'card') { openCardFailed(body); return; }
        openNotChanged(up);
      });
    });
  }
  function openNotChanged(up) {
    var wrap = openSheet(heading('sheet-title', '－', up ? 'お支払いは^完了していません' : 'プランは^変わっていません') +
      '<div class="sheet-note pl-wrap">' + b((up ? 'プランは^変わっていません。^' : '') + '変更する^場合は、^もう一度^プラン画面から^お進みください。') + '</div>', '<button type="button" class="sheet-btn sheet-btn-primary" id="pl-close">閉じる</button>');
    wrap.querySelector('#pl-close').addEventListener('click', function () { wrap.remove(); MP.go('plan'); });
  }
  // 済んだ後：上の帯と後ろのプラン画面を新しくしてから、窓を出す
  function afterChange(x) {
    busy = true;
    limit(MPAPI.quietMe()).catch(function () {}).then(function () {
      busy = false;
      MP.go('plan');
      if (x.kind === 'cancel') { MP.notice('プラン変更を取り消しました。'); return; }
      var up = x.kind === 'up';
      var wrap = up
        ? openSheet(heading('sheet-title', '✅', x.current.code + 'プランへの^変更が^完了しました。') +
          '<div class="sheet-note pl-wrap">' + b('本日の^お支払いは^' + num(x.amount) + '円です。^次回更新日は^') + day(x.current.nextRenewal) + 'です。</div>',
          '<button type="button" class="sheet-btn sheet-btn-primary" id="pl-go">📝 投稿文を<wbr>作成する</button><button type="button" class="sheet-btn sheet-btn-cancel" id="pl-close">閉じる</button>')
        : openSheet(heading('sheet-title', '✅', 'プラン変更を^受け付けました。') +
          '<div class="sheet-note pl-wrap">' + day(x.current.nextRenewal) + b('から^' + x.plan + 'プランに^変更されます。それまでは、' + x.current.code + 'プランの^まま^ご利用^いただけます。^') + day(x.current.period.end) + b('まで、^プラン画面で^取り消しできます。') + '</div>',
          '<button type="button" class="sheet-btn sheet-btn-primary" id="pl-close">閉じる</button>');
      wrap.querySelector('#pl-close').addEventListener('click', function () { wrap.remove(); });
      if (up) wrap.querySelector('#pl-go').addEventListener('click', function () { wrap.remove(); MP.go('textgen'); });
    });
  }

  // ── 利用規約・プライバシーポリシーを読む（窓の上に重ねる。戻っても、同意のチェックは残る） ──
  function openReader(kind) {
    var terms = kind === 'terms';
    var r = el('div', 'pl-reader', '<div class="pl-reader-head"><span>' + (terms ? '利用規約' : 'プライバシーポリシー') + '</span></div><div class="pl-reader-body"><div class="loading">読み込んでいます。</div></div><div class="pl-reader-foot"><button type="button" class="sheet-btn sheet-btn-primary pl-reader-back">戻る</button></div>');
    r.querySelector('.pl-reader-back').addEventListener('click', function () { r.remove(); });
    document.body.appendChild(r);
    var body = r.querySelector('.pl-reader-body');
    fetch('docs/' + (terms ? 'terms' : 'privacy') + '.html', { cache: 'no-cache', credentials: 'omit' }).then(function (res) {
      if (!res.ok) throw new Error('doc');
      return res.text();
    }).then(function (html) {
      var c = new DOMParser().parseFromString(html, 'text/html').querySelector('.content');
      if (!c) throw new Error('doc');
      body.textContent = '';
      body.appendChild(el('div', 'pl-doc-note', '🚧 開発中の<wbr>文です。<wbr>公開の<wbr>前に、<wbr>新しい<wbr>システムに<wbr>合わせて<wbr>直します。'));
      Array.prototype.slice.call(c.childNodes).forEach(function (n) { body.appendChild(document.importNode(n, true)); });
    }).catch(function () {
      body.textContent = '';
      body.appendChild(el('div', 'card error-card', '読み込めませんでした。お手数ですが、「戻る」を押して、もう一度お試しください。'));
    });
  }

  MP.register('plan', render);
})();
