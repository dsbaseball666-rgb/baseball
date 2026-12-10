/* 打擊動作檢查（配合每一課的內容）
 * 用 AI 找到的全身關節點（33 點：[x, y, 可見度]）檢查動作。
 * 拍攝位置：站在打者正前方（胸口那一側）3～4 公尺，頭到腳整個人入鏡。
 *
 * 每一個問題都標上是哪一課教的：
 *   摩擦力（握棒）　　　兩手靠在一起；收棒時兩手握好
 *   壓力（站姿）　　　　兩腳比肩膀寬一點、膝蓋微彎
 *   力與運動（跨步）　　重心在兩腳中間、跨步不要太大、頭和上半身留在後面、前腳撐住、先蓄力
 *   重力（揮棒水平線）　砍劈／撈球／貼著來球線
 *   光（看球）　　　　　頭穩、眼睛看到擊球點、兩眼平視
 *   聲音（收棒）　　　　揮過去收到肩膀後面、肚臍轉向投手、後腳跟抬起
 * 問題分兩種：bad＝確定做錯（會講出來）；tip＝小提醒（比較不準，只顯示、沒有大錯時才講）
 */
(function () {
  const LES = {
    grip:   { name: '摩擦力', tech: '握棒', page: 'm1-grip.html' },
    stance: { name: '壓力', tech: '站姿', page: 'm2-stance.html' },
    stride: { name: '力與運動', tech: '跨步與重心', page: 'm3-stride.html' },
    swing:  { name: '重力', tech: '揮棒水平線', page: 'm4-swing.html' },
    eyes:   { name: '光', tech: '看球', page: 'm5-eyes.html' },
    finish: { name: '聲音', tech: '收棒', page: 'm6-sweetspot.html' },
  };

  // 門檻集中放這裡，之後要調整比較方便（長度單位：軀幹長 T = 肩膀中心到屁股中心）
  const TH = {
    feetMin: 0.95, feetMax: 2.7,  // 兩腳距離是肩寬的幾倍（肩寬用 0.8T 估：身體轉側面時畫面上的肩寬會變很窄，不能直接量）
    kneeStraight: 173,            // 兩膝都大於這個角度 → 腿打直，沒有微彎
    handsApart: 0.45,             // 預備時兩手腕距離超過幾 T → 兩手分開握
    swingApart: 0.6,              // 揮棒擊球時兩手腕距離
    release: 0.9,                 // 收棒時兩手腕距離（一手放開）
    weightBack: 0.25,             // 擊球時屁股在兩腳之間的位置（0＝後腳、1＝前腳）：小於 → 重心留在後腳
    weightOver: 1.1,              //                                          大於 → 衝出前腳
    headFwd: 0.55, headDrop: 0.35, stride: 1.6, frontKnee: 135,
    turnAway: 0.15,               // 擊球時臉比預備時轉開多少 T（頭跟著轉、沒看擊球點）
    tilt: 30,                     // 兩眼連線歪幾度
    hipTurn: 0.8,                 // 收棒時髖的寬度 / 預備時：大於 → 髖沒轉
    chop: 0, uppercut: 15,
  };

  /* 所有檢查項目（首頁清單用） */
  const CHECKS = [
    ['grip', '兩手靠在一起握'], ['grip', '收棒時兩手握好，不要放開'],
    ['stance', '兩腳比肩膀寬一點'], ['stance', '膝蓋微彎'],
    ['stride', '擊球時重心在兩腳中間'], ['stride', '跨步不要太大'], ['stride', '頭和上半身留在後面'], ['stride', '前腳打直撐住'], ['stride', '跨步前先把重心放到後腳'],
    ['swing', '砍劈、撈球，還是貼著來球線'],
    ['eyes', '頭要穩'], ['eyes', '眼睛看到擊球點，頭不跟著轉'], ['eyes', '兩眼平視'],
    ['finish', '揮過去，收到肩膀後面'], ['finish', '肚臍轉向投手'], ['finish', '後腳跟抬起、腳尖點地'],
  ];

  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function angle(a, b, c) {   // 角 abc（度）
    const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
    const d = Math.hypot(...v1) * Math.hypot(...v2) || 1;
    return Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / d))) * 180 / Math.PI;
  }
  const seen = (kp, ids, v = 0.5) => ids.every(i => kp[i] && kp[i][2] >= v);
  const torsoOf = kp => dist(mid(kp[11], kp[12]), mid(kp[23], kp[24])) || 1;
  const item = (id, les, text, why, level = 'bad') => ({ id, les, level, lesson: LES[les].name, tech: LES[les].tech, page: LES[les].page, text, why });

  /* 站姿（站好不動時檢查）→ 問題清單 */
  function stance(kp) {
    if (!kp) return { ok: false, msg: '找不到打者', issues: [] };
    if (!seen(kp, [0, 11, 12, 23, 24], 0.5)) return { ok: false, msg: '看不到打者的上半身', issues: [] };
    if (!seen(kp, [25, 26, 27, 28], 0.4)) return { ok: false, msg: '腳沒有入鏡：往後退一點，頭到腳都要拍到', issues: [] };
    const torso = torsoOf(kp);
    const feet = Math.abs(kp[27][0] - kp[28][0]);
    const kL = angle(kp[23], kp[25], kp[27]), kR = angle(kp[24], kp[26], kp[28]);
    const r = feet / (0.8 * torso), issues = [];
    if (r < TH.feetMin) issues.push(item('narrow', 'stance', '兩腳再打開一點', '兩腳比肩膀寬一點，重心在兩腳中間才站得穩'));
    else if (r > TH.feetMax) issues.push(item('wide', 'stance', '腳張太開了', '腳太開，腰和髖轉不動，揮不快'));
    if (Math.min(kL, kR) > TH.kneeStraight) issues.push(item('knee', 'stance', '膝蓋微彎', '像要跳起來之前的樣子，隨時可以動'));
    const hands = seen(kp, [15, 16], 0.5) ? dist(kp[15], kp[16]) / torso : 0;
    if (hands > TH.handsApart) issues.push(item('hands', 'grip', '兩手靠在一起握', '兩手貼緊、中間不留縫，球棒才不會晃'));
    return { ok: true, issues, feetRatio: r, knees: [kL, kR], hands, torso };
  }

  /* 一次揮棒：用 SwingDetect 的結果檢查整個動作
   * R：analyse / analyseFrames 的回傳值；n：第幾次揮棒（預設 R.best）
   * 回傳 { issues(bad), tips, good, angle, kind, iStance, iContact, iFinish, measure } */
  function swing(R, n) {
    const fr = R.frames, out = { issues: [], tips: [], good: [], angle: null, kind: null, measure: {} };
    const bad = (...a) => out.issues.push(item(...a)), tip = (...a) => out.tips.push(item(...a, 'tip'));
    const sw = R.swings && R.swings[n == null ? R.best : n];
    let dir = R.dir;
    const iC = sw ? sw.iContact : R.swing ? R.swing.iContact : -1;
    out.iContact = iC;

    // ── 重力：揮棒角度
    if (sw && sw.ok) {
      out.angle = Math.round(sw.angle);
      out.kind = sw.angle < TH.chop ? 'chop' : sw.angle > TH.uppercut ? 'up' : sw.angle < 5 ? 'flat' : 'good';
      if (out.kind === 'chop') bad('chop', 'swing', '砍下去了，球棒要貼著來球線', '往下砍：球棒和球只碰到一下，容易打成滾地球');
      else if (out.kind === 'up') bad('up', 'swing', '撈太多了，球棒不要往上撈', '往上撈：容易打成高飛球或揮空');
      else if (out.kind === 'good') out.good.push('球棒貼著來球線');
      else out.good.push('揮棒接近水平，再稍微往上一點點更好');
    }
    if (iC < 0 || !fr[iC] || !fr[iC].kp) { out.noBody = true; return out; }
    const C = fr[iC].kp;

    // ── 找預備姿勢：從擊球往回找，前腳還沒跨出去（最靠後面）、兩腳都踩在地上的那一格
    //（慢動作影片的時間被拉長，所以用「往回找到前一次揮棒為止」，不用秒數）
    const prevC = Math.max(-1, ...(R.swings || []).map(s => s.iContact).filter(i => i < iC - 10));
    const lo = Math.max(prevC + 10, iC - 360, 0);
    const cand = [];
    for (let i = lo; i < iC - 3; i++) {
      const f = fr[i]; if (!f.kp || !seen(f.kp, [27, 28], 0.4)) continue;
      if (Math.abs(f.kp[27][1] - f.kp[28][1]) < 0.15 * f.scale) cand.push(i);
    }
    if (!cand.length) { out.noStance = true; return out; }
    // 不知道投手在哪一邊（沒抓到球棒）→ 看哪一隻腳從最早的站姿跨出去最多
    if (!dir) { const A0 = fr[cand[0]].kp, m27 = C[27][0] - A0[27][0], m28 = C[28][0] - A0[28][0]; dir = Math.sign(Math.abs(m27) > Math.abs(m28) ? m27 : m28) || 1; }
    // AI 有時會把左右腳弄反 → 不看左右，只看「比較靠投手的那隻腳」在哪
    const frontX = kp => Math.max(dir * kp[27][0], dir * kp[28][0]);
    const backX = kp => Math.min(dir * kp[27][0], dir * kp[28][0]);
    let iS = cand[0];
    cand.forEach(i => { if (frontX(fr[i].kp) < frontX(fr[iS].kp)) iS = i; });
    const A = fr[iS].kp, T = fr[iS].scale;
    out.iStance = iS;
    const fa = dir * (C[27][0] - C[28][0]) > 0 ? 27 : 28;
    const front = fa === 27 ? [23, 25, 27] : [24, 26, 28];

    // ── 找收棒：擊球後大約 1 秒內，手舉到最高的那一格（揮完收到肩膀上）
    //（慢動作影片：用擊球時手的速度估計放慢了幾倍，看的格數跟著加長）
    let iF = null;
    {
      const v = i => fr[i] && fr[i - 1] && fr[i].hands && fr[i - 1].hands ? dist(fr[i].hands, fr[i - 1].hands) / fr[i].scale : 0;
      let vp = 0; for (let i = Math.max(1, iC - 5); i <= Math.min(fr.length - 1, iC + 5); i++) vp = Math.max(vp, v(i));
      const slow = Math.max(1, Math.min(10, 0.35 / (vp || 0.35)));
      const nextA = Math.min(...(R.swings || []).map(s => s.a).filter(a => a > iC + 5), fr.length);
      const end = Math.min(fr.length - 1, nextA - 1, iC + Math.round(30 * slow));
      // 先找擊球後手最低的地方，再找之後手停下來前舉到最高的地方
      //（砍劈常常揮完手就停在腰下面，這樣才不會把「擊球前舉高的手」當成收棒）
      const ok = i => fr[i] && fr[i].kp && fr[i].hands && seen(fr[i].kp, [15, 16], 0.3);
      let iLow = null;
      for (let i = iC; i <= Math.min(end, iC + Math.round(12 * slow)); i++) if (ok(i) && (iLow == null || fr[i].hands[1] > fr[iLow].hands[1])) iLow = i;
      if (iLow != null) {
        let peak = 0; for (let i = iC; i <= iLow + 3 && i <= end; i++) peak = Math.max(peak, v(i));
        let still = 0;
        for (let i = iLow; i <= end; i++) {
          if (ok(i) && (iF == null || fr[i].hands[1] < fr[iF].hands[1])) iF = i;
          still = v(i) < 0.15 * peak ? still + 1 : 0;
          if (still >= Math.round(4 * slow) && i > iLow + 3 * slow) break;   // 手停下來了
        }
      }
      out.slow = slow;
    }
    out.iFinish = iF;

    const M = out.measure;
    const headF = dir * (C[0][0] - A[0][0]) / T, headD = (C[0][1] - A[0][1]) / T;
    const stride = (frontX(C) - frontX(A)) / T;
    const fk = angle(C[front[0]], C[front[1]], C[front[2]]);
    Object.assign(M, { headF, headD, stride, frontKnee: fk });

    // ── 摩擦力：擊球時兩手要在一起
    if (seen(C, [15, 16], 0.5)) {
      M.handsC = dist(C[15], C[16]) / T;
      if (M.handsC > TH.swingApart) bad('apart', 'grip', '揮棒時兩手分開了', '兩手靠在一起握，力量才傳得到球棒');
    }

    // ── 力與運動：擊球時重心（屁股）在兩腳之間的哪裡
    if (seen(C, [23, 24, 27, 28], 0.4)) {
      const span = frontX(C) - backX(C);
      if (span > 0.6 * T) {   // 兩腳前後要分得開才看得準（從投手方向拍時兩腳疊在一起）
        const w = (dir * (C[23][0] + C[24][0]) / 2 - backX(C)) / span; M.weight = w;
        if (w < TH.weightBack) bad('wback', 'stride', '重心留在後腳', '身體沒有往前，揮棒沒力，還容易往上撈');
        else if (w > TH.weightOver) bad('wover', 'stride', '重心衝出前腳了', '重心跑到兩腳外面，會站不穩、往前跌');
        else out.good.push('擊球時重心在兩腳中間');
      }
    }
    if (seen(A, [0]) && seen(C, [0]) && headF > TH.headFwd)
      bad('head', 'stride', '頭和上半身衝出去了', '頭留在兩腳中間：頭往前跑，球看起來變快');
    if (seen(A, [27, 28], 0.4) && seen(C, [27, 28], 0.4) && (stride > TH.stride || headD > TH.headDrop))
      bad('stride', 'stride', '跨步太大了', '大約一個半腳掌長就好；跨太大，頭會上下晃');
    if (seen(C, front, 0.4) && fk < TH.frontKnee)
      bad('fknee', 'stride', '前膝軟掉了，前腳撐住', '前腳打直撐住，像煞車一樣，身體才會停下來轉');
    // 蓄力：有跨步的時候，跨之前屁股應該先往後腳移一點（看不太準 → 小提醒）
    if (stride > 0.3 && seen(A, [23, 24], 0.5)) {
      const hx = i => dir * (fr[i].kp[23][0] + fr[i].kp[24][0]) / 2;
      let minH = hx(iS); for (let i = iS; i < iC; i++) if (fr[i].kp) minH = Math.min(minH, hx(i));
      M.load = (hx(iS) - minH) / T;
      if (M.load < 0.03) tip('load', 'stride', '跨步前，先把重心放到後腳', '像拉弓一樣先蓄力，跨出去才有力');
    }

    // ── 光：頭穩、眼睛看到擊球點、兩眼平視
    if (!out.issues.some(x => x.id === 'head' || x.id === 'stride') && seen(A, [0]) && seen(C, [0]) && Math.abs(headD) < TH.headDrop / 2 && headF < TH.headFwd / 2)
      out.good.push('頭很穩，眼睛看得清楚');
    const faceOff = kp => seen(kp, [0, 7, 8], 0.5) ? dir * (kp[0][0] - (kp[7][0] + kp[8][0]) / 2) / torsoOf(kp) : null;
    const fA = faceOff(A), fC = faceOff(C);
    if (fA != null && fC != null) {
      M.turnAway = fA - fC;
      if (M.turnAway > TH.turnAway && fC < 0.03) bad('pull', 'eyes', '頭跟著轉開了，眼睛要看著擊球點', '光走直線：頭一轉開，就看不到球碰到球棒');
    }
    if (seen(C, [2, 5], 0.6) && Math.abs(C[2][0] - C[5][0]) > 0.08 * T) {
      M.tilt = Math.abs(Math.atan2(C[2][1] - C[5][1], Math.abs(C[2][0] - C[5][0]))) * 180 / Math.PI;
      if (M.tilt > TH.tilt) tip('tilt', 'eyes', '頭歪了，兩眼平視', '兩眼平平的，看到的球才不會歪');
    }

    // ── 聲音（收棒）：揮過去收到肩膀後面、肚臍轉向投手、後腳跟抬起、兩手握好
    if (iF != null) {
      const F = fr[iF].kp, TF = fr[iF].scale;
      if (seen(F, [11, 12, 15, 16, 23, 24], 0.4)) {
        const hands = mid(F[15], F[16]), sh = mid(F[11], F[12]);
        M.finishY = (hands[1] - sh[1]) / TF;          // 手比肩膀低多少（負的＝比肩膀高）
        if (M.finishY > 0.45) bad('short', 'finish', '沒有揮過去，要收到肩膀後面', '碰到球不要停，繼續揮過去，力量才會全部給球');
        else out.good.push('收棒有收到肩膀後面');
        M.release = dist(F[15], F[16]) / TF;
        if (M.release > TH.release) tip('release', 'grip', '收棒時兩手握好，不要放開', '兩手握好、不要丟棒，注意安全');
      }
      // 預備時髖要看起來夠寬（胸口那一側拍）才看得出有沒有轉；從投手方向拍時髖本來就是側的 → 不檢查
      if (seen(A, [23, 24], 0.5) && seen(F, [23, 24], 0.5) && Math.abs(A[23][0] - A[24][0]) / T > 0.35) {
        M.hipTurn = (Math.abs(F[23][0] - F[24][0]) / TF) / (Math.abs(A[23][0] - A[24][0]) / T || 1);
        if (M.hipTurn > TH.hipTurn) tip('hip', 'finish', '髖沒有轉，肚臍要轉向投手', '前腳撐住、髖一轉，球棒才甩得出去');
      }
      const bk = dir * (F[27][0] - F[28][0]) > 0 ? [28, 30, 32] : [27, 29, 31];   // 後腳：腳踝、腳跟、腳尖
      if (seen(F, bk, 0.5)) {
        M.heelUp = (F[bk[2]][1] - F[bk[1]][1]) / TF;
        if (M.heelUp < 0.02) tip('heel', 'finish', '後腳跟抬起來、腳尖點地', '後腳跟著轉，髖才轉得過去');
      }
    }
    return out;
  }

  window.SwingCoach = { TH, LES, CHECKS, stance, swing, angle };
})();
