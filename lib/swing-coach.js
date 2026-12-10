/* 打擊動作檢查（配合課程內容）
 * 用 AI 找到的全身關節點，檢查：
 *   站姿（模組二）：兩腳比肩膀寬一點、膝蓋微彎
 *   跨步（模組三）：跨太大步、頭和上半身往前衝、前膝軟掉
 *   看球（模組五）：頭穩
 *   揮棒（模組四）：砍劈、撈球、貼著來球線
 * 拍攝位置：站在打者正前方（胸口那一側）3～4 公尺，頭到腳整個人入鏡。
 */
(function () {
  // 門檻集中放這裡，之後要調整比較方便（單位：軀幹長 = 肩膀中心到屁股中心）
  const TH = {
    feetMin: 0.95,    // 兩腳距離是肩寬的幾倍：小於這個 → 太窄（肩寬用 0.8 個軀幹長估：身體轉側面時，畫面上的肩寬會變很窄，不能直接量）
    feetMax: 2.7,     //                      大於這個 → 太開
    kneeStraight: 173,// 膝蓋角度大於這個（兩腳都是）→ 腿打直、沒有微彎
    headFwd: 0.55,    // 擊球時頭往投手方向跑了幾個軀幹長
    headDrop: 0.35,   // 頭往下掉幾個軀幹長
    stride: 1.6,      // 前腳跨出去幾個軀幹長
    frontKnee: 135,   // 擊球時前膝角度小於這個 → 軟掉
    chop: 0, uppercut: 15,
  };

  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function angle(a, b, c) {   // 角 abc（度）
    const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
    const d = Math.hypot(...v1) * Math.hypot(...v2) || 1;
    return Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / d))) * 180 / Math.PI;
  }
  const seen = (kp, ids, v = 0.5) => ids.every(i => kp[i] && kp[i][2] >= v);

  /* 站姿：給一組關節點（33 點，[x, y, 可見度]）→ 問題清單 */
  function stance(kp) {
    if (!kp) return { ok: false, msg: '找不到打者', issues: [] };
    if (!seen(kp, [0, 11, 12, 23, 24], 0.5)) return { ok: false, msg: '看不到打者的上半身', issues: [] };
    if (!seen(kp, [25, 26, 27, 28], 0.4)) return { ok: false, msg: '腳沒有入鏡：往後退一點，頭到腳都要拍到', issues: [] };
    const torso = dist(mid(kp[11], kp[12]), mid(kp[23], kp[24]));
    const shoulder = 0.8 * torso;
    const feet = Math.abs(kp[27][0] - kp[28][0]);
    const kL = angle(kp[23], kp[25], kp[27]), kR = angle(kp[24], kp[26], kp[28]);
    const r = feet / shoulder, issues = [];
    if (r < TH.feetMin) issues.push({ id: 'narrow', lesson: '站姿', text: '兩腳再打開一點', why: '兩腳比肩膀寬一點，才站得穩' });
    else if (r > TH.feetMax) issues.push({ id: 'wide', lesson: '站姿', text: '腳張太開了', why: '腳太開，腰和髖轉不動，揮不快' });
    if (Math.min(kL, kR) > TH.kneeStraight) issues.push({ id: 'knee', lesson: '站姿', text: '膝蓋微彎', why: '像要跳起來之前的樣子，隨時可以動' });
    return { ok: true, issues, feetRatio: r, knees: [kL, kR], torso };
  }

  /* 一次揮棒：用 SwingDetect 的結果檢查整個動作
   * R：analyse / analyseFrames 的回傳值；n：第幾次揮棒（預設 R.best） */
  function swing(R, n) {
    const fr = R.frames, out = { issues: [], good: [], angle: null, kind: null };
    const sw = R.swings && R.swings[n == null ? R.best : n];
    let dir = R.dir;
    // 擊球那一格：有找到揮棒就用它，不然用手最快的那一格
    const iC = sw ? sw.iContact : R.swing ? R.swing.iContact : -1;
    out.iContact = iC;
    if (sw && sw.ok) {
      out.angle = Math.round(sw.angle);
      out.kind = sw.angle < TH.chop ? 'chop' : sw.angle > TH.uppercut ? 'up' : sw.angle < 5 ? 'flat' : 'good';
      if (out.kind === 'chop') out.issues.push({ id: 'chop', lesson: '揮棒', text: '砍下去了，球棒要貼著來球線', why: '往下砍：球棒和球只碰到一下，容易打成滾地球' });
      else if (out.kind === 'up') out.issues.push({ id: 'up', lesson: '揮棒', text: '撈太多了，球棒不要往上撈', why: '往上撈：容易打成高飛球或揮空' });
      else if (out.kind === 'good') out.good.push('球棒貼著來球線，很好！');
      else out.good.push('揮棒接近水平，再稍微往上一點點更好');
    }
    // 預備姿勢：從擊球往回找，前腳還沒跨出去（最靠後面）、兩腳都踩在地上的那一格
    //（慢動作影片的時間被拉長，所以用「往回找到前一次揮棒為止」，不用秒數）
    if (iC < 0 || !fr[iC] || !fr[iC].kp) { out.noBody = true; return out; }
    const C = fr[iC].kp;
    const prevC = Math.max(-1, ...(R.swings || []).map(s => s.iContact).filter(i => i < iC - 10));
    const lo = Math.max(prevC + 10, iC - 360);
    const cand = [];
    for (let i = Math.max(0, lo); i < iC - 3; i++) {
      const f = fr[i]; if (!f.kp || !seen(f.kp, [27, 28], 0.4)) continue;
      if (Math.abs(f.kp[27][1] - f.kp[28][1]) < 0.15 * f.scale) cand.push(i);
    }
    if (!cand.length) { out.noStance = true; return out; }
    // 不知道投手在哪一邊（沒抓到球棒）→ 看哪一隻腳從最早的站姿跨出去最多
    if (!dir) { const A0 = fr[cand[0]].kp, m27 = C[27][0] - A0[27][0], m28 = C[28][0] - A0[28][0]; dir = Math.sign(Math.abs(m27) > Math.abs(m28) ? m27 : m28) || 1; }
    const fa = dir * (C[27][0] - C[28][0]) > 0 ? 27 : 28;           // 擊球時比較靠投手的是前腳
    // AI 有時會把左右腳弄反 → 不看左右，只看「比較靠投手的那隻腳」在哪
    const frontX = kp => Math.max(dir * kp[27][0], dir * kp[28][0]);
    let iS = cand[0];
    cand.forEach(i => { if (frontX(fr[i].kp) < frontX(fr[iS].kp)) iS = i; });
    const A = fr[iS].kp, T = fr[iS].scale;
    out.iStance = iS;
    // 前腳：比較靠投手那一隻
    const front = fa === 27 ? [23, 25, 27] : [24, 26, 28];
    const headF = dir * (C[0][0] - A[0][0]) / T, headD = (C[0][1] - A[0][1]) / T;
    const stride = (frontX(C) - frontX(A)) / T;
    const fk = angle(C[front[0]], C[front[1]], C[front[2]]);
    out.measure = { headF, headD, stride, frontKnee: fk };
    if (seen(A, [0]) && seen(C, [0]) && headF > TH.headFwd)
      out.issues.push({ id: 'head', lesson: '跨步', text: '頭和上半身衝出去了', why: '頭留在兩腳中間：頭往前跑，球看起來變快' });
    if (seen(A, [27, 28], 0.4) && seen(C, [27, 28], 0.4) && (stride > TH.stride || headD > TH.headDrop))
      out.issues.push({ id: 'stride', lesson: '跨步', text: '跨步太大了', why: '大約一個半腳掌長就好；跨太大，頭會上下晃' });
    if (seen(C, front, 0.4) && fk < TH.frontKnee)
      out.issues.push({ id: 'fknee', lesson: '跨步', text: '前膝軟掉了，前腳撐住', why: '前腳打直撐住，像煞車一樣' });
    if (!out.issues.some(x => x.id === 'head' || x.id === 'stride') && seen(A, [0]) && seen(C, [0]) && Math.abs(headD) < TH.headDrop / 2 && headF < TH.headFwd / 2)
      out.good.push('頭很穩，眼睛看得清楚');
    return out;
  }

  window.SwingCoach = { TH, stance, swing, angle };
})();
