// 投稿文作成の画面（作る順番の3-1。画面見本_投稿文作成_01 を2026年12月21日 Kenさん承認）。
// ・中身は今のデモの投稿文作成201の①〜⑦と同じ形。⑧ハッシュタグ・⑨画像・⑩投稿日・写真から作る・人材募集は、あとの段階で作る（今は準備中）。
// ・作成は処理（/textgen/generate）が行う。プラン・作成の上限・入力の確かめも処理の側で行う（ここの確かめは、押す前の案内のため）。
// ・入力は、ほかの画面へ移っても消えないよう、作った部品をそのまま持っておく（「🔄 更新」でも消えない）。
// ・固定の見出しなどは決まった文字列で作り、利用者の値（店名・所在地・作った文）は textContent・value で入れる。
(function () {
  'use strict';

  var CHAR_LIMIT_DEFAULT = 140;
  var BUTTON_LABEL = '投稿文・<wbr>ハッシュタグを<wbr>作成'; // 3-2 でデモと同じ名前に戻した
  var PURPOSES = [
    ['product', '商品・メニューの紹介'], ['notice', 'お知らせ（営業日・休み・イベント）'], ['deal', 'お得な情報'],
    ['recruit', '人材募集'], ['daily', 'お店の様子・日常'], ['other', 'その他'],
  ];
  var REQUIRED = { product: ['tg-product', '紹介する商品・メニュー'], notice: ['tg-notice-text', 'お知らせの内容'], deal: ['tg-deal-text', 'お得な内容'], other: ['tg-other-text', 'どんな投稿にしたいか'] };
  var APPEALS = [['', 'おまかせ'], ['①限定', '限定'], ['③悩み解決', '悩み解決'], ['④トレンド', 'トレンド'], ['⑤信頼', '信頼'], ['⑥季節', '季節'], ['⑦新登場', '新登場'], ['⑧地域密着', '地域密着']];
  var APPEAL_HELP = [
    ['おまかせ', '文章に含めたいキーワードを見て、AIが合う訴求パターンを選びます。'],
    ['限定', '「今だけ」「数量限定」など、今しか手に入らないことを伝えます。'],
    ['悩み解決', 'お客様の困りごとを、どう解決できるかを伝えます。'],
    ['トレンド', '人気や話題になっていることを伝えます。'],
    ['信頼', '実績やこだわりなど、安心して選べる理由を伝えます。'],
    ['季節', '今の季節に合わせた話題で伝えます。'],
    ['新登場', '新しく始めた商品・メニューであることを伝えます。'],
    ['地域密着', '地元の方に向けて、身近なお店であることを伝えます。'],
  ];
  var SNS = [
    { id: 'x', key: 'X', name: 'X', icon: 'X', cls: 'tg-sns-x' },
    { id: 'instagram', key: 'Instagram', name: 'Instagram', icon: 'IG', cls: 'tg-sns-ig' },
    { id: 'threads', key: 'Threads', name: 'Threads', icon: '@', cls: 'tg-sns-th' },
  ];

  // ⑧ ハッシュタグ：SNSごとに付けられる数・AI で作った時に初めからチェックを付ける数（デモの HASHTAG_SNS_MAX・HASHTAG_RECOMMEND と同じ）
  var HT_SNS = [
    { key: 'X', name: 'X', icon: 'X', cls: 'tg-sns-x', max: 3, recommend: 2, limitText: '3個まで' },
    { key: 'Instagram', name: 'Instagram', icon: 'IG', cls: 'tg-sns-ig', max: 5, recommend: 5, limitText: '5個まで' },
    { key: 'Threads', name: 'Threads', icon: '@', cls: 'tg-sns-th', max: 1, recommend: 1, limitText: '1個のみ' },
  ];
  var htOrder = { X: [], Instagram: [], Threads: [] }; // SNSごとにチェックした順（古い順。上限を超えたら古い物から外す）

  var form = null;        // 作った部品（入力を持っておく）
  var st = {
    mode: '',             // '' まだ／'ai' AIで作る／'mine' 自分で書く
    snsInit: false,
    charLimit: CHAR_LIMIT_DEFAULT,
    shopName: null,       // 店名（null＝まだ分からない）
    address: null,        // 所在地（null＝まだ分からない）
    planName: '',
    maxSns: 3,
    busy: false,
  };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function show(id, on) { var e = $(id); if (e) e.classList.toggle('tg-off', !on); }

  // ── 画面の部品（固定の見出し・欄。利用者の値は入れない） ──
  function buildForm() {
    var f = el('div', 'tg-form');
    f.id = 'tg-form';
    var purposeHtml = PURPOSES.map(function (p) {
      return '<label><input type="radio" name="tg-purpose" value="' + p[0] + '">' + p[1] + '</label>';
    }).join('');
    var appealHtml = APPEALS.map(function (a, i) {
      return '<label><input type="radio" name="tg-appeal" value="' + a[0] + '"' + (i === 0 ? ' checked' : '') + '>' + a[1] + '</label>';
    }).join('');
    f.innerHTML =
      '<div class="tg-section">📝 投稿文を作る</div>' +
      '<div class="tg-plan-note tg-off" id="tg-plan-note">投稿文の<wbr>作成は、<wbr>FREEプランの<wbr>お申し込みから<wbr>ご利用<wbr>いただけます。</div>' +
      '<div class="tg-genre tg-off" id="tg-genre">業種が未登録です。設定画面の「登録」タブで大分類と小分類を登録すると、お店に合った投稿文になります。</div>' +

      '<div class="card"><div class="tg-title">① 投稿先の<wbr>SNSを<wbr>選ぶ</div>' +
      '<div class="tg-sns-list" id="tg-sns-list"></div>' +
      '<p class="tg-sns-note tg-off" id="tg-sns-plan-note"></p>' +
      '<p class="tg-sns-note tg-off" id="tg-sns-unconnected-note"></p></div>' +

      '<div class="card"><div class="tg-title">② 目的を<wbr>選ぶ</div>' +
      '<div class="tg-radio" id="tg-purpose-list">' + purposeHtml + '</div>' +
      '<div class="rc-note tg-off" id="tg-rc-purpose-note">人材募集は<wbr>AIを<wbr>使わず、<wbr>入力した内容を<wbr>決まった形に<wbr>並べます。<wbr>ハッシュタグは<wbr>付きません。</div></div>' +
      // 人材募集（3-5。デモの liff_textgen.html195 と同じ形。AI を使わず、入力を決まった形に並べる）
      '<div class="card tg-off" id="tg-rc-reg"><div class="tg-title">③ 登録している<wbr>情報<span class="tg-tag">（必須）</span></div>' +
      '<div class="rc-row"><span class="rc-k">店名・社名</span><span class="rc-v" id="rc-shop">確認中…</span></div>' +
      '<div class="rc-row"><span class="rc-k">所在地</span><span class="rc-v" id="rc-addr">確認中…</span></div>' +
      '<div class="rc-row"><span class="rc-k">連絡先</span><span class="rc-v" id="rc-contact">確認中…</span></div>' +
      '<div class="rc-note" id="rc-reg-ok">投稿文に<wbr>そのまま<wbr>載ります。<wbr>変更は、<wbr>設定画面で<wbr>行ってください。</div>' +
      '<div class="rc-ng tg-off" id="rc-reg-ng"><b id="rc-reg-ng-title"></b><span id="rc-reg-ng-text"></span></div>' +
      '<button class="rc-set" type="button" id="rc-set-btn">⚙️ 設定画面で<wbr>変更する</button></div>' +
      '<div class="card tg-off" id="tg-rc-card"><div class="tg-title">④ 求人の<wbr>内容</div>' +
      '<div class="rc-meter" id="rc-meter"><div class="rc-meter-t"><span>投稿文の文字数</span><span><b id="rc-used">0</b>／<span id="rc-lim">140</span>字<wbr>（<span id="rc-rest-label">残り</span><b id="rc-rest">140</b>字）</span></div><div class="rc-bar"><i id="rc-bar"></i></div></div>' +
      '<div class="tg-lbl">仕事の内容<span class="tg-tag">（必須）</span></div>' +
      '<input type="text" class="tg-in rc-free" id="rc-job" placeholder="例：賃貸物件の案内・契約の手続き">' +
      '<div class="rc-left">あと<b class="rc-rest2">140</b>字まで<wbr>入力できます</div>' +
      '<div class="rc-blk"><div class="tg-lbl">雇用形態<span class="tg-tag">（必須・<wbr>いくつでも）</span></div>' +
      '<div class="rc-chips" id="rc-employ"><button type="button" class="rc-chip" data-v="正社員">正社員</button><button type="button" class="rc-chip" data-v="契約社員">契約社員</button><button type="button" class="rc-chip" data-v="パート・アルバイト">パート・<wbr>アルバイト</button></div></div>' +
      '<div class="rc-blk"><div class="tg-lbl">賃金<span class="tg-tag">（必須）</span></div>' +
      '<div class="rc-line"><select class="tg-in rc-sel" id="rc-wage-type"><option value="時給">時給</option><option value="日給">日給</option><option value="月給">月給</option><option value="年収">年収</option></select>' +
      '<input type="text" class="tg-in rc-num" id="rc-wage-min" inputmode="decimal"><span id="rc-unit-1">円</span><span>〜</span><input type="text" class="tg-in rc-num" id="rc-wage-max" inputmode="decimal"><span id="rc-unit-2">円</span></div>' +
      '<div class="rc-note" style="margin-top:3px;">時給・日給は<wbr>円、<wbr>月給・年収は<wbr>万円で<wbr>入力します。<wbr>数字だけを<wbr>入力してください。<wbr>「〜」の右は<wbr>空欄でもかまいません。</div></div>' +
      '<div class="rc-blk"><div class="tg-lbl">働く場所<span class="tg-tag">（必須）</span></div>' +
      '<button type="button" class="tg-check checked" id="rc-place-same"><span class="tg-box17">✓</span>所在地と<wbr>同じ</button>' +
      '<div class="tg-off" id="rc-place-wrap" style="margin-top:6px;"><input type="text" class="tg-in rc-free" id="rc-place" placeholder="例：大阪市北区梅田2-3-4"><div class="rc-left">あと<b class="rc-rest2">140</b>字まで<wbr>入力できます</div></div>' +
      '<div class="rc-note" style="margin-top:3px;" id="rc-place-note">所在地と<wbr>違う場合は、<wbr>チェックを<wbr>外すと<wbr>入力欄が<wbr>表示されます。</div></div>' +
      '<div class="rc-blk"><div class="tg-lbl">勤務時間<span class="tg-tag">（任意）</span></div>' +
      '<div class="rc-line"><select class="tg-in rc-sel" id="rc-time-from"></select><span>〜</span><select class="tg-in rc-sel" id="rc-time-to"></select></div>' +
      '<button type="button" class="tg-check" id="rc-shift"><span class="tg-box17"></span>シフト制</button></div>' +
      '<div class="rc-blk"><div class="tg-lbl">ひとこと<span class="tg-tag">（任意）</span></div>' +
      '<input type="text" class="tg-in rc-free" id="rc-comment">' +
      '<div class="rc-left">あと<b class="rc-rest2">140</b>字まで<wbr>入力できます</div>' +
      '<div class="rc-ex" id="rc-ex"><button type="button">一緒に働ける仲間を募集しています。</button><button type="button">お気軽にご応募ください。</button><button type="button">ご応募をお待ちしています。</button></div></div></div>' +

      '<div class="card tg-off" id="tg-card-mode"><div class="tg-title">③ 作り方を<wbr>選ぶ</div>' +
      '<div class="tg-seg"><button type="button" id="tg-mode-ai">AIで作る</button><button type="button" id="tg-mode-mine">自分で書く</button></div></div>' +

      '<div class="card tg-off" id="tg-card-material"><div class="tg-title">④ 投稿の<wbr>内容・<wbr>写真・<wbr>キーワード</div>' +
      '<div class="tg-box tg-off" id="tg-f-product"><div class="tg-lbl">紹介する商品・メニュー<span class="tg-tag">（必須）</span></div>' +
      '<input type="text" class="tg-in" id="tg-product" maxlength="40">' +
      '<div class="tg-lbl" style="margin-top:10px;">訴求パターン<button type="button" class="help-btn" id="tg-appeal-help-btn" aria-label="訴求パターンの説明">？</button></div>' +
      '<div class="tg-help tg-off" id="tg-appeal-help"></div>' +
      '<div class="tg-radio tg-radio-2col" id="tg-appeal-list">' + appealHtml + '</div>' +
      '<div class="tg-off" id="tg-area-wrap"><div class="tg-lbl" style="margin-top:10px;">地域名<span class="tg-tag">（必須）</span></div>' +
      '<input type="text" class="tg-in" id="tg-area" maxlength="20" placeholder="例：中央区・梅田・〇〇駅前"></div></div>' +
      '<div class="tg-box tg-off" id="tg-f-notice"><div class="tg-lbl">お知らせの内容<span class="tg-tag">（必須）</span></div>' +
      '<textarea class="tg-in" id="tg-notice-text" maxlength="100" rows="2"></textarea>' +
      '<div class="tg-lbl">期間<span class="tg-tag">（任意）</span></div>' +
      '<div class="tg-period"><input type="date" class="tg-in" id="tg-notice-from"><span>〜</span><input type="date" class="tg-in" id="tg-notice-to"></div></div>' +
      '<div class="tg-box tg-off" id="tg-f-deal"><div class="tg-lbl">お得な内容<span class="tg-tag">（必須）</span></div>' +
      '<input type="text" class="tg-in" id="tg-deal-text" maxlength="60">' +
      '<div class="tg-lbl">期間<span class="tg-tag">（任意）</span></div>' +
      '<div class="tg-period"><input type="date" class="tg-in" id="tg-deal-from"><span>〜</span><input type="date" class="tg-in" id="tg-deal-to"></div></div>' +
      '<div class="tg-box tg-off" id="tg-f-other"><div class="tg-lbl">どんな投稿にしたいか<span class="tg-tag">（必須）</span></div>' +
      '<textarea class="tg-in" id="tg-other-text" maxlength="100" rows="2"></textarea></div>' +
      '<div class="tg-head">📷 写真から作る<span class="tg-tag">（任意）</span></div>' +
      '<input type="file" id="tg-photo-file" accept="image/*" hidden><input type="file" id="tg-photo-cam" accept="image/*" capture="environment" hidden>' +
      '<div class="tg-photo-btns" id="tg-photo-btns"><button type="button" class="tg-photo-btn" id="tg-photo-pick">📁 フォルダから<wbr>選ぶ</button><button type="button" class="tg-photo-btn tg-photo-cam" id="tg-photo-shoot">📷 写真を<wbr>撮る</button></div>' +
      '<div class="tg-photo-sel tg-off" id="tg-photo-sel"><div class="tg-photo-row"><img class="tg-photo-thumb" id="tg-photo-thumb" alt="選んだ写真">' +
      '<div class="tg-photo-side"><button type="button" class="tg-check checked" id="tg-photo-use"><span class="tg-box17">✓</span>この<wbr>写真の<wbr>内容も<wbr>文に<wbr>使う</button><div class="tg-photo-status" id="tg-photo-status"></div></div></div>' +
      '<div class="tg-photo-acts"><button type="button" class="tg-small-btn" id="tg-photo-again">写真を<wbr>選び直す</button><button type="button" class="tg-small-btn tg-cancel" id="tg-photo-cancel">キャンセル</button></div></div>' +
      '<div class="tg-head">🔑 文章に<wbr>含めたい<wbr>キーワード<span class="tg-tag">（任意）</span></div>' +
      '<div class="tg-kw"><input type="text" id="tg-kw-1" maxlength="10" placeholder="10文字以内"><input type="text" id="tg-kw-2" maxlength="10" placeholder="10文字以内"><input type="text" id="tg-kw-3" maxlength="10" placeholder="10文字以内"></div></div>' +

      '<div class="card tg-off" id="tg-card-include"><div class="tg-title">⑤ 店名を<wbr>文章に<wbr>含める</div>' +
      '<div class="tg-checks"><button type="button" class="tg-check" id="tg-inc-shop"><span class="tg-box17"></span>店名を<wbr>含める</button></div></div>' +

      '<div class="tg-off" id="tg-gen-wrap"><button type="button" class="tg-gen" id="tg-gen"><span style="font-size:20px;">✨</span>' + BUTTON_LABEL + '</button>' +
      '<div class="tg-quota" id="tg-quota"></div>' +
      '<div class="tg-busy" id="tg-busy"><div class="tg-dots"><i></i><i></i><i></i></div>' +
      '<div class="tg-busy-text">AIが<wbr>投稿文を<wbr>作成しています…<br>少々<wbr>お待ちください。</div></div></div>' +

      '<div class="card tg-off" id="tg-card-post"><div class="tg-title" id="tg-post-title">⑥ 投稿文を<wbr>確認・編集する</div>' +
      '<div class="rc-note tg-off" id="rc-post-note" style="margin:0 0 8px;">人材募集の投稿文は、<wbr>ここでは<wbr>編集できません。<wbr>③④の内容を<wbr>修正してください。<wbr>どのSNSにも<wbr>同じ文が<wbr>載ります。</div>' +
      '<div class="tg-caution" id="tg-post-caution" style="margin-bottom:8px;">⚠️ ハッシュタグ<wbr>（#）は<wbr>投稿文に<wbr>入れず、<wbr>⑧に<wbr>入力してください。<wbr>投稿文に<wbr>入れると<wbr>予約できません。</div>' +
      '<textarea class="tg-post" id="tg-post" placeholder="AIで作成した投稿文がここに表示されます。直接入力することもできます。"></textarea>' +
      '<div class="tg-counter"><span class="tg-count" id="tg-count">0字</span><div class="tg-bar"><i id="tg-bar" style="width:0%;"></i></div>' +
      '<span class="tg-limit" id="tg-limit">上限140字<wbr>（半角280字）</span></div>' +
      '<div class="tg-total tg-off" id="tg-total"></div>' +
      '<div class="tg-url" id="tg-url">🔗 <strong>投稿文に<wbr>URLが<wbr>含まれています。</strong><br>当サービスは<wbr>XへのURL付き投稿に<wbr>対応していないため、<wbr>Xは<wbr>自動的に<wbr>除外されます。</div></div>' +

      '<div class="card tg-off" id="tg-card-end"><div class="tg-title">⑦ 投稿文の<wbr>最後に<wbr>店名・所在地を<wbr>付ける</div>' +
      '<div class="tg-checks"><button type="button" class="tg-check" id="tg-end-shop"><span class="tg-box17"></span>店名を<wbr>付ける</button>' +
      '<button type="button" class="tg-check" id="tg-end-addr"><span class="tg-box17"></span>所在地を<wbr>付ける</button></div>' +
      '<div class="tg-caution" style="margin-top:10px;">⚠️ 付けた後に<wbr>文字数の上限を<wbr>超えた場合は、<wbr>投稿文を<wbr>短くしてください。<wbr>上限を<wbr>超えたままでは<wbr>予約できません。</div></div>' +

      '<div class="card tg-off" id="tg-card-hashtag"><div class="tg-title">⑧ ハッシュタグ<button type="button" class="help-btn" id="tg-ht-help-btn" aria-label="ハッシュタグの説明">？</button></div>' +
      '<div class="tg-help tg-off" id="tg-ht-help"><p>AIが<wbr>作成した<wbr>ハッシュタグが<wbr>表示されます。<wbr>投稿文と<wbr>同じように<wbr>編集できます。<wbr>チェックした<wbr>SNSにだけ<wbr>付けます。<wbr>「#」は<wbr>自動で<wbr>付きます。</p>' +
      '<p>文字数には、<wbr>「#」と<wbr>タグの間の<wbr>空白、<wbr>投稿文との間の<wbr>改行も<wbr>含まれます<wbr>（半角は<wbr>0.5字）。<wbr>例：<wbr>「カフェ」（3字）を<wbr>1つ<wbr>付けると<wbr>約5字、<wbr>2つ目からは<wbr>1つにつき<wbr>「タグの<wbr>字数＋1字」<wbr>増えます。</p></div>' +
      '<div class="tg-ht-status" id="tg-ht-status"></div>' +
      '<div class="tg-ht-head"><div class="tg-ht-spacer"></div><div class="tg-ht-checks">' + HT_SNS.map(function (h) {
        return '<span class="tg-ht-col tg-ht-col-' + h.key + '"><span class="tg-sns-icon ' + h.cls + '">' + h.icon + '</span><span class="tg-ht-limit">' + h.limitText + '</span></span>';
      }).join('') + '</div></div>' +
      '<div id="tg-ht-rows">' + [1, 2, 3, 4, 5].map(function (i) {
        return '<div class="tg-ht-row"><div class="tg-ht-wrap"><span class="tg-ht-prefix">#</span><input type="text" class="tg-ht-input" id="tg-ht-' + i + '" maxlength="10" placeholder="10文字以内"></div>' +
          '<div class="tg-ht-checks">' + HT_SNS.map(function (h) {
            return '<span class="tg-ht-col tg-ht-col-' + h.key + '"><input type="checkbox" id="tg-ht-' + i + '-' + h.key + '" aria-label="' + h.name + 'に付ける"></span>';
          }).join('') + '</div></div>';
      }).join('') + '</div></div>' +

      '<div class="card tg-later-card tg-off" id="tg-card-later"><b id="tg-later-title">⑨ 画像・<wbr>⑩ 投稿日・<wbr>予約</b><br>準備中です。</div>';
    return f;
  }

  // ── つなぐ（部品を作った時に1回だけ） ──
  function wire() {
    SNS.forEach(function (s) {
      var b = el('button', 'tg-sns');
      b.type = 'button';
      b.id = 'tg-sns-' + s.id;
      var ic = el('div', 'tg-sns-icon ' + s.cls, s.icon);
      b.appendChild(ic);
      b.appendChild(el('div', 'tg-sns-name', s.name));
      b.appendChild(el('div', 'tg-dot'));
      b.addEventListener('click', function () { toggleSns(s); });
      $('tg-sns-list').appendChild(b);
    });
    Array.prototype.forEach.call(document.querySelectorAll('input[name="tg-purpose"]'), function (r) {
      r.addEventListener('change', function () { onPurposeChange(r.value); });
    });
    // 人材募集（3-5）
    rcInitTimes();
    ['rc-job', 'rc-place', 'rc-comment'].forEach(function (id) {
      $(id).addEventListener('input', rcOnInput);
      $(id).addEventListener('compositionend', rcOnInput);
    });
    Array.prototype.forEach.call($('rc-employ').children, function (b) { b.addEventListener('click', function () { b.classList.toggle('on'); rcUpdate(); }); });
    $('rc-wage-type').addEventListener('change', rcOnWageType);
    ['rc-wage-min', 'rc-wage-max'].forEach(function (id) { $(id).addEventListener('input', function () { rcOnWage($(id)); }); });
    $('rc-place-same').addEventListener('click', function () { toggleCheck($('rc-place-same')); rcOnPlaceSame(); });
    $('rc-shift').addEventListener('click', function () { toggleCheck($('rc-shift')); rcUpdate(); });
    ['rc-time-from', 'rc-time-to'].forEach(function (id) { $(id).addEventListener('change', function () { rcUpdate(); }); });
    Array.prototype.forEach.call($('rc-ex').children, function (b) { b.addEventListener('click', function () { rcSetComment(b.textContent); }); });
    $('rc-set-btn').addEventListener('click', function () { MP.go('settings', 'account'); });
    window.addEventListener('resize', rcPlaceMeter);
    $('tg-mode-ai').addEventListener('click', function () { setMode('ai'); });
    $('tg-mode-mine').addEventListener('click', function () { setMode('mine'); });
    $('tg-appeal-list').addEventListener('change', renderArea);
    $('tg-appeal-help-btn').addEventListener('click', toggleAppealHelp);
    ['notice', 'deal'].forEach(function (k) {
      $('tg-' + k + '-from').addEventListener('change', function () { onPeriodChange(k, 'from'); });
      $('tg-' + k + '-to').addEventListener('change', function () { onPeriodChange(k, 'to'); });
    });
    $('tg-inc-shop').addEventListener('click', function () { toggleCheck($('tg-inc-shop')); });
    $('tg-photo-pick').addEventListener('click', function () { $('tg-photo-file').click(); });
    $('tg-photo-shoot').addEventListener('click', function () { $('tg-photo-cam').click(); });
    $('tg-photo-again').addEventListener('click', function () { $('tg-photo-file').click(); });
    $('tg-photo-cancel').addEventListener('click', function () { setPhoto(null); });
    $('tg-photo-file').addEventListener('change', onPhotoFile);
    $('tg-photo-cam').addEventListener('change', onPhotoFile);
    $('tg-photo-use').addEventListener('click', function () { toggleCheck($('tg-photo-use')); renderPhotoStatus(); });
    $('tg-end-shop').addEventListener('click', function () { toggleEndLine('shop'); });
    $('tg-end-addr').addEventListener('click', function () { toggleEndLine('address'); });
    $('tg-gen').addEventListener('click', confirmAndGenerate);
    $('tg-ht-help-btn').addEventListener('click', function () {
      var open = $('tg-ht-help').classList.toggle('tg-off') === false;
      $('tg-ht-help-btn').classList.toggle('on', open);
    });
    for (var i = 1; i <= 5; i++) {
      $('tg-ht-' + i).addEventListener('input', onHashtagChange);
      HT_SNS.forEach(function (h) {
        var row = i;
        $('tg-ht-' + row + '-' + h.key).addEventListener('change', function () { onHashtagCheck(row, h.key); });
      });
    }
    var ta = $('tg-post');
    ta.addEventListener('input', updateCharCount);
    ta.addEventListener('compositionend', updateCharCount);
  }

  // ── 画面を出す ──
  function renderForm(box) {
    if (!form) {
      form = buildForm();
      box.appendChild(form);
      wire();
      renderFlow();
      updateCharCount();
    } else {
      box.appendChild(form);
    }
    refresh();
  }

  // 本人の情報（プラン・連携）と、作成の状態（残りの回数・店名・所在地）を読み直す
  function refresh() {
    var here = MP.current();
    Promise.all([MPAPI.me(), MPAPI.get('/textgen/status')]).then(function (res) {
      var now = MP.current();
      if (now.screen !== here.screen || now.tab !== here.tab) return;
      var me = res[0];
      var s = res[1];
      if (me) applyMe(me);
      if (s && s.status === 200 && s.json && s.json.ok) applyStatus(s.json);
      else if (st.profileOk === null) { st.profileOk = false; rcRenderReg(); }
      else if (s && s.status === 503 && s.json && s.json.maintenance) MP.showCover('maintenance', s.json.message);
      else if (s && s.status !== 403) setQuotaText('作れる回数を確認できませんでした。右上の「🔄 更新」を押してください。');
    });
  }

  function applyStatus(j) {
    st.shopName = typeof j.shopName === 'string' ? j.shopName : '';
    st.address = typeof j.address === 'string' ? j.address : '';
    st.recruitContact = typeof j.recruitContact === 'string' ? j.recruitContact : '';
    // 求人の連絡先を読めなかった時は「確認できませんでした」にする（未登録と取り違えないように）
    st.profileOk = j.recruitContactError ? false : true;
    st.charLimit = typeof j.maxChars === 'number' && j.maxChars > 0 ? j.maxChars : CHAR_LIMIT_DEFAULT;
    $('tg-limit').textContent = '上限' + st.charLimit + '字（半角' + st.charLimit * 2 + '字）';
    rcRenderReg();
    rcUpdate();
    show('tg-genre', !j.hasIndustry);
    show('tg-plan-note', j.reason === 'plan_required');
    if (j.canGenerate) setQuota(j.remaining, j.limit);
    else setQuotaText('');
    updateCharCount();
  }

  function setQuota(remaining, limit) {
    if (typeof remaining !== 'number' || typeof limit !== 'number') return;
    var q = $('tg-quota');
    q.textContent = '';
    q.appendChild(document.createTextNode('今のご利用期間に作れる回数：'));
    q.appendChild(document.createElement('wbr'));
    q.appendChild(el('b', '', '残り' + remaining.toLocaleString('ja-JP') + '回'));
    q.appendChild(document.createElement('wbr'));
    q.appendChild(document.createTextNode('（' + limit.toLocaleString('ja-JP') + '回まで）'));
  }
  function setQuotaText(t) { $('tg-quota').textContent = t; }

  // ── ① 投稿先 ──
  function applyMe(me) {
    var plan = me.plan || {};
    st.planName = plan.name || '';
    st.maxSns = typeof plan.maxSns === 'number' ? plan.maxSns : 0;
    var list = Array.isArray(me.sns) ? me.sns : [];
    var unconnected = [];
    SNS.forEach(function (s) {
      var b = $('tg-sns-' + s.id);
      var conn = list.some(function (c) { return c && c.sns === s.id && c.status === 'connected'; });
      var blockedByPlan = s.id === 'x' && !plan.xAllowed;
      var ok = conn && !blockedByPlan;
      if (!conn && !blockedByPlan) unconnected.push(s.name);
      b.classList.toggle('disabled', !ok);
      b.disabled = !ok;
      if (!ok) setSnsChecked(b, false);
      else if (!st.snsInit) setSnsChecked(b, true);
    });
    st.snsInit = true;
    enforceSnsLimit();
    var pn = $('tg-sns-plan-note');
    if (!plan.xAllowed && plan.code && plan.code !== 'TRIAL') {
      pn.innerHTML = '';
      pn.textContent = '💎 ' + st.planName + 'プランは、InstagramとThreadsの2つまでです。';
      show('tg-sns-plan-note', true);
    } else {
      show('tg-sns-plan-note', false);
    }
    var un = $('tg-sns-unconnected-note');
    if (plan.code === 'TRIAL') {
      un.textContent = '⚠️ SNSの連携は、プランのお申し込み後に使えます。';
      show('tg-sns-unconnected-note', true);
    } else if (unconnected.length) {
      un.textContent = '⚠️ ' + unconnected.join('・') + 'は未連携です（設定画面で連携できます）。';
      show('tg-sns-unconnected-note', true);
    } else {
      show('tg-sns-unconnected-note', false);
    }
    updateCharCount();
  }
  function setSnsChecked(b, on) {
    b.classList.toggle('checked', on);
    b.querySelector('.tg-dot').textContent = on ? '✓' : '';
  }
  function checkedSns() {
    return SNS.filter(function (s) { return $('tg-sns-' + s.id).classList.contains('checked'); }).map(function (s) { return s.key; });
  }
  // 選べる数を超えていたら、後ろ（Threads → Instagram → X）から外す
  function enforceSnsLimit() {
    ['threads', 'instagram', 'x'].forEach(function (id) {
      var b = $('tg-sns-' + id);
      if (checkedSns().length > st.maxSns && b.classList.contains('checked')) setSnsChecked(b, false);
    });
  }
  function toggleSns(s) {
    var b = $('tg-sns-' + s.id);
    if (b.classList.contains('disabled')) return;
    var on = !b.classList.contains('checked');
    if (on && checkedSns().length >= st.maxSns) {
      MP.notice((st.planName || '現在の') + 'プランで選べる投稿先は' + st.maxSns + 'つまでです。\n別のSNSにする場合は、先にチェックを外してください。');
      return;
    }
    setSnsChecked(b, on);
    updateCharCount();
  }

  // ── ②③ 目的と作り方で、下のカードを出し分ける ──
  function purpose() {
    var r = document.querySelector('input[name="tg-purpose"]:checked');
    return r ? r.value : '';
  }
  function setMode(m) {
    st.mode = m;
    $('tg-mode-ai').classList.toggle('on', m === 'ai');
    $('tg-mode-mine').classList.toggle('on', m === 'mine');
    renderFlow();
  }
  function renderFlow() {
    var p = purpose();
    var rec = p === 'recruit';
    var started = !!p && !rec;
    var below = rec || (started && !!st.mode);
    var ai = started && !!st.mode && st.mode === 'ai';
    // 人材募集：③登録している情報・④求人の内容・⑤投稿文を確認する（直せない）・⑥画像・⑦投稿日（作り方・AIの欄・店名と所在地を付ける・ハッシュタグは出さない）
    show('tg-rc-purpose-note', rec);
    show('tg-rc-reg', rec);
    show('tg-rc-card', rec);
    show('rc-post-note', rec);
    show('tg-post-caution', !rec);
    show('tg-card-mode', started);
    show('tg-card-material', ai);
    show('tg-card-include', ai);
    show('tg-gen-wrap', ai);
    ['tg-card-post', 'tg-card-later'].forEach(function (id) { show(id, below); });
    ['tg-card-end', 'tg-card-hashtag'].forEach(function (id) { show(id, below && !rec); });
    $('tg-post-title').innerHTML = rec ? '⑤ 投稿文を<wbr>確認する' : '⑥ 投稿文を<wbr>確認・編集する';
    $('tg-later-title').innerHTML = rec ? '⑥ 画像・<wbr>⑦ 投稿日・<wbr>予約' : '⑨ 画像・<wbr>⑩ 投稿日・<wbr>予約';
    var ta = $('tg-post');
    ta.readOnly = rec;
    ta.placeholder = rec ? '④を入れると、投稿文がここに表示されます。' : 'AIで作成した投稿文がここに表示されます。直接入力することもできます。';
    rcRenderReg();
    if (rec) rcUpdate();
    ['product', 'notice', 'deal', 'other'].forEach(function (k) { show('tg-f-' + k, p === k); });
    renderArea();
  }

  // 訴求パターン「地域密着」の時だけ、地域名の欄を出す
  function appeal() {
    var a = document.querySelector('input[name="tg-appeal"]:checked');
    return a ? a.value : '';
  }
  function isAreaAppeal() { return purpose() === 'product' && appeal() === '⑧地域密着'; }
  function renderArea() { show('tg-area-wrap', isAreaAppeal()); }

  function toggleAppealHelp() {
    var box = $('tg-appeal-help');
    if (!box.childNodes.length) {
      APPEAL_HELP.forEach(function (a) {
        var p = el('p');
        p.appendChild(el('b', '', a[0]));
        p.appendChild(document.createElement('br'));
        p.appendChild(document.createTextNode(a[1]));
        box.appendChild(p);
      });
    }
    var open = box.classList.toggle('tg-off') === false;
    $('tg-appeal-help-btn').classList.toggle('on', open);
  }

  // 期間：始まりを選んだ時に終わりが空なら同じ日を入れる。終わりは始まりより前にできない（デモの onPeriodChange）
  function onPeriodChange(key, which) {
    var from = $('tg-' + key + '-from');
    var to = $('tg-' + key + '-to');
    if (which === 'from' && from.value && !to.value) to.value = from.value;
    if (from.value && to.value && to.value < from.value) {
      to.value = '';
      MP.notice(which === 'from' ? '期間の終わりの日を選び直してください。' : '期間の終わりの日は、始まりの日より後の日を選んでください。');
    }
    to.min = from.value || '';
    from.max = to.value || '';
  }

  // ── ⑤⑦ のチェック ──
  // ── 写真から作る（作る順番の3-3。デモの投稿文作成の ensurePhotoDescription と同じ考え方）──
  // ・写真の読み取りは、作成を押した時に1回だけ（/textgen/photo）。同じ写真なら説明文を使い回す（回数も増えない）。
  // ・AIに送る写真は、長い辺を1024pxまでに小さくして、必ずJPEGにする（iPhoneのHEICなどもJPEGになる）。
  // ・写真は読み取りにだけ使う（3-3 では、どこにも保存しない）。
  var PHOTO = { url: null, img: null, token: 0, desc: '', state: '', pending: null };
  var PHOTO_MSG = {
    bad: '写真を読み込めませんでした。別の写真を選んでください。',
    unclear: '写真の内容を読み取れませんでした。\n別の写真にするか、④の「この写真の内容も文に使う」のチェックを外して作成してください。',
    changed: '作成の途中で写真が変わりました。もう一度「投稿文・ハッシュタグを作成」を押してください。',
    net: '通信エラーのため、写真の内容を読み取れませんでした。もう一度お試しください。',
    uncheck: '\n④の「この写真の内容も文に使う」のチェックを外すと、写真を使わずに作成できます。',
  };
  function onPhotoFile(e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    // 元の写真は文字にせず、スマホの中の場所（URL.createObjectURL）で持つ（大きな写真でも重くならないように）
    var url = URL.createObjectURL(f);
    var img = new Image();
    img.onload = function () { setPhoto(url, img); };
    img.onerror = function () { URL.revokeObjectURL(url); MP.notice(PHOTO_MSG.bad); };
    img.src = url;
  }
  function setPhoto(url, img) {
    if (PHOTO.url && PHOTO.url !== url) URL.revokeObjectURL(PHOTO.url);
    PHOTO.url = url; PHOTO.img = img || null; PHOTO.token++; PHOTO.desc = ''; PHOTO.state = ''; PHOTO.pending = null;
    $('tg-photo-btns').classList.toggle('tg-off', !!url);
    $('tg-photo-sel').classList.toggle('tg-off', !url);
    if (url) $('tg-photo-thumb').src = url; else { $('tg-photo-thumb').removeAttribute('src'); setCheck($('tg-photo-use'), true); }
    renderPhotoStatus();
  }
  function photoUse() { return !!PHOTO.url && isOn('tg-photo-use'); }
  function renderPhotoStatus() {
    var el = $('tg-photo-status');
    if (!PHOTO.url) { el.textContent = ''; return; }
    if (!photoUse()) { el.textContent = 'この写真は、投稿の画像にだけ使います。'; return; }
    if (PHOTO.state === 'loading') { el.textContent = '写真の内容を読み取っています…'; return; }
    if (PHOTO.state === 'ok') { el.textContent = '読み取った内容：' + PHOTO.desc; return; }
    if (PHOTO.state === 'unclear') { el.textContent = '写真の内容を読み取れませんでした。別の写真にするか、チェックを外してください。'; return; }
    el.textContent = '「投稿文・ハッシュタグを作成」を押すと、写真の内容を読み取ります。';
  }
  function resizePhotoForAi() {
    var MAX_SIDE = 1024;
    var img = PHOTO.img;
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    var scale = Math.min(1, MAX_SIDE / Math.max(w, h));
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * scale));
    c.height = Math.max(1, Math.round(h * scale));
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; // 透過のある写真（PNG）は白の上に描く
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  }
  // 今の写真の説明文を用意する（あれば使い回す。無ければ読み取る）。{ ok, text } か { ok:false, message } を返す
  function ensurePhotoDescription() {
    var token = PHOTO.token;
    if (PHOTO.state === 'ok') return Promise.resolve({ ok: true, text: PHOTO.desc });
    if (PHOTO.state === 'unclear') return Promise.resolve({ ok: false, message: PHOTO_MSG.unclear });
    if (PHOTO.pending) return PHOTO.pending;
    var data;
    try { data = resizePhotoForAi(); } catch (e) { return Promise.resolve({ ok: false, message: PHOTO_MSG.bad }); }
    PHOTO.state = 'loading';
    renderPhotoStatus();
    // 回数を数えるため、自動の再試行はしない（1回だけ送る）
    PHOTO.pending = MPAPI.post('/textgen/photo', { imageDataUrl: data }).then(function (r) {
      if (token !== PHOTO.token) return { ok: false, message: PHOTO_MSG.changed };
      PHOTO.pending = null;
      var j = r.json || {};
      if (r.status === 200 && j.ok) {
        if (j.unclear || typeof j.description !== 'string' || j.description === '') { PHOTO.state = 'unclear'; renderPhotoStatus(); return { ok: false, message: PHOTO_MSG.unclear }; }
        PHOTO.state = 'ok'; PHOTO.desc = j.description; renderPhotoStatus();
        return { ok: true, text: PHOTO.desc };
      }
      PHOTO.state = ''; renderPhotoStatus();
      if (r.status === 403 && j.error === 'suspended') return { ok: false, silent: true };
      if (r.status === 503 && j.maintenance) { MP.showCover('maintenance', j.message); return { ok: false, silent: true }; }
      if (r.status === 0) return { ok: false, message: PHOTO_MSG.net };
      var msg = typeof j.message === 'string' && j.message ? j.message : '写真の内容を読み取れませんでした。';
      return { ok: false, message: msg + PHOTO_MSG.uncheck };
    });
    return PHOTO.pending;
  }

  // ── 目的を変えた時：人材募集とほかの目的を行き来する時は、入力中の投稿文（人材募集の時は④の入力）が消えることを確かめる（デモと同じ）──
  function onPurposeChange(next) {
    var prev = st.purpose || '';
    var toRec = next === 'recruit' && prev !== 'recruit';
    var fromRec = prev === 'recruit' && next !== 'recruit';
    var ask = null;
    if (toRec && $('tg-post').value.trim() !== '') ask = { title: '人材募集に切り替えますか？', note: '入力中の投稿文は消えます。', ok: '切り替える' };
    if (fromRec && rcHasInput()) ask = { title: '目的を切り替えますか？', note: '人材募集で入力した内容は消えます。', ok: '切り替える' };
    var apply = function () {
      st.purpose = next;
      if (toRec) {
        $('tg-post').value = '';
        // 店名・所在地・求人の連絡先は、人材募集を選んだ時に取り直す（設定画面で変えた直後でも、新しい内容を使う）
        st.profileOk = null;
        refresh();
      }
      if (fromRec) { rcClear(); $('tg-post').value = ''; }
      renderFlow();
      updateCharCount();
      rcPlaceMeter();
    };
    if (!ask) { apply(); return; }
    MP.ask(ask).then(function (ok) {
      if (ok) { apply(); return; }
      var back = document.querySelector('input[name="tg-purpose"][value="' + prev + '"]');
      if (back) back.checked = true;
      else Array.prototype.forEach.call(document.querySelectorAll('input[name="tg-purpose"]'), function (r) { r.checked = false; });
    });
  }

  // ── 人材募集（作る順番の3-5。デモの liff_textgen.html195 と同じ。AI を使わず、入力した内容を決まった形に並べる）──
  // ・③の店名・所在地・求人の連絡先は設定画面の登録（/textgen/status）。ここでは直せない。
  // ・字数は⑥と同じ数え方で、どのSNSにも共通の上限。ハッシュタグは付けない。
  // ・自由に入れる欄（仕事の内容・働く場所・ひとこと）は、入れて上限を超える分を、その欄の後ろから消す（文字の変換中は消さない）。
  // ・「内容を確認する」（予約の前）の確かめと、ほかの目的で求人らしい言葉がある時の注意は、予約（作る順番の4）と一緒に作る。
  var RC_WAGE_UNIT = { '時給': '円', '日給': '円', '月給': '万円', '年収': '万円' };
  // 今の目的（確かめの窓が開いている間は、前の目的のまま）
  function isRecruit() { return st.purpose === 'recruit'; }
  function rcVal(id) { return String($(id).value || '').trim(); }
  function rcEmploy() { return Array.prototype.filter.call($('rc-employ').children, function (b) { return b.classList.contains('on'); }).map(function (b) { return b.getAttribute('data-v'); }); }
  function rcMoney(v, unit) {
    if (!v) return '';
    var n = Number(v);
    if (!isFinite(n)) return v;
    return unit === '円' ? n.toLocaleString('ja-JP') : String(n);
  }
  function rcProfile() {
    return st.profileOk ? { shopName: st.shopName || '', address: st.address || '', contact: st.recruitContact || '' } : {};
  }
  // 投稿文を組み立てる（入っていない項目の行は出さない）
  function rcBuildText() {
    var pf = rcProfile();
    var lines = ['【スタッフ募集】'];
    var job = rcVal('rc-job');
    if (job) lines.push('仕事：' + job);
    var emp = rcEmploy();
    if (emp.length) lines.push('雇用形態：' + emp.join('・'));
    var wt = rcVal('rc-wage-type') || '時給';
    var unit = RC_WAGE_UNIT[wt] || '円';
    var wmin = rcVal('rc-wage-min'), wmax = rcVal('rc-wage-max');
    if (wmin) lines.push('賃金：' + wt + rcMoney(wmin, unit) + unit + (wmax ? '〜' + rcMoney(wmax, unit) + unit : ''));
    var tf = rcVal('rc-time-from'), tt = rcVal('rc-time-to'), shift = isOn('rc-shift');
    if (tf && tt) lines.push('勤務時間：' + tf + '〜' + tt + (shift ? '（シフト制）' : ''));
    else if (shift) lines.push('勤務時間：シフト制');
    if (isOn('rc-place-same')) {
      if (pf.address) lines.push('所在地・勤務地：' + pf.address);
    } else {
      var pl = rcVal('rc-place');
      if (pl) lines.push('勤務地：' + pl);
      if (pf.address) lines.push('所在地：' + pf.address);
    }
    if (pf.shopName) lines.push(pf.shopName);
    if (pf.contact) lines.push('連絡先：' + pf.contact);
    var cm = rcVal('rc-comment');
    if (cm) lines.push(cm);
    return lines.join('\n');
  }
  // 入力が変わった時：自由に入れる欄の「#」を消し、上限を超える分を消してから、⑤と字数を直す
  function rcOnInput(e) {
    var t = e && e.target;
    // 「#」は文字の変換が終わってから消す（変換の途中で書き換えると、変換が壊れることがある）
    if (t && !(e && e.isComposing) && /[#＃]/.test(t.value)) t.value = t.value.replace(/[#＃]/g, '');
    rcUpdate(e && e.isComposing ? null : t);
  }
  function rcUpdate(trimEl) {
    if (!form || !isRecruit()) return;
    var limit = st.charLimit;
    var text = rcBuildText();
    if (trimEl && trimEl.value) {
      var chars = Array.from(trimEl.value);
      while (chars.length && countChars(text) > limit) {
        chars.pop();
        trimEl.value = chars.join('');
        text = rcBuildText();
      }
    }
    var ta = $('tg-post');
    if (ta.value !== text) { ta.value = text; updateCharCount(); }
    var used = countChars(text);
    var rest = limit - used;
    $('rc-meter').classList.toggle('over', rest < 0);
    $('rc-used').textContent = used;
    $('rc-lim').textContent = limit;
    $('rc-rest-label').textContent = rest < 0 ? 'オーバー' : '残り';
    $('rc-rest').textContent = Math.abs(rest);
    $('rc-bar').style.width = Math.min(100, used / limit * 100) + '%';
    Array.prototype.forEach.call(document.querySelectorAll('.rc-rest2'), function (b) { b.textContent = Math.max(0, rest); });
  }
  // 賃金：数字だけ（月給・年収は小数点1つまで）
  function rcCleanMoney(v, unit) {
    v = String(v || '').replace(/[０-９．]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
    if (unit === '円') return v.replace(/[^0-9]/g, '').slice(0, 7);
    v = v.replace(/[^0-9.]/g, '');
    var i = v.indexOf('.');
    if (i !== -1) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, '').slice(0, 1);
    return v.slice(0, 6);
  }
  function rcOnWage(input) {
    var unit = RC_WAGE_UNIT[rcVal('rc-wage-type')] || '円';
    var c = rcCleanMoney(input.value, unit);
    if (c !== input.value) input.value = c;
    rcUpdate();
  }
  function rcOnWageType() {
    var unit = RC_WAGE_UNIT[rcVal('rc-wage-type')] || '円';
    $('rc-unit-1').textContent = unit;
    $('rc-unit-2').textContent = unit;
    ['rc-wage-min', 'rc-wage-max'].forEach(function (id) { $(id).value = rcCleanMoney($(id).value, unit); });
    rcUpdate();
  }
  function rcOnPlaceSame() {
    var same = isOn('rc-place-same');
    show('rc-place-wrap', !same);
    show('rc-place-note', same);
    rcUpdate();
  }
  // ひとことの例：残りの字数に入らない時は入れない
  function rcSetComment(t) {
    var c = $('rc-comment');
    var old = c.value;
    c.value = t;
    if (countChars(rcBuildText()) > st.charLimit) {
      c.value = old;
      MP.notice('残りの字数が足りないため、入れられません。\nほかの項目を短くしてください。');
      return;
    }
    rcUpdate();
  }
  // 勤務時間の選び肢（30分ごと）
  function rcInitTimes() {
    ['rc-time-from', 'rc-time-to'].forEach(function (id) {
      var sel = $(id);
      sel.appendChild(new Option('－', ''));
      for (var m = 0; m < 24 * 60; m += 30) {
        var t = Math.floor(m / 60) + ':' + (m % 60 === 0 ? '00' : '30');
        sel.appendChild(new Option(t, t));
      }
    });
  }
  function rcHasInput() {
    return !!(rcVal('rc-job') || rcEmploy().length || rcVal('rc-wage-min') || rcVal('rc-wage-max') || !isOn('rc-place-same') || rcVal('rc-place') ||
      rcVal('rc-time-from') || rcVal('rc-time-to') || isOn('rc-shift') || rcVal('rc-comment'));
  }
  function rcClear() {
    ['rc-job', 'rc-wage-min', 'rc-wage-max', 'rc-place', 'rc-comment', 'rc-time-from', 'rc-time-to'].forEach(function (id) { $(id).value = ''; });
    Array.prototype.forEach.call($('rc-employ').children, function (b) { b.classList.remove('on'); });
    $('rc-wage-type').value = '時給';
    $('rc-unit-1').textContent = '円';
    $('rc-unit-2').textContent = '円';
    setCheck($('rc-place-same'), true);
    setCheck($('rc-shift'), false);
    show('rc-place-wrap', false);
    show('rc-place-note', true);
  }
  // 未登録の項目の名前（まだ分からない時は null）
  function rcMissingReg() {
    if (st.profileOk !== true) return null;
    var m = [];
    if (!st.shopName) m.push('店名・社名');
    if (!st.address) m.push('所在地');
    if (!st.recruitContact) m.push('連絡先');
    return m;
  }
  // ③：登録している情報を出す。そろうまで④から下は使えない
  function rcRenderReg() {
    if (!form) return;
    var loading = st.profileOk === null || st.profileOk === undefined;
    var failed = st.profileOk === false;
    var set = function (id, v) {
      var e = $(id);
      e.textContent = loading || failed ? '確認中…' : (v || '未登録');
      e.classList.toggle('rc-none', !loading && !failed && !v);
    };
    set('rc-shop', st.shopName);
    set('rc-addr', st.address);
    set('rc-contact', st.recruitContact);
    var missing = rcMissingReg();
    var ng = failed || !!(missing && missing.length);
    show('rc-reg-ng', ng);
    show('rc-reg-ok', !ng);
    if (failed) {
      $('rc-reg-ng-title').textContent = '⚠️ 登録している情報を確認できませんでした';
      $('rc-reg-ng-text').textContent = '画面を開き直してから、もう一度お試しください。';
    } else if (ng) {
      $('rc-reg-ng-title').textContent = '⚠️ 人材募集を作るには、登録が必要です';
      $('rc-reg-ng-text').textContent = '求人の投稿には、店名・社名、所在地、連絡先を載せる必要があります。設定画面で登録してください。';
    }
    $('rc-set-btn').textContent = (missing && missing.length) ? '⚙️ 設定画面で登録する' : '⚙️ 設定画面で変更する';
    var ready = !loading && !ng;
    ['tg-rc-card', 'tg-card-post', 'tg-card-later'].forEach(function (id) { $(id).classList.toggle('rc-dim', isRecruit() && !ready); });
  }
  // 字数の帯を、上の帯の下に止める
  function rcPlaceMeter() {
    if (!form) return;
    var top = document.querySelector('.topbar');
    var h = (top ? top.offsetHeight : 0);
    $('rc-meter').style.top = (h + 4) + 'px';
  }

  function toggleCheck(b) {
    var on = !b.classList.contains('checked');
    setCheck(b, on);
  }
  function setCheck(b, on) {
    b.classList.toggle('checked', on);
    b.querySelector('.tg-box17').textContent = on ? '✓' : '';
  }
  function isOn(id) { return $(id).classList.contains('checked'); }

  // ⑦：登録した店名・所在地を、AI を使わずに投稿文の最後の行として付け外しする（デモの toggleEndLine と同じ決まり）
  function endLineText(kind) {
    var v = kind === 'shop' ? st.shopName : st.address;
    return v ? (kind === 'shop' ? '🏠' : '📍') + v : '';
  }
  function isEndLine(t, line, mark) {
    if (!line || !t) return false;
    if (t === line) return true;
    return t.length > mark.length && t.indexOf(mark) === 0 && line.indexOf(t) === 0;
  }
  function rebuildEndLines(text, want) {
    var shopLine = endLineText('shop');
    var addrLine = endLineText('address');
    var lines = String(text || '').split('\n').filter(function (l) {
      var t = l.trim();
      return !(isEndLine(t, shopLine, '🏠') || isEndLine(t, addrLine, '📍'));
    });
    var body = lines.join('\n').replace(/\s+$/, '');
    var add = [];
    if (want.shop && shopLine) add.push(shopLine);
    if (want.address && addrLine) add.push(addrLine);
    if (!add.length) return body;
    return body === '' ? add.join('\n') : body + '\n' + add.join('\n');
  }
  function toggleEndLine(kind) {
    var id = kind === 'shop' ? 'tg-end-shop' : 'tg-end-addr';
    var label = kind === 'shop' ? '店名' : '所在地';
    var turningOn = !isOn(id);
    var ta = $('tg-post');
    if (turningOn) {
      var v = kind === 'shop' ? st.shopName : st.address;
      if (v === null) { MP.notice(label + 'を確認できませんでした。右上の「🔄 更新」を押してから、もう一度お試しください。'); return; }
      if (v === '') { MP.notice(label + 'が未登録です。設定画面から登録してください。'); return; }
      if (ta.value.trim() === '') { MP.notice('投稿文が空のため、' + label + 'は付けられません。\n先に投稿文を作成するか、⑥に入力してください。'); return; }
    }
    var want = { shop: isOn('tg-end-shop'), address: isOn('tg-end-addr') };
    want[kind] = turningOn;
    setCheck($(id), turningOn);
    if (ta.value.trim() !== '') ta.value = rebuildEndLines(ta.value, want);
    updateCharCount();
  }
  // 入力欄に見えているものを正とする：登録どおりの行が無ければ、チェックを外す
  function syncEndLineChecks() {
    var lines = $('tg-post').value.split('\n').map(function (l) { return l.trim(); });
    [['shop', 'tg-end-shop'], ['address', 'tg-end-addr']].forEach(function (p) {
      var line = endLineText(p[0]);
      if (!line || !isOn(p[1])) return;
      if (lines.indexOf(line) === -1) setCheck($(p[1]), false);
    });
  }

  // ── ⑥ 文字数（デモの countCharsX：X の数え方。全角・絵文字は1字、半角は0.5字） ──
  function countChars(text) {
    var cps = Array.from(String(text).normalize('NFC'));
    var w = 0;
    for (var i = 0; i < cps.length; i++) {
      var cp = cps[i].codePointAt(0);
      if (cp === 0x0D && i + 1 < cps.length && cps[i + 1].codePointAt(0) === 0x0A) { w += 1; i++; continue; }
      if ((cp >= 0x20 && cp <= 0x7E) || cp === 0x0A) { w += 1; continue; }
      w += 2;
    }
    return Math.ceil(w / 2);
  }
  function updateCharCount() {
    if (!form) return;
    var ta = $('tg-post');
    if (ta.value.trim() === '') { setCheck($('tg-end-shop'), false); setCheck($('tg-end-addr'), false); }
    syncEndLineChecks();
    var n = countChars(ta.value);
    var ratio = n / st.charLimit;
    var c = $('tg-count');
    var bar = $('tg-bar');
    c.className = 'tg-count';
    bar.className = '';
    ta.className = 'tg-post';
    c.textContent = n + '字';
    bar.style.width = Math.min(ratio * 100, 100) + '%';
    if (n > st.charLimit) {
      c.classList.add('over'); bar.classList.add('over'); ta.classList.add('over');
      c.textContent = n + '字（' + (n - st.charLimit) + '字オーバー）';
    } else if (ratio > 0.8) {
      c.classList.add('warn'); bar.classList.add('warn'); ta.classList.add('warn');
    }
    $('tg-url').classList.toggle('show', /https?:\/\//.test(ta.value) && checkedSns().indexOf('X') !== -1);
    updateHashtagColumns();
    updateTotals();
  }

  // ── ⑧ ハッシュタグ（デモの投稿文作成201 と同じ決まり） ──
  // 入力欄の値をタグに分ける（自動投稿と同じ：空白・カンマ・読点で区切り、先頭の「#」は除く）
  function splitTags(v) {
    return String(v || '').split(/[\s，,、]+/).map(function (t) { return t.replace(/^[#＃]+/, '').trim(); }).filter(function (t) { return t !== ''; });
  }
  function tagsFor(key) {
    if (purpose() === 'recruit') return [];
    var out = [];
    for (var i = 1; i <= 5; i++) {
      var v = $('tg-ht-' + i).value.trim();
      if (v && $('tg-ht-' + i + '-' + key).checked) splitTags(v).forEach(function (t) { out.push(t); });
    }
    return out;
  }
  // 本文とそのSNSのハッシュタグを合わせた字数（実際の投稿と同じ組み立て：本文＋改行2つ＋「#タグ」を空白で）
  function totalFor(key) {
    var text = $('tg-post').value;
    var tags = tagsFor(key);
    return countChars(tags.length ? text + '\n\n' + tags.map(function (t) { return '#' + t; }).join(' ') : text);
  }
  // 数えるSNS（①で選んでいるSNS。URL がある時の X は投稿しないので数えない）
  function activeSns() {
    var hasUrl = /https?:\/\//.test($('tg-post').value);
    return checkedSns().filter(function (k) { return !(k === 'X' && hasUrl); });
  }
  function onHashtagCheck(i, key) {
    var cb = $('tg-ht-' + i + '-' + key);
    var order = htOrder[key];
    var idx = order.indexOf(i);
    if (cb.checked) {
      if (idx === -1) order.push(i);
      var max = HT_SNS.filter(function (h) { return h.key === key; })[0].max;
      while (order.length > max) { var old = order.shift(); $('tg-ht-' + old + '-' + key).checked = false; }
    } else if (idx !== -1) {
      order.splice(idx, 1);
    }
    onHashtagChange();
  }
  function uncheckTag(i, key) {
    var cb = $('tg-ht-' + i + '-' + key);
    if (cb.checked) cb.checked = false;
    var idx = htOrder[key].indexOf(i);
    if (idx !== -1) htOrder[key].splice(idx, 1);
  }
  // 「#」と空白は入れられない（自動で除く）・空の行はチェックできない
  function onHashtagChange() {
    for (var i = 1; i <= 5; i++) {
      var input = $('tg-ht-' + i);
      var cleaned = input.value.replace(/[#＃\s]/g, '');
      if (cleaned !== input.value) input.value = cleaned;
      var has = cleaned !== '';
      HT_SNS.forEach(function (h) {
        $('tg-ht-' + i + '-' + h.key).disabled = !has;
        if (!has) uncheckTag(i, h.key);
      });
    }
    updateCharCount();
  }
  // ①で選んでいるSNSの列だけを出す（出さない列のチェックは外す）
  function updateHashtagColumns() {
    var on = checkedSns();
    HT_SNS.forEach(function (h) {
      var visible = on.indexOf(h.key) !== -1;
      Array.prototype.forEach.call(document.querySelectorAll('.tg-ht-col-' + h.key), function (e) { e.style.display = visible ? '' : 'none'; });
      if (!visible) for (var i = 1; i <= 5; i++) uncheckTag(i, h.key);
    });
  }
  function overText(total) {
    var body = countChars($('tg-post').value);
    if (body > st.charLimit) return '本文が' + st.charLimit + '字を超えています（' + body + '字）。本文を短くしてください。';
    return '本文とハッシュタグを合わせると' + st.charLimit + '字を超えています（' + total + '字）。本文を短くするか、ハッシュタグを減らしてください。';
  }
  // ⑥の下の「ハッシュタグを含めた合計」と、⑧の上の「本文とハッシュタグ」
  function updateTotals() {
    var text = $('tg-post').value;
    var list = activeSns();
    var NAMES = { X: 'X', Instagram: 'Instagram', Threads: 'Threads' };
    var el = $('tg-total');
    var withTags = list.filter(function (k) { return tagsFor(k).length > 0; });
    if (!text.trim() || !withTags.length) {
      el.classList.add('tg-off');
    } else {
      var over = false;
      el.textContent = 'ハッシュタグを含めた合計：' + list.map(function (k) {
        var n = totalFor(k);
        if (n > st.charLimit) over = true;
        return NAMES[k] + ' ' + n + '字';
      }).join('・') + '（上限' + st.charLimit + '字）';
      el.className = 'tg-total' + (over ? ' over' : '');
    }
    var stEl = $('tg-ht-status');
    if (!list.length || !text.trim()) { stEl.className = 'tg-ht-status'; stEl.textContent = ''; return; }
    var total = list.reduce(function (m, k) { return Math.max(m, totalFor(k)); }, 0);
    if (total > st.charLimit) {
      stEl.className = 'tg-ht-status error';
      stEl.textContent = overText(total);
    } else {
      stEl.className = 'tg-ht-status ok';
      stEl.textContent = '本文とハッシュタグ：' + total + '字／' + st.charLimit + '字';
    }
  }
  // AI で作ったハッシュタグを入れ、SNSごとのおすすめの数だけチェックを付ける。上限を超えるSNSは、下のタグから外す（知らせは出さない）
  function setGeneratedHashtags(tags) {
    for (var i = 1; i <= 5; i++) $('tg-ht-' + i).value = tags[i - 1] || '';
    onHashtagChange();
    HT_SNS.forEach(function (h) {
      htOrder[h.key] = [];
      for (var j = 1; j <= 5; j++) {
        var cb = $('tg-ht-' + j + '-' + h.key);
        cb.checked = !cb.disabled && j <= h.recommend;
        if (cb.checked) htOrder[h.key].push(j);
      }
    });
    updateHashtagColumns();
    HT_SNS.forEach(function (h) {
      for (var j = 5; j >= 1 && totalFor(h.key) > st.charLimit; j--) uncheckTag(j, h.key);
    });
    updateCharCount();
  }

  // ── 作成 ──
  function confirmAndGenerate() {
    if (st.busy) return;
    var p = purpose();
    if (!p) { MP.notice('目的を選んでください。'); return; }
    if (isAreaAppeal() && !$('tg-area').value.trim()) { MP.notice('「地域名」を入力してください。'); $('tg-area').focus(); return; }
    var req = REQUIRED[p];
    if (req && !$(req[0]).value.trim()) { MP.notice('「' + req[1] + '」を入力してください。'); $(req[0]).focus(); return; }
    if ($('tg-post').value.trim() !== '') {
      MP.ask({ title: '入力中の投稿文があります', note: 'AIが作成した投稿文で上書きします。入力中の投稿文は消えますが、よろしいですか？', ok: '上書きして作成する' })
        .then(function (ok) { if (ok) executeGenerate(); });
      return;
    }
    executeGenerate();
  }

  function requestBody() {
    var v = function (id) { return $(id).value.trim(); };
    return {
      purpose: purpose(),
      productName: v('tg-product'),
      appealPattern: purpose() === 'product' ? appeal() : '',
      areaText: isAreaAppeal() ? v('tg-area') : '',
      noticeText: v('tg-notice-text'), noticeFrom: v('tg-notice-from'), noticeTo: v('tg-notice-to'),
      dealText: v('tg-deal-text'), dealFrom: v('tg-deal-from'), dealTo: v('tg-deal-to'),
      otherText: v('tg-other-text'),
      keywords: [v('tg-kw-1'), v('tg-kw-2'), v('tg-kw-3')].filter(function (k) { return k !== ''; }),
      includeShopName: isOn('tg-inc-shop'),
      includeAddress: isOn('tg-end-addr'),
    };
  }

  function setBusy(on) {
    st.busy = on;
    $('tg-gen').disabled = on;
    $('tg-busy').classList.toggle('show', on);
    $('tg-form').classList.toggle('working', on);
  }

  function executeGenerate() {
    setBusy(true);
    // 写真を文に使う時は、先に写真の説明文を用意する（写真1枚につき1回だけ読み取る）
    var photoStep = photoUse() ? ensurePhotoDescription() : Promise.resolve({ ok: true, text: '' });
    photoStep.then(function (ph) {
      if (!ph.ok) { setBusy(false); if (!ph.silent) MP.notice(ph.message); return; }
      var body = requestBody();
      body.photoDescription = ph.text;
      sendGenerate(body);
    }).catch(function () { setBusy(false); PHOTO.pending = null; PHOTO.state = ''; MP.notice(PHOTO_MSG.net); });
  }
  function sendGenerate(body) {
    MPAPI.post('/textgen/generate', body).then(function (r) {
      setBusy(false);
      var j = r.json || {};
      if (typeof j.remaining === 'number' && typeof j.limit === 'number') setQuota(j.remaining, j.limit);
      if (r.status === 200 && j.ok && typeof j.text === 'string') {
        putGenerated(j.text, typeof j.addressLine === 'string' ? j.addressLine : '');
        if (Array.isArray(j.hashtags) && j.hashtags.length > 0) setGeneratedHashtags(j.hashtags.filter(function (h) { return typeof h === 'string' && Array.from(h).length <= 10; }));
        if (j.hashtagNote) MP.notice(j.hashtagNote);
        return;
      }
      if (r.status === 403 && j.error === 'suspended') return;
      if (r.status === 503 && j.maintenance) { MP.showCover('maintenance', j.message); return; }
      if (j.error === 'plan_required') show('tg-plan-note', true);
      if (typeof j.message === 'string' && j.message) { MP.notice(j.message); return; }
      MP.notice(r.status === 0 ? '通信がうまくいきませんでした。もう一度お試しください。' : '投稿文を作成できませんでした（' + r.status + '）。時間をおいて、もう一度お試しください。');
       }).catch(function () { setBusy(false); MP.notice('投稿文を作成できませんでした。もう一度お試しください。'); });
  }

  // 作った文を⑥に入れる（所在地は処理が空けた分の行・⑦の店名はここで付ける。デモと同じ）
  function putGenerated(text, addressLine) {
    var ta = $('tg-post');
    ta.value = text + (addressLine ? '\n' + addressLine : '');
    if (isOn('tg-end-shop') && endLineText('shop')) {
      var withShop = text + '\n' + endLineText('shop') + (addressLine ? '\n' + addressLine : '');
      if (countChars(withShop) > st.charLimit) {
        setCheck($('tg-end-shop'), false);
        MP.notice('店名を付けると文字数の上限（' + st.charLimit + '字）を超えるため、付けませんでした。\n投稿文を短くしてから、もう一度⑦の「店名を付ける」にチェックを付けてください。');
      } else {
        ta.value = withShop;
      }
    }
    updateCharCount();
    ta.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // ── ガイド ──
  var GUIDE = [
    ['① 投稿先の<wbr>SNSを<wbr>選ぶ', '<div class="tg-g-text">連携したSNSから、<wbr>投稿先を<wbr>選びます。</div><div class="tg-g-head">📌 プランごとに<wbr>選べる数</div><div class="tg-g-sub">FREE・LITEは<wbr>2つ（Instagramと<wbr>Threads）、<wbr>STANDARD・PROは<wbr>3つです。</div>'],
    ['② 目的を<wbr>選ぶ', '<div class="tg-g-text">目的によって、<wbr>表示される項目が<wbr>変わります。</div><div class="tg-g-head">📌 人材募集</div><div class="tg-g-sub">AIを<wbr>使わず、<wbr>入力した内容を<wbr>決まった形の<wbr>投稿文にします。<wbr>求人は、<wbr>法律（職業安定法）により正確な表示が<wbr>必要なためです。</div>' +
      '<div class="tg-g-box"><b>③ 登録している<wbr>情報</b>設定画面で<wbr>登録した店名・所在地・求人の<wbr>連絡先を<wbr>使います。1つでも<wbr>未登録の場合は<wbr>作成できません。</div>' +
      '<div class="tg-g-box"><b>④ 求人の<wbr>内容</b>仕事の内容・雇用形態・賃金・働く場所は<wbr>必須です。<wbr>勤務時間・ひとことは<wbr>任意です。<wbr>各項目は、<wbr>文字数の上限まで<wbr>入力できます。</div>' +
      '<div class="tg-g-box"><b>⑤ 投稿文を<wbr>確認する</b>ここでは<wbr>編集できません。<wbr>③④を<wbr>直してください。<wbr>ハッシュタグは<wbr>付きません。</div>'],
    ['③ 作り方を<wbr>選ぶ', '<div class="tg-g-text">「AIで<wbr>作る」は、<wbr>④の内容をもとに<wbr>AIが<wbr>投稿文を<wbr>作成します。<wbr>「自分で<wbr>書く」は、<wbr>⑥に<wbr>直接入力します。</div>'],
    ['④ 投稿の<wbr>内容・写真・キーワード', '<div class="tg-g-head">📌 投稿の<wbr>内容</div><div class="tg-g-sub">目的に<wbr>必要な項目だけが<wbr>表示されます。<wbr>期間が<wbr>1日だけの場合は、<wbr>開始日だけを<wbr>選んでください。</div><div class="tg-g-head">📌 訴求パターン（商品・メニューの<wbr>紹介）</div><div class="tg-g-sub">8つの伝え方から選べます（それぞれの意味は<wbr>「？」で<wbr>確認できます）。<wbr>「おまかせ」を<wbr>選ぶと、<wbr>AIが<wbr>決めます。<wbr>「地域密着」を<wbr>選んだ場合は、<wbr>地域名（例：中央区・梅田）を<wbr>入力してください。<wbr>都道府県だけでは、<wbr>範囲が<wbr>広すぎるためです。</div><div class="tg-g-head">📌 写真から作る（任意）</div><div class="tg-g-sub">写真に<wbr>写っているものを<wbr>AIが<wbr>読み取り、<wbr>投稿文に<wbr>反映します。<wbr>読み取りは<wbr>写真1枚につき<wbr>1回だけで、<wbr>同じ写真で<wbr>作り直しても<wbr>回数は<wbr>増えません。<wbr>写真の内容を<wbr>投稿文に<wbr>使わない場合は、<wbr>「この写真の内容も<wbr>文に<wbr>使う」のチェックを<wbr>外してください。<wbr>選んだ写真は、<wbr>⑨ができた後、<wbr>投稿の画像にもなります。</div><div class="tg-g-head">📌 キーワード（任意・3つ・1つ10字まで）</div><div class="tg-g-sub">入力したキーワードは、<wbr>必ず投稿文に<wbr>入ります。<wbr>多すぎると<wbr>不自然な文になるため、<wbr>3つまでです。</div>'],
    ['⑤ 店名を<wbr>文章に<wbr>含める', '<div class="tg-g-text">登録した店名を、<wbr>AIが<wbr>投稿文に<wbr>入れます。</div><div class="tg-g-head">📌 ⑦との<wbr>違い</div><div class="tg-g-sub">⑤は<wbr>AIが<wbr>文章の流れに<wbr>合わせて店名を<wbr>入れます。<wbr>⑦は<wbr>登録した表記のまま、<wbr>投稿文の最後に<wbr>付けます。</div>'],
    ['⑥ 投稿文を<wbr>確認・編集する', '<div class="tg-g-text">作成した投稿文は、<wbr>自由に<wbr>編集できます。もう一度作成すると、<wbr>上書きしてよいかの確認が<wbr>表示されます。</div><div class="tg-g-head">📌 作れる回数</div><div class="tg-g-sub">プランごとに、<wbr>ご利用期間の中で<wbr>作れる回数が<wbr>決まっています。<wbr>残りの回数は、<wbr>作成ボタンの下に<wbr>表示されます。</div><div class="tg-g-head">📌 文字数</div><div class="tg-g-sub">全角140字までです。<wbr>半角は<wbr>0.5字、<wbr>絵文字は<wbr>1字です。<wbr>上限を<wbr>超えると<wbr>文字数が<wbr>赤く表示されます。</div><div class="tg-g-head">📌 140字の<wbr>理由</div><div class="tg-g-sub">すべてのSNSに<wbr>同じ投稿文を<wbr>使うため、<wbr>上限が<wbr>最も<wbr>短いX（全角140字）に<wbr>合わせています。</div>'],
    ['⑦ 投稿文の<wbr>最後に<wbr>店名・所在地を<wbr>付ける', '<div class="tg-g-text">登録した店名・所在地を、<wbr>AIを<wbr>使わず投稿文の最後にそのまま付けます。<wbr>140字を<wbr>超えた場合は、<wbr>投稿文を<wbr>短くしてください。</div><div class="tg-g-head">📌 チェックできる時</div><div class="tg-g-sub">投稿文がある時だけチェックできます。<wbr>投稿文をすべて消すと、<wbr>チェックも<wbr>外れます。</div><div class="tg-g-head">📌 AIを<wbr>使わない理由</div><div class="tg-g-sub">AIを<wbr>使うと、<wbr>番地や<wbr>ビル名が<wbr>省かれたり、<wbr>変わったりするおそれがあるためです。</div>'],
    ['⑧ ハッシュタグ', '<div class="tg-g-text">AIが<wbr>作成したハッシュタグを、<wbr>SNSごとに<wbr>選んで付けます。<wbr>手で<wbr>直すことも<wbr>できます<wbr>（1つ10文字まで）。</div><div class="tg-g-head">📌 付けられる数</div><div class="tg-g-sub">Xは3つ、<wbr>Instagramは5つ、<wbr>Threadsは1つまでです。<wbr>多く<wbr>チェックすると、<wbr>先に<wbr>チェックした物から<wbr>外れます。</div><div class="tg-g-head">📌 文字数</div><div class="tg-g-sub">本文と<wbr>ハッシュタグを<wbr>合わせて<wbr>140字までです。<wbr>AIで<wbr>作った時に<wbr>超えるSNSは、<wbr>下のタグから<wbr>チェックを<wbr>外して<wbr>収めます。</div>'],
    ['⑨ 画像・<wbr>⑩ 投稿日', '<div class="tg-g-sub">準備中です。</div>'],
  ];
  function renderGuide(box) {
    var g = el('div', 'tg-guide');
    var head = el('div', 'card');
    head.innerHTML = '<div class="tg-title">📖 投稿文作成ガイド</div><div class="tg-g-text" style="margin-bottom:0;">投稿作成タブの各項目を<wbr>説明します。<wbr>番号は<wbr>投稿作成タブと<wbr>同じです。</div>';
    g.appendChild(head);
    GUIDE.forEach(function (item) {
      var card = el('div', 'card');
      var t = el('button', 'tg-title tg-acc-title');
      t.type = 'button';
      t.innerHTML = '<span>' + item[0] + '</span><span class="tg-acc-arrow">▶</span>';
      var body = el('div', 'tg-acc-body');
      body.innerHTML = item[1];
      t.addEventListener('click', function () {
        var open = body.classList.toggle('open');
        t.classList.toggle('open', open);
      });
      card.appendChild(t);
      card.appendChild(body);
      g.appendChild(card);
    });
    box.appendChild(g);
  }

  MP.register('textgen/form', renderForm);
  MP.register('textgen/guide', renderGuide);
})();
