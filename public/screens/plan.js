// プランの画面（作る順番の6-1。画面見本_プラン_01 を2026年12月25日 Kenさん承認）。
// ・上：お申し込み前の案内／ご利用期間と次回更新日。中：4プランの表。下：注意とご利用期間の説明。
// ・料金・予約枠・作成できる量などの数は、処理（/plan）から受け取る（ここに書かない。設計書 第5章）。
// ・お申し込みできるのは、今は FREE だけ（有料は 6-2 で作るまで「準備中」）。
// ・表は決まった文字と、処理からの数字だけで作る（利用者の入力は入れない）。
(function () {
  'use strict';

  var OK = '<span class="pl-ok">✓</span>';
  var NO = '<span class="pl-no">－</span>';
  var CODES = ['FREE', 'LITE', 'STANDARD', 'PRO'];
  var WAIT_MS = 20000;
  var busy = false;
  var helpOpen = false;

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
    { k: '予約^一括^キャンセル', f: from('FREE') },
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
  var NOTES = '※ 予約1件で、<wbr>選んだSNSに<wbr>まとめて<wbr>投稿できます。<br>※ FREE・LITEでは、<wbr>Xに<wbr>投稿・<wbr>連携<wbr>できません。<br>※ 投稿履歴は、<wbr>今月と<wbr>過去12か月分を<wbr>保存します。<br>' +
    '※ STANDARD以上は、<wbr>投稿後3日間、<wbr>AIが<wbr>コメントを<wbr>確認します。<wbr>ネガティブな<wbr>コメントが<wbr>あれば<wbr>通知します。<wbr>上限を<wbr>超えた分は、<wbr>件数だけ<wbr>通知します。';
  var ABOUT = '<div class="pl-card-title">⚠️ ご利用期間と<wbr>プラン変更に<wbr>ついて</div><div class="pl-about">ご利用期間は、<wbr>お申し込み日から<wbr>1か月です。<wbr>予約枠と<wbr>作成できる量は、<wbr>ご利用期間ごとに<wbr>数えます。<br>' +
    '上位プランへの<wbr>変更は<wbr>すぐに<wbr>適用され、<wbr>ご利用期間も<wbr>その日から<wbr>始まります。<br>下位プランへの<wbr>変更は、<wbr>次回更新日に<wbr>適用されます。</div>';
  var LEAD = '<div class="pl-card-title">🌱 プランの<wbr>お申し込み前です</div>プランを<wbr>お申し込みいただくと、<wbr>投稿文の<wbr>作成や<wbr>予約が<wbr>できます。<wbr>FREEプランは<wbr>無料で、<wbr>カードの<wbr>登録も<wbr>要りません。';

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
        box.appendChild(el('div', 'card error-card', 'プランの情報を取得できませんでした。「🔄 更新」を押して、もう一度お試しください。'));
        return;
      }
      build(box, r.json);
      // ほかの端末でお申し込みが済んでいた時は、上の帯も新しくする
      if (r.json.current.code !== MP.planCode()) MPAPI.quietMe();
    });
  }
  function valid(j) {
    return Array.isArray(j.plans) && j.plans.length === 4 && j.current && typeof j.current.code === 'string'
      && CODES.every(function (c, i) { return j.plans[i] && j.plans[i].code === c; });
  }

  function build(box, j) {
    var cur = j.current;
    var trial = cur.code === 'TRIAL';
    if (trial) {
      box.appendChild(el('div', 'pl-card lead', cur.canApply ? LEAD : 'このアカウントでは、<wbr>プランを<wbr>お申し込み<wbr>いただけません。'));
    } else if (cur.period && ymd(cur.period.start) && ymd(cur.period.end)) {
      box.appendChild(el('div', 'pl-card', '<div class="pl-row"><b>ご利用期間</b><span><span class="nowrap">' + longDate(cur.period.start) + '〜</span><wbr><span class="nowrap">' + longDate(cur.period.end) + '</span></span></div>' +
        '<div class="pl-row"><b>次回更新日</b><span class="nowrap">' + longDate(cur.nextRenewal) + '</span></div>'));
    }
    box.appendChild(table(j.plans, cur));
    box.appendChild(el('div', 'pl-notes', NOTES));
    box.appendChild(el('div', 'pl-card', ABOUT));
  }

  function table(plans, cur) {
    var trial = cur.code === 'TRIAL';
    var now = function (p) { return p.code === cur.code ? ' class="now"' : ''; };
    var t = el('table', 'pl-table');
    var h = '<colgroup><col class="k"><col class="p"><col class="p"><col class="p"><col class="p"></colgroup><thead><tr><th></th>' + plans.map(function (p, i) {
      return '<th' + now(p) + '><span class="pl-badge b' + i + '">' + CODES[i] + '</span><span class="pl-price">' + num(p.priceYenTaxIncluded) + '円<wbr><span>/月</span></span>' +
        (p.priceYenTaxIncluded > 0 ? '<span class="pl-tax">（税込）</span>' : '') + '</th>';
    }).join('') + '</tr></thead><tbody>';
    ROWS.forEach(function (r) {
      if (r.sec) { h += '<tr class="sec"><td colspan="5">' + r.sec + '</td></tr>'; return; }
      h += '<tr class="d"><td class="k">' + w(r.k) + (r.s ? sub(r.s) : '') +
        (r.help ? '<button type="button" class="help-btn" id="pl-help-btn" aria-label="作成できる量の説明">？</button>' : '') + '</td>' +
        plans.map(function (p) { return '<td' + now(p) + '>' + r.f(p) + '</td>'; }).join('') + '</tr>';
      if (r.help) h += '<tr id="pl-help" hidden><td colspan="5" class="pl-help">画像を<wbr>使わずに<wbr>作成した<wbr>時の<wbr>目安です。<wbr>画像の<wbr>内容を<wbr>文に<wbr>使うと、<wbr>少なくなります。</td></tr>';
    });
    h += '<tr class="b"><td class="k">' + (trial ? 'プランの<wbr>お申し込み' : 'プランの<wbr>変更') + '</td>' + plans.map(function (p) {
      if (p.code === cur.code) return '<td' + now(p) + '><button type="button" class="pl-btn off" disabled>契約中</button></td>';
      if (trial && p.code === 'FREE') return '<td><button type="button" class="pl-btn" id="pl-apply"' + (cur.canApply ? '' : ' disabled') + '>申し込む</button></td>';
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
    return t;
  }

  // ── お申し込みの窓 ──
  function openSheet(html) {
    var wrap = el('div', 'sheet-wrap pl-sheet open', '<div class="sheet"><div class="sheet-handle"></div>' + html + '</div>');
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    document.body.appendChild(wrap);
    return wrap;
  }
  function openApply() {
    if (busy || document.querySelector('.pl-sheet')) return;
    var today = shortDate(japanToday()); // 端末の時刻から（始まりの日は処理が決める）
    var wrap = openSheet('<div class="sheet-title">📄 FREEプランの<wbr>お申し込み</div>' +
      '<div class="sheet-note pl-wrap">本日<wbr>（' + today + '）から<wbr>ご利用<wbr>いただけます。<wbr>料金は<wbr>かかりません。</div>' +
      '<div class="ap-box">投稿文の<wbr>作成の<wbr>ため、<wbr>入力内容・<wbr>画像・<wbr>店舗情報を<wbr>米国の<wbr>事業者<wbr>（OpenAI）に<wbr>送信します。<wbr>また、<wbr>SNSへの<wbr>投稿や<wbr>データの<wbr>保存の<wbr>ため、<wbr>米国の<wbr>事業者<wbr>（X・Meta・Google）<wbr>にも<wbr>送信します。</div>' +
      '<div class="ap-links"><button type="button" data-doc="terms">📄 利用規約を<wbr>読む</button><button type="button" data-doc="privacy">🔒 プライ<wbr>バシー<wbr><span class="nowrap">ポリシーを読む</span></button></div>' +
      '<label class="ap-check"><input type="checkbox" id="pl-agree"><span>利用規約と<wbr>プライバシーポリシーに<wbr>同意します。</span></label>' +
      '<div class="pl-error" id="pl-error" role="alert"></div>' +
      '<button type="button" class="sheet-btn sheet-btn-primary" id="pl-ok" disabled>FREEプランを<wbr>申し込む</button>' +
      '<button type="button" class="sheet-btn sheet-btn-cancel" id="pl-no">やめる</button>');
    var q = function (id) { return wrap.querySelector('#' + id); };
    var close = function () { if (!busy) wrap.remove(); };
    var draw = function () {
      q('pl-ok').disabled = busy || !q('pl-agree').checked;
      q('pl-ok').innerHTML = busy ? 'お申し込み中です…' : 'FREEプランを<wbr>申し込む';
      q('pl-agree').disabled = busy;
      q('pl-no').disabled = busy;
    };
    var fail = function (msg) { busy = false; q('pl-error').textContent = msg; q('pl-error').classList.add('show'); draw(); };
    q('pl-agree').addEventListener('change', draw);
    q('pl-no').addEventListener('click', close);
    wrap.addEventListener('click', function (ev) { if (ev.target === wrap) close(); });
    Array.prototype.forEach.call(wrap.querySelectorAll('[data-doc]'), function (b) {
      b.addEventListener('click', function () { openReader(b.getAttribute('data-doc')); });
    });
    q('pl-ok').addEventListener('click', function () {
      if (busy || !q('pl-agree').checked) return;
      busy = true;
      q('pl-error').classList.remove('show');
      draw();
      limit(MPAPI.post('/plan/apply', { plan: 'FREE', agree: true })).then(function (r) {
        if (r.status === 200 && r.json.ok) return r.json.current;
        if (r.status === 503 && r.json.maintenance) { MP.showCover('maintenance', r.json.message); return null; }
        // 答えが届かなかった・すでに済んでいる時は、今の状態を読んで決める（二重のお申し込みにはならない）
        return limit(MPAPI.get('/plan')).then(function (g) {
          if (g.status === 200 && g.json.ok && g.json.current && g.json.current.code !== 'TRIAL') return g.json.current;
          fail(r.json.message || (r.status === 0 ? '通信がうまくいきませんでした。もう一度お試しください。' : 'お申し込みできませんでした。時間をおいて、もう一度お試しください。'));
          return null;
        });
      }).then(function (cur) {
        if (!cur) { busy = false; if (document.body.contains(wrap)) draw(); return; }
        return limit(MPAPI.quietMe()).then(function () { busy = false; wrap.remove(); openDone(cur); });
      }).catch(function () { fail('お申し込みできませんでした。もう一度お試しください。'); });
    });
  }

  // 済んだ時の窓。上の帯がまだ古い時は、読み直してから移る
  function openDone(cur) {
    var next = shortDate(cur.nextRenewal);
    // ほかの端末で別のプランになっていた時は、窓は出さずに画面だけ新しくする
    if (cur.code !== 'FREE') { MP.go('plan'); return; }
    var wrap = openSheet('<div class="sheet-title">✅ FREEプランの<wbr>お申し込みが<wbr>完了しました。</div>' +
      '<div class="sheet-note pl-wrap">' + (cur.period && cur.period.start === japanToday() ? '本日から<wbr>ご利用<wbr>いただけます。' : 'ご利用<wbr>いただけます。') + (next ? '<wbr>次回更新日は<wbr><span class="nowrap">' + next + '</span>です。' : '') + '</div>' +
      '<button type="button" class="sheet-btn sheet-btn-primary" id="pl-go">📝 投稿文を<wbr>作成する</button><button type="button" class="sheet-btn sheet-btn-cancel" id="pl-close">閉じる</button>');
    var leave = function (screen) {
      if (busy) return;
      busy = true;
      var ready = MP.planCode() === 'TRIAL' ? limit(MPAPI.quietMe()) : Promise.resolve();
      ready.then(function () {
        busy = false;
        wrap.remove();
        // 上の帯をまだ新しくできない時は、お申し込み前の画面に見えてしまうため、プラン画面に残る
        if (MP.planCode() === 'TRIAL' && screen !== 'plan') {
          MP.go('plan');
          MP.notice('お申し込みは完了しています。\n情報を読み込めなかったため、右上の「🔄 更新」を押してください。');
          return;
        }
        MP.go(screen);
      });
    };
    wrap.querySelector('#pl-go').addEventListener('click', function () { leave('textgen'); });
    wrap.querySelector('#pl-close').addEventListener('click', function () { leave('plan'); });
  }

  // ── 利用規約・プライバシーポリシーを読む（窓の上に重ねる。戻っても、同意のチェックは残る） ──
  function openReader(kind) {
    var terms = kind === 'terms';
    var r = el('div', 'pl-reader', '<div class="pl-reader-head"><span>' + (terms ? '利用規約' : 'プライバシー<wbr>ポリシー') + '</span></div><div class="pl-reader-body"><div class="loading">読み込んでいます。</div></div><div class="pl-reader-foot"><button type="button" class="sheet-btn sheet-btn-primary pl-reader-back">戻る</button></div>');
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
      body.appendChild(el('div', 'card error-card', '読み込めませんでした。「戻る」を押して、もう一度お試しください。'));
    });
  }

  MP.register('plan', render);
})();
