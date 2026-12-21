/* 投手火柴人：投球六個動作的姿勢、在兩個姿勢之間平滑移動、畫成 SVG
   座標：寬 700、高 420 的畫面，地面在 GY，投手面向右邊（右邊＝本壘方向）
   關節：head 頭、neck 脖子、hip 屁股、bk/ba 後腳（軸心腳）膝蓋/腳踝、fk/fa 前腳（跨步腳）膝蓋/腳踝、
         el/hand 投球手手肘/手、ge/glove 手套手手肘/手套 */
const PGY=380;
const PPOSE={
  set:    {head:[250,118],neck:[250,150],hip:[250,250],bk:[244,316],ba:[242,380],fk:[266,316],fa:[272,380],el:[230,200],hand:[258,214],ge:[272,198],glove:[262,214]},
  lift:   {head:[244,116],neck:[244,148],hip:[244,248],bk:[240,314],ba:[240,380],fk:[312,222],fa:[292,292],el:[226,198],hand:[254,212],ge:[274,196],glove:[260,212]},
  stride: {head:[296,132],neck:[292,164],hip:[282,260],bk:[254,322],ba:[238,380],fk:[372,300],fa:[420,380],el:[236,172],hand:[184,140],ge:[342,160],glove:[392,164]},
  cock:   {head:[340,138],neck:[332,170],hip:[312,262],bk:[272,324],ba:[240,378],fk:[392,304],fa:[424,380],el:[290,158],hand:[280,98],ge:[372,170],glove:[388,202]},
  release:{head:[402,150],neck:[384,180],hip:[344,262],bk:[300,320],ba:[268,370],fk:[410,302],fa:[424,380],el:[428,152],hand:[470,136],ge:[356,214],glove:[336,236]},
  finish: {head:[442,214],neck:[416,232],hip:[362,272],bk:[318,290],ba:[272,252],fk:[410,316],fa:[424,380],el:[432,282],hand:[398,334],ge:[384,252],glove:[362,266]},
};
const PSEQ=['set','lift','stride','cock','release','finish'];
const plerp=(a,b,k)=>a+(b-a)*k;
function pBetween(na,nb,k){const A=PPOSE[na],B=PPOSE[nb],o={};for(const j in A)o[j]=[plerp(A[j][0],B[j][0],k),plerp(A[j][1],B[j][1],k)];return o}
/* u：0～5 的連續值（0＝set … 5＝finish） */
function pAt(u){u=Math.max(0,Math.min(PSEQ.length-1,u));const i=Math.min(PSEQ.length-2,Math.floor(u));return pBetween(PSEQ[i],PSEQ[i+1],u-i)}
const pease=k=>k<.5?2*k*k:1-2*(1-k)**2;

/* o.ball：false＝不畫手上的球；o.hl：要標亮的部位（'legs'、'hip'、'trunk'、'arm'、'hand'、'front'） */
function pitcherSVG(p,o={}){
  const hl=o.hl||[],C=k=>hl.includes(k)?'#E4572E':'#3B4252';
  const L=(a,b,w,c)=>`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
  const foot=(a,c)=>`<path d="M${a[0]-12} ${a[1]+2} h34" stroke="${c}" stroke-width="12" stroke-linecap="round"/>`;
  return `${L(p.hip,p.bk,15,C('legs'))}${L(p.bk,p.ba,15,C('legs'))}${foot(p.ba,'#222')}
    ${L(p.hip,p.fk,15,C(hl.includes('front')?'front':'legs'))}${L(p.fk,p.fa,15,C(hl.includes('front')?'front':'legs'))}${foot(p.fa,'#222')}
    ${L(p.neck,p.ge,10,'#5B6475')}${L(p.ge,p.glove,10,'#5B6475')}<circle cx="${p.glove[0]}" cy="${p.glove[1]}" r="15" fill="#8A5A2B"/>
    ${L(p.neck,p.hip,22,C(hl.includes('hip')||hl.includes('trunk')?'trunk':'x'))}
    ${hl.includes('hip')?`<circle cx="${p.hip[0]}" cy="${p.hip[1]}" r="17" fill="#E4572E"/>`:''}
    ${L(p.neck,p.el,11,C('arm'))}${L(p.el,p.hand,11,C(hl.includes('hand')?'hand':'arm'))}
    <circle cx="${p.hand[0]}" cy="${p.hand[1]}" r="10" fill="#F2C9A0"/>
    ${o.ball===false?'':`<circle cx="${p.hand[0]+6}" cy="${p.hand[1]-4}" r="9" fill="#fff" stroke="#D0263A" stroke-width="2.5"/>`}
    <circle cx="${p.head[0]}" cy="${p.head[1]}" r="27" fill="#3B4252"/>`;
}
/* 地面＋投手丘；o.plate：畫本壘方向文字 */
function moundSVG(o={}){
  return `<path d="M60 ${PGY} Q250 ${PGY-26} 470 ${PGY} Z" fill="#D9B98A"/>
    <rect x="0" y="${PGY}" width="700" height="40" fill="#E2CFA9"/><line x1="0" y1="${PGY}" x2="700" y2="${PGY}" stroke="#A8834D" stroke-width="4"/>
    <rect x="222" y="${PGY-16}" width="44" height="8" fill="#fff" stroke="#999"/>
    ${o.plate===false?'':`<text x="690" y="34" font-size="22" fill="#5A6272" text-anchor="end">本壘方向 →</text>`}`;
}
