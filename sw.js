/* 離線使用：有網路時一律拿最新版（順便存起來），沒網路才用存好的 */
const CACHE='baseball-v20';
const CORE=['./','index.html','m1-grip.html','m2-stance.html','m3-stride.html','m4-swing.html','m5-eyes.html','m6-sweetspot.html','m7-direction.html','m8-strategy.html','m9-pitch.html','m10-pitch-coach.html','lib/pitcher.js','pitcher-handbook.html','pitcher.html','p1-chain.html','p2-legs.html','p3-core.html','p4-shoulder.html','p5-phases.html','p6-bc5b.html','p7-bc1.html','p8-bc2.html','p9-shoulder.html','p10-program.html','p11-safety.html','p12-trouble.html','pitcher-record.html','lib/exfig.js','lib/exdata.js','lib/pcourse.js','lib/pcourse.css',
  'lib/deck.css','lib/deck.js','lib/mobile.js','lib/swing-detect.js','manifest.json','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))));self.clients.claim()});
const BIG=/\/lib\/ai\//;   // AI 模型很大又不會改：先用存好的
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET'||req.headers.has('range')||new URL(req.url).origin!==location.origin)return;
  const save=res=>{if(res.ok){const cp=res.clone();caches.open(CACHE).then(c=>c.put(req,cp))}return res};
  if(BIG.test(req.url)){e.respondWith(caches.match(req).then(r=>r||fetch(req).then(save)));return}
  e.respondWith(fetch(req,{cache:'no-cache'}).then(save).catch(()=>caches.match(req,{ignoreSearch:true})));
});
