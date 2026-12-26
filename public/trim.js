// トリミングの画面（共通の部品。設計書 第7章：同じ部品は1か所で作り、全部の画面で使う）
// ・投稿文作成（4-1 の⑨）と予約確認（5-2 の画像の変更）で使う。デモの liff_textgen.html201 のトリミングと同じ決まり。
// ・MPTrim.open({ img, queue:['X',...], onStep(results, choice), onDone(results, choice), onCancel(), isAlive() })
//   results：{ X: 'data:image/jpeg;base64,...' }・choice：{ X: 'trim'|'original'|'none' }
// ・文字はすべて textContent で入れる（HTML として扱わない）。
(function () {
  'use strict';

  var CONFIG = {
    X: { label: '🐦 X', ratios: [{ name: '16:9', w: 16, h: 9, recommend: true }, { name: '1:1', w: 1, h: 1 }, { name: '3:4', w: 3, h: 4 }, { name: '自由', free: true }] },
    Instagram: { label: '📱 Instagram', ratios: [{ name: '4:5', w: 4, h: 5, recommend: true }, { name: '1:1', w: 1, h: 1 }, { name: '1.91:1', w: 191, h: 100 }, { name: '自由', free: true }] },
    Threads: { label: '🧵 Threads', ratios: [{ name: '4:5', w: 4, h: 5, recommend: true }, { name: '1:1', w: 1, h: 1 }, { name: '16:9', w: 16, h: 9 }, { name: '自由', free: true }] },
  };
  var OUT_W = { X: 1200, Instagram: 1080, Threads: 1080 }; // 切り抜いた画像の横の大きさ（デモと同じ）
  var T = { img: null, queue: [], idx: 0, results: {}, choice: {}, ratio: null, frame: {}, scale: 1, opt: null };
  var trimDrag = { dragging: false, resizing: false, corner: null, start: null, frameStart: null, pinchDist: 0, pinchFrame: null };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  // 画面の部品（初めて使う時に1つだけ作る）
  function ensure() {
    if ($('trim-overlay')) return;
    var w = document.createElement('div');
    w.innerHTML = '<div class="trim-overlay" id="trim-overlay"><div class="trim-header"><div class="trim-header-title" id="trim-title"></div>' +
      '<button type="button" class="trim-cancel" id="trim-cancel">キャンセル</button></div>' +
      '<div class="trim-ratio-bar" id="trim-ratio-bar"></div>' +
      '<div class="trim-canvas-wrap" id="trim-canvas-wrap"><canvas id="trim-canvas"></canvas><div class="trim-live-ratio" id="trim-live-ratio"></div></div>' +
      '<div class="trim-hint">枠を移動・拡大・縮小して調整してください。</div>' +
      '<div class="trim-actions"><button type="button" class="trim-btn-ok" id="trim-ok">✂️ トリミングする</button><button type="button" class="trim-btn-skip" id="trim-orig">🖼️ 元画像</button><button type="button" class="trim-btn-skip" id="trim-none">🚫 画像なし</button></div></div>'; // 固定の文だけ
    document.body.appendChild(w.firstChild);
    $('trim-cancel').addEventListener('click', cancelTrim);
    $('trim-ok').addEventListener('click', confirmTrim);
    $('trim-orig').addEventListener('click', function () { var k = T.queue[T.idx]; delete T.results[k]; T.choice[k] = 'original'; nextTrim(); });
    $('trim-none').addEventListener('click', chooseNoImageForSns);
  }

  function open(opt) {
    ensure();
    T.opt = opt;
    T.img = opt.img;
    T.queue = opt.queue.filter(function (k) { return CONFIG[k]; });
    T.idx = 0; T.results = {}; T.choice = {};
    openTrimForCurrent();
  }
  function alive() { return !!(T.opt && T.img && (!T.opt.isAlive || T.opt.isAlive())); }
  function copy(o) { return Object.assign({}, o); }
  function openTrimForCurrent() {
    // 途中で画像が変わった・外れた時はやめる
    if (!alive()) { closeTrim(); return; }
    if (T.idx >= T.queue.length) { closeTrim(); var o = T.opt; T.opt = null; if (o.onDone) o.onDone(copy(T.results), copy(T.choice)); return; }
    var k = T.queue[T.idx];
    var cfg = CONFIG[k];
    $('trim-title').textContent = cfg.label + ' の画像（' + (T.idx + 1) + '/' + T.queue.length + '）';
    var bar = $('trim-ratio-bar');
    bar.textContent = '';
    bar.appendChild(el('span', 'trim-ratio-label', '比率：'));
    var def = Math.max(0, cfg.ratios.findIndex(function (r) { return r.recommend; }));
    cfg.ratios.forEach(function (r, i) {
      var b = el('button', 'trim-ratio-btn' + (i === def ? ' active' : ''), r.recommend ? '⭐ ' + r.name : r.name);
      b.type = 'button';
      b.addEventListener('click', function () {
        Array.prototype.forEach.call(bar.querySelectorAll('.trim-ratio-btn'), function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        T.ratio = r;
        drawTrimCanvas();
      });
      bar.appendChild(b);
    });
    T.ratio = cfg.ratios[def];
    $('trim-overlay').classList.add('open');
    document.body.style.overflow = 'hidden';
    setTimeout(drawTrimCanvas, 50);
  }
  function drawTrimCanvas() {
    var wrap = $('trim-canvas-wrap');
    var canvas = $('trim-canvas');
    var img = T.img;
    var scale = Math.min(wrap.clientWidth / img.naturalWidth, wrap.clientHeight / img.naturalHeight);
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    T.scale = scale;
    // 初めの枠は真ん中（自由の時は 4:5 で始める）
    var rw = T.ratio.free ? 4 : T.ratio.w;
    var rh = T.ratio.free ? 5 : T.ratio.h;
    var maxW = canvas.width * 0.9, maxH = canvas.height * 0.9;
    var fW = maxW, fH = fW * rh / rw;
    if (fH > maxH) { fH = maxH; fW = fH * rw / rh; }
    T.frame = { x: (canvas.width - fW) / 2, y: (canvas.height - fH) / 2, w: fW, h: fH };
    renderTrimCanvas();
    setupTrimEvents();
  }
  function formatRatio(w, h) {
    var known = [[16, 9], [9, 16], [4, 5], [5, 4], [1, 1], [3, 4], [4, 3], [191, 100], [100, 191]];
    var v = w / h;
    for (var i = 0; i < known.length; i++) {
      var r = known[i][0] / known[i][1];
      if (Math.abs(v - r) / r < 0.02) return known[i][0] + ':' + known[i][1];
    }
    return v >= 1 ? v.toFixed(2) + ':1' : '1:' + (1 / v).toFixed(2);
  }
  function renderTrimCanvas() {
    var canvas = $('trim-canvas');
    var ctx = canvas.getContext('2d');
    var img = T.img;
    var f = T.frame, sc = T.scale;
    if (f.w && f.h) $('trim-live-ratio').textContent = formatRatio(f.w, f.h);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0,0,0,1)';
    ctx.fillRect(f.x, f.y, f.w, f.h);
    ctx.restore();
    ctx.drawImage(img, f.x / sc, f.y / sc, f.w / sc, f.h / sc, f.x, f.y, f.w, f.h);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(f.x, f.y, f.w, f.h);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 0.8;
    for (var i = 1; i < 3; i++) {
      ctx.beginPath(); ctx.moveTo(f.x + f.w * i / 3, f.y); ctx.lineTo(f.x + f.w * i / 3, f.y + f.h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(f.x, f.y + f.h * i / 3); ctx.lineTo(f.x + f.w, f.y + f.h * i / 3); ctx.stroke();
    }
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    var hs = 14;
    [[f.x, f.y], [f.x + f.w, f.y], [f.x, f.y + f.h], [f.x + f.w, f.y + f.h]].forEach(function (c, i) {
      var dx = i % 2 === 0 ? 1 : -1, dy = i < 2 ? 1 : -1;
      ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(c[0] + dx * hs, c[1]); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(c[0], c[1] + dy * hs); ctx.stroke();
    });
  }
  var HANDLE_SIZE = 20;
  function getCorner(x, y) {
    var f = T.frame;
    var cs = { tl: [f.x, f.y], tr: [f.x + f.w, f.y], bl: [f.x, f.y + f.h], br: [f.x + f.w, f.y + f.h] };
    for (var key in cs) { if (Math.abs(x - cs[key][0]) <= HANDLE_SIZE && Math.abs(y - cs[key][1]) <= HANDLE_SIZE) return key; }
    return null;
  }
  function inFrame(p) { var f = T.frame; return p.x >= f.x && p.x <= f.x + f.w && p.y >= f.y && p.y <= f.y + f.h; }
  function beginAt(p) {
    var c = getCorner(p.x, p.y);
    if (c) { trimDrag.resizing = true; trimDrag.corner = c; trimDrag.start = p; trimDrag.frameStart = Object.assign({}, T.frame); }
    else if (inFrame(p)) { trimDrag.dragging = true; trimDrag.start = p; trimDrag.frameStart = { x: T.frame.x, y: T.frame.y }; }
  }
  function moveTo(p, ratio) {
    if (trimDrag.resizing) doResize(p.x, p.y, ratio);
    else if (trimDrag.dragging) moveDrag(p.x, p.y);
  }
  function endDrag() { trimDrag.dragging = false; trimDrag.resizing = false; trimDrag.corner = null; trimDrag.pinchFrame = null; }
  function setupTrimEvents() {
    var canvas = $('trim-canvas');
    var ratio = T.ratio.free ? null : T.ratio.w / T.ratio.h;
    canvas.onmousedown = function (e) { beginAt({ x: e.offsetX, y: e.offsetY }); };
    canvas.onmousemove = function (e) { moveTo({ x: e.offsetX, y: e.offsetY }, ratio); };
    canvas.onmouseup = endDrag;
    canvas.onmouseleave = endDrag;
    canvas.ontouchstart = function (e) {
      e.preventDefault();
      if (e.touches.length === 2) { trimDrag.pinchDist = pinchDist(e); trimDrag.pinchFrame = Object.assign({}, T.frame); trimDrag.dragging = false; trimDrag.resizing = false; return; }
      beginAt(touchPos(e));
    };
    canvas.ontouchmove = function (e) {
      e.preventDefault();
      if (e.touches.length === 2) { doPinch(e, ratio); return; }
      moveTo(touchPos(e), ratio);
    };
    canvas.ontouchend = endDrag;
  }
  function pinchDist(e) {
    var dx = e.touches[0].clientX - e.touches[1].clientX, dy = e.touches[0].clientY - e.touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }
  function touchPos(e) {
    var canvas = $('trim-canvas');
    var r = canvas.getBoundingClientRect();
    var t = e.touches[0];
    return { x: (t.clientX - r.left) * canvas.width / r.width, y: (t.clientY - r.top) * canvas.height / r.height };
  }
  function doPinch(e, ratio) {
    var pf = trimDrag.pinchFrame;
    if (!pf) return;
    var canvas = $('trim-canvas');
    var sc = pinchDist(e) / trimDrag.pinchDist;
    var er = ratio === null ? pf.w / pf.h : ratio;
    var nw = Math.max(60, Math.min(canvas.width - pf.x, pf.w * sc));
    var nh = nw / er;
    if (pf.y + nh > canvas.height) { nh = canvas.height - pf.y; nw = nh * er; }
    var f = T.frame;
    f.w = nw; f.h = nh;
    f.x = Math.max(0, Math.min(canvas.width - f.w, pf.x));
    f.y = Math.max(0, Math.min(canvas.height - f.h, pf.y));
    renderTrimCanvas();
  }
  function doResize(x, y, ratio) {
    var canvas = $('trim-canvas');
    var minW = 60, minH = 60;
    var s0 = trimDrag.frameStart, fx = s0.x, fy = s0.y, fw = s0.w, fh = s0.h;
    var dx = x - trimDrag.start.x, dy = y - trimDrag.start.y;
    var f = T.frame, c = trimDrag.corner, nw, nh, nx, ny;
    if (ratio === null) {
      if (c === 'br') { f.w = Math.max(minW, Math.min(canvas.width - fx, fw + dx)); f.h = Math.max(minH, Math.min(canvas.height - fy, fh + dy)); }
      else if (c === 'bl') { nw = Math.max(minW, Math.min(fx + fw, fw - dx)); nh = Math.max(minH, Math.min(canvas.height - fy, fh + dy)); f.x = fx + fw - nw; f.w = nw; f.h = nh; }
      else if (c === 'tr') { nw = Math.max(minW, Math.min(canvas.width - fx, fw + dx)); nh = Math.max(minH, Math.min(fy + fh, fh - dy)); f.y = fy + fh - nh; f.w = nw; f.h = nh; }
      else if (c === 'tl') { nw = Math.max(minW, Math.min(fx + fw, fw - dx)); nh = Math.max(minH, Math.min(fy + fh, fh - dy)); f.x = fx + fw - nw; f.y = fy + fh - nh; f.w = nw; f.h = nh; }
      renderTrimCanvas();
      return;
    }
    if (c === 'br') {
      nw = Math.max(minW, fw + dx); nh = nw / ratio;
      if (fx + nw > canvas.width) { nw = canvas.width - fx; nh = nw / ratio; }
      if (fy + nh > canvas.height) { nh = canvas.height - fy; nw = nh * ratio; }
      f.w = nw; f.h = nh;
    } else if (c === 'bl') {
      nw = Math.max(minW, fw - dx); nh = nw / ratio; nx = fx + fw - nw;
      if (nx < 0) { nx = 0; nw = fx + fw; nh = nw / ratio; }
      if (fy + nh > canvas.height) { nh = canvas.height - fy; nw = nh * ratio; nx = fx + fw - nw; }
      f.x = nx; f.w = nw; f.h = nh;
    } else if (c === 'tr') {
      nw = Math.max(minW, fw + dx); nh = nw / ratio; ny = fy + fh - nh;
      if (fx + nw > canvas.width) { nw = canvas.width - fx; nh = nw / ratio; ny = fy + fh - nh; }
      if (ny < 0) { ny = 0; nh = fy + fh; nw = nh * ratio; }
      f.y = ny; f.w = nw; f.h = nh;
    } else if (c === 'tl') {
      nw = Math.max(minW, fw - dx); nh = nw / ratio; nx = fx + fw - nw; ny = fy + fh - nh;
      if (nx < 0) { nx = 0; nw = fx + fw; nh = nw / ratio; ny = fy + fh - nh; }
      if (ny < 0) { ny = 0; nh = fy + fh; nw = nh * ratio; nx = fx + fw - nw; }
      f.x = nx; f.y = ny; f.w = nw; f.h = nh;
    }
    renderTrimCanvas();
  }
  function moveDrag(x, y) {
    var canvas = $('trim-canvas');
    var f = T.frame;
    f.x = Math.max(0, Math.min(canvas.width - f.w, trimDrag.frameStart.x + x - trimDrag.start.x));
    f.y = Math.max(0, Math.min(canvas.height - f.h, trimDrag.frameStart.y + y - trimDrag.start.y));
    renderTrimCanvas();
  }
  function closeTrim() {
    $('trim-overlay').classList.remove('open');
    document.body.style.overflow = '';
  }
  // 途中でやめた時は、それまでに選んだ物も消す
  function cancelTrim() {
    closeTrim();
    T.results = {}; T.choice = {};
    var o = T.opt; T.opt = null;
    if (o && o.onCancel) o.onCancel();
  }
  // 次のSNSへ（画面は閉じずに描き直す。閉じると、その間に下の画面が押せてしまうため）
  function nextTrim() {
    if (T.opt && T.opt.onStep) T.opt.onStep(copy(T.results), copy(T.choice));
    T.idx++;
    openTrimForCurrent();
  }
  // このSNSは画像なし（Instagram は画像が無いと投稿できないので確かめる）
  function chooseNoImageForSns() {
    var k = T.queue[T.idx];
    var go = function () { delete T.results[k]; T.choice[k] = 'none'; nextTrim(); };
    if (k !== 'Instagram') { go(); return; }
    MP.ask({ title: '画像なしにしますか？', note: 'Instagramへの投稿には画像が必要です。画像なしを選ぶと、この予約はInstagramには投稿されません。', ok: '画像なしにする' })
      .then(function (ok) { if (ok) go(); });
  }
  // 枠のとおりに切り抜く（横の大きさはSNSごと。デモと同じ）
  function confirmTrim() {
    if (!alive()) { closeTrim(); return; }
    var k = T.queue[T.idx];
    var f = T.frame, sc = T.scale;
    var nw = T.img.naturalWidth, nh = T.img.naturalHeight;
    // 丸めの誤差で元の画像の外へはみ出さないように収める
    var sx = Math.max(0, f.x / sc), sy = Math.max(0, f.y / sc);
    var sw = Math.min(nw - sx, f.w / sc), sh = Math.min(nh - sy, f.h / sc);
    var outW = OUT_W[k] || 1080;
    var rw = T.ratio.free ? sw : T.ratio.w;
    var rh = T.ratio.free ? sh : T.ratio.h;
    var outH = Math.round(outW * rh / rw);
    // 「自由」で縦に細長く切った時も大きくなりすぎないように、縦は横の基準の2倍までにする（形は変えない）
    var maxH = outW * 2;
    if (outH > maxH) { outW = Math.max(1, Math.round(outW * maxH / outH)); outH = maxH; }
    var c = document.createElement('canvas');
    c.width = outW; c.height = outH;
    c.getContext('2d').drawImage(T.img, sx, sy, sw, sh, 0, 0, outW, outH);
    T.results[k] = c.toDataURL('image/jpeg', 0.9);
    T.choice[k] = 'trim';
    nextTrim();
  }

  // ── 大きい画像（投稿文作成・予約確認で使う。2026年12月27日 Kenさん決定） ──
  // ・5MB（500万バイト）までの JPG・PNG は、画質を落とさずそのまま使う（X の上限が5MBのため、これより大きくはしない）。
  // ・5MBを超える時は確認の窓を出し、承認された時だけ、5MBに収まる範囲でなるべく高い画質の JPEG にする（長い辺は4096まで）。
  var IMAGE_MAX_BYTES = 5000000;
  var IMAGE_MAX_SIDE = 4096;
  // img を JPEG の文字（data:）にする
  function toJpeg(img) {
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    var side = IMAGE_MAX_SIDE;
    for (;;) {
      var sc = Math.min(1, side / Math.max(iw, ih));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(iw * sc)); c.height = Math.max(1, Math.round(ih * sc));
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff'; // 透過のある画像は白の上に描く
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      var qs = [0.95, 0.9, 0.85, 0.75, 0.65];
      for (var i = 0; i < qs.length; i++) {
        var d = c.toDataURL('image/jpeg', qs[i]);
        if (d.indexOf('data:image/jpeg') !== 0 || d.length < 1000 && iw * ih > 10000) break; // 描けない大きさ・端末の記憶が足りない時は、小さくして試す
        if ((d.length - d.indexOf(',') - 1) * 3 / 4 <= IMAGE_MAX_BYTES) { c.width = c.height = 0; return d; }
      }
      c.width = c.height = 0; // 使い終わった分の記憶を放す
      if (side <= 1024) return '';
      side = Math.round(side * 0.75);
    }
  }
  function toBlob(dataUrl) {
    var b = atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), u = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return new Blob([u], { type: 'image/jpeg' });
  }
  // 選んだ画像を受け取る。答え：{ file }＝使う画像／{ cancelled:true }＝やめた／{ bad:true }＝開けない
  function pick(f) {
    if (!f || f.size <= IMAGE_MAX_BYTES) return Promise.resolve(f ? { file: f } : { cancelled: true });
    return MP.ask({
      title: '画像の\u200bサイズが\u200b上限の\u200b5MBを\u200b超えています',
      note: '選んだ画像：' + (Math.ceil(f.size / 100000) / 10).toFixed(1) + 'MB\nサイズを\u200b小さくして\u200b取り込みますか？\u200b画質が\u200b少し下がる\u200b場合があります。',
      ok: '小さくして取り込む', cancel: '別の画像を選ぶ',
    }).then(function (yes) {
      if (!yes) return { cancelled: true };
      return new Promise(function (resolve) {
        var url = URL.createObjectURL(f), img = new Image();
        function end(v) { URL.revokeObjectURL(url); resolve(v); }
        img.onload = function () {
          var d = '';
          try { d = toJpeg(img); } catch (e) { d = ''; }
          end(d ? { file: toBlob(d) } : { bad: true });
        };
        img.onerror = function () { end({ bad: true }); };
        img.src = url;
      });
    });
  }
  // 予約に送る元の画像（data:）。JPG・PNG で5MBまでなら、そのまま。ほかの形（WebP など）は JPEG にする
  function originalOf(blob, img) {
    if ((blob.type === 'image/jpeg' || blob.type === 'image/png') && blob.size <= IMAGE_MAX_BYTES) {
      return new Promise(function (ok, ng) { var fr = new FileReader(); fr.onload = function () { ok(String(fr.result)); }; fr.onerror = ng; fr.readAsDataURL(blob); });
    }
    var d = toJpeg(img);
    return d ? Promise.resolve(d) : Promise.reject(new Error('image'));
  }
  window.MPImage = Object.freeze({ pick: pick, originalOf: originalOf });

  window.MPTrim = Object.freeze({ CONFIG: CONFIG, open: open, isOpen: function () { var o = $('trim-overlay'); return !!(o && o.classList.contains('open')); }, cancel: function () { if ($('trim-overlay')) cancelTrim(); } });
})();
