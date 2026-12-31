// 画面の枠（共通の部品）。設計書 第7章：同じ部品は1か所で作り、全部の画面で使う。
// ・上の帯（画面の名前・お知らせのベル・更新）・サブバー（プラン・残り予約枠・連携状況）・画面の中のタブ・下のメニュー
// ・確認の窓（MP.ask）・知らせの窓（MP.notice）・メンテナンス中／利用停止の表示（MP.showCover）
// ・色はここに書かない（themes/ の色の一覧を base.css が使う）。
// ・文字はすべて textContent で入れる（HTML として扱わない）。
(function () {
  'use strict';

  // 画面の一覧（下のメニューの並びと同じ）。中身は作る順番に合わせて、あとで画面ごとに作る。
  var SCREENS = {
    textgen: {
      icon: '📝', title: '投稿文作成',
      tabs: [
        { id: 'form', icon: '📝', label: '投稿\u200b作成' },
        { id: 'guide', icon: '📖', label: 'ガイド' },
      ],
    },
    reservation: {
      icon: '📅', title: '予約確認',
      tabs: [
        { id: 'res', icon: '📋', label: '予約' },
        { id: 'history', icon: '✅', label: '投稿\u200b履歴', lite: true }, // LITE プラン以上だけ（FREE・お申し込み前では出さない）
        { id: 'delete', icon: '🗑️', label: '投稿\u200b削除', lite: true },
      ],
    },
    analytics: { icon: '📊', title: '分析' },
    settings: {
      icon: '⚙️', title: '設定',
      tabs: [
        { id: 'sns', icon: '📱', label: 'SNS\u200b連携' },
        { id: 'account', icon: '👤', label: '登録' },
        { id: 'theme', icon: '🎨', label: '着せかえ' },
        { id: 'info', icon: 'ℹ️', label: 'ご案内' },
      ],
    },
    support: {
      icon: '🤖', title: 'AIサポート',
      tabs: [
        { id: 'faq', icon: '❓', label: 'よくある\u200b質問' },
        { id: 'inquiry', icon: '✉️', label: 'お問い合わせ' },
        { id: 'log', icon: '📋', label: 'お問い合わせ\u200b履歴' },
      ],
    },
    plan: { icon: '💎', title: 'プラン' },
  };

  var SNS_NAMES = { x: 'X', instagram: 'Instagram', threads: 'Threads', facebook: 'Facebook' };

  var current = { screen: null, tab: null };
  var renderers = {}; // 画面ごとの中身を作る関数（まだ無い画面は「準備中」を出す）
  var onRefresh = null;
  var leaveGuard = null; // 保存していない入力がある時に確かめる関数（画面の中身が決める）
  var coverShown = false;
  var planCode = ''; // 上の帯に出したプラン（タブを出すかどうかに使う）

  function $(id) { return document.getElementById(id); }

  // ── サブバー ──
  // 「1,480円/月（税込）」。0円（FREE）には「税込」を付けない（2026年12月25日 Kenさん）
  function yen(n) { return Number(n).toLocaleString('ja-JP') + '円/月' + (n > 0 ? '（税込）' : ''); }
  function setSubbar(me) {
    var plan = (me && me.plan) || {};
    $('plan-chip').textContent = plan.name || '確認中';
    var paid = plan.code && plan.code !== 'TRIAL';
    if ((plan.code || '') !== planCode) {
      planCode = plan.code || '';
      var d = SCREENS[current.screen];
      if (d && d.tabs && d.tabs.some(function (t) { return t.lite; })) {
        if (!tabShown(d.tabs.filter(function (t) { return t.id === current.tab; })[0])) go(current.screen);
        else drawTabs(current.screen, d);
      }
    }
    var free = paid && me && me.free; // 無料でご利用中（8-5）
    $('plan-price').textContent = free ? '無料でご利用中' : paid && typeof plan.priceYenTaxIncluded === 'number' ? yen(plan.priceYenTaxIncluded) : ''; // 税込（設計書 第12章）
    $('plan-quota').textContent = paid && typeof me.remainingSlots === 'number'
      ? '残り予約枠 ' + Math.max(0, me.remainingSlots) + '件' : '';
    var sns = $('plan-sns');
    sns.textContent = '';
    var head = document.createElement('span');
    head.textContent = '連携中：';
    sns.appendChild(head);
    var list = me && Array.isArray(me.sns) ? me.sns : [];
    if (!list.length) {
      var none = document.createElement('span');
      none.textContent = 'なし';
      sns.appendChild(none);
    }
    list.forEach(function (c) {
      var s = document.createElement('span');
      // 処理からは { sns, status, username } で届く（切れている時は⚠️を付ける）
      var label = typeof c === 'string' ? c : (SNS_NAMES[c && c.sns] || '');
      if (!label) return;
      s.textContent = (c && c.status === 'expired' ? '⚠️' : '') + label;
      sns.appendChild(s);
    });
    // 次回請求日（有料プランをお支払い中の人だけ。作る順番の6-2）
    var nb = /^\d{4}-(\d{2})-(\d{2})$/.exec((me && me.nextBillingOn) || '');
    var ld = /^\d{4}-(\d{2})-(\d{2})$/.exec((me && me.lastDay) || ''); // 退会の予定がある人の、使える最後の日（6-4）
    var bad = !!(me && me.unpaid); // お支払いができていない（6-5）
    var fu = /^\d{4}-(\d{2})-(\d{2})$/.exec((free && free.until) || '');
    if (nb || ld || bad || fu) {
      var n = document.createElement('span');
      n.className = 'subbar-next';
      n.textContent = bad ? 'お支払いエラー' : ld ? 'ご利用は' + Number(ld[1]) + '月' + Number(ld[2]) + '日まで' : fu ? '無料期間 ' + Number(fu[1]) + '月' + Number(fu[2]) + '日まで' : '次回請求日 ' + Number(nb[1]) + '月' + Number(nb[2]) + '日';
      sns.appendChild(n);
    }
    if (window.MPCard) MPCard.drawBar(me);
    if (window.MPMail) MPMail.draw(me);
    if (window.MPNotice) MPNotice.load(); // 上の帯を新しくする時に、お知らせも読み直す
  }

  // ── お知らせのベル（件数だけ。一覧は screens/notice.js） ──
  function setBellCount(n) {
    var b = $('header-bell-badge');
    if (n > 0) { b.textContent = n > 9 ? '9+' : String(n); b.classList.add('show'); }
    else { b.textContent = ''; b.classList.remove('show'); }
  }

  // ── 画面の切り替え ──
  // 保存していない入力があれば確かめてから移る（今と同じ画面・タブなら確かめない）
  function confirmLeave() {
    if (!leaveGuard) return Promise.resolve(true);
    return Promise.resolve(leaveGuard()).then(function (ok) {
      if (ok) leaveGuard = null;
      return ok;
    });
  }
  function navigate(screen, tab) {
    if (screen === current.screen && (tab || null) === current.tab) return;
    confirmLeave().then(function (ok) { if (ok) go(screen, tab); });
  }

  // FREE・お申し込み前では、lite の印のタブ（投稿履歴・投稿削除）を出さない。プランが分かるまでは出しておく
  function tabShown(t) { return !!t && !(t.lite && (planCode === 'FREE' || planCode === 'TRIAL')); }
  function drawTabs(screen, def) {
    var nav = $('tab-nav');
    nav.textContent = '';
    if (def.tabs) {
      def.tabs.filter(tabShown).forEach(function (t) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'tab-btn' + (t.id === current.tab ? ' active' : '');
        var ic = document.createElement('span');
        ic.className = 'tab-icon';
        ic.textContent = t.icon;
        b.appendChild(ic);
        // 名前は区切り（\u200b の所）でだけ折る
        t.label.split('\u200b').forEach(function (part, i) {
          if (i) b.appendChild(document.createElement('wbr'));
          b.appendChild(document.createTextNode(part));
        });
        b.addEventListener('click', function () { navigate(screen, t.id); });
        nav.appendChild(b);
      });
      nav.hidden = false;
    } else {
      nav.hidden = true;
    }
  }

  // ── メールアドレスの確認が済むまでの画面（8-7。画面見本_メールアドレスの必須化_06 を2026年12月31日 19時28分 Kenさん承認） ──
  // draw：中身を作る関数（screens/mail.js）。ある間は、どの画面を開いてもこれだけを出し、下のメニューも出さない。
  // お問い合わせ・プランの変更・退会は、その画面のボタンから開ける（gateOpen）。
  var gate = null;
  var gateOpen = false;
  var GATE_OK = ['support', 'plan'];
  function gateMark() {
    document.body.classList.toggle('gated', !!gate);
    document.body.classList.toggle('gate-shown', !!gate && !gateOpen);
  }
  function setGate(draw) {
    var was = !!gate, shown = was && !gateOpen;
    gate = draw || null;
    if (!gate) gateOpen = false;
    gateMark();
    if (!current.screen || was === !!gate) return;
    if (gate || shown) go(current.screen, current.tab); // 確認が済んだら、開こうとしていた画面を出す
  }
  function openFromGate(screen, tab) { gateOpen = true; go(screen, tab); }
  $('gate-back').addEventListener('click', function () {
    confirmLeave().then(function (ok) { if (ok) { gateOpen = false; go('textgen'); } });
  });

  function go(screen, tab) {
    leaveGuard = null;
    if (screen === 'gate') { screen = current.screen; tab = current.tab; }
    var def = SCREENS[screen] || SCREENS.textgen;
    if (!SCREENS[screen]) screen = 'textgen';
    current.screen = screen;
    if (gate && GATE_OK.indexOf(screen) < 0) gateOpen = false;
    gateMark();
    current.tab = def.tabs ? (tab && def.tabs.some(function (t) { return t.id === tab && tabShown(t); }) ? tab : def.tabs[0].id) : null;
    $('header-icon').textContent = def.icon;
    $('header-title').textContent = def.title;
    document.title = 'まるっとポスト';
    Array.prototype.forEach.call(document.querySelectorAll('.nav-item'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-screen') === screen);
    });
    drawTabs(screen, def);
    try { history.replaceState(null, '', '#' + screen + (current.tab ? '/' + current.tab : '')); } catch (e) { /* 無くてよい */ }
    window.scrollTo(0, 0);
    renderContent();
  }

  function renderContent() {
    var box = $('content');
    box.textContent = '';
    var key = current.screen + (current.tab ? '/' + current.tab : '');
    var fn = gate && !gateOpen ? gate : renderers[key] || renderers[current.screen];
    if (fn) { fn(box); return; }
    var card = document.createElement('div');
    card.className = 'card placeholder';
    card.textContent = 'この画面は、これから作ります。';
    box.appendChild(card);
  }

  function showMessage(text, isError) {
    var box = $('content');
    box.textContent = '';
    var card = document.createElement('div');
    card.className = 'card' + (isError ? ' error-card' : '');
    card.style.whiteSpace = 'pre-line';
    card.textContent = text;
    box.appendChild(card);
  }

  // ── 確認の窓・知らせの窓（1つの窓を順番に使う） ──
  var sheetQueue = Promise.resolve();
  function openSheet(o, single) {
    sheetQueue = sheetQueue.then(function () {
      return new Promise(function (resolve) {
        var wrap = $('sheet-wrap');
        $('sheet-title').textContent = o.title || '';
        var note = $('sheet-note');
        note.textContent = o.note || '';
        note.style.display = o.note ? '' : 'none';
        var ok = $('sheet-ok');
        ok.textContent = o.ok || 'OK';
        ok.className = 'sheet-btn ' + (o.danger ? 'sheet-btn-danger' : 'sheet-btn-primary');
        var no = $('sheet-no');
        no.textContent = o.cancel || 'やめる';
        no.style.display = single ? 'none' : '';
        function done(v) {
          wrap.classList.remove('open');
          ok.onclick = null; no.onclick = null; wrap.onclick = null;
          resolve(v);
        }
        ok.onclick = function () { done(true); };
        no.onclick = function () { done(false); };
        wrap.onclick = function (ev) { if (ev.target === wrap) done(single ? true : false); };
        wrap.classList.add('open');
      });
    });
    return sheetQueue;
  }
  // 確認の窓：「ok」なら true、「やめる」・外側なら false
  function ask(o) { return coverShown ? Promise.resolve(false) : openSheet(o || {}, false); }
  // 知らせの窓：ボタンは OK だけ
  function notice(text) { return coverShown ? Promise.resolve() : openSheet({ title: String(text == null ? '' : text), ok: 'OK' }, true); }

  // ── 短い知らせ（数秒で消える） ──
  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.textContent = String(msg);
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2000);
  }

  // ── メンテナンス中・利用停止（画面全体を覆う） ──
  function showCover(kind, msg, title) {
    coverShown = true;
    $('sheet-wrap').classList.remove('open');
    var maint = kind === 'maintenance';
    $('cover-icon').textContent = maint ? '🔧' : '🚫';
    $('cover-title').textContent = maint ? 'メンテナンス中' : title || 'ご利用を停止しております';
    // 「。」ごとに行を変える
    $('cover-msg').textContent = String(msg || (maint ? 'ただいまメンテナンスを行っております。' : 'まるっとポストのご利用を停止しております。'))
      .replace(/。(?!\n|$)/g, '。\n');
    $('cover-btn').style.display = maint ? '' : 'none';
    $('cover').classList.add('open');
  }

  // ── つなぐ ──
  Array.prototype.forEach.call(document.querySelectorAll('.nav-item'), function (b) {
    b.addEventListener('click', function () { navigate(b.getAttribute('data-screen')); });
  });
  $('header-refresh').addEventListener('click', function () { if (onRefresh) onRefresh(); });
  $('cover-btn').addEventListener('click', function () { location.reload(); });

  // 開いた時の画面（URL の ?screen=画面&tab=タブ か #画面/タブ。リッチメニューやメールのボタンから直接開くため）
  function initialRoute() {
    var here = new URLSearchParams(location.search);
    var state = here.get('liff.state') || '';
    var inner = new URLSearchParams(state.replace(/^[^?]*\??/, '').replace(/#.*$/, ''));
    var q = here.get('screen') || inner.get('screen');
    var h = (location.hash || '').replace(/^#/, '').split('/');
    var screen = q || h[0];
    return { screen: SCREENS[screen] ? screen : 'textgen', tab: q ? here.get('tab') || inner.get('tab') || null : (h[1] || null), query: Boolean(q && SCREENS[screen]) };
  }

  // キーボードが出て画面が低くなった間は、下のメニューを隠す（Android では、メニューがキーボードの上に乗って入力欄に重なるため）
  var tall = {}; // 幅ごとの、いちばん高かった時の高さ
  function keyboard() {
    var w = window.innerWidth, h = window.innerHeight, a = document.activeElement;
    tall[w] = Math.max(tall[w] || 0, h);
    var typing = !!a && (a.nodeName === 'TEXTAREA' || (a.nodeName === 'INPUT' && !/^(checkbox|radio|file|button|date)$/.test(a.type)));
    var on = typing && tall[w] - h > 150;
    if (on === document.body.classList.contains('kb')) return;
    document.body.classList.toggle('kb', on);
    if (on) setTimeout(function () { if (document.activeElement === a) a.scrollIntoView({ block: 'nearest' }); }, 100);
  }
  window.addEventListener('resize', keyboard);
  document.addEventListener('focusin', keyboard);
  document.addEventListener('focusout', function () { setTimeout(keyboard, 0); });
  keyboard();

  window.MP = Object.freeze({
    setGate: setGate, openFromGate: openFromGate,
    go: go,
    navigate: navigate, // 保存していない入力を確かめてから移る
    ask: ask,
    notice: notice,
    showCover: showCover,
    showMessage: showMessage,
    setSubbar: setSubbar,
    setBellCount: setBellCount,
    initialRoute: initialRoute,
    // 確認のお願いを出している間は 'gate'（読み込みの途中だった画面が、消えた中身に書き込まないように）
    current: function () { return gate && !gateOpen ? { screen: 'gate', tab: null } : { screen: current.screen, tab: current.tab }; },
    register: function (key, fn) { renderers[key] = fn; },
    toast: toast,
    planCode: function () { return planCode; }, // 上の帯に出したプラン（まだ分からない時は ''）
    confirmLeave: confirmLeave,
    // 画面の中身が「保存していない入力があるか」を知らせる。fn は確かめて進んでよければ true を返す（Promise 可）
    setLeaveGuard: function (fn) { leaveGuard = typeof fn === 'function' ? fn : null; },
    onRefresh: function (fn) { onRefresh = fn; },
  });
})();
