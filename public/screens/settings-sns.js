// 設定の画面の「SNS連携」タブ（作る順番の2。画面見本_SNS連携_01 を2026年12月20日 Kenさん承認）。
// ・「連携」を押すと、処理から X の許可の画面の URL をもらい、外のブラウザで開く。
// ・許可した後は、結果の画面の「まるっとポストに戻る」で、ここに戻る（戻ったら読み直す）。
// ・X は STANDARD・PRO だけ。Instagram・Threads は、作る順番の2の続きで作る（今は準備中）。
// ・入れた文字は textContent で入れる（HTML として扱わない）。
(function () {
  'use strict';

  var SNS_LIST = [
    { id: 'x', name: 'X（Twitter）', mark: 'X', markClass: 'sns-mark-x', ready: true, needsX: true },
    { id: 'instagram', name: 'Instagram', mark: 'IG', markClass: 'sns-mark-ig', ready: false },
    { id: 'threads', name: 'Threads', mark: '@', markClass: 'sns-mark-th', ready: false },
  ];

  var waitingReturn = false; // X の画面へ行って、戻るのを待っている
  var busy = false;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function render(box) {
    box.appendChild(el('div', 'loading', '読み込んでいます。'));
    var here = MP.current();
    MPAPI.me().then(function (me) {
      var now = MP.current();
      if (now.screen !== here.screen || now.tab !== here.tab) return;
      if (!me) return; // 読めない時の知らせは app.js が出す
      build(box, me);
    });
  }

  function build(box, me) {
    box.textContent = '';
    var plan = me.plan || {};
    var list = Array.isArray(me.sns) ? me.sns : [];

    var tip = el('div', 'tip-box');
    tip.appendChild(el('span', 'tip-icon', '💡'));
    tip.appendChild(el('span', '', '「連携」を押して、各SNSの画面で許可してください。パスワードはお預かりしません。'));
    box.appendChild(tip);

    var card = el('div', 'card');
    card.appendChild(el('div', 'card-title', '連携状況'));

    SNS_LIST.forEach(function (s) {
      var conn = list.find(function (c) { return c && c.sns === s.id; });
      var row = el('div', 'sns-row');
      row.appendChild(el('div', 'sns-mark ' + s.markClass, s.mark));
      var info = el('div', 'sns-info');
      info.appendChild(el('div', 'sns-name', s.name));
      var action = null;

      if (!s.ready) {
        info.appendChild(el('div', 'sns-state', '準備中'));
      } else if (s.needsX && !plan.xAllowed && !conn) {
        info.appendChild(el('div', 'sns-state', '🔒 STANDARDプラン以上でご利用いただけます'));
      } else if (conn && conn.status === 'connected') {
        info.appendChild(el('div', 'sns-state ok', '✓ 連携済み'));
        if (conn.username) info.appendChild(el('div', 'sns-user', '@' + conn.username));
        action = el('button', 'sns-btn sns-btn-off', '解除');
        action.addEventListener('click', function () { disconnect(s, box); });
      } else if (conn) {
        info.appendChild(el('div', 'sns-state warn', '⚠️ 連携が切れています'));
        if (conn.username) info.appendChild(el('div', 'sns-user', '@' + conn.username));
        action = el('button', 'sns-btn sns-btn-on', '連携し直す');
        action.addEventListener('click', function () { connect(s); });
      } else {
        info.appendChild(el('div', 'sns-state', '未連携'));
        action = el('button', 'sns-btn sns-btn-on', '連携');
        action.addEventListener('click', function () { connect(s); });
      }
      row.appendChild(info);
      if (action) { action.type = 'button'; row.appendChild(action); }
      card.appendChild(row);
    });

    card.appendChild(el('p', 'form-note sns-foot', '※連携できなかった場合は、お手数ですが、もう一度「連携」を押してください。'));
    box.appendChild(card);
  }

  var START_ERRORS = {
    plan_not_allowed: 'Xの連携は、STANDARDプラン以上でご利用いただけます。',
    sns_limit: '連携できるSNSの数の上限に達しています。お手数ですが、ほかのSNSの連携を解除してから、もう一度お試しください。',
  };

  function connect(s) {
    if (busy) return;
    busy = true;
    MPAPI.post('/sns/' + s.id + '/start').then(function (r) {
      if (r.status === 200 && r.json && typeof r.json.url === 'string' && /^https:\/\/x\.com\//.test(r.json.url)) {
        waitingReturn = true;
        // 外のブラウザで X の許可の画面を開く（パスワードはまるっとポストを通らない）
        liff.openWindow({ url: r.json.url, external: true });
        return;
      }
      if (r.status === 403 && r.json && r.json.error === 'suspended') return;
      MP.notice(START_ERRORS[r.json && r.json.error] || ('連携を始められませんでした（' + r.status + '）。お手数ですが、少し時間をおいて、もう一度お試しください。'));
    }).then(function () { busy = false; }, function () { busy = false; });
  }

  function disconnect(s, box) {
    if (busy) return;
    MP.ask({
      title: s.name + ' の連携を解除しますか？',
      note: '解除すると、' + s.name + ' への予約投稿はご利用いただけなくなります。',
      ok: '解除する',
      danger: true,
    }).then(function (ok) {
      if (!ok) return null;
      busy = true;
      return MPAPI.post('/sns/' + s.id + '/disconnect').then(function (r) {
        busy = false;
        if (r.status === 200) {
          MP.toast(s.name.replace(/（.*）/, '') + ' の連携を解除しました。');
          reloadIfHere();
          return;
        }
        if (r.status === 403) return;
        MP.notice('解除できませんでした（' + r.status + '）。お手数ですが、もう一度お試しください。');
      }, function () { busy = false; });
    });
  }

  // 今このタブを見ている時だけ、読み直して出し直す
  function reloadIfHere() {
    var now = MP.current();
    if (now.screen === 'settings' && now.tab === 'sns') MP.go('settings', 'sns');
  }

  // X の画面から戻ってきた時（ミニアプリが前に出た時）に読み直す
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible' || !waitingReturn) return;
    waitingReturn = false;
    reloadIfHere();
  });

  MP.register('settings/sns', render);
})();
