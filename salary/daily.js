(()=>{`use strict`;
const home=document.getElementById(`dashboardPage`);
const section=document.getElementById(`dailyInsights`);
if(section){
  const period=section.querySelector(`#recentList`);
  const closePeriodMenus=except=>period?.querySelectorAll(`.periodActions[open]`).forEach(menu=>{if(menu!==except)menu.open=false});
  period?.addEventListener(`toggle`,event=>{if(event.target.matches(`.periodActions[open]`))closePeriodMenus(event.target)},true);
  document.addEventListener(`click`,event=>{if(!event.target.closest(`#recentList .periodActions`))closePeriodMenus()});
  period?.addEventListener(`keydown`,event=>{
    if(event.key!==`Escape`)return;
    const menu=event.target.closest(`.periodActions[open]`);
    if(menu){menu.open=false;menu.querySelector(`summary`)?.focus();event.stopPropagation()}
  });
  section.querySelector(`.insightsJump`)?.addEventListener(`click`,event=>{
    const link=event.target.closest(`a[href^="#"]`);
    if(!link||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const destination=document.getElementById(link.hash.slice(1));
    if(!destination||!section.contains(destination))return;
    event.preventDefault();
    destination.focus({preventScroll:true});
    destination.scrollIntoView({block:`start`,behavior:`instant`});
  });
}else{
  const insights=document.createElement(`details`);insights.className=`dailyInsights`;
  insights.innerHTML=`<summary>التحليلات والالتزامات وإدارة حساباتك</summary><div></div>`;
  [...home.children].filter(node=>node.id!==`dailyHome`).forEach(node=>insights.lastElementChild.append(node));
  home.append(insights);
}
const form=document.getElementById(`transactionForm`);
// Only adapt legacy editors; the current editor owns its layout and details.
if(form&&!form.classList.contains(`te-editor`)&&!form.querySelector(`#transactionDetails`)){
const grid=form.querySelector(`.formGrid`),details=document.createElement(`details`);details.id=`transactionDetails`;details.className=`dailyDetails full`;details.innerHTML=`<summary>تفاصيل إضافية · التصنيف والتكرار والملاحظات</summary><div class="formGrid"></div>`;for(const id of [`transactionCategory`,`transactionRecurring`,`transactionNotes`]){const node=document.getElementById(id).closest(`label`);details.lastElementChild.append(node)}grid.append(details);
const amount=document.getElementById(`transactionAmount`).closest(`label`),name=document.getElementById(`transactionName`).closest(`label`),kinds=grid.querySelector(`.transactionKind`);grid.prepend(grid.querySelector(`.movementDateTime`),amount,name,kinds);amount.classList.add(`full`);name.classList.add(`full`);
document.getElementById(`transactionForm`).addEventListener(`invalid`,event=>{if(details.contains(event.target))details.open=true},true);
}
const accounts=document.querySelector(`#nav [data-page="accounts"]`),reports=document.querySelector(`#nav [data-page="reports"]`);accounts?.classList.remove(`secondaryNav`);reports?.classList.add(`secondaryNav`);const homeLink=document.querySelector(`#nav [data-page="dashboard"] span:last-child`);if(homeLink)homeLink.textContent=`اليوم`;
})();