// 投稿文作成の画面（作る順番の3-1。画面見本_投稿文作成_01 を2026年12月21日 Kenさん承認）。
// ・中身は今のデモの投稿文作成201の①〜⑦と同じ形。⑧ハッシュタグ・⑨画像・⑩投稿日・画像から作る・人材募集は、あとの段階で作る（今は準備中）。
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
    canGenerate: false,   // AIで作れる人か（お申し込み前の人は false）
    noAmount: false,      // 作成できる量が残っていない
    nextRenewal: '',      // 次回更新日（「1月20日」の形）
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
  // 投稿文を作った時の画像と、今の画像が違う時の注意（④と⑨の両方に出す。2026年12月22日 Kenさん指摘：目立たない・④では見えない）
  var MISMATCH_HTML = '<b>⚠️ 画像が<wbr>変わりました</b>投稿文は、<wbr>前に<wbr>選んだ<wbr>画像をもとに<wbr>作成しています。<wbr>今の<wbr>画像と<wbr>投稿文の<wbr>内容が<wbr>合っているか<wbr>ご確認ください。<wbr>合わない<wbr>場合は、<wbr>お手数ですが、<wbr>投稿文を<wbr>修正するか、もう<wbr>一度作成してください。';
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

      '<div class="card" id="tg-card-purpose"><div class="tg-title">② 目的を<wbr>選ぶ</div>' +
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
      '<div class="rc-note" style="margin-top:3px;">時給・日給は<wbr>円、<wbr>月給・年収は<wbr>万円で、<wbr>数字だけを<wbr>ご入力ください。<wbr>「〜」の<wbr>右は<wbr>空欄でもかまいません。</div></div>' +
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

      '<div class="card tg-off" id="tg-card-material"><div class="tg-title">④ 投稿の<wbr>内容・<wbr>画像・<wbr>キーワード</div>' +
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
      '<div class="tg-head">🖼️ 画像から作る<span class="tg-tag">（任意）</span></div>' +
      '<input type="file" id="tg-photo-file" accept="image/*" hidden><input type="file" id="tg-photo-cam" accept="image/*" capture="environment" hidden>' +
      '<div class="tg-photo-btns" id="tg-photo-btns"><button type="button" class="tg-photo-btn" id="tg-photo-pick">📁 フォルダから<wbr>選ぶ</button><button type="button" class="tg-photo-btn tg-photo-cam" id="tg-photo-shoot">📷 写真を<wbr>撮る</button></div>' +
      '<div class="tg-photo-sel tg-off" id="tg-photo-sel"><div class="tg-photo-row"><img class="tg-photo-thumb" id="tg-photo-thumb" alt="選んだ画像">' +
      '<div class="tg-photo-side"><button type="button" class="tg-check checked" id="tg-photo-use"><span class="tg-box17">✓</span>この<wbr>画像の<wbr>内容も<wbr>文に<wbr>使う</button><div class="tg-photo-status" id="tg-photo-status"></div></div></div><div class="tg-photo-cost tg-off" id="tg-photo-cost">画像の読み取りにも<wbr>AIの使用量（トークン）を<wbr>消費するため、<wbr>1回の作成で<wbr>減る量が<wbr>多くなります。<wbr>その分、<wbr>ご利用期間中に<wbr>作成できる回数が<wbr>少なくなります。</div>' +
      '<div class="tg-photo-acts"><button type="button" class="tg-small-btn" id="tg-photo-again">画像を<wbr>選び直す</button><button type="button" class="tg-small-btn tg-cancel" id="tg-photo-none">🚫 画像を<wbr>載せない</button></div></div>' +
      '<button type="button" class="tg-small-btn tg-img-wide tg-restore tg-off" id="tg-photo-restore">↩️ 最初の<wbr>画像に戻す</button>' +
      '<div class="tg-caution tg-mismatch tg-off" id="tg-photo-mismatch">' + MISMATCH_HTML + '</div>' +
      '<div class="tg-head">🔑 文章に<wbr>含めたい<wbr>キーワード<span class="tg-tag">（任意）</span></div>' +
      '<div class="tg-kw"><input type="text" id="tg-kw-1" maxlength="10" placeholder="10文字以内"><input type="text" id="tg-kw-2" maxlength="10" placeholder="10文字以内"><input type="text" id="tg-kw-3" maxlength="10" placeholder="10文字以内"></div></div>' +

      '<div class="card tg-off" id="tg-card-include"><div class="tg-title">⑤ 店名を<wbr>文章に<wbr>含める</div>' +
      '<div class="tg-checks"><button type="button" class="tg-check" id="tg-inc-shop"><span class="tg-box17"></span>店名を<wbr>含める</button></div></div>' +

      '<div class="tg-off" id="tg-gen-wrap"><button type="button" class="tg-gen" id="tg-gen"><span style="font-size:20px;">✨</span>' + BUTTON_LABEL + '</button>' +
      '<div class="tg-quota" id="tg-quota"></div>' +
      '<div class="tg-busy" id="tg-busy"><div class="tg-dots"><i></i><i></i><i></i></div>' +
      '<div class="tg-busy-text">AIが<wbr>投稿文を<wbr>作成しています…<br>少々<wbr>お待ちください。</div></div></div>' +

      '<div class="card tg-off" id="tg-card-post"><div class="tg-title" id="tg-post-title">⑥ 投稿文を<wbr>確認・編集する</div>' +
      '<div class="rc-note tg-off" id="rc-post-note" style="margin:0 0 8px;">人材募集の<wbr>投稿文は、③④の<wbr>内容から<wbr>作成されます。<wbr>変更する<wbr>場合は、③④の<wbr>内容を<wbr>修正してください。どの<wbr>SNSにも<wbr>同じ<wbr>文が<wbr>載ります。</div>' +
      '<div class="tg-caution" id="tg-post-caution" style="margin-bottom:8px;">⚠️ ハッシュタグ（#）は、<wbr>投稿文ではなく⑧に<wbr>ご入力ください。<wbr>投稿文に<wbr>入っていると、<wbr>予約に<wbr>進めません。</div>' +
      '<textarea class="tg-post" id="tg-post" placeholder="AIで作成した投稿文がここに表示されます。直接入力することもできます。"></textarea>' +
      '<div class="tg-counter"><span class="tg-count" id="tg-count">0字</span><div class="tg-bar"><i id="tg-bar" style="width:0%;"></i></div>' +
      '<span class="tg-limit" id="tg-limit">上限140字<wbr>（半角280字）</span></div>' +
      '<div class="tg-total tg-off" id="tg-total"></div>' +
      '<div class="tg-url" id="tg-url">🔗 <strong>投稿文に<wbr>URLが<wbr>含まれています。</strong><br>恐れ入りますが、<wbr>当サービスは<wbr>Xへの<wbr>URL付き<wbr>投稿に<wbr>対応しておりません。<wbr>Xは<wbr>自動的に<wbr>投稿先から<wbr>外れます。</div></div>' +

      '<div class="card tg-off" id="tg-card-end"><div class="tg-title">⑦ 投稿文の<wbr>最後に<wbr>店名・所在地を<wbr>付ける</div>' +
      '<div class="tg-checks"><button type="button" class="tg-check" id="tg-end-shop"><span class="tg-box17"></span>店名を<wbr>付ける</button>' +
      '<button type="button" class="tg-check" id="tg-end-addr"><span class="tg-box17"></span>所在地を<wbr>付ける</button></div>' +
      '<div class="tg-caution" style="margin-top:10px;">⚠️ 付けた<wbr>後に<wbr>文字数の<wbr>上限を<wbr>超えた<wbr>場合は、<wbr>お手数ですが、<wbr>投稿文を<wbr>短くしてください。<wbr>上限を<wbr>超えていると、<wbr>予約に<wbr>進めません。</div></div>' +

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

      // ⑨ 画像（作る順番の4-1。デモの liff_textgen.html201 の⑨と同じ形。④の画像と同じ画像を使う）
      '<div class="card tg-img-card tg-off" id="tg-card-image"><div class="tg-img-head"><span class="tg-title" style="margin:0;"><span id="tg-img-no">⑨</span> 画像<wbr>アップロード</span></div>' +
      '<div class="tg-caution tg-mismatch tg-off" id="tg-img-mismatch">' + MISMATCH_HTML + '</div>' +
      '<div class="tg-img-bar tg-off" id="tg-img-bar"><span class="tg-img-bar-icon" id="tg-img-bar-icon"></span><div class="tg-img-bar-name" id="tg-img-bar-name"></div></div>' +
      '<div class="tg-img-preview tg-img-kept tg-off" id="tg-img-kept"><div class="tg-img-src"><img id="tg-img-kept-img" alt="選んだ画像"></div></div>' +
      '<div class="tg-img-acts tg-off" id="tg-img-acts"><button type="button" class="tg-small-btn" id="tg-img-act-re">📁 画像を<wbr>選び直す</button><button type="button" class="tg-small-btn" id="tg-img-act-retrim">✂️ トリミングを<wbr>やり直す</button></div>' +
      '<div class="tg-img-upload" id="tg-img-upload"><div class="tg-img-upload-icon">🖼️</div>' +
      '<div class="tg-img-upload-text">画像を<wbr>1枚選ぶと、<wbr>SNSごとに<wbr>合う形に<wbr>トリミング<wbr>できます。<wbr>Instagramへの<wbr>投稿には<wbr>画像が<wbr>必要です。</div>' +
      '<div class="tg-photo-btns"><button type="button" class="tg-photo-btn" id="tg-img-pick">📁 フォルダから<wbr>選ぶ</button><button type="button" class="tg-photo-btn tg-photo-cam" id="tg-img-shoot">📷 写真を<wbr>撮る</button></div>' +
      '<p class="tg-img-limit">JPG・PNG対応　5MBまで<br><wbr>（超える場合は、<wbr>サイズを<wbr>小さくして<wbr>取り込めます）</p></div>' +
      '<div class="tg-img-preview tg-off" id="tg-img-preview"><div class="tg-img-src" id="tg-img-src"><img id="tg-img-big" alt="選んだ画像"></div>' +
      '<div class="tg-img-status" id="tg-img-status"></div>' +
      '<div id="tg-img-choose"><button type="button" class="tg-img-main-btn" id="tg-img-trim">✂️ SNSごとに<wbr>トリミングする</button>' +
      '<button type="button" class="tg-small-btn tg-img-wide" id="tg-img-raw">トリミングせずに<wbr>そのまま<wbr>使う</button>' +
      '<button type="button" class="tg-small-btn tg-img-wide" id="tg-img-reselect">📁 画像を<wbr>選び直す</button></div>' +
      '<div class="tg-off" id="tg-img-confirm"><div class="tg-img-done"><div class="tg-img-done-title">✅ SNSごとの画像を選びました</div><div id="tg-img-grid"></div>' +
      '<div class="tg-img-ig-none tg-off" id="tg-img-ig-none">※Instagramは画像なしのため投稿されません。</div></div>' +
      '<button type="button" class="tg-img-main-btn" id="tg-img-decide">✅ これで決定する</button><button type="button" class="tg-small-btn tg-cancel tg-img-wide" id="tg-img-retry">🔄 やり直す</button></div></div>' +
      '<div class="tg-img-none-wrap" id="tg-img-none-wrap"><button type="button" class="tg-small-btn tg-img-wide tg-restore tg-off" id="tg-img-restore">↩️ 最初の<wbr>画像に戻す</button>' +
      '<button type="button" class="tg-small-btn tg-img-wide" id="tg-img-none">🚫 画像を<wbr>載せない</button></div></div>' +
      // ⑩ 投稿日を選ぶ（作る順番の4-2。デモの liff_textgen.html201 の⑩と同じ形）
      '<div class="card tg-img-card tg-off" id="tg-card-later"><div class="tg-img-head"><span class="tg-title" style="margin:0;"><span id="tg-date-no">⑩</span> 投稿日を<wbr>選ぶ</span>' +
      '<p class="tg-cal-hint" id="tg-cal-range">予約できるのは、<wbr>次の<wbr>ご利用期間の<wbr>終了日までです。</p></div>' +
      '<div class="tg-cal-head"><button type="button" class="tg-cal-nav" id="tg-cal-prev">‹</button><div class="tg-cal-title" id="tg-cal-title"></div><button type="button" class="tg-cal-nav" id="tg-cal-next">›</button></div>' +
      '<div class="tg-cal-grid"><div class="tg-cal-days"><div>日</div><div>月</div><div>火</div><div>水</div><div>木</div><div>金</div><div>土</div></div><div class="tg-cal-dates" id="tg-cal-dates"></div></div>' +
      '<div class="tg-cal-sel tg-off" id="tg-cal-sel">📌 <span id="tg-cal-sel-label"></span></div>' +
      '<div class="tg-time-row"><div class="tg-time-label">投稿時間を<wbr>選ぶ</div><select class="tg-in" id="tg-time"></select>' +
      '<p class="tg-time-past tg-off" id="tg-time-past">⚠️ 本日の<wbr>場合は、<wbr>現在時刻より<wbr>後の<wbr>時間帯から<wbr>お選びください。</p>' +
      '<p class="tg-time-note">💡 指定した<wbr>時間帯に<wbr>自動で<wbr>投稿されます。</p></div></div>' +
      '<p class="tg-reserve-hint tg-off" id="tg-reserve-hint">次の<wbr>確認画面で<wbr>「予約を<wbr>確定する」を<wbr>押すと、<wbr>予約が<wbr>完了します。</p>' +
      '<button type="button" class="tg-reserve-btn tg-off" id="tg-reserve-btn"><span>✅</span>内容を<wbr>確認する</button>' +
      // 予約内容の確認の窓・完了の窓（デモと同じ）
      '<div class="tg-modal" id="tg-confirm"><div class="tg-modal-box"><div class="tg-modal-handle"></div><div class="tg-modal-title">予約内容の<wbr>確認</div>' +
      '<div class="tg-off" id="tg-cf-check"></div>' +
      '<div class="tg-confirm-tbl"><div class="tg-confirm-row"><span>投稿先</span><b id="tg-cf-sns"></b></div>' +
      '<div class="tg-cf-note tg-off" id="tg-cf-note"></div>' +
      '<div class="tg-confirm-row"><span>投稿日時</span><b id="tg-cf-date"></b></div>' +
      '<div class="tg-confirm-row"><span>画像</span><b id="tg-cf-image"></b></div>' +
      '<div class="tg-confirm-row"><span>予約枠の<wbr>残り</span><b id="tg-cf-remain"></b></div></div>' +
      '<button type="button" class="tg-pv-toggle" id="tg-cf-pv-toggle"><span id="tg-cf-pv-label">📄 SNSごとの投稿を見る</span><span id="tg-cf-pv-arrow">▼</span></button>' +
      '<div class="tg-off" id="tg-cf-pv"></div>' +
      '<button type="button" class="tg-modal-btn tg-modal-ok" id="tg-cf-ok">予約を<wbr>確定する</button>' +
      '<button type="button" class="tg-modal-btn tg-modal-cancel" id="tg-cf-cancel">修正する</button></div></div>' +
      // 止める時の窓（4-3。デモの block-modal と同じ）・求人らしい言葉の窓
      '<div class="tg-modal" id="tg-block"><div class="tg-modal-box"><div class="tg-modal-handle"></div><div class="tg-modal-title">このままでは<wbr>予約できません</div>' +
      '<div class="tg-confirm-tbl" id="tg-block-body"></div><div class="tg-block-advice" id="tg-block-advice"></div>' +
      '<button type="button" class="tg-modal-btn tg-modal-cancel" id="tg-block-close">閉じる</button></div></div>' +
      '<div class="tg-modal" id="tg-jobwarn"><div class="tg-modal-box"><div class="tg-modal-handle"></div><div class="tg-modal-title">⚠️ 求人の<wbr>内容が<wbr>含まれているようです</div>' +
      '<div class="tg-jw-note" id="tg-jw-note"></div><div class="tg-jw-text" id="tg-jw-text"></div>' +
      '<button type="button" class="tg-modal-btn tg-modal-primary" id="tg-jw-rec">人材募集で<wbr>作り直す</button>' +
      '<button type="button" class="tg-modal-btn tg-modal-cancel" id="tg-jw-go">求人ではないので<wbr>進む</button>' +
      '<button type="button" class="tg-modal-btn tg-modal-cancel" id="tg-jw-back">戻る</button></div></div>' +
      '<div class="tg-reserving tg-off" id="tg-reserving"><div class="tg-reserving-box"><div class="tg-spin"></div><div id="tg-reserving-text"></div></div></div>' +
      '<div class="tg-modal" id="tg-done"><div class="tg-modal-box tg-modal-done"><div class="tg-modal-handle"></div><div class="tg-done-icon">✅</div>' +
      '<div class="tg-done-title">予約が<wbr>完了しました。</div><p class="tg-done-text" id="tg-done-msg"></p>' +
      '<p class="tg-done-hint">予約の<wbr>内容は<wbr>「予約確認」で、<wbr>確認・修正・取り消しができます。</p>' +
      '<button type="button" class="tg-modal-btn tg-modal-cancel" id="tg-done-close">閉じる</button></div></div>';
      // トリミングの画面は共通の部品（trim.js）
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
    if (!resizeWired) { window.addEventListener('resize', rcPlaceMeter); resizeWired = true; } // 部品を作り直しても1つだけ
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
    // ④と⑨で同じ操作（2026年12月22日 Kenさん指摘：選び直す・最初の画像に戻す・画像を載せない）
    $('tg-photo-none').addEventListener('click', selectNoImage);
    $('tg-photo-restore').addEventListener('click', restoreGenPhoto);
    $('tg-img-restore').addEventListener('click', restoreGenPhoto);
    // ⑨ 画像（4-1）
    $('tg-img-pick').addEventListener('click', function () { $('tg-photo-file').click(); });
    $('tg-img-shoot').addEventListener('click', function () { $('tg-photo-cam').click(); });
    $('tg-img-reselect').addEventListener('click', function () { setPhoto(null); });
    $('tg-img-act-re').addEventListener('click', function () { setPhoto(null); });
    $('tg-img-act-retrim').addEventListener('click', imgRetrim);
    $('tg-img-trim').addEventListener('click', startTrimFlow);
    $('tg-img-raw').addEventListener('click', function () { IMG.state = 'raw'; renderImage(); });
    $('tg-img-none').addEventListener('click', selectNoImage);
    $('tg-img-decide').addEventListener('click', function () { IMG.state = 'trimmed'; IMG.confirming = false; renderImage(); });
    $('tg-img-retry').addEventListener('click', function () { IMG.confirming = false; renderImage(); startTrimFlow(); });
    // ⑩ 投稿日と予約（4-2）
    buildTimeOptions();
    $('tg-cal-prev').addEventListener('click', function () { moveMonth(-1); });
    $('tg-cal-next').addEventListener('click', function () { moveMonth(1); });
    $('tg-time').addEventListener('change', updateTimeOptions);
    $('tg-reserve-btn').addEventListener('click', showConfirm);
    $('tg-cf-cancel').addEventListener('click', function () { $('tg-confirm').classList.remove('open'); });
    $('tg-cf-ok').addEventListener('click', executeReserve);
    $('tg-cf-pv-toggle').addEventListener('click', function () { setPreviewOpen($('tg-cf-pv').classList.contains('tg-off')); });
    $('tg-done-close').addEventListener('click', function () { $('tg-done').classList.remove('open'); });
    $('tg-block-close').addEventListener('click', function () { $('tg-block').classList.remove('open'); });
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
    if (MP.planCode() === 'TRIAL') { renderExamples(box); return; }
    if (!form) {
      form = buildForm();
      box.appendChild(form);
      wire();
      renderFlow();
      updateCharCount();
      watchDraft();
    } else {
      box.appendChild(form);
      hideDraftBar(); // 案内は、開き直した直後の1回だけ
    }
    if (DRAFT.found) applyDraft(DRAFT.found); // 読んでいる間に、ほかの画面へ移っていた時
    refresh();
  }

  // お申し込み前の人には、見本の文と「プランを見る」を出す（作る順番の6-1。画面見本_プラン_01。見本の文は決まった文で、AI は使わない）
  var EXAMPLES = [
    { title: '📝 作成例 1：<wbr>商品・メニューの<wbr>紹介', input: '商品：いちごの<wbr>パンケーキ<br>キーワード：<wbr>期間限定・<wbr>ふわふわ',
      text: '期間限定で、いちごのパンケーキをご用意しています🍓ふわふわの生地に、甘酸っぱいいちごを合わせました。カフェタイムのおともに、ぜひお召し上がりください。', tags: '<span>#いちごパンケーキ</span> <span>#カフェ</span> <span>#期間限定</span>' },
    { title: '📝 作成例 2：<wbr>お知らせ', input: 'お知らせ：<wbr>年末年始の<wbr>営業時間。<wbr>31日は<wbr>15時閉店、<wbr>1日から<wbr>3日まで<wbr>休み',
      text: '年末年始の営業のお知らせです。31日は15時に閉店し、1日から3日まではお休みをいただきます。4日からは通常どおり営業します。皆さまのご来店をお待ちしています。', tags: '<span>#年末年始</span> <span>#営業時間</span>' },
  ];
  function renderExamples(box) {
    var lead = el('div', 'pl-card lead');
    lead.innerHTML = '<div class="pl-card-title ic"><i>🌱</i><span>プランの<wbr>お申し込み前です</span></div>FREEプランを<wbr>お申し込みいただくと、<wbr>お店の<wbr>投稿文を<wbr>作成できます。<wbr>無料で、<wbr>カードの<wbr>登録も<wbr>不要です。';
    var b = el('button', 'btn btn-primary ex-btn', '💎 プランを見る');
    b.type = 'button';
    b.addEventListener('click', function () { MP.go('plan'); });
    lead.appendChild(b);
    box.appendChild(lead);
    EXAMPLES.forEach(function (x) {
      var c = el('div', 'card ex-card');
      c.innerHTML = '<div class="card-title">' + x.title + '</div><div class="ex-label">入力した<wbr>内容</div><div class="ex-in">' + x.input + '</div>' +
        '<div class="ex-label">できあがった<wbr>投稿文</div><div class="ex-out">' + x.text + '</div><div class="ex-tag">' + x.tags + '</div>';
      box.appendChild(c);
    });
  }

  // 本人の情報（プラン・連携）と、作成の状態（作成できる量・店名・所在地）を読み直す
  function refresh() {
    var here = MP.current();
    MPAPI.get('/reserve/info').then(function (r) {
      if (r && r.status === 200 && r.json && r.json.ok) {
        var first = !RINFO;
        RINFO = r.json;
        if (typeof r.json.now === 'number') CLOCK_OFFSET = r.json.now - Date.now();
        if (CAL.sel && !isSelectable(CAL.sel)) { CAL.sel = null; show('tg-cal-sel', false); } // 開いたまま日が変わった時
        if (first && CAL.sel) { CAL.y = Number(CAL.sel.slice(0, 4)); CAL.m = Number(CAL.sel.slice(5, 7)); selectDay(CAL.sel); } // 戻した投稿日の、予約の件数を出し直す
        buildCalendar(); updateRangeHint();
      }
    });
    Promise.all([MPAPI.me(), MPAPI.get('/textgen/status')]).then(function (res) {
      var now = MP.current();
      if (now.screen !== here.screen || now.tab !== here.tab) return;
      var me = res[0];
      var s = res[1];
      if (me) applyMe(me);
      if (s && s.status === 200 && s.json && s.json.ok) applyStatus(s.json);
      else if (st.profileOk === null) { st.profileOk = false; rcRenderReg(); }
      else if (s && s.status === 503 && s.json && s.json.maintenance) MP.showCover('maintenance', s.json.message);
      else if (s && s.status !== 403) setQuotaText('作成できる量を確認できませんでした。お手数ですが、右上の「🔄 更新」を押してください。');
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
    st.nextRenewal = typeof j.nextRenewal === 'string' ? j.nextRenewal : '';
    st.canGenerate = j.canGenerate === true;
    renderPhotoStatus();
    if (j.canGenerate && j.gauge) setGauge(j.gauge);
    else if (j.canGenerate) setQuotaText('作成できる量を確認できませんでした。お手数ですが、右上の「🔄 更新」を押してください。');
    else setQuotaText('');
    updateCharCount();
  }

  // 作成できる量のバー（画面見本_作成できる量のバー_01。2026年12月24日 Kenさん承認）。g：処理が返す { state, percent }
  // 残り ◯%（使う前は「残り 100%」。2026年12月25日 Kenさん）（割ではなく%で出す。2026年12月24日 14時25分 Kenさん）／10%を切ったら「残りわずかです（◯%）」／残りなし（次回更新日まで作成ボタンを押せなくする）
  var GAUGE_STATES = ['full', 'mid', 'low', 'zero'];
  function setGauge(g) {
    if (!g || GAUGE_STATES.indexOf(g.state) < 0 || typeof g.percent !== 'number') return;
    var helpOpen = !!$('tg-gauge-help') && !$('tg-gauge-help').classList.contains('tg-off');
    var pct = Math.max(0, Math.min(100, Math.floor(g.percent)));
    var label = g.state === 'full' ? '残り 100%' : g.state === 'low' ? '残りわずかです（' + pct + '%）' : g.state === 'zero' ? '残りなし'
      : '残り ' + pct + '%';
    // 次回更新日は「1月20日」の形だけを使う
    var next = /^\d{1,2}月\d{1,2}日$/.test(st.nextRenewal || '') ? '次回更新日<wbr>（' + st.nextRenewal + '）' : '次回更新日';
    var q = $('tg-quota');
    q.className = 'tg-quota tg-gauge ' + g.state;
    q.innerHTML = '<div class="tg-gauge-row"><span class="tg-gauge-name">作成できる量<button type="button" class="help-btn" id="tg-gauge-help-btn" aria-label="作成できる量の説明">？</button></span>' +
      '<span class="tg-gauge-left">' + label + '</span></div>' +
      '<div class="tg-gauge-bar"><i style="width:' + pct + '%"></i></div>' +
      (g.state === 'zero' ? '<div class="tg-gauge-msg">' + next + 'から、<wbr>また<wbr>作成できます。</div>' : '') +
      '<div class="tg-help tg-off" id="tg-gauge-help"><p>作成できる量は、<wbr>AIの使用量（トークン）で<wbr>決まります。</p><p>1回の<wbr>作成で<wbr>減る量は、<wbr>入力した<wbr>内容や<wbr>作られる<wbr>文の<wbr>長さで<wbr>変わります。</p>' +
      '<p>画像の内容を<wbr>文に使う場合は、<wbr>画像の読み取りにも<wbr>トークンを<wbr>消費するため、<wbr>1回の作成で<wbr>減る量が<wbr>多くなり、<wbr>作成できる回数が<wbr>少なくなります。</p><p>' + next + 'に<wbr>100%に<wbr>戻ります。</p></div>';
    var toggle = function () {
      var open = $('tg-gauge-help').classList.toggle('tg-off') === false;
      $('tg-gauge-help-btn').classList.toggle('on', open);
    };
    $('tg-gauge-help-btn').addEventListener('click', toggle);
    if (helpOpen) toggle();
    st.noAmount = g.state === 'zero';
    renderGenButton();
  }
  function renderGenButton() { $('tg-gen').disabled = st.busy || st.noAmount; }
  function setQuotaText(t) { $('tg-quota').className = 'tg-quota'; $('tg-quota').textContent = t; st.noAmount = false; renderGenButton(); }

  // ── ① 投稿先 ──
  function applyMe(me) {
    var plan = me.plan || {};
    st.planName = plan.name || '';
    st.planCode = plan.code || '';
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
      un.textContent = '⚠️ SNSの連携は、プランのお申し込み後にご利用いただけます。';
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
      MP.notice((st.planName || '現在の') + 'プランで選べる投稿先は' + st.maxSns + 'つまでです。\n別のSNSにする場合は、先に選択中のSNSのチェックを外してください。');
      return;
    }
    setSnsChecked(b, on);
    updateCharCount();
    renderImage();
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
    if (form) refreshPhotoMismatch(); // 作り方・目的が変わった時に、画像の注意を出し直す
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
    ['tg-card-post', 'tg-card-image', 'tg-card-later'].forEach(function (id) { show(id, below); });
    ['tg-card-end', 'tg-card-hashtag'].forEach(function (id) { show(id, below && !rec); });
    $('tg-post-title').innerHTML = rec ? '⑤ 投稿文を<wbr>確認する' : '⑥ 投稿文を<wbr>確認・編集する';
    $('tg-img-no').textContent = rec ? '⑥' : '⑨';
    $('tg-date-no').textContent = rec ? '⑦' : '⑩';
    show('tg-reserve-hint', below);
    show('tg-reserve-btn', below);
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
      MP.notice(which === 'from' ? 'お手数ですが、期間の終わりの日をもう一度お選びください。' : '期間の終わりの日は、始まりの日より後の日をお選びください。');
    }
    to.min = from.value || '';
    from.max = to.value || '';
  }

  // ── ⑤⑦ のチェック ──
  // ── 画像から作る（作る順番の3-3。デモの投稿文作成の ensurePhotoDescription と同じ考え方）──
  // ・画像の読み取りは、作成を押した時に1回だけ（/textgen/photo）。同じ画像なら説明文を使い回す（読み取りの分は減らない）。
  // ・AIに送る画像は、長い辺を1024pxまでに小さくして、必ずJPEGにする（iPhoneのHEICなどもJPEGになる）。
  // ・画像は読み取りにだけ使う（3-3 では、どこにも保存しない）。
  var PHOTO = { url: null, img: null, token: 0, desc: '', state: '', pending: null };
  var PHOTO_MSG = {
    bad: '画像を読み込めませんでした。お手数ですが、別の画像をお選びください。',
    unclear: '画像の内容を読み取れませんでした。\nお手数ですが、別の画像にするか、④の「この画像の内容も文に使う」のチェックを外して作成してください。',
    changed: '作成の途中で画像が変わりました。お手数ですが、もう一度「投稿文・ハッシュタグを作成」を押してください。',
    net: '通信エラーのため、画像の内容を読み取れませんでした。お手数ですが、もう一度お試しください。',
    uncheck: '\n④の「この画像の内容も文に使う」のチェックを外すと、画像を使わずに作成できます。',
  };
  function onPhotoFile(e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    MPImage.pick(f).then(function (r) {
      if (r.bad) MP.notice(PHOTO_MSG.bad);
      else if (r.file && $('tg-photo-file')) openPhoto(r.file);
    });
  }
  function openPhoto(f) {
    // 元の画像は文字にせず、スマホの中の場所（URL.createObjectURL）で持つ（大きな画像でも重くならないように）
    var url = URL.createObjectURL(f);
    var img = new Image();
    img.onload = function () { setPhoto(url, img); };
    img.onerror = function () { URL.revokeObjectURL(url); MP.notice(PHOTO_MSG.bad); };
    img.src = url;
  }
  // 投稿文を作った時の画像（「↩️ 最初の画像に戻す」で戻すため。2026年12月22日 Kenさん指摘）
  var GEN_PHOTO = null; // { url, img, token, desc, state }
  var SENDING_URL = null; // 作成中に送った画像（返事が来るまで消さない）
  var PHOTO_SEQ = 0;     // 画像の番号（増える一方。戻した時も新しい番号にする）
  function releaseUrl(u) {
    // 今の画像・作成時の画像・作成中に送った画像は消さない
    if (u && u !== PHOTO.url && !(GEN_PHOTO && GEN_PHOTO.url === u) && u !== SENDING_URL) URL.revokeObjectURL(u);
  }
  function setPhoto(url, img) {
    var old = PHOTO.url;
    ORIGINAL_DATA = null;
    PHOTO.url = url; PHOTO.img = img || null; PHOTO.token = ++PHOTO_SEQ; PHOTO.desc = ''; PHOTO.state = ''; PHOTO.pending = null;
    if (old !== url) releaseUrl(old);
    applyPhotoChange();
  }
  // 「↩️ 最初の画像に戻す」：AIで投稿文を作った時の画像に戻す（④と⑨のどちらからでも。注意も消える）
  function canRestore() { return !!GEN_PHOTO && PHOTO.token !== GEN_PHOTO.token && !isRecruit() && st.mode === 'ai'; }
  function restoreGenPhoto() {
    if (GEN_PHOTO && PHOTO.token !== GEN_PHOTO.token) {
      var old = PHOTO.url;
      var tok = ++PHOTO_SEQ;
      PHOTO_NAME[tok] = photoName(GEN_PHOTO.token); // 同じ画像なので、残す時の名前は変えない
      GEN_PHOTO.token = tok;
      IMG.lastGenToken = tok;
      PHOTO.url = GEN_PHOTO.url; PHOTO.img = GEN_PHOTO.img; PHOTO.token = tok;
      PHOTO.desc = GEN_PHOTO.desc; PHOTO.state = GEN_PHOTO.state; PHOTO.pending = null;
      setCheck($('tg-photo-use'), true);
      releaseUrl(old);
      applyPhotoChange();
    }
  }
  function applyPhotoChange() {
    var url = PHOTO.url;
    // ⑨：新しい画像（または画像を外した時）は、SNSごとの選び方をやり直す。画像を外した時は「フォルダから選ぶ」に戻す
    IMG.state = null; IMG.results = {}; IMG.choice = {}; IMG.queue = []; IMG.confirming = false;
    renderImage();
    $('tg-photo-btns').classList.toggle('tg-off', !!url);
    $('tg-photo-sel').classList.toggle('tg-off', !url);
    if (url) $('tg-photo-thumb').src = url; else { $('tg-photo-thumb').removeAttribute('src'); setCheck($('tg-photo-use'), true); }
    renderPhotoStatus();
  }
  function photoUse() { return !!PHOTO.url && isOn('tg-photo-use'); }
  function renderPhotoStatus() {
    var el = $('tg-photo-status');
    // 読み取りが済んだ画像は、作り直しても読み取りの分は減らないので出さない
    show('tg-photo-cost', st.canGenerate && photoUse() && PHOTO.state !== 'ok' && PHOTO.state !== 'unclear');
    if (!PHOTO.url) { el.textContent = ''; return; }
    if (!photoUse()) { el.textContent = 'この画像は、投稿の画像にだけ使います。'; return; }
    if (PHOTO.state === 'loading') { el.textContent = '画像の内容を読み取っています…'; return; }
    if (PHOTO.state === 'ok') { el.textContent = '読み取った内容：' + PHOTO.desc; return; }
    if (PHOTO.state === 'unclear') { el.textContent = '画像の内容を読み取れませんでした。お手数ですが、別の画像にするか、チェックを外してください。'; return; }
    el.textContent = '「投稿文・ハッシュタグを作成」を押すと、画像の内容を読み取ります。';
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
    ctx.fillStyle = '#ffffff'; // 透過のある画像（PNG）は白の上に描く
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  }
  // 今の画像の説明文を用意する（あれば使い回す。無ければ読み取る）。{ ok, text } か { ok:false, message } を返す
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
      setGauge(j.gauge);
      if (r.status === 200 && j.ok) {
        if (j.unclear || typeof j.description !== 'string' || j.description === '') { PHOTO.state = 'unclear'; renderPhotoStatus(); return { ok: false, message: PHOTO_MSG.unclear }; }
        PHOTO.state = 'ok'; PHOTO.desc = j.description; renderPhotoStatus();
        return { ok: true, text: PHOTO.desc };
      }
      PHOTO.state = ''; renderPhotoStatus();
      if (r.status === 403 && j.error === 'suspended') return { ok: false, silent: true };
      if (r.status === 503 && j.maintenance) { MP.showCover('maintenance', j.message); return { ok: false, silent: true }; }
      if (r.status === 0) return { ok: false, message: PHOTO_MSG.net };
      var msg = typeof j.message === 'string' && j.message ? j.message : '画像の内容を読み取れませんでした。';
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
      MP.notice('文字数の上限を超えるため、追加できませんでした。\nお手数ですが、ほかの項目を短くしてください。');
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
      $('rc-reg-ng-text').textContent = 'お手数ですが、画面を開き直して、もう一度お試しください。';
    } else if (ng) {
      $('rc-reg-ng-title').textContent = '⚠️ 人材募集を作るには、登録が必要です';
      $('rc-reg-ng-text').textContent = '求人の投稿には、店名・社名、所在地、連絡先を載せる必要があります。お手数ですが、設定画面でご登録ください。';
    }
    $('rc-set-btn').textContent = (missing && missing.length) ? '⚙️ 設定画面で登録する' : '⚙️ 設定画面で変更する';
    var ready = !loading && !ng;
    ['tg-rc-card', 'tg-card-post', 'tg-card-image', 'tg-card-later', 'tg-reserve-btn'].forEach(function (id) { $(id).classList.toggle('rc-dim', isRecruit() && !ready); });
  }
  // 字数の帯を、上の帯の下に止める
  function rcPlaceMeter() {
    if (!form || !form.isConnected || !$('rc-meter')) return; // ほかの画面に移った後の画面の大きさの変化では何もしない
    var top = document.querySelector('.topbar');
    var h = (top ? top.offsetHeight : 0);
    $('rc-meter').style.top = (h + 4) + 'px';
  }

  // ── ⑨ 画像（作る順番の4-1。デモの liff_textgen.html201 の⑨・トリミングと同じ）──
  // ・元の画像は④の画像と同じ（PHOTO.url・PHOTO.img）。どちらで選んでも、もう一方にも出る。
  // ・SNSごとに「トリミング（比率を選んで切り抜く）・元画像のまま・画像なし」を選ぶ。決めた結果は IMG に持つ（保存は予約の時。4-2）。
  // ・IMG.state：null＝まだ決めていない／'raw'＝トリミングせずに元画像のまま／'trimmed'＝SNSごとに選んだ／'none'＝画像なし
  var TRIM_CONFIG = MPTrim.CONFIG; // SNSごとの比率（共通の部品 trim.js）
  var CHOICE_LABEL = { trim: 'トリミング', original: '元画像のまま', none: '画像なし' };
  var IMG = { state: null, results: {}, choice: {}, queue: [], idx: 0, ratio: null, frame: {}, scale: 1, confirming: false, lastGenToken: null };

  // SNSごとの選び方（trim／original／none）
  function snsImageKind(k) {
    if (IMG.state === 'raw') return 'original';
    if (IMG.state === 'trimmed') return IMG.choice[k] || (IMG.results[k] ? 'trim' : 'none');
    return 'none';
  }
  function kindForQueue(k) { return IMG.choice[k] || (IMG.results[k] ? 'trim' : 'none'); }
  function snsImageSrc(k, kind) {
    if (kind === 'trim') return IMG.results[k] || '';
    if (kind === 'original') return PHOTO.url || '';
    return '';
  }
  // SNSごとの画像を3つ並べる（文字は textContent。画像の場所はこの画面が作った物だけ）
  function snsImageGrid(list, kindOf, mini) {
    var grid = el('div', mini ? 'tg-img-mini' : 'tg-img-grid');
    list.forEach(function (k) {
      var kind = kindOf(k);
      var src = snsImageSrc(k, kind);
      if (mini) {
        var sp = el('span');
        if (src) { var im = el('img'); im.src = src; im.alt = ''; sp.appendChild(im); } else sp.appendChild(el('i', 'tg-img-mini-none'));
        sp.appendChild(document.createTextNode(k));
        grid.appendChild(sp);
        return;
      }
      var cell = el('div', 'tg-img-cell');
      cell.appendChild(el('div', 'tg-img-cell-name', k));
      var box = el('div', 'tg-img-box' + (src ? '' : ' none'));
      if (src) { var img = el('img'); img.src = src; img.alt = ''; box.appendChild(img); } else box.textContent = '画像なし';
      cell.appendChild(box);
      cell.appendChild(el('div', 'tg-img-cell-kind', CHOICE_LABEL[kind]));
      grid.appendChild(cell);
    });
    return grid;
  }
  // ⑨の表示をいまの状態に合わせる
  function renderImage() {
    if (!form) return;
    // SNSごとに選んだ後で①のSNSが変わった時は、選び直してもらう（足したSNSが知らないうちに「画像なし」にならないように）
    if ((IMG.confirming || IMG.state === 'trimmed') && IMG.queue.join(',') !== checkedSns().filter(function (k) { return TRIM_CONFIG[k]; }).join(',')) {
      IMG.state = null; IMG.results = {}; IMG.choice = {}; IMG.confirming = false;
      MP.notice('投稿先のSNSが変わりました。お手数ですが、⑨のトリミングをもう一度お願いいたします。');
    }
    var has = !!PHOTO.url;
    var decided = IMG.state !== null;
    show('tg-img-upload', !has && !decided);
    show('tg-img-preview', has && !decided);
    show('tg-img-bar', decided);
    show('tg-img-acts', decided);
    show('tg-img-none-wrap', true);
    show('tg-img-none', IMG.state !== 'none'); // もう「載せない」に決めた時は出さない
    // 「トリミングせずにそのまま使う」に決めた後も、選んだ画像を大きく出したままにする（消えると、選べていないように見えるため。2026-12-27 Kenさん）
    var kept = has && IMG.state === 'raw';
    show('tg-img-kept', kept);
    if (kept) $('tg-img-kept-img').src = PHOTO.url; else $('tg-img-kept-img').removeAttribute('src');
    if (has && !decided) {
      $('tg-img-big').src = PHOTO.url;
      show('tg-img-src', !IMG.confirming);
      show('tg-img-status', !IMG.confirming);
      show('tg-img-choose', !IMG.confirming);
      show('tg-img-confirm', IMG.confirming);
      renderTrimStatus();
      if (IMG.confirming) {
        var g = $('tg-img-grid');
        g.textContent = '';
        g.appendChild(snsImageGrid(IMG.queue, kindForQueue, false));
        show('tg-img-ig-none', IMG.queue.indexOf('Instagram') !== -1 && kindForQueue('Instagram') === 'none');
      }
    }
    if (decided) {
      var icon = $('tg-img-bar-icon');
      var name = $('tg-img-bar-name');
      name.textContent = '';
      name.className = 'tg-img-bar-name';
      if (IMG.state === 'none') { icon.textContent = '🚫'; name.textContent = '画像を載せない'; name.classList.add('none'); }
      else if (IMG.state === 'raw') { icon.textContent = '🖼️'; name.textContent = '元画像のまま'; }
      else {
        icon.textContent = '✂️';
        name.appendChild(el('div', '', 'SNSごとに選んだ画像'));
        name.appendChild(snsImageGrid(IMG.queue, kindForQueue, true));
      }
      $('tg-img-act-re').innerHTML = has ? '📁 画像を<wbr>選び直す' : '📁 画像を<wbr>選ぶ';
      show('tg-img-act-retrim', has && IMG.state !== 'none');
    }
    refreshPhotoMismatch();
  }
  // 選んだSNSごとの、トリミングの状況の一覧
  function renderTrimStatus() {
    var list = $('tg-img-status');
    list.textContent = '';
    checkedSns().forEach(function (k) {
      var cfg = TRIM_CONFIG[k];
      var row = el('div', 'tg-img-st-row');
      row.appendChild(el('span', 'tg-img-st-name', cfg.label));
      row.appendChild(el('span', 'tg-img-st-ratios', cfg.ratios.map(function (r) { return r.name; }).join(' / ')));
      var c = IMG.choice[k];
      row.appendChild(el('span', 'tg-img-st-state' + (c ? (c === 'none' ? ' ng' : ' ok') : ''), c ? CHOICE_LABEL[c] : '未処理'));
      list.appendChild(row);
    });
  }
  // ⑨の画像が、最後に作成した時の画像と違う時だけ、案内を出す（デモの refreshPhotoMismatchNote）
  function refreshPhotoMismatch() {
    // 画像を載せない時は、画像と投稿文が合うかを気にしなくてよいので出さない（Kenさん指摘）
    var differs = !isRecruit() && st.mode === 'ai' && IMG.lastGenToken !== null && !!PHOTO.url && PHOTO.token !== IMG.lastGenToken;
    show('tg-img-mismatch', differs);
    show('tg-photo-mismatch', differs);
    show('tg-photo-restore', canRestore());
    show('tg-img-restore', canRestore());
  }
  // トリミングをやり直す（元の画像はそのまま）
  function imgRetrim() {
    IMG.state = null; IMG.results = {}; IMG.choice = {}; IMG.confirming = false;
    renderImage();
  }
  // Instagram 以外で投稿されるSNSの案内（URL付きで外れる X は含めない。デモの otherSnsNoteForNoImage）
  function otherSnsNoteForNoImage() {
    var c = checkedSns();
    var hasUrl = /https?:\/\//.test($('tg-post').value);
    var names = [];
    if (c.indexOf('X') !== -1 && !hasUrl) names.push('X');
    if (c.indexOf('Threads') !== -1) names.push('Threads');
    return names.length ? '（' + names.join('・') + 'のみ投稿されます）' : '（投稿できるSNSがほかに無いため、このままでは予約できません）';
  }
  // 「🚫 画像を載せない」（④と⑨の両方。確かめの窓。デモの selectNoImage）
  function selectNoImage() {
    var ig = checkedSns().indexOf('Instagram') !== -1;
    var igNote = 'Instagramへの投稿には画像が必要なため、この予約はInstagramには投稿されません' + otherSnsNoteForNoImage() + '。';
    var q = null;
    if (PHOTO.url) q = { title: '選んだ画像を外して、画像を載せずに投稿しますか？', note: ig ? igNote : '', ok: '画像を載せない' };
    else if (ig) q = { title: '画像を載せずに投稿しますか？', note: igNote, ok: '画像を載せない' };
    var apply = function () { setPhoto(null); IMG.state = 'none'; renderImage(); };
    if (!q) { apply(); return; }
    MP.ask(q).then(function (ok) { if (ok) apply(); });
  }

  // ── トリミングの画面（共通の部品 trim.js を使う）──
  var CUT_SEQ = 0;
  function startTrimFlow() {
    if (!PHOTO.img) return;
    IMG.queue = checkedSns().filter(function (k) { return TRIM_CONFIG[k]; });
    if (!IMG.queue.length) { MP.notice('先に、①で投稿先のSNSをお選びください。'); return; }
    IMG.results = {}; IMG.choice = {}; IMG.confirming = false;
    var token = PHOTO.token;
    MPTrim.open({
      img: PHOTO.img,
      queue: IMG.queue,
      isAlive: function () { return !!PHOTO.img && PHOTO.token === token; }, // 途中で画像が変わった・外れた時はやめる
      onStep: function (results, choice) { IMG.results = results; IMG.choice = choice; renderTrimStatus(); },
      onDone: function (results, choice) { IMG.results = results; IMG.choice = choice; IMG.cut = ++CUT_SEQ; IMG.confirming = true; renderImage(); }, // cut：切り直した回数（同じ画像でも、切り直したら別の予約として送る）
      onCancel: function () { IMG.results = {}; IMG.choice = {}; renderTrimStatus(); }, // 途中でやめた時は、それまでに選んだ物も消す
    });
  }

  // ── ⑩ 投稿日と予約（作る順番の4-2。デモの liff_textgen.html201 の⑩・確認の窓と同じ）──
  // ・ご利用期間・予約枠・日ごとの予約の数は /reserve/info（処理）から受け取る（画面には書かない）。最後の判定は処理が予約の時にする。
  // ・RINFO：{ today, period:{start,end,total,used}, nextPeriod:{start,end,total,used,plan}, withdrawing, counts:{'YYYY-MM-DD':n} }
  var RINFO = null;
  var CLOCK_OFFSET = 0;   // 処理の時計との差（スマホの時計がずれていても、日本の今日をそろえる）
  var resizeWired = false;
  var CAL = { y: 0, m: 0, sel: null }; // sel：'YYYY-MM-DD'
  var HASHTAG_OK = /^[\u00C0-\u024F\u3041-\u3096\u30A1-\u30FA\u30FC\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF\u3005\u3006A-Za-z0-9\uFF21-\uFF3A\uFF41-\uFF5A\uFF10-\uFF19_]+$/; // 処理（reserve/service.js）と同じ
  var HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]; // 6時〜23時（0時〜5時台はメンテナンスなどのため空ける。デモと同じ）
  var reserveBusy = false;
  var confirmedTargets = null;
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(y, m, d) { return y + '-' + pad2(m) + '-' + pad2(d); }
  function mdOf(s) { var p = String(s || '').split('-'); return p.length === 3 ? Number(p[1]) + '月' + Number(p[2]) + '日' : ''; }
  // 日本の今日・今の時（スマホの時計が日本でなくても、日本の時間で決める）
  function japanNow() {
    var t = new Date(Date.now() + CLOCK_OFFSET + 9 * 3600 * 1000);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours() };
  }
  function todayYmd() { var n = japanNow(); return ymd(n.y, n.m, n.d); }
  function lastReservable() {
    if (!RINFO) return null;
    return RINFO.withdrawing ? RINFO.period.end : RINFO.nextPeriod.end;
  }
  function isSelectable(key) {
    var last = lastReservable();
    return key >= todayYmd() && (!last || key <= last);
  }
  function quotaFor(key) {
    if (!RINFO) return null;
    var p = key <= RINFO.period.end ? RINFO.period : (key <= RINFO.nextPeriod.end ? RINFO.nextPeriod : null);
    if (!p) return null;
    return { total: p.total, used: p.used, remaining: Math.max(0, p.total - p.used), start: p.start, end: p.end };
  }
  function updateRangeHint() {
    if (!RINFO) return;
    $('tg-cal-range').innerHTML = RINFO.withdrawing
      ? '退会の<wbr>予定が<wbr>あるため、<wbr>予約できるのは、<wbr>ご利用期間の<wbr>終了日<wbr>（' + mdOf(RINFO.period.end) + '）までです。'
      : '予約できるのは、<wbr>' + mdOf(RINFO.nextPeriod.end) + 'までです。';
  }
  function monthRange() {
    var n = japanNow();
    var min = n.y * 12 + n.m - 1;
    var last = lastReservable();
    var max = min + 1;
    if (last) { var p = last.split('-'); max = Math.max(min, Number(p[0]) * 12 + Number(p[1]) - 1); }
    return { min: min, max: max };
  }
  function moveMonth(dir) {
    var r = monthRange();
    var idx = CAL.y * 12 + CAL.m - 1 + dir;
    if (idx < r.min || idx > r.max) return;
    CAL.y = Math.floor(idx / 12); CAL.m = idx % 12 + 1;
    buildCalendar();
  }
  function buildCalendar() {
    if (!form) return;
    var n = japanNow();
    if (!CAL.y) { CAL.y = n.y; CAL.m = n.m; }
    var r = monthRange();
    var idx = Math.min(Math.max(CAL.y * 12 + CAL.m - 1, r.min), r.max);
    CAL.y = Math.floor(idx / 12); CAL.m = idx % 12 + 1;
    $('tg-cal-prev').disabled = idx <= r.min;
    $('tg-cal-next').disabled = idx >= r.max;
    $('tg-cal-title').textContent = CAL.y + '年' + CAL.m + '月';
    var grid = $('tg-cal-dates');
    grid.textContent = '';
    var first = new Date(Date.UTC(CAL.y, CAL.m - 1, 1)).getUTCDay();
    var days = new Date(Date.UTC(CAL.y, CAL.m, 0)).getUTCDate();
    for (var i = 0; i < first; i++) grid.appendChild(el('div', 'tg-cal-date blank'));
    var today = todayYmd();
    for (var d = 1; d <= days; d++) {
      var key = ymd(CAL.y, CAL.m, d);
      var dow = (first + d - 1) % 7;
      var cls = 'tg-cal-date';
      var ok = isSelectable(key);
      if (!ok) cls += ' past';
      if (dow === 0) cls += ' sun';
      if (dow === 6) cls += ' sat';
      if (key === today) cls += ' today';
      if (key === CAL.sel) cls += ' sel';
      var count = RINFO && RINFO.counts ? RINFO.counts[key] || 0 : 0;
      var cell = el('div', cls);
      cell.appendChild(el('span', '', String(d)));
      if (count) cell.appendChild(el('span', 'tg-cal-count', count + '件'));
      if (ok) cell.addEventListener('click', selectDay.bind(null, key));
      grid.appendChild(cell);
    }
  }
  function selectDay(key) {
    if (!isSelectable(key)) return;
    CAL.sel = key;
    buildCalendar();
    var count = RINFO && RINFO.counts ? RINFO.counts[key] || 0 : 0;
    $('tg-cal-sel-label').textContent = mdOf(key) + 'を選択中' + (count > 0 ? '（既に' + count + '件予約あり）' : '');
    show('tg-cal-sel', true);
    updateTimeOptions();
  }
  function buildTimeOptions() {
    var sel = $('tg-time');
    HOURS.forEach(function (h) { var o = new Option(h + '時ごろ', String(h)); if (h === 13) o.selected = true; sel.appendChild(o); });
  }
  // 今日を選んだ時は、今の時刻より前の時間帯を選べなくする
  function updateTimeOptions() {
    var n = japanNow();
    var isToday = CAL.sel === todayYmd();
    var sel = $('tg-time');
    var any = false;
    Array.prototype.forEach.call(sel.options, function (o) {
      var past = isToday && Number(o.value) <= n.h;
      o.disabled = past;
      if (past) any = true;
    });
    if (sel.selectedOptions[0] && sel.selectedOptions[0].disabled) {
      var first = Array.prototype.find.call(sel.options, function (o) { return !o.disabled; });
      if (first) sel.value = first.value;
    }
    show('tg-time-past', isToday && any);
  }
  function setPreviewOpen(open) {
    show('tg-cf-pv', open);
    $('tg-cf-pv-arrow').textContent = open ? '▲' : '▼';
    $('tg-cf-pv-label').textContent = open ? '📄 SNSごとの投稿を閉じる' : '📄 SNSごとの投稿を見る';
  }
  // 「✅ 内容を確認する」：予約の前の確かめ（デモの showConfirm と同じ順番。投稿前の確認〔同じ文など〕と人材募集の確かめは 4-3 で足す）
  function showConfirm() {
    if (reserveBusy) return;
    if (st.planCode === 'TRIAL') { MP.notice('予約は、プランのお申し込み後にご利用いただけます。'); return; }
    var ta = $('tg-post');
    // 人材募集は、登録・必須の項目・字数を先に確かめる（4-3。デモの rcCheckBeforeReserve）
    if (isRecruit() && !rcCheckBeforeReserve()) return;
    if (!ta.value.trim()) { MP.notice('投稿文をご入力ください。'); return; }
    var bodyTags = String(ta.value).match(/[#＃][^\s#＃]+/g) || [];
    if (bodyTags.length) {
      MP.notice('投稿文の中にハッシュタグ（' + bodyTags.slice(0, 3).join('、') + (bodyTags.length > 3 ? ' など' : '') + '）があります。\nお手数ですが、投稿文から削除して、下の「ハッシュタグ」の欄にご入力ください。');
      return;
    }
    var c = checkedSns();
    if (!c.length) { MP.notice('①で投稿先のSNSをお選びください。'); return; }
    // ハッシュタグ：SNSごとの数と、使える文字（処理と同じ決まり）
    for (var hi = 0; hi < c.length; hi++) {
      var hk = c[hi];
      var htags = tagsFor(hk);
      var hmax = HT_SNS.filter(function (h) { return h.key === hk; })[0].max;
      if (htags.length > hmax) {
        MP.notice(hk + 'のハッシュタグは' + hmax + 'つまでです（今は' + htags.length + '個です）。\n⑧で' + hk + '用のチェックを外すか、ハッシュタグの数を減らしてください（1つの欄に空白で区切って入れると、別のハッシュタグとして数えます）。');
        return;
      }
      var hbad = htags.filter(function (t) { return !HASHTAG_OK.test(t) || Array.from(t).length > 30; })[0];
      if (hbad !== undefined) {
        MP.notice('ハッシュタグ「' + hbad + '」に、ハッシュタグにご利用いただけない文字（記号・絵文字など）があります。\nお手数ですが、⑧で修正してください。');
        return;
      }
    }
    if (!CAL.sel) { MP.notice('投稿日をお選びください。'); return; }
    var hour = Number($('tg-time').value);
    if (CAL.sel === todayYmd() && hour <= japanNow().h) {
      MP.notice('お選びいただいた時間帯は、すでに過ぎています。\nお手数ですが、投稿時間をもう一度お選びください。');
      updateTimeOptions();
      return;
    }
    if (!isSelectable(CAL.sel)) {
      MP.notice((RINFO && RINFO.withdrawing ? '退会の予定があるため、予約できるのは' : '予約できるのは') + mdOf(lastReservable()) + 'までです。\nお手数ですが、投稿日をもう一度お選びください。');
      return;
    }
    var q = quotaFor(CAL.sel);
    if (q && q.remaining <= 0) {
      MP.notice(mdOf(q.start) + '〜' + mdOf(q.end) + 'の予約枠（' + q.total + '件）を使い切っているため、この期間には予約できません。\n予約中の投稿を取り消すと、予約できるようになります。');
      return;
    }
    // URL がある時は X に投稿できない（X だけの時は止める）。画像の無い Instagram は外す
    var hasUrl = /https?:\/\//.test(ta.value);
    var xOn = c.indexOf('X') !== -1, igOn = c.indexOf('Instagram') !== -1, thOn = c.indexOf('Threads') !== -1;
    if (hasUrl && xOn && c.length === 1) {
      MP.notice('投稿文にURLが含まれています。恐れ入りますが、XへのURL付き投稿には対応しておりません。\n投稿先がXのみのため、このままでは予約できません。\nお手数ですが、URLを削除するか、ほかのSNSもお選びください。');
      return;
    }
    var xOut = hasUrl && xOn;
    var igOut = igOn && snsImageKind('Instagram') === 'none';
    var igWhy = igOut ? (IMG.state === 'trimmed' ? 'skip' : 'noimage') : '';
    var targets = [];
    if (xOn && !xOut) targets.push('X');
    if (igOn && !igOut) targets.push('Instagram');
    if (thOn) targets.push('Threads');
    if (targets.some(function (k) { return totalFor(k) > st.charLimit; })) {
      MP.notice(overText(Math.max.apply(null, targets.map(totalFor))));
      return;
    }
    if (!targets.length) {
      var why = [];
      if (xOut) why.push('・X：投稿文にURLが含まれています（XへのURL付き投稿には対応しておりません）。');
      if (igOut) why.push(igWhy === 'skip' ? '・Instagram：「画像なし」が選ばれています（投稿には画像が必要です）。' : '・Instagram：投稿には画像が必要です。');
      MP.notice('投稿できるSNSがないため、このままでは予約できません。\n' + why.join('\n') + '\nお手数ですが、内容を修正するか、ほかのSNSもお選びください。');
      return;
    }
    var steps = Promise.resolve(true);
    // ほかの目的で、求人らしい言葉がある時（4-3。「進む」を選んだ同じ文では、もう聞かない）
    if (!isRecruit()) {
      var jw = RC_JOB_WORDS.filter(function (w) { return ta.value.indexOf(w) !== -1; });
      if (jw.length && RC_WARN_PASSED !== ta.value) {
        steps = steps.then(function () { return jobWarnAsk(jw, ta.value); }).then(function (ans) {
          if (ans === 'recruit') { switchToRecruit(); return false; }
          if (ans !== 'go') return false;
          RC_WARN_PASSED = ta.value;
          return true;
        });
      }
    }
    // 画像を選んでいない時（デモと同じ確かめ）
    if (IMG.state === null) steps = steps.then(function (ok0) {
      if (!ok0) return false;
      var note = igOut ? 'Instagramへの投稿には画像が必要なため、この予約はInstagramには投稿されません（' + targets.join('・') + 'のみ投稿されます）。' : '';
      if (PHOTO.url) note = '⑨で、SNSごとの画像の使い方（トリミング・そのまま使う）をお選びください。' + (note ? '\n' + note : '');
      return MP.ask({ title: PHOTO.url ? '画像の使い方が決まっていません' : '画像が選択されていません', note: note, ok: '画像なしで進む', cancel: '画像を選ぶ' })
        .then(function (ok) { if (ok) { setPhoto(null); IMG.state = 'none'; renderImage(); } return ok; });
    });
    // 投稿文を作った後に画像が変わった時（2026年12月22日 Kenさん承認）
    steps = steps.then(function (ok) {
      if (!ok) return false;
      if ($('tg-img-mismatch').classList.contains('tg-off')) return true;
      return MP.ask({ title: '画像と投稿文が合っていない可能性があります', note: '投稿文は、前に選んだ画像をもとに作成しています。このまま予約しますか？', ok: 'このまま進む', cancel: '修正する' });
    });
    // 投稿の内容の確かめ（4-3。止める時は理由の窓を出して、確認の窓は開かない）
    steps = steps.then(function (ok) {
      if (!ok) return null;
      // 確かめに失敗しても予約は止めない（確かめなかったものとして確認の窓を開く）
      return postCheck(targets).catch(function () { show('tg-reserving', false); return null; }).then(function (check) {
        if (check && check.blocked) {
          try { showBlock(check); return null; } catch (e) { return { check: null }; }
        }
        return { check: check };
      });
    });
    steps.then(function (r) {
      if (!r) return;
      try { renderCheckBox(r.check); } catch (e) { $('tg-cf-check').className = 'tg-off'; }
      openConfirm(targets, xOut, igWhy);
    });
  }
  // ── 4-3 投稿前の確認（デモの投稿チェックgs・liff_textgen.html201 と同じ）──
  var RC_JOB_WORDS = ['求人', 'スタッフ募集', '従業員募集', 'アルバイト', 'パート募集', 'パートさん', 'パートスタッフ', '正社員', '契約社員', '時給', '日給', '月給', '採用情報', '採用中', '応募資格', '未経験歓迎', '一緒に働'];
  var RC_WARN_PASSED = '';
  var CHECK_CACHE = { key: '', result: null };
  function rcCheckBeforeReserve() {
    if (st.profileOk === null || st.profileOk === undefined) { MP.notice('登録している情報を確認しています。\n恐れ入りますが、少しお待ちいただいてから、もう一度押してください。'); return false; }
    if (st.profileOk === false) { MP.notice('登録している情報を確認できませんでした。\nお手数ですが、画面を開き直して、もう一度お試しください。'); return false; }
    var missing = rcMissingReg() || [];
    if (missing.length) { MP.notice(missing.join('・') + 'が未登録です。\nお手数ですが、設定画面の「登録」タブでご登録ください。'); return false; }
    var need = [];
    if (!rcVal('rc-job')) need.push('仕事の内容');
    if (!rcEmploy().length) need.push('雇用形態');
    if (!rcVal('rc-wage-min')) need.push('賃金');
    if (!isOn('rc-place-same') && !rcVal('rc-place')) need.push('働く場所');
    if (need.length) { MP.notice('「' + need.join('」「') + '」をご入力ください。'); return false; }
    var wmin = Number(rcVal('rc-wage-min')), wmax = rcVal('rc-wage-max') ? Number(rcVal('rc-wage-max')) : null;
    if (!(wmin > 0) || (wmax !== null && !(wmax > wmin))) { MP.notice('賃金の金額をご確認ください。\n「〜」の右には、左より大きい金額をご入力ください。'); return false; }
    if (!!rcVal('rc-time-from') !== !!rcVal('rc-time-to')) { MP.notice('勤務時間は、始まりと終わりの両方をお選びください。'); return false; }
    rcUpdate();
    var used = countChars($('tg-post').value);
    if (used > st.charLimit) { MP.notice('投稿文が' + st.charLimit + '字を超えています（' + used + '字）。\nお手数ですが、④の「仕事の内容」「勤務時間」「ひとこと」などを短くしてください。'); return false; }
    return true;
  }
  function jobWarnAsk(words, text) {
    return new Promise(function (resolve) {
      $('tg-jw-note').textContent = '投稿文に「' + words.slice(0, 3).join('」「') + '」があります。\n求人の投稿には、店名・社名、所在地、連絡先、仕事の内容、働く場所、賃金を載せる必要があります。求人の場合は、お手数ですが、目的「人材募集」から作成してください。';
      $('tg-jw-text').textContent = text;
      var box = $('tg-jobwarn');
      var done = function (v) { box.classList.remove('open'); $('tg-jw-rec').onclick = $('tg-jw-go').onclick = $('tg-jw-back').onclick = null; resolve(v); };
      $('tg-jw-rec').onclick = function () { done('recruit'); };
      $('tg-jw-go').onclick = function () { done('go'); };
      $('tg-jw-back').onclick = function () { done(null); };
      box.classList.add('open');
    });
  }
  // 「人材募集で作り直す」：目的を人材募集にして、②へ移る（入力中の投稿文が消えることは、目的の切り替えの窓で確かめる）
  function switchToRecruit() {
    var radio = document.querySelector('input[name="tg-purpose"][value="recruit"]');
    if (!radio) return;
    radio.checked = true;
    onPurposeChange('recruit');
    var card = $('tg-card-purpose');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  // 画像の指紋（中身の SHA-256。同じ画像の確かめに使う）。作れない時は ''
  function fingerprintOf(dataUrl) {
    try {
      var m = String(dataUrl || '').match(/^data:[^;]+;base64,(.+)$/);
      if (!m || !window.crypto || !crypto.subtle) return Promise.resolve('');
      var bin = atob(m[1]);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return crypto.subtle.digest('SHA-256', bytes).then(function (d) {
        return Array.prototype.map.call(new Uint8Array(d), function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
      }).catch(function () { return ''; });
    } catch (e) { return Promise.resolve(''); }
  }
  // 処理に確かめてもらう（同じ内容なら前の答えを使う。AIに確かめてもらえなかった答えは覚えない）
  function postCheck(targets) {
    var text = $('tg-post').value;
    var useImage = IMG.state !== 'none' && !!PHOTO.url;
    return (useImage ? originalData().then(fingerprintOf).catch(function () { return ''; }) : Promise.resolve('')).then(function (fp) {
      var key = JSON.stringify([text, targets, CAL.sel, $('tg-time').value, fp]);
      if (CHECK_CACHE.key === key && CHECK_CACHE.result) return CHECK_CACHE.result;
      var img = '';
      if (useImage) { try { img = resizePhotoForAi(); } catch (e) { img = ''; } }
      show('tg-reserving', true);
      $('tg-reserving-text').textContent = '投稿の内容を確認しています…';
      return MPAPI.post('/reserve/check', { text: text, sns: targets, date: CAL.sel, hour: Number($('tg-time').value), fingerprint: fp, image: img }).then(function (r) {
        show('tg-reserving', false);
        if (r.status === 200 && r.json && r.json.ok) {
          if (r.json.aiChecked !== false) CHECK_CACHE = { key: key, result: r.json };
          return r.json;
        }
        return null; // 確かめられなかった時は止めずに進む（デモと同じ）
      });
    });
  }
  function line(parent, text, sub) {
    var d = el('div', 'tg-chk-line' + (sub ? ' sub' : ''), '・' + text);
    parent.appendChild(d);
    return d;
  }
  // 確認の窓の上に、気をつけたいことを出す（無い時は隠す）
  function renderCheckBox(check) {
    var box = $('tg-cf-check');
    box.textContent = '';
    box.className = '';
    var groups = [];
    if (check && Array.isArray(check.sns)) check.sns.forEach(function (s) { if (s.warnings && s.warnings.length) groups.push({ name: s.name, items: s.warnings.map(function (w) { return { message: w }; }) }); });
    if (check && check.common && check.common.warnings && check.common.warnings.length) groups.push({ name: '共通（すべてのSNS）', items: check.common.warnings });
    var note = !check ? '恐れ入りますが、今回は、投稿の内容の確認ができませんでした。' : (check.aiChecked === false ? '恐れ入りますが、今回は、AIによる内容の確認ができませんでした。' : '');
    if (!groups.length && !note) { box.className = 'tg-off'; return; }
    if (!groups.length) { box.className = 'tg-chk-note'; box.textContent = note; return; }
    box.className = 'tg-chk-box';
    box.appendChild(el('div', 'tg-chk-title', '⚠️ 気をつけたいこと'));
    groups.forEach(function (g) {
      box.appendChild(el('div', 'tg-chk-name', g.name));
      g.items.forEach(function (w) {
        var d = line(box, w.message);
        if (w.suggestion) d.appendChild(el('div', 'tg-chk-sug', '言い換えの例：' + w.suggestion));
      });
    });
    if (note) box.appendChild(el('div', 'tg-chk-note', note));
  }
  // 止める時の窓：SNSごとに ⛔（理由）か ✅（このまま予約できます）、共通、どうすればよいか
  function showBlock(check) {
    var body = $('tg-block-body');
    body.textContent = '';
    var common = check.common || { blocks: [], warnings: [] };
    var commonBlocked = !!(common.blocks && common.blocks.length);
    (check.sns || []).forEach(function (s) {
      var blocked = s.blocks && s.blocks.length > 0;
      if (!blocked && commonBlocked) return;
      var g = el('div', 'tg-blk-group');
      g.appendChild(el('div', 'tg-blk-name ' + (blocked ? 'ng' : 'ok'), (blocked ? '⛔ ' : '✅ ') + s.name));
      if (blocked) s.blocks.forEach(function (b) { line(g, b); }); else line(g, 'このまま予約できます。', true);
      body.appendChild(g);
    });
    if (commonBlocked || (common.warnings && common.warnings.length)) {
      var g2 = el('div', 'tg-blk-group');
      g2.appendChild(el('div', 'tg-blk-name ' + (commonBlocked ? 'ng' : 'warn'), (commonBlocked ? '⛔ ' : '⚠️ ') + '共通（すべてのSNS）'));
      (common.blocks || []).forEach(function (b) { line(g2, b); });
      (common.warnings || []).forEach(function (w) { var d = line(g2, w.message); if (w.suggestion) d.appendChild(el('div', 'tg-chk-sug', '言い換えの例：' + w.suggestion)); });
      body.appendChild(g2);
    }
    if ((check.sns || []).some(function (s) { return (s.blocks || []).some(function (b) { return b.indexOf('文と同じです') !== -1; }); })) {
      body.appendChild(el('div', 'tg-chk-note', '同じ文をくり返し投稿すると、SNSのルールに抵触するおそれがあります。'));
    }
    $('tg-block-advice').textContent = check.advice || '';
    $('tg-block').classList.add('open');
  }

  function reserveSig(targets) {
    return JSON.stringify([CAL.sel, $('tg-time').value, $('tg-post').value, targets, targets.map(tagsFor), PHOTO.token, IMG.state, IMG.choice, IMG.cut || 0]);
  }
  function openConfirm(targets, xOut, igWhy) {
    // 予約番号は、内容が同じ間は変えない（通信が切れて押し直しても、予約が二重にならない）
    var sig = reserveSig(targets);
    if (sig !== REQUEST_SIG) { REQUEST_ID = null; REQUEST_SIG = sig; }
    confirmedTargets = targets.slice();
    $('tg-cf-sns').textContent = targets.join('・');
    var notes = [];
    if (xOut) notes.push('🐦 投稿文にURLが含まれているため、Xは自動的に投稿先から外れました。');
    if (igWhy === 'noimage') notes.push('📱 画像が選ばれていないため、Instagramは自動的に投稿先から外れました（Instagramへの投稿には画像が必要です）。');
    if (igWhy === 'skip') notes.push('📱 「画像なし」が選ばれているため、Instagramは自動的に投稿先から外れました（Instagramへの投稿には画像が必要です）。');
    $('tg-cf-note').textContent = notes.join('\n');
    show('tg-cf-note', notes.length > 0);
    var sel = $('tg-time');
    $('tg-cf-date').textContent = mdOf(CAL.sel) + ' ' + sel.selectedOptions[0].textContent;
    $('tg-cf-image').textContent = IMG.state === 'none' ? '画像なし' : IMG.state === 'raw' ? '元画像のまま'
      : targets.map(function (k) { return k + '：' + CHOICE_LABEL[snsImageKind(k)]; }).join('／');
    var q = quotaFor(CAL.sel);
    $('tg-cf-remain').textContent = q ? q.remaining + '件／' + q.total + '件（' + mdOf(q.end) + 'まで）' : '確認中';
    // SNSごとの見え方（画像・投稿文・ハッシュタグ・字数）。文字は textContent で入れる
    var pv = $('tg-cf-pv');
    pv.textContent = '';
    var text = $('tg-post').value;
    targets.forEach(function (k) {
      var card = el('div', 'tg-pv-card');
      var head = el('div', 'tg-pv-head');
      head.appendChild(el('span', '', TRIM_CONFIG[k].label));
      head.appendChild(el('span', 'tg-pv-count', totalFor(k) + '字'));
      card.appendChild(head);
      var src = snsImageSrc(k, snsImageKind(k));
      if (src) { var box = el('div', 'tg-pv-img'); var im = el('img'); im.src = src; im.alt = ''; box.appendChild(im); card.appendChild(box); }
      else card.appendChild(el('div', 'tg-pv-noimg', '画像なし'));
      var body = el('div', 'tg-pv-text', text);
      var tags = tagsFor(k);
      if (tags.length) { body.appendChild(document.createTextNode('\n\n')); body.appendChild(el('span', 'tg-pv-tags', tags.map(function (t) { return '#' + t; }).join(' '))); }
      card.appendChild(body);
      pv.appendChild(card);
    });
    setPreviewOpen(false);
    $('tg-confirm').classList.add('open');
  }
  // 画像を送る形（data:image/…;base64,…）にする。トリミングした画像はそのまま。元画像は1回だけ送り（original）、SNSごとに 'original' と書く
  function imageRefFor(k) {
    var kind = snsImageKind(k);
    if (kind === 'trim') return IMG.results[k];
    if (kind === 'original' && PHOTO.url) return 'original';
    return null;
  }
  // 元画像：選んだファイルの中身をそのまま送る（JPG・PNG で5MBまで。それ以外の形は JPEG にする。trim.js の MPImage）
  function originalData() {
    if (ORIGINAL_DATA) return Promise.resolve(ORIGINAL_DATA);
    return fetch(PHOTO.url).then(function (r) { return r.blob(); }).then(function (blob) { return MPImage.originalOf(blob, PHOTO.img); })
      .then(function (d) { ORIGINAL_DATA = d; return d; });
  }
  var ORIGINAL_DATA = null;
  var REQUEST_ID = null;
  var REQUEST_SIG = null;
  function newRequestId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16); crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  // 「予約を確定する」：画像を用意して送る。二重に押しても、同じ予約番号（requestId）なので予約は1つだけ
  function executeReserve() {
    if (reserveBusy) return;
    reserveBusy = true;
    $('tg-confirm').classList.remove('open');
    var targets = confirmedTargets.slice();
    var hasImage = targets.some(function (k) { return snsImageKind(k) !== 'none'; });
    show('tg-reserving', true);
    $('tg-reserving-text').textContent = hasImage ? '予約しています…（画像を保存するため、少し時間がかかります）' : '予約しています…';
    if (!REQUEST_ID) REQUEST_ID = newRequestId();
    saveDraft(); // 送った後に閉じられても、開き直して押した時に同じ予約番号を使う（予約が二重にならない）
    var dateKey = CAL.sel;
    var hourLabel = $('tg-time').selectedOptions[0].textContent;
    var refs = targets.map(imageRefFor);
    var needOriginal = refs.indexOf('original') !== -1;
    var useImage = IMG.state !== 'none' && !!PHOTO.url && refs.some(Boolean);
    // 元の画像は、画像を使う時はいつも送る（予約確認の「今の画像でトリミングし直す」に使う。5-2 後半・2026-12-23 Kenさん決定 A）。
    // 「元画像のまま」のSNSが無い時は、用意できなくても予約は止めない
    var origP = needOriginal ? originalData() : (useImage ? originalData().catch(function () { return null; }) : Promise.resolve(null));
    // 画像の指紋は、作れなくても予約は止めない
    var fpP = (useImage ? origP : Promise.resolve(null))
      .then(function (d) { return d ? fingerprintOf(d) : ''; }).catch(function () { return ''; });
    Promise.all([origP, fpP]).then(function (res) {
      var orig = res[0];
      var imgs = refs;
      var body = {
        original: orig || undefined,
        fingerprint: res[1] || undefined, // 同じ画像の確かめ（4-3）に使う
        requestId: REQUEST_ID,
        date: dateKey,
        hour: Number($('tg-time').value),
        text: $('tg-post').value,
        purpose: purpose(),
        imageMode: IMG.state === 'raw' ? 'raw' : (IMG.state === 'trimmed' && imgs.some(Boolean) ? 'trimmed' : (imgs.some(Boolean) ? 'raw' : 'none')),
        posts: targets.map(function (k, i) { return { sns: k, hashtags: tagsFor(k), image: imgs[i] || null }; }),
      };
      return MPAPI.post('/reserve', body);
    }).then(function (r) {
      reserveBusy = false;
      show('tg-reserving', false);
      if (r.status === 200 && r.json && r.json.ok) {
        REQUEST_ID = null; REQUEST_SIG = null;
        resetAfterReserve(mdOf(dateKey) + ' ' + hourLabel + 'に、' + targets.join('・') + 'へ自動で投稿されます。');
        return;
      }
      if (r.status === 503 && r.json && r.json.maintenance) { MP.showCover('maintenance', r.json.message); return; }
      // 決まりに当たった時は、内容を直すので次は新しい予約番号にする（前に送った分を処理している途中の時は、同じ番号のままにする）
      var why = r.json && r.json.error;
      if ((r.status === 400 || r.status === 409) && why !== 'in_progress') REQUEST_ID = null;
      if (r.status === 409 && why === 'cancelled') { executeReserve(); return; } // 前に送った分は、もう取り消してある
      MP.notice(r.status === 0 ? '通信エラーが発生しました。お手数ですが、もう一度「予約を確定する」を押してください（予約が二重になることはありません）。'
        : (r.json && r.json.message ? r.json.message : '予約できませんでした。お手数ですが、時間をおいて、もう一度お試しください。'));
      if (r.status === 409) refresh();
    }).catch(function () {
      reserveBusy = false;
      show('tg-reserving', false);
      MP.notice('予約できませんでした。お手数ですが、もう一度お試しください。');
    });
  }
  // 予約できたら、画面を最初の状態に戻して、完了の窓を出す（デモの resetAllForm と同じ）
  function resetAfterReserve(msg) {
    resetForm();
    $('tg-done-msg').textContent = msg;
    $('tg-done').classList.add('open');
  }
  function resetForm() {
    var box = form.parentNode;
    MPDraft.clear();
    DRAFT.json = ''; DRAFT.photo = ''; DRAFT.gen = ''; DRAFT.trim = null;
    REQUEST_ID = null; REQUEST_SIG = null;
    CHECK_CACHE = { key: '', result: null }; // 予約した後は、同じ内容でも確かめ直す
    if (PHOTO.url) URL.revokeObjectURL(PHOTO.url);
    if (GEN_PHOTO && GEN_PHOTO.url && GEN_PHOTO.url !== PHOTO.url) URL.revokeObjectURL(GEN_PHOTO.url);
    PHOTO = { url: null, img: null, token: ++PHOTO_SEQ, desc: '', state: '', pending: null };
    GEN_PHOTO = null;
    IMG = { state: null, results: {}, choice: {}, queue: [], idx: 0, ratio: null, frame: {}, scale: 1, confirming: false, lastGenToken: null };
    ORIGINAL_DATA = null;
    htOrder = { X: [], Instagram: [], Threads: [] };
    CAL = { y: 0, m: 0, sel: null };
    st.mode = ''; st.purpose = ''; st.snsInit = false;
    form.remove();
    form = null;
    renderForm(box);
    window.scrollTo(0, 0);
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
      if (v === null) { MP.notice(label + 'を確認できませんでした。お手数ですが、右上の「🔄 更新」を押してから、もう一度お試しください。'); return; }
      if (v === '') { MP.notice(label + 'が未登録です。お手数ですが、設定画面からご登録ください。'); return; }
      if (ta.value.trim() === '') { MP.notice('投稿文がまだ入力されていないため、' + label + 'を付けられませんでした。\n先に投稿文を作成するか、⑥にご入力ください。'); return; }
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
      c.textContent = n + '字（' + (n - st.charLimit) + '字超えています）';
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
    if (body > st.charLimit) return '本文が' + st.charLimit + '字を超えています（' + body + '字）。お手数ですが、本文を短くしてください。';
    return '本文とハッシュタグを合わせると' + st.charLimit + '字を超えています（' + total + '字）。お手数ですが、本文を短くするか、ハッシュタグを減らしてください。';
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

  // ── 入力中の内容を残す（画面見本_下書き_02 を2026年12月27日 7時57分 Kenさん承認。api の docs/入力中の内容を残す.md）──
  // ・離れる時は何も出さない。LINE の×で閉じて開き直した時だけ、入力を戻して、上に案内を出す。
  // ・残す所は draft.js（このスマホの中だけ）。残せない・戻せない時も、何も言わずに今までどおり動く。
  var DRAFT = { ready: false, found: null, json: '', photo: '', gen: '', trim: null, timer: null, watching: false, same: false, fails: 0 };
  // 画像の名前。PHOTO.token は開くたびに1から始まるので、残す時は、開き直しても変わらない名前を使う（取り違えない・同じ画像を残し直さない）
  var RUN = String(Date.now()) + Math.random().toString(36).slice(2, 8);
  var PHOTO_NAME = {};
  function photoName(token) { return PHOTO_NAME[token] || (PHOTO_NAME[token] = RUN + '-' + token); }
  var D_TEXT = ['tg-product', 'tg-area', 'tg-notice-text', 'tg-notice-from', 'tg-notice-to', 'tg-deal-text', 'tg-deal-from', 'tg-deal-to', 'tg-other-text',
    'tg-kw-1', 'tg-kw-2', 'tg-kw-3', 'tg-post', 'tg-ht-1', 'tg-ht-2', 'tg-ht-3', 'tg-ht-4', 'tg-ht-5',
    'rc-job', 'rc-wage-min', 'rc-wage-max', 'rc-place', 'rc-comment'];
  var D_SELECT = ['rc-wage-type', 'rc-time-from', 'rc-time-to', 'tg-time'];
  var D_CHECK = ['tg-inc-shop', 'tg-photo-use', 'tg-end-shop', 'tg-end-addr', 'rc-place-same', 'rc-shift'];

  // 今の入力。ほかの画面へ移った後（form が画面に無い時）でも読めるように、form の中から探す
  function draftNow() {
    var q = function (id) { return form.querySelector('#' + id); };
    var on = function (id) { return q(id).classList.contains('checked'); };
    var v = {};
    D_TEXT.concat(D_SELECT).forEach(function (id) { v[id] = q(id).value; });
    var c = {};
    D_CHECK.forEach(function (id) { c[id] = on(id); });
    var ap = form.querySelector('input[name="tg-appeal"]:checked');
    return {
      v: v, c: c, purpose: st.purpose || '', mode: st.mode, appeal: ap ? ap.value : '',
      sns: st.snsInit ? SNS.filter(function (s) { return on('tg-sns-' + s.id); }).map(function (s) { return s.id; }) : null,
      employ: Array.prototype.map.call(q('rc-employ').children, function (b) { return b.classList.contains('on'); }),
      tags: htOrder, day: CAL.sel,
      photo: PHOTO.url ? { id: photoName(PHOTO.token), desc: PHOTO.state === 'ok' ? PHOTO.desc : '', state: PHOTO.state === 'ok' || PHOTO.state === 'unclear' ? PHOTO.state : '' } : null,
      gen: GEN_PHOTO ? { id: photoName(GEN_PHOTO.token), desc: GEN_PHOTO.desc, state: GEN_PHOTO.state } : null,
      genFrom: IMG.lastGenToken === null ? null : photoName(IMG.lastGenToken),
      image: { state: IMG.state, choice: IMG.choice, queue: IMG.queue, confirming: IMG.confirming, cut: IMG.cut || 0, trim: IMG.state === 'trimmed' || IMG.confirming },
      request: requestNow(),
    };
  }
  // 送った予約番号。送った後に内容を変えていたら残さない（別の内容を、前の予約と取り違えないように）
  function requestNow() {
    if (!REQUEST_ID) return null;
    if (form.isConnected) DRAFT.same = reserveSig(confirmedTargets) === REQUEST_SIG; // ほかの画面にいる間は、変わらない
    return DRAFT.same ? { id: REQUEST_ID, sig: REQUEST_SIG } : null;
  }
  // 選んだだけ（目的・作り方・投稿先・日時）の時は残さない
  function draftHas(d) {
    var typed = function (ids) { return ids.some(function (id) { return String(d.v[id] || '').trim() !== ''; }); };
    var post = d.purpose !== 'recruit' && typed(['tg-post']);
    var other = typed(D_TEXT.filter(function (id) { return id !== 'tg-post'; })) || (d.employ || []).some(Boolean) || !!d.v['rc-time-from'] || !!d.v['rc-time-to'] || (d.c || {})['rc-shift'] === true;
    return { post: post, other: other, photo: !!d.photo, any: post || other || !!d.photo };
  }
  function blobOf(url) { return fetch(url).then(function (r) { return r.blob(); }).then(function (b) { return new Response(b).arrayBuffer().then(function (a) { return { type: b.type, data: a }; }); }); }
  function quiet() { return null; }
  // 変わった物だけを残す。画像は大きいので、画像が変わった時だけ
  function saveDraft() {
    clearTimeout(DRAFT.timer); DRAFT.timer = null;
    if (!form || !DRAFT.ready) return;
    var d = draftNow();
    if (!draftHas(d).any) {
      if (DRAFT.json) { DRAFT.json = ''; DRAFT.photo = ''; DRAFT.gen = ''; DRAFT.trim = null; MPDraft.clear(); }
      return;
    }
    var json = JSON.stringify(d);
    if (json !== DRAFT.json) {
      DRAFT.json = json;
      MPDraft.put('form', d).catch(function () { if (DRAFT.json === json && ++DRAFT.fails <= 5) DRAFT.json = '?'; }); // 残せなかったら、次の回にもう一度（5回まで）
    }
    var image = function (name, id, url) {
      if (DRAFT[name] === id) return Promise.resolve();
      DRAFT[name] = id; // 残せなかった時も、同じ画像では繰り返さない
      if (!id) return MPDraft.remove(name);
      return blobOf(url).then(function (b) { if (DRAFT[name] === id) return MPDraft.put(name, { id: id, type: b.type, data: b.data }); }).catch(quiet);
    };
    var genId = d.gen && !(d.photo && d.gen.id === d.photo.id) ? d.gen.id : '', genUrl = GEN_PHOTO && GEN_PHOTO.url;
    // 今の画像を残してから、要らなくなった方を消す（途中で閉じられても、どちらかに残っている）
    image('photo', d.photo ? d.photo.id : '', PHOTO.url).then(function () { return image('gen', genId, genUrl); });
    if (d.image.trim && DRAFT.trim !== IMG.results) { DRAFT.trim = IMG.results; MPDraft.put('trim', { id: d.photo ? d.photo.id : '', results: IMG.results }).catch(quiet); }
  }
  function watchDraft() {
    if (DRAFT.watching) return;
    DRAFT.watching = true;
    // トリミングの画面や確かめの窓は form の外にあるので、画面全体で見る
    var soon = function () { if (form && !DRAFT.timer) DRAFT.timer = setTimeout(saveDraft, 300); };
    ['input', 'change', 'click'].forEach(function (ev) { document.addEventListener(ev, soon, true); });
    setInterval(saveDraft, 1000); // AI の返事・画像の読み取りのように、押した後に変わる物も残す
    window.addEventListener('pagehide', saveDraft);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') saveDraft(); });
    var mine = form;
    form.classList.add('working'); // 読んでいる間（ふつうは一瞬）は触れない
    readDraft().then(askReserved).catch(quiet).then(function (r) {
      mine.classList.remove('working');
      if (r && form === mine) { DRAFT.found = r; if (form.isConnected) applyDraft(r); } else DRAFT.ready = true;
    });
  }
  function toImage(rec) {
    return new Promise(function (ok) {
      if (!rec || !rec.data) { ok(null); return; }
      var url = URL.createObjectURL(new Blob([rec.data], { type: rec.type })), img = new Image();
      img.onload = function () { ok({ id: rec.id, url: url, img: img }); };
      img.onerror = function () { URL.revokeObjectURL(url); ok(null); };
      img.src = url;
    });
  }
  function readDraft() {
    return MPDraft.get('form').then(function (d) {
      if (!d || !d.v || !draftHas(d).any) return MPDraft.tidy().then(quiet);
      return Promise.all(['photo', 'gen', 'trim'].map(function (n) { return MPDraft.get(n).catch(quiet); })).then(function (x) {
        // 名前が合う画像だけを使う（残している途中で閉じた物は使わない）
        var find = function (p) { return p ? (x[0] && x[0].id === p.id ? x[0] : x[1] && x[1].id === p.id ? x[1] : null) : null; };
        var same = d.photo && d.gen && d.photo.id === d.gen.id;
        return Promise.all([toImage(find(d.photo)), same ? null : toImage(find(d.gen))]).then(function (im) {
          if (d.photo && !im[0]) d.request = null;
          return { d: d, photo: im[0], gen: im[1], trim: x[2] && d.photo && x[2].id === d.photo.id ? x[2].results : null, had: [x[0] ? x[0].id : '', x[1] ? x[1].id : ''] };
        });
      });
    });
  }
  // 予約を送った後、返事の前に閉じていた時：その予約が入っているかを、処理に聞く（聞けない時は、同じ予約番号のまま戻す）
  function askReserved(r) {
    if (!r || !r.d.request) return r;
    var wait = new Promise(function (ok) { setTimeout(function () { ok(null); }, 8000); });
    return Promise.race([MPAPI.get('/reserve/info?request=' + encodeURIComponent(r.d.request.id)), wait]).then(function (x) {
      var s = x && x.status === 200 && x.json && x.json.request ? x.json.request.status : '';
      if (s === '予約中' || s === '投稿済み') r.reserved = s;
      else if (s === '取り消し') r.d.request = null;
      return r;
    });
  }
  function applyDraft(r) {
    DRAFT.found = null;
    if (r.reserved) {
      DRAFT.ready = true;
      var g = JSON.parse(r.d.request.sig);
      if (r.reserved === '予約中') resetAfterReserve(mdOf(g[0]) + ' ' + g[1] + '時ごろに、' + g[3].join('・') + 'へ自動で投稿されます。');
      else MPDraft.clear();
      return;
    }
    try { fillDraft(r); } catch (e) { if (window.console) console.error('draft', e); }
    DRAFT.ready = true;
    var has = draftHas(draftNow());
    if (has.any) showDraftBar(has); else MPDraft.clear();
  }
  function fillDraft(r) {
    var d = r.d;
    // ①投稿先（つながっていない SNS は、この後の refresh で外れる）
    if (d.sns) { st.snsInit = true; SNS.forEach(function (s) { var b = $('tg-sns-' + s.id); setSnsChecked(b, d.sns.indexOf(s.id) !== -1 && !b.disabled); }); enforceSnsLimit(); }
    var pr = document.querySelector('input[name="tg-purpose"][value="' + d.purpose + '"]');
    if (pr) { pr.checked = true; st.purpose = d.purpose; }
    Array.prototype.forEach.call(document.querySelectorAll('input[name="tg-appeal"]'), function (x) { x.checked = x.value === d.appeal; });
    D_TEXT.concat(D_SELECT).forEach(function (id) { if (typeof d.v[id] === 'string') $(id).value = d.v[id]; });
    if (!$('tg-time').value) $('tg-time').value = '13';
    ['notice', 'deal'].forEach(function (k) { $('tg-' + k + '-to').min = $('tg-' + k + '-from').value; $('tg-' + k + '-from').max = $('tg-' + k + '-to').value; });
    D_CHECK.forEach(function (id) { if (id !== 'tg-photo-use') setCheck($(id), d.c[id] === true); });
    Array.prototype.forEach.call($('rc-employ').children, function (b, i) { b.classList.toggle('on', (d.employ || [])[i] === true); });
    var unit = RC_WAGE_UNIT[rcVal('rc-wage-type')] || '円';
    $('rc-unit-1').textContent = unit; $('rc-unit-2').textContent = unit;
    setMode(d.mode);
    // ④⑨画像。前と同じ画像なので、読み取った内容も戻す（もう一度作成しても、読み取りの分は減らない）
    var token = {};
    if (r.photo) {
      setPhoto(r.photo.url, r.photo.img);
      PHOTO.desc = d.photo.desc; PHOTO.state = d.photo.state;
      token[d.photo.id] = PHOTO.token; PHOTO_NAME[PHOTO.token] = d.photo.id;
      setCheck($('tg-photo-use'), d.c['tg-photo-use'] !== false);
    }
    if (d.gen) {
      if (r.gen) { GEN_PHOTO = { url: r.gen.url, img: r.gen.img, token: ++PHOTO_SEQ, desc: d.gen.desc, state: d.gen.state }; token[d.gen.id] = GEN_PHOTO.token; PHOTO_NAME[GEN_PHOTO.token] = d.gen.id; }
      else if (r.photo && d.gen.id === d.photo.id) GEN_PHOTO = { url: PHOTO.url, img: PHOTO.img, token: PHOTO.token, desc: d.gen.desc, state: d.gen.state };
    }
    IMG.lastGenToken = d.genFrom === null ? null : (token[d.genFrom] || -1);
    if (d.image.state === 'none' || (r.photo && d.image.state === 'raw')) IMG.state = d.image.state;
    else if (r.photo && r.trim && d.image.trim) { IMG.state = d.image.state; IMG.confirming = d.image.confirming === true; IMG.results = r.trim; IMG.choice = d.image.choice; IMG.queue = d.image.queue; IMG.cut = d.image.cut || 0; CUT_SEQ = Math.max(CUT_SEQ, IMG.cut); DRAFT.trim = r.trim; }
    DRAFT.photo = r.had[0]; DRAFT.gen = r.had[1]; // もう残してある画像は、残し直さない
    renderPhotoStatus();
    renderImage();
    // ⑧ハッシュタグ
    onHashtagChange();
    HT_SNS.forEach(function (h) {
      htOrder[h.key] = ((d.tags || {})[h.key] || []).filter(function (i) { return i >= 1 && i <= 5 && !$('tg-ht-' + i + '-' + h.key).disabled; });
      for (var i = 1; i <= 5; i++) $('tg-ht-' + i + '-' + h.key).checked = htOrder[h.key].indexOf(i) !== -1;
    });
    // ⑩投稿日。過ぎた日時だけ外す
    var n = japanNow(), today = todayYmd();
    if (d.day && isSelectable(d.day) && !(d.day === today && Number(d.v['tg-time']) <= n.h)) {
      CAL.y = Number(d.day.slice(0, 4)); CAL.m = Number(d.day.slice(5, 7));
      selectDay(d.day);
    } else if (d.day) $('tg-time').value = '13';
    updateCharCount();
    rcOnPlaceSame();
    // 予約を送った後に閉じられた時：同じ内容なら、同じ予約番号で送る
    if (d.request) {
      var sig = JSON.parse(d.request.sig);
      sig[5] = PHOTO.token;
      REQUEST_ID = d.request.id; REQUEST_SIG = JSON.stringify(sig);
      confirmedTargets = sig[3]; DRAFT.same = true;
    }
  }
  function hideDraftBar() { var b = form.querySelector('.tg-draft'); if (b) b.remove(); }
  function showDraftBar(has) {
    hideDraftBar();
    var what = (has.post ? '投稿文' : has.other ? '内容' : '') + (has.photo ? ((has.post || has.other) ? 'と' : '') + '画像' : '');
    var bar = el('div', 'tg-draft');
    MPText.write(bar.appendChild(el('div')), '📝 入力中の' + what + 'があります。続きから編集できます。');
    var b = el('button', '', '新しく作成する');
    b.type = 'button';
    b.addEventListener('click', function () {
      MP.ask({ title: '入力中の内容を削除しますか？', note: '削除した内容は、元に戻せません。', ok: '削除して新しく作成する', cancel: '戻る', danger: true })
        .then(function (ok) { if (ok && form.isConnected && !st.busy && !reserveBusy) resetForm(); });
    });
    bar.appendChild(b);
    form.insertBefore(bar, form.firstChild);
  }

  // ── 作成 ──
  function confirmAndGenerate() {
    if (st.busy) return;
    var p = purpose();
    if (!p) { MP.notice('目的をお選びください。'); return; }
    if (isAreaAppeal() && !$('tg-area').value.trim()) { MP.notice('「地域名」をご入力ください。'); $('tg-area').focus(); return; }
    var req = REQUIRED[p];
    if (req && !$(req[0]).value.trim()) { MP.notice('「' + req[1] + '」をご入力ください。'); $(req[0]).focus(); return; }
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
    renderGenButton();
    $('tg-busy').classList.toggle('show', on);
    $('tg-form').classList.toggle('working', on);
  }

  function executeGenerate() {
    setBusy(true);
    // 画像を文に使う時は、先に画像の説明文を用意する（画像1枚につき1回だけ読み取る）
    var photoStep = photoUse() ? ensurePhotoDescription() : Promise.resolve({ ok: true, text: '' });
    photoStep.then(function (ph) {
      if (!ph.ok) { setBusy(false); if (!ph.silent) MP.notice(ph.message); return; }
      var body = requestBody();
      body.photoDescription = ph.text;
      // 作成に使う画像を、送る時に覚えておく（作っている間に画像が変わっても取り違えない）
      var snap = photoUse() ? { url: PHOTO.url, img: PHOTO.img, token: PHOTO.token, desc: PHOTO.desc, state: PHOTO.state } : null;
      SENDING_URL = snap ? snap.url : null;
      sendGenerate(body, snap);
    }).catch(function () { setBusy(false); PHOTO.pending = null; PHOTO.state = ''; MP.notice(PHOTO_MSG.net); });
  }
  function sendGenerate(body, snap) {
    MPAPI.post('/textgen/generate', body).then(function (r) {
      // 返事が来たら、送った画像の守りを外す（作成できなかった時は、もう使っていなければ消す）
      var sent = SENDING_URL;
      SENDING_URL = null;
      if (!(r.status === 200 && r.json && r.json.ok)) releaseUrl(sent);
      setBusy(false);
      var j = r.json || {};
      setGauge(j.gauge);
      if (r.status === 200 && j.ok && typeof j.text === 'string') {
        putGenerated(j.text, typeof j.addressLine === 'string' ? j.addressLine : '');
        // どの画像をもとに作ったかを覚えておく（⑨の画像を変えた時の案内に使う。画像を使わなかった時は null）
        IMG.lastGenToken = snap ? snap.token : null;
        var prevGen = GEN_PHOTO;
        GEN_PHOTO = snap;
        if (prevGen && (!GEN_PHOTO || prevGen.url !== GEN_PHOTO.url)) releaseUrl(prevGen.url);
        refreshPhotoMismatch();
        if (Array.isArray(j.hashtags) && j.hashtags.length > 0) setGeneratedHashtags(j.hashtags.filter(function (h) { return typeof h === 'string' && Array.from(h).length <= 10; }));
        if (j.hashtagNote) MP.notice(j.hashtagNote);
        return;
      }
      if (r.status === 403 && j.error === 'suspended') return;
      if (r.status === 503 && j.maintenance) { MP.showCover('maintenance', j.message); return; }
      if (j.error === 'plan_required') show('tg-plan-note', true);
      if (typeof j.message === 'string' && j.message) { MP.notice(j.message); return; }
      MP.notice(r.status === 0 ? '通信エラーが発生しました。お手数ですが、もう一度お試しください。' : '投稿文を作成できませんでした（' + r.status + '）。お手数ですが、時間をおいて、もう一度お試しください。');
       }).catch(function () { setBusy(false); MP.notice('投稿文を作成できませんでした。お手数ですが、もう一度お試しください。'); });
  }

  // 作った文を⑥に入れる（所在地は処理が空けた分の行・⑦の店名はここで付ける。デモと同じ）
  function putGenerated(text, addressLine) {
    var ta = $('tg-post');
    ta.value = text + (addressLine ? '\n' + addressLine : '');
    if (isOn('tg-end-shop') && endLineText('shop')) {
      var withShop = text + '\n' + endLineText('shop') + (addressLine ? '\n' + addressLine : '');
      if (countChars(withShop) > st.charLimit) {
        setCheck($('tg-end-shop'), false);
        MP.notice('店名を付けると文字数の上限（' + st.charLimit + '字）を超えるため、付けませんでした。\nお手数ですが、投稿文を短くしてから、もう一度⑦の「店名を付ける」にチェックを付けてください。');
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
      '<div class="tg-g-box"><b>③ 登録している<wbr>情報</b>設定画面で<wbr>登録した<wbr>店名・所在地・求人の<wbr>連絡先を<wbr>使います。<wbr>作成の<wbr>前に、すべて<wbr>ご登録ください。</div>' +
      '<div class="tg-g-box"><b>④ 求人の<wbr>内容</b>仕事の内容・雇用形態・賃金・働く場所は<wbr>必須です。<wbr>勤務時間・ひとことは<wbr>任意です。<wbr>各項目は、<wbr>文字数の上限まで<wbr>入力できます。</div>' +
      '<div class="tg-g-box"><b>⑤ 投稿文を<wbr>確認する</b>③④の<wbr>内容から<wbr>作成されます。<wbr>変更する<wbr>場合は、③④の<wbr>内容を<wbr>修正してください。<wbr>ハッシュタグは<wbr>付きません。</div>'],
    ['③ 作り方を<wbr>選ぶ', '<div class="tg-g-text">「AIで<wbr>作る」は、<wbr>④の内容をもとに<wbr>AIが<wbr>投稿文を<wbr>作成します。<wbr>「自分で<wbr>書く」は、<wbr>⑥に<wbr>直接入力します。</div>'],
    ['④ 投稿の<wbr>内容・画像・キーワード', '<div class="tg-g-head">📌 投稿の<wbr>内容</div><div class="tg-g-sub">目的に<wbr>必要な<wbr>項目だけが<wbr>表示されます。<wbr>期間が<wbr>1日だけの<wbr>場合は、<wbr>開始日だけを<wbr>お選びください。</div><div class="tg-g-head">📌 訴求パターン（商品・メニューの<wbr>紹介）</div><div class="tg-g-sub">8つの伝え方から選べます（それぞれの意味は<wbr>「？」で<wbr>確認できます）。<wbr>「おまかせ」を<wbr>選ぶと、<wbr>AIが<wbr>決めます。<wbr>「地域密着」を<wbr>選んだ場合は、<wbr>地域名（例：中央区・梅田）を<wbr>入力してください。<wbr>都道府県だけでは、<wbr>範囲が<wbr>広すぎるためです。</div><div class="tg-g-head">📌 画像から作る（任意）</div><div class="tg-g-sub">画像に<wbr>写っているものを<wbr>AIが<wbr>読み取り、<wbr>投稿文に<wbr>反映します。<wbr>読み取りは<wbr>画像1枚につき<wbr>1回だけで、<wbr>同じ画像で<wbr>作り直しても、<wbr>読み取りの分は<wbr>減りません。<wbr>画像の内容を<wbr>投稿文に<wbr>使わない場合は、<wbr>「この画像の内容も<wbr>文に<wbr>使う」のチェックを<wbr>外してください。<wbr>選んだ画像は、<wbr>⑨ができた後、<wbr>投稿の画像にもなります。</div><div class="tg-g-head">📌 キーワード（任意・3つ・1つ10字まで）</div><div class="tg-g-sub">入力したキーワードは、<wbr>必ず投稿文に<wbr>入ります。<wbr>多すぎると<wbr>不自然な文になるため、<wbr>3つまでです。</div>'],
    ['⑤ 店名を<wbr>文章に<wbr>含める', '<div class="tg-g-text">登録した店名を、<wbr>AIが<wbr>投稿文に<wbr>入れます。</div><div class="tg-g-head">📌 ⑦との<wbr>違い</div><div class="tg-g-sub">⑤は<wbr>AIが<wbr>文章の流れに<wbr>合わせて店名を<wbr>入れます。<wbr>⑦は<wbr>登録した表記のまま、<wbr>投稿文の最後に<wbr>付けます。</div>'],
    ['⑥ 投稿文を<wbr>確認・編集する', '<div class="tg-g-text">作成した投稿文は、<wbr>自由に<wbr>編集できます。もう一度作成すると、<wbr>上書きしてよいかの確認が<wbr>表示されます。</div><div class="tg-g-head">📌 作成できる量</div><div class="tg-g-sub">プランごとに、<wbr>ご利用期間の中で<wbr>作成できる量が<wbr>決まっています。<wbr>残りは、<wbr>作成ボタンの下の<wbr>バーで<wbr>確認できます。</div><div class="tg-g-head">📌 文字数</div><div class="tg-g-sub">全角140字までです。<wbr>半角は<wbr>0.5字、<wbr>絵文字は<wbr>1字です。<wbr>上限を<wbr>超えると<wbr>文字数が<wbr>赤く表示されます。</div><div class="tg-g-head">📌 140字の<wbr>理由</div><div class="tg-g-sub">すべてのSNSに<wbr>同じ投稿文を<wbr>使うため、<wbr>上限が<wbr>最も<wbr>短いX（全角140字）に<wbr>合わせています。</div>'],
    ['⑦ 投稿文の<wbr>最後に<wbr>店名・所在地を<wbr>付ける', '<div class="tg-g-text">登録した店名・所在地を、<wbr>AIを<wbr>使わず投稿文の最後にそのまま付けます。<wbr>140字を<wbr>超えた場合は、<wbr>投稿文を<wbr>短くしてください。</div><div class="tg-g-head">📌 チェックできる時</div><div class="tg-g-sub">投稿文がある時だけチェックできます。<wbr>投稿文をすべて消すと、<wbr>チェックも<wbr>外れます。</div><div class="tg-g-head">📌 AIを<wbr>使わない理由</div><div class="tg-g-sub">AIを<wbr>使うと、<wbr>番地や<wbr>ビル名が<wbr>省かれたり、<wbr>変わったりするおそれがあるためです。</div>'],
    ['⑧ ハッシュタグ', '<div class="tg-g-text">AIが<wbr>作成した<wbr>ハッシュタグを、<wbr>SNSごとに<wbr>選んで<wbr>付けます。<wbr>ご自身で<wbr>編集することもできます<wbr>（1つ<wbr>10文字まで）。</div><div class="tg-g-head">📌 付けられる数</div><div class="tg-g-sub">Xは<wbr>3つ、<wbr>Instagramは<wbr>5つ、<wbr>Threadsは<wbr>1つまでです。<wbr>上限を<wbr>超えて<wbr>チェックすると、<wbr>先に<wbr>チェックしたものから<wbr>外れます。</div><div class="tg-g-head">📌 文字数</div><div class="tg-g-sub">本文と<wbr>ハッシュタグを<wbr>合わせて<wbr>140字までです。<wbr>AIで<wbr>作った時に<wbr>超えるSNSは、<wbr>下のタグから<wbr>チェックを<wbr>外して<wbr>収めます。</div>'],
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
