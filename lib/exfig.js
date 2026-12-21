/* BC 動作圖鑑：示範火柴人（側面或正面示意）＋ 動作頁產生器
   座標：700×420，地面 y=380。關節：head 頭、neck 頸、hip 髖；
   a＝靠近觀看者的手腳（深色）、b＝另一邊的手腳（淺色）：aE/aH 手肘/手、aK/aF 膝/腳 */
const EGY=380;
const exLerp=(A,B,k)=>{const o={};for(const j in A)o[j]=[A[j][0]+(B[j][0]-A[j][0])*k,A[j][1]+(B[j][1]-A[j][1])*k];return o};
const exEase=k=>k<.5?2*k*k:1-2*(1-k)**2;
function exBody(p){
  const L=(a,b,w,c)=>`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
  const far='#A3AAB8',near='#3B4252';
  return L(p.neck,p.bE,10,far)+L(p.bE,p.bH,10,far)+`<circle cx="${p.bH[0]}" cy="${p.bH[1]}" r="8" fill="#E9C8A4"/>`+
    L(p.hip,p.bK,14,far)+L(p.bK,p.bF,14,far)+`<circle cx="${p.bF[0]}" cy="${p.bF[1]}" r="9" fill="${far}"/>`+
    L(p.neck,p.hip,22,'#1D4472')+
    L(p.hip,p.aK,14,near)+L(p.aK,p.aF,14,near)+`<circle cx="${p.aF[0]}" cy="${p.aF[1]}" r="9" fill="#222"/>`+
    L(p.neck,p.aE,11,near)+L(p.aE,p.aH,11,near)+`<circle cx="${p.aH[0]}" cy="${p.aH[1]}" r="9" fill="#F2C9A0"/>`+
    `<circle cx="${p.head[0]}" cy="${p.head[1]}" r="26" fill="#3B4252"/>`;
}
/* 道具 */
const PR={
  floor:()=>`<rect x="0" y="${EGY}" width="700" height="40" fill="#E6E1D6"/><line x1="0" y1="${EGY}" x2="700" y2="${EGY}" stroke="#B9AE98" stroke-width="3"/>`,
  mat:()=>`<rect x="70" y="${EGY-6}" width="560" height="10" rx="5" fill="#7FA7D9"/>`,
  band:(a,b)=>`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#F07F1D" stroke-width="6" stroke-linecap="round"/>`,
  anchor:(a)=>`<rect x="${a[0]-14}" y="${a[1]-120}" width="28" height="${EGY-a[1]+120}" fill="#8A8F99"/><circle cx="${a[0]}" cy="${a[1]}" r="9" fill="#F07F1D"/>`,
  stick:(a,b)=>`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#A86B32" stroke-width="9" stroke-linecap="round"/>`,
  ball:(c)=>`<circle cx="${c[0]}" cy="${c[1]}" r="24" fill="#8A5A2B" stroke="#5E3B1A" stroke-width="3"/>`,
  bag:(c,ang,len=170,slosh=0)=>{const w=len/2;return `<g transform="translate(${c[0]} ${c[1]}) rotate(${ang})"><rect x="${-w}" y="-19" width="${len}" height="38" rx="19" fill="#BFDDF5" stroke="#3C8CDC" stroke-width="4"/>
    <path d="M${-w+12} ${4+slosh*8} Q${-w/2} ${-6+slosh*14} 0 ${4-slosh*6} T${w-12} ${4-slosh*10} L${w-12} 14 L${-w+12} 14 Z" fill="#3C8CDC" opacity=".75"/></g>`},
  box:(x,w=120,h=60)=>`<rect x="${x}" y="${EGY-h}" width="${w}" height="${h}" fill="#C9B38A" stroke="#8E774E" stroke-width="3"/>`,
  wall:(x)=>`<rect x="${x}" y="40" width="40" height="${EGY-40}" fill="#C8CDD6"/>`,
  arrow:(a,b,c='#F07F1D',id='exA')=>`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${c}" stroke-width="7" marker-end="url(#${id})"/>`,
  txt:(x,y,t,c='#1D4472',anchor='middle')=>`<text class="halo" x="${x}" y="${y}" font-size="24" font-weight="900" fill="${c}" text-anchor="${anchor}">${t}</text>`,
};
/* 動畫：停在 A → 到 B → 停在 B → 回 A；arc：移動時往上跳的高度 */
function exFrame(ex,t){
  let k,moving=false;
  if(t<.15)k=0;else if(t<.5){k=exEase((t-.15)/.35);moving=true}else if(t<.68)k=1;else{k=1-exEase((t-.68)/.32);moving=true}
  let p=exLerp(ex.A,ex.B,k);
  if(ex.arc&&moving){const up=Math.sin(Math.PI*k)*ex.arc;p=Object.fromEntries(Object.entries(p).map(([j,v])=>[j,[v[0],v[1]-up]]))}
  return {p,k};
}
function exDraw(svg,ex,t){
  const {p,k}=exFrame(ex,t);
  svg.innerHTML=`<defs><marker id="exA" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L10 5L0 10z" fill="#F07F1D"/></marker>
    <marker id="exR" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L10 5L0 10z" fill="#D0263A"/></marker></defs>`+
    PR.floor()+(ex.mat?PR.mat():'')+(ex.under?ex.under(p,k):'')+exBody(p)+(ex.over?ex.over(p,k):'')+
    (ex.view?`<text x="690" y="30" font-size="20" fill="#8A8F99" text-anchor="end">${ex.view}</text>`:'');
}
const exLoops=new Map();
function exPlay(svg,ex,ms=3600){
  cancelAnimationFrame(exLoops.get(svg));let t0=null;
  const f=ts=>{if(t0===null)t0=ts;exDraw(svg,ex,((ts-t0)/ms)%1);if(svg.closest('.slide.active'))exLoops.set(svg,requestAnimationFrame(f))};
  exLoops.set(svg,requestAnimationFrame(f));
}

/* 動作頁：把 EX 陣列裡的每個動作，填進對應的 <section class="slide exs"> */
function buildExSlides(EX){
  const secs=[...document.querySelectorAll('section.exs')];
  secs.forEach((sl,i)=>{const e=EX[i];if(!e)return;sl.dataset.steps=3;
    sl.innerHTML=`<div class="tag">${e.tag}</div>
    <h2 class="exh"><span class="code">${e.code}</span>${e.name}<small>${e.en||''}</small></h2>
    <div class="exg">
      <div class="exfig"><svg viewBox="0 0 700 420"></svg>
        <div class="note">✏️ 示意動畫　📷 示範照片位置：待補本隊選手示範照片</div>
        <div class="mus">${e.mus.map(m=>`<span class="pill">${m}</span>`).join('')}</div></div>
      <div class="exi">
        <div><b class="lb">訓練目的</b>${e.goal}</div>
        <div class="step" data-s="1"><b class="lb">正確動作</b><ol>${e.steps.map(s=>`<li>${s}</li>`).join('')}</ol></div>
        <div class="step err" data-s="2"><b class="lb" style="color:var(--bad)">✗ 常見錯誤</b>${e.err.map(s=>`<div>${s}</div>`).join('')}</div>
        <div class="step why2" data-s="3"><b class="lb" style="color:#A9530A">⚾ 投手為什麼要練</b>${e.why}<div class="dose">參考量：${e.dose}</div></div>
      </div>
    </div>`;
  });
  return secs;
}
