// 設定の画面の「登録」タブ（作る順番の1-4。画面見本_登録タブ_01 を2026年12月20日 Kenさん承認）。
// 今のデモ（liff_settings.html95）の店舗情報・アカウント情報・連絡先メールアドレスと同じ形・同じ決まり。
// ・所在地・求人の連絡先・メールアドレスは、処理が暗号化して保存する（画面は普通に送る。通信は https）。
// ・業種・都道府県の一覧は処理から受け取る。
// ・ご利用中のプラン・ご利用期間・次回更新日・退会は 6-4（画面見本_退会_03 を2026年12月26日 Kenさん承認）。退会の窓は withdraw.js。
// ・入れた文字は textContent・value で入れる（HTML として扱わない）。
(function () {
  'use strict';

  // 枠だけの HTML（中にお店の方の値は入れない）
  var TEMPLATE =
    '<div class="card">' +
    '  <div class="card-title">店舗情報</div>' +
    '  <div class="form-group"><label class="form-label" for="f-shop">店舗名</label>' +
    '    <input type="text" class="form-input" id="f-shop" maxlength="50" placeholder="例：山田カフェ" autocomplete="off"></div>' +
    '  <div class="form-group"><label class="form-label" for="f-major">業種（大分類）<button type="button" class="help-btn" id="f-genre-help-btn" aria-label="説明">？</button></label>' +
    '    <div class="help-box" id="f-genre-help" hidden>大分類と<wbr>小分類の<wbr>両方を<wbr>登録すると、<wbr>AIが<wbr>お店に<wbr>合った<wbr>投稿文と<wbr>ハッシュタグを<wbr>作成します。</div>' +
    '    <div class="select-wrap"><select class="form-select" id="f-major"></select></div></div>' +
    '  <div class="form-group"><label class="form-label" for="f-minor">業種（小分類）</label>' +
    '    <div class="select-wrap"><select class="form-select" id="f-minor"></select></div>' +
    '    <div class="hint" id="f-minor-hint" hidden>小分類もお選びください。</div></div>' +
    '  <div class="form-group"><label class="form-label" for="f-pref">エリア（都道府県）</label>' +
    '    <div class="select-wrap"><select class="form-select" id="f-pref"></select></div></div>' +
    '  <div class="form-group"><label class="form-label" for="f-address">所在地（任意。人材募集では必須）</label>' +
    '    <input type="text" class="form-input" id="f-address" maxlength="50" placeholder="例：東京都渋谷区神南1-2-3" autocomplete="off">' +
    '    <p class="form-note">投稿文の<wbr>最後に📍を<wbr>付けて<wbr>載せられます。</p></div>' +
    '  <div class="form-group"><label class="form-label" for="f-contact">求人の連絡先（任意。人材募集では必須）</label>' +
    '    <div class="row-inline"><div class="select-wrap"><select class="form-select" id="f-contact-type" aria-label="連絡先の種類"><option value="tel">電話</option><option value="mail">メール</option></select></div>' +
    '    <input type="text" class="form-input" id="f-contact" maxlength="60" autocomplete="off"></div>' +
    '    <p class="form-note">人材募集の<wbr>投稿に、そのまま<wbr>載ります。<wbr>電話番号（数字のみ・ハイフンなし）か、<wbr>メールアドレスを<wbr>ご入力ください。<br>下の「連絡先メールアドレス」は、<wbr>運営からの連絡に<wbr>使います。<wbr>投稿には<wbr>載りません。</p></div>' +
    '  <button type="button" class="btn btn-primary" id="f-shop-save" disabled>店舗情報を保存する</button>' +
    '</div>' +
    '<div class="card">' +
    '  <div class="card-title">アカウント情報</div>' +
    '  <div class="info-row"><span class="info-key">ユーザーID</span><span class="info-val sub" id="f-userno">確認中</span></div>' +
    '  <div class="info-row"><span class="info-key">登録日</span><span class="info-val" id="f-registered">確認中</span></div>' +
    '  <div id="f-plan"></div>' +
    '</div>' +
    '<div class="card">' +
    '  <div class="card-title">連絡先メールアドレス（必須）</div>' +
    '  <p class="card-lead">障害などの<wbr>重要な<wbr>お知らせを<wbr>お送りします。</p>' +
    '  <div class="form-group" style="margin-bottom:0;"><input type="email" class="form-input" id="f-email" maxlength="254" placeholder="例：info@example.com" aria-label="連絡先メールアドレス" autocomplete="email"><div id="f-email-state"></div></div>' +
    '  <button type="button" class="btn btn-primary" id="f-email-save" style="margin-top:10px;" disabled>保存する</button>' +
    '  <button type="button" class="btn btn-line" id="f-email-again" style="margin-top:8px;" hidden>確認メールを<wbr>再送信する</button>' +
    '</div>' +
    '<div class="card wd" id="f-billing" hidden></div>' +
    '<div class="card wd" id="f-withdraw" hidden></div>' +
    '<div class="save-fixed" id="f-shop-save-fixed"><button type="button" class="btn btn-primary" id="f-shop-save-fixed-btn">店舗情報を保存する</button></div>';

  var ERROR_TEXT = {
    job_contact_tel: '求人の連絡先の電話番号をご確認ください。\n0で始まる10〜11けたの数字でご入力ください（例：0612345678）。',
    job_contact_mail: '求人の連絡先のメールアドレスをご確認ください。\n（例：recruit@example.com）',
    email: 'メールアドレスをご確認ください。\n（例：info@example.com）',
    email_required: 'メールアドレスをご入力ください。',
    shop_name: '店舗名は50文字以内でご入力ください。',
    address: '所在地は50文字以内でご入力ください。',
    industry: '業種をもう一度お選びください。',
    prefecture: 'エリアをもう一度お選びください。',
    bad_choice: '業種またはエリアが一覧に見つかりませんでした。お手数ですが、画面を更新して、もう一度お選びください。',
  };

  function toHalf(s) {
    return String(s).replace(/[０-９Ａ-Ｚａ-ｚ＠．＿－＋]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
  }
  // 求人の連絡先：空は ''、形が違う時は null（処理と同じ決まり）
  function normalizeContact(type, value) {
    var v = toHalf(String(value || '').trim());
    if (v === '') return '';
    if (type === 'tel') {
      v = v.replace(/[-ー―‐−–\s]/g, '');
      return /^0[0-9]{9,10}$/.test(v) ? v : null;
    }
    v = v.replace(/\s/g, '');
    return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? v : null;
  }
  function normalizeEmail(value) {
    var v = toHalf(String(value || '').trim()).replace(/\s/g, '');
    if (v === '') return '';
    return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? v : null;
  }
  function addOption(sel, value, label) {
    var o = document.createElement('option');
    o.value = value;
    o.textContent = label;
    sel.appendChild(o);
  }
  function jpDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '-';
    // 日本の日付で出す
    var j = new Date(d.getTime() + 9 * 3600 * 1000);
    return j.getUTCFullYear() + '年' + (j.getUTCMonth() + 1) + '月' + j.getUTCDate() + '日';
  }

  // ご利用中のプランと退会の枠。退会の後は、入力の途中の物を消さないよう、ここだけを新しくする
  function drawPlan(x, rows, card, reload) {
    var c = x.current; var wd = x.withdraw;
    if (!rows || !card) return;
    rows.textContent = '';
    card.textContent = '';
    card.hidden = !(c && c.period);
    if (card.hidden) return;
    var add = function (k, v) {
      var r = document.createElement('div');
      r.className = 'info-row';
      r.innerHTML = '<span class="info-key"></span><span class="info-val"></span>';
      r.firstChild.textContent = k;
      v.forEach(function (t, i) {
        if (i) r.lastChild.appendChild(document.createElement('wbr'));
        var s = document.createElement('span');
        s.className = 'nowrap';
        s.textContent = t;
        r.lastChild.appendChild(s);
      });
      rows.appendChild(r);
    };
    var long = function (s) { return jpDate(s + 'T00:00:00+09:00'); };
    var short = function (s) { return long(s).replace(/^\d+年/, ''); };
    var fr = x.free && !x.free.soon ? x.free : null; // 無料でご利用中（8-5）
    add('ご利用中のプラン', fr ? [c.code, '（無料でご利用中）'] : [c.code]);
    if (fr) add('無料期間', [fr.until ? long(fr.until) + 'まで' : '期限なし']);
    if (!fr) add('ご利用期間', [long(c.period.start) + '〜', long(c.period.end)]);
    if (!fr || wd) add(wd ? '退会する日' : '次回更新日', [long(wd ? wd.on : c.nextRenewal)]);
    var o = {
      code: c.code, yen: x.priceYen, today: x.today, paid: x.paid === true, free: x.free || null, pending: x.pending || '',
      last: wd ? wd.last : c.period.end, next: wd ? wd.on : c.nextRenewal, after: reload,
    };
    var last = '<span class="nowrap">' + short(o.last) + '</span>';
    card.innerHTML = '<div class="card-title">退会</div>' + (x.changing
      ? '<p class="wd-lead">お手続きを<wbr>確認しています。<wbr>お手数ですが、<wbr>3分ほどおいて、<wbr>右上の<wbr>「🔄 更新」を<wbr>押してください。</p>'
      : wd && wd.on <= x.today
        ? '<p class="wd-lead">退会の<wbr>処理中です。<wbr>まもなく<wbr>データを<wbr>削除します。</p>'
      : wd
        ? '<span class="wd-tag">退会の予定</span><p class="wd-lead">' + last + 'まで<wbr>ご利用<wbr>いただけます。<wbr><span class="nowrap">' + short(o.next) + '</span>に<wbr>退会となり、<wbr>データを<wbr>削除します。</p><button type="button" class="btn btn-line">退会を<wbr>取り消す</button>'
        : '<p class="wd-lead">手続きの<wbr>後も、<wbr>' + last + 'まで<wbr>ご利用<wbr>いただけます。</p><button type="button" class="btn btn-quiet">退会の<wbr>手続きへ<wbr>進む</button>');
    var go = card.querySelector('.btn');
    if (go) go.addEventListener('click', function () {
      // 画面を開いたまま日付が変わった時は、処理が断り、読み直してもらう（o.today で確かめる）
      if (wd) MPWithdraw.openResume(o); else MPWithdraw.open(o);
    });
  }
  // 確認が済むまでの画面から開いたプランの画面の下に、お支払いと退会の枠を出す（8-7）
  function leave(box) {
    var here = document.createElement('div');
    here.innerHTML = '<div class="card wd" hidden></div><div class="card" hidden></div><div class="card wd" hidden></div>';
    box.appendChild(here);
    var read = function () {
      MPAPI.get('/profile').then(function (r) { if (r.status === 200 && document.body.contains(here)) drawPlan(r.json, here.children[1], here.children[2], function () { if (MP.current().screen === 'plan') MP.go('plan'); }); }).catch(function () {});
    };
    read();
    MPCard.drawCard(here.children[0]);
  }
  window.MPAccount = Object.freeze({ leave: leave });

  function render(box) {
    var loading = document.createElement('div');
    loading.className = 'loading';
    loading.textContent = '読み込んでいます。';
    box.appendChild(loading);

    var here = MP.current();
    Promise.all([MPAPI.get('/masters'), MPAPI.get('/profile')]).then(function (r) {
      // 読み込みの間に別の画面・タブへ移っていたら、何もしない
      var now = MP.current();
      if (now.screen !== here.screen || now.tab !== here.tab || !box.contains(loading)) return;
      var m = r[0]; var p = r[1];
      if (m.status !== 200 || p.status !== 200) {
        if (m.status === 403 || p.status === 403) return;
        MP.showMessage('読み込めませんでした（' + (m.status !== 200 ? m.status : p.status) + '）。\nお手数ですが、右上の「🔄 更新」を押してください。', true);
        return;
      }
      build(box, m.json, p.json);
    });
  }

  function build(box, masters, prof) {
    box.textContent = '';
    var wrap = document.createElement('div');
    wrap.innerHTML = TEMPLATE;
    while (wrap.firstChild) box.appendChild(wrap.firstChild);
    var $ = function (id) { return document.getElementById(id); };

    var industries = Array.isArray(masters.industries) ? masters.industries : [];
    var prefectures = Array.isArray(masters.prefectures) ? masters.prefectures : [];

    // 業種：大分類の並びは一覧の順のまま
    var majors = [];
    industries.forEach(function (i) { if (majors.indexOf(i.major) < 0) majors.push(i.major); });
    var major = $('f-major'); var minor = $('f-minor'); var pref = $('f-pref');
    addOption(major, '', '選択してください');
    majors.forEach(function (name) { addOption(major, name, name); });
    function fillMinor(majorName, selectedId) {
      minor.textContent = '';
      addOption(minor, '', '選択してください');
      industries.forEach(function (i) { if (i.major === majorName) addOption(minor, String(i.id), i.minor); });
      minor.value = selectedId ? String(selectedId) : '';
      minor.disabled = !majorName;
    }
    addOption(pref, '', '選択してください');
    prefectures.forEach(function (x) { addOption(pref, String(x.id), x.name); });

    // 今の値を入れる
    var cur = industries.find(function (i) { return i.id === prof.industryId; });
    major.value = cur ? cur.major : '';
    fillMinor(major.value, cur ? cur.id : null);
    pref.value = prof.prefectureId ? String(prof.prefectureId) : '';
    $('f-shop').value = prof.shopName || '';
    $('f-address').value = prof.address || '';
    $('f-contact-type').value = prof.jobContactType === 'mail' ? 'mail' : 'tel';
    $('f-contact').value = prof.jobContact || '';
    $('f-email').value = prof.email || '';
    $('f-userno').textContent = prof.userNo || '-';
    $('f-registered').textContent = prof.registeredAt ? jpDate(prof.registeredAt) : '-';

    var showPlan = function (x) { drawPlan(x, $('f-plan'), $('f-withdraw'), reload); };
    showPlan(prof);
    if (prof.current) MPCard.drawCard($('f-billing')); // お支払い方法・お支払い履歴（6-5）
    function reload() {
      MPAPI.get('/profile').then(function (r) { if (r.status === 200 && document.body.contains(box)) showPlan(r.json); }).catch(function () {});
    }

    function readShop() {
      return {
        shopName: $('f-shop').value.trim(),
        major: major.value,
        industryId: minor.value ? Number(minor.value) : null,
        prefectureId: pref.value ? Number(pref.value) : null,
        address: $('f-address').value.trim(),
        jobContactType: $('f-contact-type').value === 'mail' ? 'mail' : 'tel',
        jobContact: $('f-contact').value.trim(),
      };
    }
    var savedShop = readShop();
    var savedEmail = $('f-email').value.trim();
    // 確認の状態（8-7。画面見本_メールアドレスの必須化_04 の⑧〜⑩）。''（未登録）・'ok'・'yet'・'change'（変更の確認がまだ）
    var emailState = prof.emailState || '';
    function drawEmailState() {
      var wait = emailState === 'yet' || emailState === 'change';
      $('f-email-state').innerHTML = emailState === 'ok' ? '<p class="form-note em-st ok">✅ 確認済み</p>' : !wait ? '' :
        '<p class="form-note em-st ng">⚠️ 確認が<wbr>完了していません</p><p class="form-note">確認メールを<wbr>ご確認<wbr>ください。</p>' +
        (emailState === 'change' ? '<p class="form-note">確認が<wbr>済むまで、<wbr>以前の<wbr>アドレスを<wbr>使用します。</p>' : '');
      $('f-email-again').hidden = !wait;
    }
    drawEmailState();
    // メールのボタンを押して戻ってきた時など、上の案内が変わったら読み直す（入力中の内容は変えない）
    var stateBox = $('f-email-state');
    function onMail() {
      if (!document.body.contains(stateBox)) { MPMail.off(onMail); return; }
      if (emailSaving || (emailState !== 'yet' && emailState !== 'change')) return;
      MPAPI.get('/profile').then(function (r) {
        if (r.status !== 200 || emailSaving || !document.body.contains(stateBox)) return;
        if (!emailChanged()) $('f-email').value = r.json.email || '';
        savedEmail = r.json.email || '';
        emailState = r.json.emailState || '';
        drawEmailState(); update();
      }).catch(function () {});
    }
    if (window.MPMail) MPMail.on(onMail);
    $('f-email-again').addEventListener('click', function () { MPMail.resend(this); });
    var shopSaving = false; var emailSaving = false;

    function shopKey(v) { return JSON.stringify([v.shopName, v.major, v.industryId, v.prefectureId, v.address, v.jobContact ? v.jobContactType : '', v.jobContact]); }
    function shopChanged() { return shopKey(readShop()) !== shopKey(savedShop); }
    function emailChanged() { return $('f-email').value.trim() !== savedEmail; }
    function shopRegistered() {
      var v = savedShop;
      return !!(v.shopName || v.industryId || v.prefectureId || v.address || v.jobContact);
    }

    var shopBtnVisible = true;
    function update() {
      var label = shopRegistered() ? '店舗情報を変更する' : '店舗情報を保存する';
      var btn = $('f-shop-save');
      if (!shopSaving) { btn.textContent = label; $('f-shop-save-fixed-btn').textContent = label; }
      btn.disabled = shopSaving || !shopChanged();
      $('f-shop-save-fixed-btn').disabled = btn.disabled;
      var eb = $('f-email-save');
      if (!emailSaving) eb.textContent = savedEmail ? '変更する' : '保存する';
      eb.disabled = emailSaving || !emailChanged();
      $('f-minor-hint').hidden = !(major.value && !minor.value);
      $('f-shop-save-fixed').classList.toggle('show', !shopSaving && shopChanged() && !shopBtnVisible);
      var c = $('f-contact');
      var mail = $('f-contact-type').value === 'mail';
      c.placeholder = mail ? '例：recruit@example.com' : '例：0612345678';
      c.inputMode = mail ? 'email' : 'tel';
    }

    // 電話の時は、入力欄に数字だけを残す（全角の数字は半角に。変換中は触らない）
    function cleanTel(e) {
      if ($('f-contact-type').value !== 'tel' || (e && e.isComposing)) return;
      var c = $('f-contact');
      var v = c.value.replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0); }).replace(/[^0-9]/g, '');
      if (v !== c.value) c.value = v;
    }

    ['f-shop', 'f-address', 'f-contact', 'f-email'].forEach(function (id) { $(id).addEventListener('input', update); });
    [pref, minor, $('f-contact-type')].forEach(function (el) { el.addEventListener('change', update); });
    major.addEventListener('change', function () { fillMinor(major.value, null); update(); });
    $('f-contact').addEventListener('input', cleanTel);
    $('f-contact').addEventListener('compositionend', function () { cleanTel(); update(); });
    $('f-genre-help-btn').addEventListener('click', function () {
      var h = $('f-genre-help');
      h.hidden = !h.hidden;
      this.classList.toggle('on', !h.hidden);
    });

    if (typeof IntersectionObserver !== 'undefined') {
      new IntersectionObserver(function (entries) {
        if (!$('f-shop-save')) return; // 別の画面へ移った後
        shopBtnVisible = entries[0].isIntersecting;
        update();
      }, { rootMargin: '0px 0px -60px 0px' }).observe($('f-shop-save'));
    }

    function saveShop() {
      if (shopSaving || !shopChanged()) { update(); return; }
      var v = readShop();
      if (v.major && !v.industryId) {
        MP.notice('業種は、小分類までお選びください。');
        return;
      }
      var contact = normalizeContact(v.jobContactType, v.jobContact);
      if (contact === null) { MP.notice(ERROR_TEXT['job_contact_' + v.jobContactType]); return; }
      $('f-contact').value = contact;
      v.jobContact = contact;
      shopSaving = true;
      $('f-shop-save').textContent = '保存中...';
      $('f-shop-save-fixed-btn').textContent = '保存中...';
      update();
      MPAPI.put('/profile/shop', {
        shopName: v.shopName, industryId: v.industryId, prefectureId: v.prefectureId,
        address: v.address, jobContactType: v.jobContactType, jobContact: v.jobContact,
      }).then(function (r) {
        if (r.status === 200) {
          savedShop = readShop();
          MP.toast('店舗情報を保存しました。');
        } else if (r.status !== 403) {
          MP.notice(ERROR_TEXT[r.json.error] || ('保存できませんでした（' + r.status + '）。お手数ですが、もう一度お試しください。'));
        }
      }).then(function () { shopSaving = false; update(); });
    }

    function saveEmail() {
      if (emailSaving || !emailChanged()) { update(); return; }
      var email = normalizeEmail($('f-email').value);
      if (email === null || email === '') { MP.notice(email === '' ? ERROR_TEXT.email_required : ERROR_TEXT.email); return; }
      $('f-email').value = email;
      emailSaving = true;
      $('f-email-save').textContent = '保存中...';
      update();
      MPAPI.put('/profile/email', { email: email }).then(function (r) {
        if (r.status === 200) {
          savedEmail = email;
          emailState = r.json.emailState || '';
          drawEmailState();
          if (r.json.sent === 'day' || r.json.sent === 'wait') MP.notice('連絡先メールアドレスを保存しました。\n' + MPMail.whyNot(r.json.sent, r.json.next, false));
          else if (r.json.sent === 'fail') MP.notice('連絡先メールアドレスを保存しました。\n確認メールは送信できませんでした。お手数ですが、時間をおいて、もう一度お試しください。');
          else MP.toast(r.json.sent === 'sent' ? '確認メールを送信しました。' : '連絡先メールアドレスを保存しました。');
          MPAPI.quietMe().catch(function () {});
        } else if (r.status !== 403) {
          MP.notice(ERROR_TEXT[r.json.error] || ('保存できませんでした（' + r.status + '）。お手数ですが、もう一度お試しください。'));
        }
      }).then(function () { emailSaving = false; update(); });
    }

    $('f-shop-save').addEventListener('click', saveShop);
    $('f-shop-save-fixed-btn').addEventListener('click', saveShop);
    $('f-email-save').addEventListener('click', saveEmail);

    // 保存していないまま、ほかのタブ・画面へ移る時・更新する時は確かめる
    MP.setLeaveGuard(function () {
      if (shopSaving || emailSaving) return false;
      if (!shopChanged() && !emailChanged()) return true;
      return MP.ask({
        title: shopChanged() ? '店舗情報の変更が保存されていません。' : '連絡先メールアドレスの変更が保存されていません。',
        ok: '保存せずに移る',
        cancel: '戻る',
      });
    });

    update();
  }

  MP.register('settings/account', render);
})();
