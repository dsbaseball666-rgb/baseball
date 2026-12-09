/* 棒球打擊教學：平板／手機支援
   - 左右滑動換頁、按鈕放大、拉桿好拖
   - 手機直拿時提示「請轉橫」
   - 全螢幕按鈕、加入主畫面後可離線使用（Service Worker） */
(function(){
  const touch=matchMedia('(pointer:coarse)').matches||'ontouchstart' in window;
  const root=document.documentElement;
  if(touch)root.classList.add('touch');

  const css=`
  html,body{position:fixed;inset:0;margin:0;touch-action:manipulation;-webkit-tap-highlight-color:transparent;-webkit-text-size-adjust:100%}
  body{overscroll-behavior:none}
  html.touch #help,html.touch .help{display:none}
  html.touch #nav{gap:14px;bottom:14px;right:18px}
  html.touch #nav button{font-size:34px!important;padding:8px 24px!important;border-width:3px!important;background:#fff!important;color:#1B2230!important;border-radius:14px!important}
  html.touch #nav span{font-size:30px}
  html.touch input[type=range]{-webkit-appearance:none;appearance:none;height:60px;background:transparent}
  html.touch input[type=range]::-webkit-slider-runnable-track{height:14px;background:#C9D6EE;border-radius:7px}
  html.touch input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:54px;height:54px;margin-top:-20px;border-radius:50%;background:#1F63D6;border:5px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.35)}
  html.touch input[type=range]::-moz-range-track{height:14px;background:#C9D6EE;border-radius:7px}
  html.touch input[type=range]::-moz-range-thumb{width:46px;height:46px;border-radius:50%;background:#1F63D6;border:5px solid #fff}
  #rotateHint{position:fixed;inset:0;z-index:999;background:#1a1d23;color:#fff;display:none;flex-direction:column;align-items:center;justify-content:center;gap:18px;text-align:center;font:700 22px "Microsoft JhengHei","Noto Sans TC","PingFang TC",sans-serif}
  #rotateHint .ic{font-size:70px;animation:rh 1.8s infinite}
  #rotateHint button{font:inherit;font-size:18px;color:#ccc;background:none;border:2px solid #555;border-radius:10px;padding:6px 16px}
  @keyframes rh{0%,30%{transform:rotate(0)}60%,100%{transform:rotate(-90deg)}}
  @media (orientation:portrait) and (max-width:620px){html.touch:not(.keepPortrait) #rotateHint{display:flex}}`;
  const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);

  addEventListener('DOMContentLoaded',()=>{
    /* 直拿提示 */
    const rh=document.createElement('div');rh.id='rotateHint';
    rh.innerHTML='<div class="ic">📱</div><div>請把手機<b>轉成橫的</b><br>畫面會比較大</div><button>直接看</button>';
    rh.querySelector('button').onclick=()=>root.classList.add('keepPortrait');
    document.body.appendChild(rh);

    /* 全螢幕按鈕（iPhone 不支援，改用「加入主畫面」） */
    const nav=document.getElementById('nav');
    if(nav&&root.requestFullscreen){
      const b=document.createElement('button');b.id='fsBtn';b.textContent='⛶';b.title='全螢幕';
      b.onclick=()=>document.fullscreenElement?document.exitFullscreen():root.requestFullscreen().catch(()=>{});
      nav.insertBefore(b,nav.firstChild);
    }
  });

  /* 轉向後重新縮放 */
  addEventListener('orientationchange',()=>setTimeout(()=>dispatchEvent(new Event('resize')),300));

  /* 左右滑動換頁（在按鈕、拉桿、畫布、互動圖上不算） */
  const SKIP='input,button,label,select,textarea,canvas,video,a,.noswipe,#rtBox,#bat5,#cv,#media';
  let sx=null,sy=0,t0=0;
  addEventListener('touchstart',e=>{
    if(e.touches.length!==1||e.target.closest(SKIP)){sx=null;return}
    sx=e.touches[0].clientX;sy=e.touches[0].clientY;t0=Date.now();
  },{passive:true});
  addEventListener('touchend',e=>{
    if(sx===null)return;const t=e.changedTouches[0],dx=t.clientX-sx,dy=t.clientY-sy;sx=null;
    if(Math.abs(dx)<60||Math.abs(dx)<Math.abs(dy)*1.5||Date.now()-t0>900)return;
    const fwd=dx<0;
    if(typeof Deck!=='undefined'&&Deck.slides&&Deck.slides.length){fwd?Deck.next():Deck.prev()}
    else if(typeof next==='function'&&typeof prev==='function'){fwd?next():prev()}
  },{passive:true});

  /* 離線使用：放在網站上時才啟用 */
  if('serviceWorker' in navigator&&location.protocol.startsWith('http'))
    addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
})();
