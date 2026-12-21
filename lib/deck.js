/* 棒球打擊教學：共用投影片控制（換頁、分段顯示、測驗、繪圖小工具）
   用法：頁面放 <div id="stage"> 與多個 <section class="slide" data-steps="N">，
   再設定 Deck.onEnter[頁] / Deck.onStep[頁]，最後呼叫 Deck.start()。 */
const $=s=>document.querySelector(s);
const rad=d=>d*Math.PI/180;
const pt=(c,a,r)=>[c[0]+r*Math.cos(rad(a)),c[1]+r*Math.sin(rad(a))];   // a：螢幕角度，0＝右、-90＝上
const P=p=>p[0].toFixed(1)+' '+p[1].toFixed(1);
const lerp=(a,b,k)=>a+(b-a)*k;
function arcD(c,r,a1,a2){return `M${P(pt(c,a1,r))} A${r} ${r} 0 0 ${a2>a1?1:0} ${P(pt(c,a2,r))}`}
const marker=(id,col)=>`<marker id="${id}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto"><path d="M0 0L10 5L0 10z" fill="${col}"/></marker>`;
function vis(root,cls,on){root.querySelectorAll('.'+cls).forEach(e=>e.style.opacity=on?1:0)}

/* 測驗：點選項或按下一步揭曉 */
function reveal(g){g.querySelectorAll('.opt').forEach(o=>o.classList.add(o.dataset.ok==='1'?'right':'wrong'))}
function unreveal(g){g.querySelectorAll('.opt').forEach(o=>o.classList.remove('right','wrong'))}

const Deck={
  onEnter:{},onStep:{},keyHook:null,cur:0,step:0,slides:[],
  quiz(i){return s=>this.slides[i].querySelectorAll('.qgroup').forEach((g,j)=>s>=j+1?reveal(g):unreveal(g))},
  applyStep(){
    const sl=this.slides[this.cur];
    sl.querySelectorAll('.step').forEach(el=>el.classList.toggle('on',+el.dataset.s<=this.step));
    this.onStep[this.cur]&&this.onStep[this.cur](this.step);
  },
  go(i){
    i=Math.max(0,Math.min(this.slides.length-1,i));
    this.slides[this.cur].classList.remove('active');this.cur=i;this.step=0;this.slides[i].classList.add('active');
    this.onEnter[i]&&this.onEnter[i]();this.applyStep();
    $('#page').textContent=`${i+1} / ${this.slides.length}`;
  },
  next(){const max=+this.slides[this.cur].dataset.steps||0;if(this.step<max){this.step++;this.applyStep()}else this.go(this.cur+1)},
  prev(){if(this.step>0){this.step--;this.applyStep()}else this.go(this.cur-1)},
  start(){
    const stage=$('#stage');
    const fit=()=>stage.style.transform=`scale(${Math.min(document.documentElement.clientWidth/1600,document.documentElement.clientHeight/900)})`;
    addEventListener('resize',fit);fit();
    stage.addEventListener('scroll',()=>{stage.scrollLeft=0;stage.scrollTop=0});
    this.slides=[...document.querySelectorAll('.slide')];
    document.querySelectorAll('.qgroup').forEach(g=>g.querySelectorAll('.opt').forEach(o=>o.onclick=()=>reveal(g)));
    $('#nextBtn').onclick=()=>this.next();
    $('#prevBtn').onclick=()=>this.prev();
    $('#homeBtn').onclick=()=>location.href=this.home||'index.html';
    addEventListener('keydown',e=>{
      if(this.keyHook&&this.keyHook(e))return;
      if(e.target.tagName==='INPUT'&&e.key.startsWith('Arrow'))return;
      if(['ArrowRight','PageDown',' ','Enter'].includes(e.key)){e.preventDefault();this.next()}
      else if(['ArrowLeft','PageUp','Backspace'].includes(e.key)){e.preventDefault();this.prev()}
      else if(e.key==='f'||e.key==='F'){document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()}
      else if(e.key==='Home')this.go(0);
    });
    this.go(0);
  }
};
