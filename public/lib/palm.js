/*
 * palm.js — 手のひらの幾何と、三大線の計測。
 *
 * 校正ツール（/tool/kyu-map/）と手相診断の両方がこれを読む。
 * **式を2か所に書かないこと。** 片方だけ直すと、校正した数値と診断がずれる。
 *
 * ビルドを通さないクラシックスクリプト（Astro の ClientRouter の制約を踏まえなくてよい）。
 *
 *   u = 0 親指側の縁 → 1 小指側の縁
 *   v = 0 指の付け根 → 1 手首
 *
 * 置く9点は、指の付け根から手のふちを1周する順番。
 *   0 人差し指の付け根・親指側の角   ← 四隅 (0,0)
 *   1 中指の付け根の真ん中           ← 上辺
 *   2 薬指の付け根の真ん中           ← 上辺
 *   3 小指の付け根・外側の角         ← 四隅 (1,0)
 *   4 小指側のふちの張り出し         ← 小指側の辺
 *   5 小指側の手首                   ← 四隅 (1,1)
 *   6 親指側の手首                   ← 四隅 (0,1)
 *   7 親指の第二関節の下の角         ← 親指側の辺
 *   8 水かき                         ← 親指側の辺
 */
(function (root) {
  'use strict';

  // このファイルを直したら上げること。読み込み側の ?v= と揃える。
  // 画面の下に出るので、ずれていればキャッシュが古いと分かる。
  var BUILD = '2026-12-02f';

  // ── 校正ずみの丘マップ ──────────────────────────────────────────
  // 2026-12-02 に先生が /tool/kyu-map/ で出した値。仮置きではない。
  // 勝手に丸めたり、きりのいい数字に直したりしないこと。
  var KYU = {
    vFingerThumb: 0.14,   // 指の丘の下端・親指側 ＝ 頭脳線・生命線の起点の基準
    vFingerPinky: 0.205,  // 指の丘の下端・小指側 ＝ 感情線の起点の基準
    vMarsThumb:   0.31,   // 第一火星丘の下端
    vMarsPinky:   0.395,  // 第二火星丘の下端
    vChi:         0.605,  // 地丘の上端
    uMars1:       0.30,   // 第一火星丘の内側
    uMars2:       0.66,   // 第二火星丘の内側
    uVenus:       0.435,  // 金星丘の内側
    uMoon:        0.655,  // 月丘の内側
    // 地丘は金星丘と月丘をつなぐ（股関節のようなもの）。
    // 金星丘の中間 uVenus/2 から、月丘の中間 (uMoon+1)/2 まで届く（本人指示）
    uChiL:        0.2175, // 地丘の左端 ＝ uVenus/2
    uChiR:        0.8275, // 地丘の右端 ＝ (uMoon+1)/2
    uF1:          0.245,  // 木星丘｜土星丘   ※全員共通の定数（手ごとに測らない）
    uF2:          0.5046, // 土星丘｜太陽丘
    uF3:          0.76    // 太陽丘｜水星丘
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  // ── 射影変換（単位正方形 ⇔ 四隅）──────────────────────────────
  // (0,0)→人差し指付け根 /(1,0)→小指付け根 /(1,1)→小指側手首 /(0,1)→親指側手首
  function homography(P) {
    var x0 = P[0].x, y0 = P[0].y, x1 = P[1].x, y1 = P[1].y,
        x2 = P[2].x, y2 = P[2].y, x3 = P[3].x, y3 = P[3].y;
    var dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
    var dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    var a, b, c, d, e, f, g, h;
    if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) {
      g = 0; h = 0;
      a = x1 - x0; b = x2 - x1; c = x0;
      d = y1 - y0; e = y2 - y1; f = y0;
    } else {
      var den = dx1 * dy2 - dx2 * dy1;
      if (Math.abs(den) < 1e-12) return null;
      g = (dx3 * dy2 - dx2 * dy3) / den;
      h = (dx1 * dy3 - dx3 * dy1) / den;
      a = x1 - x0 + g * x1;  b = x3 - x0 + h * x3;  c = x0;
      d = y1 - y0 + g * y1;  e = y3 - y0 + h * y3;  f = y0;
    }
    var fwd = function (u, v) {
      var w = g * u + h * v + 1;
      if (Math.abs(w) < 1e-12) w = 1e-12;
      return { x: (a * u + b * v + c) / w, y: (d * u + e * v + f) / w };
    };
    // 逆（写真 → 単位正方形）。余因子行列で足りる（全体の定数倍は w で割れば消える）
    var det = a * (e - f * h) - b * (d - f * g) + c * (d * h - e * g);
    if (Math.abs(det) < 1e-15) return null;
    var i00 =  (e - f * h), i01 = -(b - c * h), i02 =  (b * f - c * e);
    var i10 = -(d - f * g), i11 =  (a - c * g), i12 = -(a * f - c * d);
    var i20 =  (d * h - e * g), i21 = -(a * h - b * g), i22 =  (a * e - b * d);
    var inv = function (px, py) {
      var U = i00 * px + i01 * py + i02;
      var V = i10 * px + i11 * py + i12;
      var W = i20 * px + i21 * py + i22;
      if (Math.abs(W) < 1e-12) W = 1e-12;
      return { x: U / W, y: V / W };
    };
    return { fwd: fwd, inv: inv };
  }

  // ── 辺のふくらみ（両端を0に固定した1次元スプライン）──────────────
  // 区分3次エルミート。接線は3点差分なので、水かきのくぼみ＋親指のふくらみの
  // ようなS字でも暴れない。
  function bump(knots) {
    var ks = [{ t: 0, y: 0 }].concat(knots).concat([{ t: 1, y: 0 }]);
    ks.sort(function (p, q) { return p.t - q.t; });
    var K = [], i;
    for (i = 0; i < ks.length; i++) {
      if (!K.length || ks[i].t - K[K.length - 1].t > 1e-6) K.push(ks[i]);
    }
    var n = K.length;
    if (n < 2) return function () { return 0; };
    var hh = [], dd = [];
    for (i = 0; i < n - 1; i++) { hh.push(K[i + 1].t - K[i].t); dd.push((K[i + 1].y - K[i].y) / hh[i]); }
    var m = new Array(n);
    m[0] = dd[0]; m[n - 1] = dd[n - 2];
    for (i = 1; i < n - 1; i++) m[i] = (dd[i - 1] * hh[i] + dd[i] * hh[i - 1]) / (hh[i - 1] + hh[i]);
    return function (t) {
      if (t <= K[0].t) return K[0].y;
      if (t >= K[n - 1].t) return K[n - 1].y;
      var j = 0;
      while (j < n - 2 && t > K[j + 1].t) j++;
      var s = (t - K[j].t) / hh[j], s2 = s * s, s3 = s2 * s;
      return (2 * s3 - 3 * s2 + 1) * K[j].y + (s3 - 2 * s2 + s) * hh[j] * m[j]
           + (-2 * s3 + 3 * s2) * K[j + 1].y + (s3 - s2) * hh[j] * m[j + 1];
    };
  }

  // ── 9点 → (u,v) ⇔ 写真ピクセル ────────────────────────────────
  // 四隅で射影変換して写真の角度を正し、その空間で三辺のふくらみを足す。
  // Coons パッチを展開すると、たてとよこがきれいに分かれて
  //   x' = u + (1-u)*fl(v) + u*fr(v)     y' = v + (1-v)*ft(u)
  // になる。辺がまっすぐなら恒等変換＝ただの射影変換に戻る。
  function buildWarp(p) {
    if (!p || p.length < 9) return null;
    var H = homography([p[0], p[3], p[5], p[6]]);
    if (!H) return null;
    var a1 = H.inv(p[1].x, p[1].y), a2 = H.inv(p[2].x, p[2].y); // 指の付け根のアーチ
    var b1 = H.inv(p[8].x, p[8].y), b2 = H.inv(p[7].x, p[7].y); // 水かき → 親指
    var c1 = H.inv(p[4].x, p[4].y);                             // 小指側の張り出し
    // 節点が 0〜1 の外に出ると、ふくらみが使われる範囲から外れて効かなくなる。
    // 端ぎりぎりに寄せて、せめて張り出しが残るようにする。
    var kn = function (t) { return t < 0.02 ? 0.02 : (t > 0.98 ? 0.98 : t); };
    var ft = bump([{ t: kn(a1.x), y: a1.y }, { t: kn(a2.x), y: a2.y }]);
    var fl = bump([{ t: kn(b1.y), y: b1.x }, { t: kn(b2.y), y: b2.x }]);
    var fr = bump([{ t: kn(c1.y), y: c1.x - 1 }]);  // u=1 の辺からのずれなので -1 する

    var at = function (u, v) {
      return H.fwd(u + (1 - u) * fl(v) + u * fr(v), v + (1 - v) * ft(u));
    };

    // 写真ピクセル → (u,v)。
    // x' と y' の式は、片方を固定すればもう片方が一発で解ける形なので、
    // 交互に解くだけで収まる（ふくらみは小さく、分母は 1 から離れない）。
    var inv = function (px, py) {
      var q = H.inv(px, py);
      var u = q.x, v = q.y, i, pu, pv;
      for (i = 0; i < 40; i++) {
        pu = u; pv = v;
        var dt = ft(u);
        v = (q.y - dt) / (1 - dt);                 // y' = ft(u) + v(1-ft(u))
        var dl = fl(v), dr = fr(v);
        u = (q.x - dl) / (1 - dl + dr);            // x' = fl(v) + u(1-fl(v)+fr(v))
        if (Math.abs(u - pu) < 1e-12 && Math.abs(v - pv) < 1e-12) break;
      }
      return { u: u, v: v };
    };

    return { at: at, inv: inv, uMid: { u2: a1.x, u3: a2.x } };
  }

  // ── 丘 ────────────────────────────────────────────────────────
  // 指の丘の下端と火星丘の下端は左右で高さが違うので、v0/v1 は u の関数。
  function refLines(p) {
    return {
      vFinger: function (u) { return p.vFingerThumb + (p.vFingerPinky - p.vFingerThumb) * u; },
      vMars:   function (u) { return p.vMarsThumb   + (p.vMarsPinky   - p.vMarsThumb  ) * u; }
    };
  }

  // 丘の輪郭。長方形も楕円も同じ「(u,v) の点の列」で持つので、
  // 描くほうも「どの丘に入っているか」を調べるほうも、形を気にしなくてよい。

  // 上下の辺が u の関数になっている帯（指の丘・火星丘・月丘・火星平原）
  //
  // **四辺すべてを刻むこと。** たての辺は (u,v) の上ではまっすぐだが、写真の上では
  // 曲がる（親指のふくらみ・小指側の張り出し）。端の2点だけで結ぶと、
  // ふくらみを飛ばしてまっすぐな線になってしまう。
  function bandPoly(u0, u1, fv0, fv1, n) {
    n = n || 16;
    var pts = [], i, t, u, a, b;
    for (i = 0; i <= n; i++) { u = u0 + (u1 - u0) * (i / n); pts.push({ u: u, v: fv0(u) }); }
    a = fv0(u1); b = fv1(u1);
    for (i = 1; i < n; i++) { t = i / n; pts.push({ u: u1, v: a + (b - a) * t }); }
    for (i = n; i >= 0; i--) { u = u0 + (u1 - u0) * (i / n); pts.push({ u: u, v: fv1(u) }); }
    a = fv1(u0); b = fv0(u0);
    for (i = 1; i < n; i++) { t = i / n; pts.push({ u: u0, v: a + (b - a) * t }); }
    return pts;
  }

  // 地丘：四角だと違和感があるので、手首に乗った半楕円（かまぼこ形）にする。
  // 手首の側は平らなまま（月丘と同じ扱い）で、上だけ丸い。
  function domePoly(uL, uR, vTop, n) {
    n = n || 28;
    var cu = (uL + uR) / 2, ru = (uR - uL) / 2, rv = 1 - vTop;
    var pts = [], i, th;
    for (i = 0; i <= n; i++) {
      th = Math.PI * (i / n);
      pts.push({ u: cu - ru * Math.cos(th), v: 1 - rv * Math.sin(th) });
    }
    // 手首の辺も刻む（写真の上では手首もまっすぐとはかぎらない）
    for (i = n - 1; i >= 1; i--) pts.push({ u: uL + (uR - uL) * (i / n), v: 1 });
    return pts;
  }

  // 金星丘は円（本人指示）。
  // 以前は「火星丘の下端に沿った上辺 ＋ ふくらんだ右辺」で、その継ぎ目が
  // 小指側の上に強い角を作っていた。角を作らないよう、ひとつの弧で通す。
  //
  //   親指側の縁（u=0）を平らな側にした半楕円。
  //   てっぺん (0, vMars(0)) → いちばん太いところ (uVenus, 真ん中) → 底 (0, 1)
  //
  // 写真に乗せると u=0 の側は親指の⑧のふくらみに沿うので、全体として丸く見える。
  function venusPoly(p, vM, n) {
    n = n || 28;
    var top = vM(0), ru = p.uVenus;
    // 手首ぎわで、ちょうど地丘の左端と出会うように たての半径を決める。
    // こうすると金星丘・地丘・月丘が手首ぎわで切れ目なくつながる
    // （地丘は金星丘と月丘をつなぐもの、という本人の説明どおりになる）。
    // 円の下のほうが手首で切れるだけなので、形は円のまま。
    var c = Math.min(0.98, Math.max(0, p.uChiL / Math.max(ru, 1e-6)));
    var s = Math.sqrt(1 - c * c);
    var rv = (1 - top) / (1 + s), cv = top + rv;
    var th1 = Math.asin(Math.max(-1, Math.min(1, (1 - cv) / rv)));
    var wEnd = ru * Math.cos(th1);          // 手首で切れるところの幅
    var pts = [], i, th;
    // てっぺん (0, top) → いちばん太いところ (uVenus, cv) → 手首
    for (i = 0; i <= n; i++) {
      th = -Math.PI / 2 + (th1 + Math.PI / 2) * (i / n);
      pts.push({ u: ru * Math.cos(th), v: cv + rv * Math.sin(th) });
    }
    // 手首に沿って親指側へ
    for (i = n - 1; i >= 0; i--) pts.push({ u: wEnd * (i / n), v: 1 });
    // 親指側の縁を上へ戻る。**ここが⑧のふくらみなので、必ず刻む**
    for (i = n - 1; i >= 1; i--) pts.push({ u: 0, v: top + (1 - top) * (i / n) });
    return pts;
  }

  // **火星平原はここに入れない。**
  // 手のひら全体が平原で、火星平原と呼ばれているのは「丘が乗っていない残り」。
  // 定義された領域ではないので、引き算で出す（本人指示 2026-12-02）。
  // regions() が返すのは「丘」だけ。
  function regions(p) {
    var L = refLines(p), vF = L.vFinger, vM = L.vMars;
    var v0 = function () { return 0; };
    var v1 = function () { return 1; };
    var band = function (u0, u1, a, b) {
      return function (n) { return bandPoly(u0, u1, a, b, n); };
    };
    return [
      { n: '木星丘',     poly: band(0,        p.uF1,    v0, vF) },
      { n: '土星丘',     poly: band(p.uF1,    p.uF2,    v0, vF) },
      { n: '太陽丘',     poly: band(p.uF2,    p.uF3,    v0, vF) },
      { n: '水星丘',     poly: band(p.uF3,    1,        v0, vF) },
      { n: '第一火星丘', poly: band(0,        p.uMars1, vF, vM) },
      { n: '第二火星丘', poly: band(p.uMars2, 1,        vF, vM) },
      { n: '金星丘',     poly: function (n) { return venusPoly(p, vM, n); } },
      { n: '月丘',       poly: band(p.uMoon,  1,        vM, v1) },
      { n: '地丘',       poly: function (n) { return domePoly(p.uChiL, p.uChiR, p.vChi, n); } }
    ];
  }

  // 手のひらのふち（単位正方形の外周）
  function palmOutline(n) {
    return bandPoly(0, 1, function () { return 0; }, function () { return 1; }, n || 16);
  }

  // 閉じた輪郭の中にいるか（交差回数で数える）
  function pointInPoly(u, v, poly) {
    var inside = false, n = poly.length, i, j;
    for (i = 0, j = n - 1; i < n; j = i++) {
      var ui = poly[i].u, vi = poly[i].v, uj = poly[j].u, vj = poly[j].v;
      if ((vi > v) !== (vj > v) && u < (uj - ui) * (v - vi) / (vj - vi) + ui) inside = !inside;
    }
    return inside;
  }

  // 輪郭の重心。丘の名前を置く場所に使う
  function centroidOf(poly) {
    var su = 0, sv = 0;
    for (var i = 0; i < poly.length; i++) { su += poly[i].u; sv += poly[i].v; }
    return { u: su / poly.length, v: sv / poly.length };
  }

  // 並び順を守らせる。入れ替わると丘が蝶ネクタイ型にねじれる。
  function normalize(p) {
    var q = {};
    for (var k in KYU) q[k] = (p && typeof p[k] === 'number') ? p[k] : KYU[k];
    q.vMarsThumb = Math.max(q.vMarsThumb, q.vFingerThumb + 0.01);
    q.vMarsPinky = Math.max(q.vMarsPinky, q.vFingerPinky + 0.01);
    q.vChi       = Math.max(q.vChi, Math.max(q.vMarsThumb, q.vMarsPinky) + 0.01);
    return q;
  }

  // (u,v) がどの丘にいるか。
  // **丘は重なるので、必ず配列で返す**（本人指示 2026-12-02）。
  // どちらとも言える場所を片方に潰さないこと。
  function mountsAt(u, v, p) {
    var out = [], rs = regions(p || KYU);
    for (var i = 0; i < rs.length; i++) {
      if (!pointInPoly(u, v, rs[i].poly(48))) continue;
      if (out.indexOf(rs[i].n) < 0) out.push(rs[i].n);
    }
    // 丘がひとつも乗っていなければ、そこが火星平原。
    // 平原は領域ではなく「残り」なので、引き算で出す（本人指示）
    if (!out.length && u >= 0 && u <= 1 && v >= 0 && v <= 1) out.push('火星平原');
    return out;
  }

  // 火星平原（＝丘が乗っていない残り）を格子で拾う。
  // 名前をどこに置くかと、形が思ったとおりかの確認に使う。
  // 毎回ぜんぶ調べると重いので、同じパラメータなら使い回す。
  var plainCache = { key: null, val: null };
  function plainCells(p, n) {
    p = p || KYU; n = n || 32;
    var key = JSON.stringify(p) + '|' + n;
    if (plainCache.key === key) return plainCache.val;
    var polys = regions(p).map(function (r) { return r.poly(48); });
    var cells = [], i, j, k, u, v, on;
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) {
      u = (i + 0.5) / n; v = (j + 0.5) / n; on = false;
      for (k = 0; k < polys.length && !on; k++) if (pointInPoly(u, v, polys[k])) on = true;
      if (!on) cells.push({ u: u, v: v });
    }
    plainCache.key = key; plainCache.val = cells;
    return cells;
  }
  function plainCenter(p, n) {
    var c = plainCells(p, n);
    if (!c.length) return null;
    var su = 0, sv = 0, i;
    for (i = 0; i < c.length; i++) { su += c[i].u; sv += c[i].v; }
    return { u: su / c.length, v: sv / c.length, count: c.length };
  }

  // ── 三大線 ────────────────────────────────────────────────────
  // 3点（始点・中間・終点）を通る2次ベジエ。中間点を t=0.5 で通らせる。
  function fitQuad(a, m, b) {
    var c = { u: 2 * m.u - 0.5 * a.u - 0.5 * b.u, v: 2 * m.v - 0.5 * a.v - 0.5 * b.v };
    return function (t) {
      var s = 1 - t, w0 = s * s, w1 = 2 * s * t, w2 = t * t;
      return { u: w0 * a.u + w1 * c.u + w2 * b.u, v: w0 * a.v + w1 * c.v + w2 * b.v };
    };
  }

  // 先端の向き。2次ベジエの t=1 での進行方向を、
  // 「線が流れていく向きに対して、どれだけ指側へ上がっているか」の角度（度）にする。
  // 正＝上向き（指側へ）、負＝下向き（手首側へ）。用語集の 上向き／フラット／下向き に対応。
  function tipAngle(a, m, b) {
    var c = { u: 2 * m.u - 0.5 * a.u - 0.5 * b.u, v: 2 * m.v - 0.5 * a.v - 0.5 * b.v };
    var du = 2 * (b.u - c.u), dv = 2 * (b.v - c.v);     // B'(1)
    var s = (b.u - a.u) >= 0 ? 1 : -1;                   // 線の流れる向き
    if (Math.abs(du) < 1e-12 && Math.abs(dv) < 1e-12) return 0;
    return Math.atan2(-dv, s * du) * 180 / Math.PI;
  }

  // 弦からのふくらみ。符号は「弦の左手側が正」。
  function bulgeOf(a, m, b) {
    var dx = b.u - a.u, dy = b.v - a.v;
    var len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1e-9) return 0;
    return ((m.u - a.u) * dy - (m.v - a.v) * dx) / len;
  }

  /*
   * 三大線1本を測る。
   *   kind : '感情線' | '頭脳線' | '生命線'
   *   uv   : [始点, 中間, 終点] を (u,v) で（画面の向きではなく、線の流れる順）
   *
   * ものさしは用語集「三大線」に合わせる。
   *   長さ：どれだけ人差し指側に近づいたか（横軸の伸びだけで測る）
   *   高さ：根元（始点）の高さ
   *   向き：先端の高さ
   * 生命線だけは長さが意味を持たないので出さない（用語集「生命線」）。
   */
  function measureLine(kind, uv, p) {
    p = normalize(p);
    var a = uv[0], m = uv[1], b = uv[2];
    var L = refLines(p);
    var curve = fitQuad(a, m, b);

    // 起点の高さ。指の丘の下端が基準で、正なら指側＝高い。
    // 感情線は小指側、頭脳線・生命線は親指側だが、基準線は1本なので式は共通。
    var startHeight = L.vFinger(a.u) - a.v;

    var out = {
      kind: kind,
      start: a, mid: m, end: b,
      curve: curve,
      起点の高さ: startHeight,
      起点の丘: mountsAt(a.u, a.v, p),
      行き先の丘: mountsAt(b.u, b.v, p),
      先端の高さ: L.vFinger(b.u) - b.v,   // 指の丘の下端から見て、先端がどこにあるか
      先端の上がり: a.v - b.v,              // 起点から見て、先端がどれだけ指側へ上がったか
      先端の向き: tipAngle(a, m, b),        // 度。正＝上向き
      ふくらみ: bulgeOf(a, m, b)
    };
    if (kind !== '生命線') {
      out.長さ = Math.abs(b.u - a.u);   // u は手のひら幅に対する割合
    }
    if (kind === '生命線') {
      // 張り＝第一火星丘から地丘への直線から、どれだけ金星丘側に張り出しているか
      out.張り = Math.abs(bulgeOf(a, m, b));
    }
    return out;
  }

  // 2本の線の間合い。u の重なっている範囲で、たての隔たりを測る。
  function gapBetween(m1, m2, samples) {
    var n = samples || 11;
    var lo = Math.max(Math.min(m1.start.u, m1.end.u), Math.min(m2.start.u, m2.end.u));
    var hi = Math.min(Math.max(m1.start.u, m1.end.u), Math.max(m2.start.u, m2.end.u));
    if (!(hi > lo)) return null;   // u が重なっていなければ測れない
    var vAt = function (mm, u) {
      // 2次ベジエを u について解かず、t を細かく刻んでいちばん近いところを拾う
      var best = null, bd = Infinity;
      for (var i = 0; i <= 200; i++) {
        var q = mm.curve(i / 200), d = Math.abs(q.u - u);
        if (d < bd) { bd = d; best = q.v; }
      }
      return best;
    };
    var sum = 0, min = Infinity, max = -Infinity;
    for (var i = 0; i < n; i++) {
      var u = lo + (hi - lo) * (i / (n - 1));
      var g = Math.abs(vAt(m1, u) - vAt(m2, u));
      sum += g; if (g < min) min = g; if (g > max) max = g;
    }
    return { 平均: sum / n, 最小: min, 最大: max, 範囲: [lo, hi] };
  }

  root.Palm = {
    BUILD: BUILD,
    KYU: KYU,
    clamp: clamp,
    homography: homography,
    bump: bump,
    buildWarp: buildWarp,
    refLines: refLines,
    regions: regions,
    palmOutline: palmOutline,
    pointInPoly: pointInPoly,
    centroidOf: centroidOf,
    normalize: normalize,
    mountsAt: mountsAt,
    plainCells: plainCells,
    plainCenter: plainCenter,
    fitQuad: fitQuad,
    bulgeOf: bulgeOf,
    tipAngle: tipAngle,
    measureLine: measureLine,
    gapBetween: gapBetween
  };
})(typeof window !== 'undefined' ? window : globalThis);
