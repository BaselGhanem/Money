/* Shared action launcher; uses the same guarded forms as the rest of Ratibi. */
(()=>{'use strict';
 const root=document.getElementById('quickFab'),main=document.getElementById('fabToggle'),more=document.getElementById('fabExpand'),menu=document.getElementById('fabMenu');
 if(!root||!main||!more||!menu)return;
 const app=document.getElementById('app');
 const actions=()=>Array.from(menu.querySelectorAll('button, a[href]'));
 let run=()=>{},gesture=null,timer=null,highlight=null,suppressUntil=0;
 const opened=()=>root.classList.contains('expanded');
 const usable=()=>!app.classList.contains('hidden')&&!document.body.classList.contains('menuOpen')&&!document.querySelector('.modal:not(.hidden)');
 function setHighlight(el){
  highlight?.classList.remove('fab-targeted');highlight=el;
  highlight?.classList.add('fab-targeted');
 }
 function open(focus=false){
  if(!usable()||opened())return;
  menu.hidden=false;root.classList.add('expanded');more.setAttribute('aria-expanded','true');main.setAttribute('aria-expanded','true');
  main.setAttribute('aria-label','اغلاق الاجراءات السريعة');more.setAttribute('aria-label','اغلاق الاختصارات');
  if(focus)actions()[0]?.focus({preventScroll:true});
 }
 function close(focus=false){
  if(!opened())return;
  root.classList.remove('expanded');menu.hidden=true;setHighlight(null);
  more.setAttribute('aria-expanded','false');main.setAttribute('aria-expanded','false');
  main.setAttribute('aria-label','حركة جديدة');more.setAttribute('aria-label','فتح الاختصارات');
  if(focus)main.focus({preventScroll:true});
 }
 function stop(){clearTimeout(timer);timer=null;gesture=null;root.classList.remove('fab-holding');setHighlight(null)}
 function hit(x,y){const el=document.elementFromPoint(x,y)?.closest('button, a[href]');return el&&menu.contains(el)?el:null}
 function action(id){if(!usable())return;close();run(id)}
 main.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||opened()||!usable())return;
  suppressUntil=0;
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY,held:false};
  main.setPointerCapture?.(e.pointerId);root.classList.add('fab-holding');
  timer=setTimeout(()=>{
   if(!gesture||!usable())return;
   gesture.held=true;root.classList.remove('fab-holding');open();
  },450);
 });
 main.addEventListener('pointermove',e=>{
  if(gesture?.id!==e.pointerId)return;
  if(gesture.held){setHighlight(hit(e.clientX,e.clientY));return}
  if(Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>12){
   clearTimeout(timer);timer=null;gesture.cancelled=true;root.classList.remove('fab-holding');
  }
 });
 main.addEventListener('pointerup',e=>{
  if(gesture?.id!==e.pointerId)return;
  const {held,cancelled}=gesture,choice=held?hit(e.clientX,e.clientY):null;
  if(held||cancelled)suppressUntil=performance.now()+650;
  stop();
  if(choice)choice.click();
 });
 main.addEventListener('pointercancel',stop);
 main.addEventListener('lostpointercapture',stop);
 main.addEventListener('contextmenu',e=>{e.preventDefault();if(!gesture&&!opened())open(true)});
 main.addEventListener('click',e=>{
  if(e.detail>0&&performance.now()<suppressUntil){e.preventDefault();return}
  if(!usable())return;
  if(opened())close(true);else action('transaction');
 });
 more.addEventListener('click',()=>opened()?close(true):open(true));
 main.addEventListener('keydown',e=>{if(e.key==='ArrowUp'||(e.key==='Enter'&&e.shiftKey)){e.preventDefault();open(true)}});
 menu.addEventListener('keydown',e=>{
  const list=actions(),index=list.indexOf(document.activeElement);
  let next;
  if(e.key==='ArrowDown')next=(index+1)%list.length;
  if(e.key==='ArrowUp')next=(index-1+list.length)%list.length;
  if(e.key==='Home')next=0;if(e.key==='End')next=list.length-1;
  if(next!==undefined){e.preventDefault();list[next]?.focus({preventScroll:true})}
 });
 menu.addEventListener('click',e=>{
  const button=e.target.closest('[data-fab-action]');
  if(button)action(button.dataset.fabAction);
  else if(e.target.closest('a[href]'))close(true);
 });
 document.addEventListener('pointerdown',e=>{if(opened()&&!root.contains(e.target))close()});
 document.addEventListener('focusin',e=>{if(opened()&&!root.contains(e.target))close()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&opened()){e.preventDefault();e.stopPropagation();close(true)}},true);
 window.addEventListener('salary:page',()=>{stop();close()});
 window.addEventListener('blur',()=>{stop();close()});
 window.SalaryQuickFab={connect(handler){run=handler;main.disabled=false;more.disabled=false},close};
})();
