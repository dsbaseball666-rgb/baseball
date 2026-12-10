/* 揮棒自動偵測
 * 1. AI（MediaPipe 姿勢模型）逐格找出打者的手腕位置
 * 2. 前後兩格相減找出「在動的像素」，從手腕往外找最像一根棒子的方向 → 球棒頭
 * 3. 手移動最快的地方當作擊球附近，用該處的球棒頭軌跡算揮棒角度
 * 全部在本機電腦執行，不上網、不上傳影片。
 */
(function () {
  const BASE = (document.currentScript && document.currentScript.src.replace(/[^/]*$/, '')) || 'lib/';
  let landmarker = null, ts = 0;

  function loadScript(src) {
    return new Promise((ok, bad) => {
      const s = document.createElement('script'); s.src = src;
      s.onload = ok; s.onerror = () => bad(new Error('載入失敗：' + src));
      document.head.appendChild(s);
    });
  }
  async function b64ToBytes(b64) {
    const r = await fetch('data:application/octet-stream;base64,' + b64);
    return new Uint8Array(await r.arrayBuffer());
  }

  async function init(onMsg) {
    if (landmarker) return landmarker;
    onMsg && onMsg('載入 AI 模型中（第一次約 10 秒）…');
    await loadScript(BASE + 'ai/mediapipe.js');
    await Promise.all([loadScript(BASE + 'ai/wasm-data.js'), loadScript(BASE + 'ai/model-data.js')]);
    const wasm = await b64ToBytes(window.MP_WASM_B64);
    const model = await b64ToBytes(window.MP_MODEL_B64);
    window.MP_WASM_B64 = window.MP_MODEL_B64 = null;
    const fileset = {
      wasmLoaderPath: BASE + 'ai/vision_wasm_internal.js',
      wasmBinaryPath: URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }))
    };
    const opts = d => ({ baseOptions: { modelAssetBuffer: model, delegate: d }, runningMode: 'VIDEO', numPoses: 2 });
    try { landmarker = await MP.PoseLandmarker.createFromOptions(fileset, opts('GPU')); }
    catch (e) { landmarker = await MP.PoseLandmarker.createFromOptions(fileset, opts('CPU')); }
    return landmarker;
  }

  function seek(v, t) {
    return new Promise(ok => {
      const done = () => { v.removeEventListener('seeked', done); ok(); };
      v.addEventListener('seeked', done); v.currentTime = t;
    });
  }

  /* 從手往外每 2 度射一條線，看哪個方向「在動的像素」連得最長 → 球棒方向與球棒頭 */
  function findHead(f) {
    const { W, H, motion, hands, scale, body, limbs } = f;
    if (!motion || !hands) return null;
    const m = (x, y) => {
      x |= 0; y |= 0; if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (motion[(y + dy) * W + x + dx]) return 1;
      return 0;
    };
    // 身體附近不算：關節點周圍，加上大腿、小腿、軀幹這幾段（跨步時腿在動，很像球棒）
    const segD = (x, y, a, b) => {
      const vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / L));
      return Math.hypot(x - a[0] - t * vx, y - a[1] - t * vy);
    };
    const nearBody = (x, y) => body.some(b => Math.hypot(x - b[0], y - b[1]) < 0.3 * scale) ||
      (limbs || []).some(([a, b]) => segD(x, y, a, b) < 0.2 * scale);
    const rMin = 0.35 * scale, rMax = 2.0 * scale;
    let best = { s: 0 };
    for (let a = 0; a < 360; a += 2) {
      const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180);
      let hit = 0, last = 0, gap = 0;
      for (let r = rMin; r <= rMax; r += 1) {
        const x = hands[0] + r * c, y = hands[1] + r * s;
        if (nearBody(x, y)) { gap++; continue; }
        if (m(x, y)) { hit++; last = r; gap = 0; } else { gap++; if (gap > 0.25 * scale && last > 0) break; }
      }
      const sc = hit / (rMax - rMin);
      if (sc > best.s) best = { s: sc, a, last };
    }
    if (best.s < 0.35) return null;
    const c = Math.cos(best.a * Math.PI / 180), s = Math.sin(best.a * Math.PI / 180);
    return [hands[0] + best.last * c, hands[1] + best.last * s];
  }

  /* 估計手機晃動：用打者以外的背景，找前後兩格最吻合的平移量 */
  function estimateShift(prev, cur, W, H, center, scale, dm) {
    const R = 2.6 * scale, R2 = R * R;
    let best = [0, 0], bestE = Infinity;
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
      let e = 0, n = 0;
      for (let y = 8; y < H - 8; y += 4) for (let x = 8; x < W - 8; x += 4) {
        const cx = x - center[0], cy = y - center[1];
        if (cx * cx + cy * cy < R2) continue;
        e += Math.abs(cur[y * W + x] - prev[(y - dy) * W + (x - dx)] - dm); n++;
      }
      e /= n || 1;
      if (e < bestE) { bestE = e; best = [dx, dy]; }
    }
    return best;
  }

  /* 從偵測到的人裡挑出打者：第一次挑「站得最高」的人（捕手是蹲著的），之後挑離上一格打者最近的人 */
  function pickBatter(list, prevCenter) {
    if (!list || !list.length) return null;
    const info = L => {
      const ys = L.map(p => p.y), xs = L.map(p => p.x);
      return { L, h: Math.max(...ys) - Math.min(...ys), c: [(L[11].x + L[12].x + L[23].x + L[24].x) / 4, (L[11].y + L[12].y + L[23].y + L[24].y) / 4] };
    };
    const ps = list.map(info);
    if (!prevCenter) return ps.sort((a, b) => b.h - a.h)[0];
    return ps.sort((a, b) => Math.hypot(a.c[0] - prevCenter[0], a.c[1] - prevCenter[1]) - Math.hypot(b.c[0] - prevCenter[0], b.c[1] - prevCenter[1]))[0];
  }

  /* 第一步：整張畫面快速找打者位置 → 回傳要放大的範圍（影片像素座標） */
  async function locateBatter(video, lm, onProgress) {
    const W = 320, H = Math.round(W * video.videoHeight / video.videoWidth);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    let prevC = null; const boxes = [];
    for (let t = 0; t < video.duration; t += 2 / 30) {
      await seek(video, t); g.drawImage(video, 0, 0, W, H);
      ts += 40;
      const b = pickBatter(lm.detectForVideo(c, ts).landmarks, prevC);
      if (b) {
        prevC = b.c;
        const xs = b.L.map(p => p.x), ys = b.L.map(p => p.y);
        boxes.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
      }
      onProgress && onProgress(0.25 * t / video.duration, '找打者位置…');
    }
    if (!boxes.length) return null;
    const med = k => boxes.map(b => b[k]).sort((a, b) => a - b)[boxes.length >> 1];
    let [x0, y0, x1, y1] = [med(0), med(1), med(2), med(3)];   // 用中位數：打者走動、別人入鏡都不影響
    const h = y1 - y0;                               // 身高，球棒大約是半個身高多一點
    x0 -= 0.9 * h; x1 += 0.9 * h; y0 -= 0.5 * h; y1 += 0.15 * h;
    const VW = video.videoWidth, VH = video.videoHeight;
    x0 = Math.max(0, x0 * VW); x1 = Math.min(VW, x1 * VW); y0 = Math.max(0, y0 * VH); y1 = Math.min(VH, y1 * VH);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  /* 一格一格處理畫面（影片、或手機鏡頭存下來的畫面都用這個）
   * step(畫好這一格的 canvas, 時間) → { t, hands, head, kp… }
   * 座標以 canvas 的 W×H 為準 */
  function makeTracker(lm, W, H) {
    const hist = []; let prev = null, prevC = null;
    const GAP = window.SwingDetect.gap || 3;   // 跟幾格前比：慢動作時球棒每格只動一點點，隔幾格才看得出在動
    return function step(c, g, t) {
      const px = g.getImageData(0, 0, W, H).data;
      const gray = new Float32Array(W * H);
      let mean = 0;
      for (let i = 0; i < W * H; i++) { gray[i] = (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 3; mean += gray[i]; }
      mean /= W * H;
      const b = pickBatter(lm.detectForVideo(c, ts = Math.max(ts + 40, performance.now() | 0)).landmarks, prevC);
      const L = b && b.L;
      const f = { t, hands: null, head: null };
      if (L) {
        prevC = b.c;
        const P = i => [L[i].x * W, L[i].y * H];
        const lw = P(15), rw = P(16);
        f.hands = [(lw[0] + rw[0]) / 2, (lw[1] + rw[1]) / 2];
        const sh = [(P(11)[0] + P(12)[0]) / 2, (P(11)[1] + P(12)[1]) / 2];
        const hp = [(P(23)[0] + P(24)[0]) / 2, (P(23)[1] + P(24)[1]) / 2];
        f.scale = Math.hypot(sh[0] - hp[0], sh[1] - hp[1]);
        f.center = [(sh[0] + hp[0]) / 2, (sh[1] + hp[1]) / 2];
        f.face = P(0)[0] - sh[0];                       // 鼻子在肩膀中心的哪一邊 → 打者面向投手的方向
        f.body = [11, 12, 13, 14, 23, 24, 25, 26, 27, 28].map(P);
        f.limbs = [[23, 25], [25, 27], [24, 26], [26, 28], [11, 23], [12, 24], [23, 24]].map(([a, b]) => [P(a), P(b)]);
        f.kp = L.map(p => [p.x * W, p.y * H, p.visibility == null ? 1 : p.visibility]);   // 全身 33 個點（檢查動作用）
      }
      if (prev && f.hands) {                          // 動作偵測（扣掉手機晃動與亮度變化）
        // 日光燈下拍慢動作會閃爍：畫面一條一條橫的變亮變暗 → 每一列各自算亮度比例，先校正回來
        const gain = new Float32Array(H), q = [];
        for (let y = 0; y < H; y++) {
          q.length = 0;
          for (let x = 0; x < W; x += 2) { const p = prev.gray[y * W + x]; if (p > 30) q.push(gray[y * W + x] / p); }
          q.sort((a, b) => a - b); gain[y] = q.length ? q[q.length >> 1] : 1;
        }
        const gs = gain.map((_, y) => { let t = 0, n = 0; for (let k = y - 3; k <= y + 3; k++) if (k >= 0 && k < H) { t += gain[k]; n++; } return t / n; });
        const pg = new Float32Array(W * H);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) pg[y * W + x] = prev.gray[y * W + x] * gs[y];
        const motion = new Uint8Array(W * H), dm = 0;
        const [sx, sy] = estimateShift(pg, gray, W, H, f.center, f.scale, dm);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const px0 = x - sx, py0 = y - sy;
          if (px0 < 0 || py0 < 0 || px0 >= W || py0 >= H) continue;
          motion[y * W + x] = Math.abs(gray[y * W + x] - pg[py0 * W + px0]) > 28 ? 1 : 0;
        }
        f.head = findHead({ W, H, motion, hands: f.hands, scale: f.scale, body: f.body, limbs: f.limbs });
      }
      hist.push({ gray, mean }); if (hist.length > GAP) hist.shift();
      prev = hist[0];
      return f;
    };
  }

  /* 主程式：分析整段影片
   * 回傳 { frames:[{t,hands,head}], swing:{i0,i1,iContact}, angle, W, H, crop }
   * 座標以放大後的 W×H 為準；crop 是它在原影片裡的範圍 */
  async function analyse(video, onProgress) {
    const lm = await init(onProgress && (m => onProgress(0, m)));
    video.pause();
    const crop = (await locateBatter(video, lm, onProgress)) || { x: 0, y: 0, w: video.videoWidth, h: video.videoHeight };
    const W = Math.round(Math.min(480, crop.w)), H = Math.round(W * crop.h / crop.w);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    const dur = video.duration, step = 1 / 30, frames = [];
    const track = makeTracker(lm, W, H);
    for (let t = 0; t < dur; t += step) {
      await seek(video, t);
      g.drawImage(video, crop.x, crop.y, crop.w, crop.h, 0, 0, W, H);
      frames.push(track(c, g, t));
      onProgress && onProgress(0.25 + 0.75 * t / dur, 'AI 分析揮棒中…');
    }
    const raw = frames.map(f => Object.assign({}, f));  // 保留原始結果（除錯用）
    const out = Object.assign({ W, H, crop, frames, raw }, pickSwing(frames));
    window.SwingDetect.last = out;                     // 方便除錯
    return out;
  }

  /* 分析一串已經存好的畫面（手機鏡頭即時錄的那幾秒）
   * shots：[{ canvas, t }]，每張大小一樣（已經裁成打者附近） */
  async function analyseFrames(shots, onProgress) {
    const lm = await init(onProgress && (m => onProgress(0, m)));
    const W = shots[0].canvas.width, H = shots[0].canvas.height;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    const track = makeTracker(lm, W, H), frames = [];
    for (let i = 0; i < shots.length; i++) {
      g.drawImage(shots[i].canvas, 0, 0);
      frames.push(track(c, g, shots[i].t));
      if (onProgress && i % 4 === 0) { onProgress(i / shots.length, 'AI 分析揮棒中…'); await new Promise(r => setTimeout(r, 0)); }
    }
    const raw = frames.map(f => Object.assign({}, f));
    const out = Object.assign({ W, H, crop: { x: 0, y: 0, w: W, h: H }, frames, raw }, pickSwing(frames));
    window.SwingDetect.last = out;
    return out;
  }

  /* 找出揮棒：手移動最快（相對身體大小）的地方 */
  function pickSwing(fr) {
    // 只看同一個人：身體中心突然跳很遠（鏡頭轉到捕手、別人入鏡）之後的畫面都不算
    // （只丟掉跳走的那幾格；隔很久才又出現的，當作打者走回來）
    let last = null, lastI = 0;
    fr.forEach((f, i) => {
      if (!f.hands) return;
      if (last && i - lastI < 30 && Math.hypot(f.center[0] - last.center[0], f.center[1] - last.center[1]) > 0.8 * last.scale) {
        f.hands = null; f.head = null; return;
      }
      last = f; lastI = i;
    });
    const sp = fr.map((f, i) => {
      const p = fr[i - 1];
      return f.hands && p && p.hands && f.scale ? Math.hypot(f.hands[0] - p.hands[0], f.hands[1] - p.hands[1]) / f.scale : 0;
    });
    const sm = sp.map((_, i) => { let s = 0, n = 0; for (let k = i - 2; k <= i + 2; k++) if (sp[k] != null) { s += sp[k]; n++; } return s / n; });

    // 慢動作影片：手的移動速度（前 5% 快的那些格）比一般速度慢很多
    const spd = sm.filter(v => v > 0).sort((a, b) => b - a), slowMo = !spd.length || spd[Math.floor(spd.length * 0.05)] < 0.22;

    // 排除錯誤的球棒頭：與手的距離（球棒長）跟整段影片的中位數差太多
    const ds = fr.filter(f => f.head).map(f => Math.hypot(f.head[0] - f.hands[0], f.head[1] - f.hands[1])).sort((a, b) => a - b);
    const med = ds[ds.length >> 1] || 0;
    fr.forEach(f => {
      if (f.head && Math.abs(Math.hypot(f.head[0] - f.hands[0], f.head[1] - f.hands[1]) - med) > 0.4 * med) f.head = null;
    });

    // 每一次揮棒：球棒頭從「手的後面」甩到「手的前面」
    // （後面、前面 = 球棒頭超過手 0.3 個球棒長；慢動作揮棒很慢，最多看 3 秒）
    const ok = fr.map((f, i) => f.head ? i : -1).filter(i => i >= 0);
    const rel = i => (fr[i].head[0] - fr[i].hands[0]) / (med || 1);
    const sweeps = [];
    for (let k = 0; k < ok.length; k++) {
      const a = ok[k], ra = rel(a);
      if (Math.abs(ra) < 0.3) continue;
      for (let m = k + 1; m < ok.length && ok[m] - a <= 90; m++) {
        const rb = rel(ok[m]);
        if (Math.sign(rb) === Math.sign(ra) && Math.abs(rb) >= 0.3) break;       // 又回到同一邊
        if (Math.sign(rb) !== Math.sign(ra) && Math.abs(rb) >= 0.3) {
          sweeps.push({ a, b: ok[m], k: m, dir: Math.sign(rb), speed: Math.abs(fr[ok[m]].head[0] - fr[a].head[0]) / (ok[m] - a) });
          break;
        }
      }
    }
    // 投手方向：打者臉朝的那一邊（看大多數畫面）；看不出來才用「甩得比較快的方向」
    const faces = fr.filter(f => f.hands && f.face != null).map(f => Math.sign(f.face));
    const faceSum = faces.reduce((a, b) => a + b, 0);
    const sum = d => sweeps.filter(s => s.dir === d).reduce((t, s) => t + s.speed, 0);
    // 正對鏡頭拍（鼻子幾乎在兩肩正中間）看不出臉朝哪邊 → 改看揮棒時球棒頭往哪邊甩得最遠
    const fa = fr.filter(f => f.hands && f.face != null).map(f => Math.abs(f.face) / f.scale).sort((a, b) => a - b);
    const frontal = !fa.length || fa[fa.length >> 1] < 0.12;
    const faceDir = Math.abs(faceSum) > 0.3 * faces.length ? Math.sign(faceSum) : (sum(1) >= sum(-1) ? 1 : -1);
    const build = dir => {
    const fx = i => rel(i) * dir;                    // 球棒頭在手的前面多少（往投手方向為正）
    // 算一次揮棒：從 a 到 end 這段，球棒頭在手附近、往前甩的那幾格畫一條最貼近的直線 → 揮棒方向
    const make = (a, end, iContact, zoneOf) => {
      // 擊球時球棒不會直立：球棒頭高高在手的正上方（多半是抓錯，或是把球棒擺回預備姿勢），這幾格不算
      const liftOf = i => (fr[i].hands[1] - fr[i].head[1]) / (med || 1);
      const all = ok.filter(i => i >= a && i <= end && zoneOf(i));
      const lift = all.map(liftOf).sort((a, b) => a - b);
      if (all.length && lift[lift.length >> 1] > 0.5) return null;
      const zone = all.filter(i => liftOf(i) <= 0.5);
      let angle = 0, line = null;
      if (zone.length >= 2) {
        const xs = zone.map(i => fr[i].head[0]), ys = zone.map(i => fr[i].head[1]);
        const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
        let sxy = 0, sxx = 0; xs.forEach((x, j) => { sxy += (x - mx) * (ys[j] - my); sxx += (x - mx) ** 2; });
        const m = sxx ? sxy / sxx : 0;
        angle = Math.atan(-m * dir) * 180 / Math.PI;    // 正 = 往投手方向越來越高（往上）
        const x0 = Math.min(...xs), x1 = Math.max(...xs);
        line = [[x0, my + m * (x0 - mx)], [x1, my + m * (x1 - mx)]];
      }
      const xsZ = zone.map(i => fr[i].head[0]);
      const spread = zone.length ? (Math.max(...xsZ) - Math.min(...xsZ)) / (med || 1) : 0;
      // 往前揮的時候手也是往前（往投手）移動；手往反方向跑，表示其實是往另一邊揮、或是把球棒收回來
      const back = zone.length >= 2 && dir * (fr[zone[zone.length - 1]].hands[0] - fr[zone[0]].hands[0]) / fr[zone[0]].scale < -0.3;
      return { a, iContact, zone, angle, line, t: fr[iContact].t, spread, back };
    };
    const cands = [];
    // ① 一般速度：球棒頭從手後面甩到手前面，取經過手附近（前後 0.6 個球棒長）的那幾格
    //   可信度：至少 3 格、手的前後都有抓到、橫向有移動（一般速度時球棒會糊掉，通常抓不到 → 無法判斷）
    sweeps.filter(s => s.dir === dir).forEach(s => {
      let end = s.b;                                 // 球棒伸到最前面
      for (let m = s.k + 1; m < ok.length && ok[m] - s.b <= 90; m++) {
        const i = ok[m]; if (fx(i) < 0.3) break;
        if (dir * fr[i].head[0] >= dir * fr[end].head[0]) end = i;
      }
      const sw = make(s.a, end, s.b, i => Math.abs(rel(i)) <= 0.6);
      if (!sw) return;
      const before = sw.zone.filter(i => fx(i) < 0).length, after = sw.zone.length - before;
      sw.ok = !sw.back && sw.zone.length >= 3 && before >= 1 && after >= 1 && sw.spread >= 0.4; sw.sweep = sw.isSweep = true;
      cands.push(sw);
    });
    // ② 慢動作：常看不到球棒在手後面（被身體擋住、或舉得太高沒在動），
    //   改找「球棒頭在手前面、一路往前移動」的一段，用球棒頭往前甩的路線算方向
    //   （只用在慢動作影片：一般速度時，揮完把球棒放下再收回來也會像這樣）
    const runs = []; let cur = null;
    if (slowMo) ok.forEach(i => {
      if (fx(i) < 0.3) return;
      if (cur && i - cur[cur.length - 1] <= 8) cur.push(i); else runs.push(cur = [i]);
    });
    runs.forEach(L => {
      const far = Math.max(...L.map(fx));
      const end = L.find(i => fx(i) >= far - 0.1);  // 第一次伸到最前面
      const pre = ok.filter(i => i < L[0] && i >= L[0] - 8 && fx(i) > -0.3);   // 剛經過手的那幾格
      const a = pre.length ? pre[0] : L[0];
      const sw = make(a, end, L[0], i => fx(i) > -0.3);
      if (!sw) return;
      // 預備時晃球棒（前後來回）不算：球棒頭要一路往前，來回晃的路程不能比真正往前的多太多
      const z = sw.zone; let path = 0;
      for (let k = 1; k < z.length; k++) path += Math.abs(fr[z[k]].head[0] - fr[z[k - 1]].head[0]);
      const steady = path > 0 && dir * (fr[z[z.length - 1]].head[0] - fr[z[0]].head[0]) / path >= 0.25;
      sw.ok = !sw.back && steady && sw.zone.length >= 4 && far - fx(sw.zone[0]) >= 0.4;
      cands.push(sw);
    });
    // 同一次揮棒被重複找到：留可信的；都可信時用①（看得到球棒經過手的那一下、至少 8 格，量得最準），再比畫面多寡
    const rank = s => (s.ok ? 1000 : 0) + (s.ok && s.isSweep && s.zone.length >= 8 ? 500 : 0) + s.zone.length;
    const swings = [];
    cands.sort((p, q) => p.a - q.a).forEach(sw => {
      const prev = swings[swings.length - 1];
      if (prev && sw.a - (prev.zone.length ? prev.zone[prev.zone.length - 1] : prev.iContact) < 15 && sw.a - prev.a < 120) {
        if (rank(sw) > rank(prev)) { sw.sweep = sw.sweep || prev.sweep; swings[swings.length - 1] = sw; }
        else prev.sweep = prev.sweep || sw.sweep;
        return;
      }
      swings.push(sw);
    });
    swings.forEach(sw => { sw.reach = sw.zone.length ? Math.max(...sw.zone.map(fx)) - fx(sw.zone[0]) : 0; });
    return swings;
    };
    let dir = faceDir, swings = build(dir);
    if (frontal) {
      const other = build(-dir), reach = l => Math.max(0, ...l.filter(s => s.ok && s.sweep).map(s => s.reach));   // 要真的從手的一邊甩到另一邊才算
      // 只有在照臉的方向完全找不到可信的揮棒時才換邊
      if (!swings.some(s => s.ok) && reach(other) > 0) { dir = -dir; swings = other; }
    }
    if (!swings.length) {
      let ip = 0; sm.forEach((v, i) => { if (v > sm[ip]) ip = i; });
      return { swings: [], best: -1, swing: sm[ip] ? { i0: ip, i1: ip, iContact: ip } : null, angle: null, contactPts: [] };
    }
    // 預設顯示「可信、擊球區畫面最多」的那一次（通常是慢動作，最準）
    const score = s => (s.ok ? 1000 : 0) + (s.ok && s.isSweep && s.zone.length >= 8 ? 500 : 0) + s.zone.length;
    let best = 0; swings.forEach((s, i) => { if (score(s) > score(swings[best])) best = i; });
    const b = swings[best];
    return { dir, frontal, swings, best, swing: { i0: b.zone[0] ?? b.iContact, i1: b.zone[b.zone.length - 1] ?? b.iContact, iContact: b.iContact }, angle: b.ok ? b.angle : null, contactPts: b.zone };
  }

  window.SwingDetect = { init, analyse, analyseFrames, pickSwing, nextTs: () => (ts = Math.max(ts + 1, performance.now() | 0)) };
})();
