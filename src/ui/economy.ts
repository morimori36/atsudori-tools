import type {Masterdata} from '../data/catalog/model';
import type {Collection} from '../storage/collection';
import type {TrainingSettingsStore} from '../storage/training-settings';
import {defaultSupplyConditions} from '../domain/economy/model';
import {defaultStarBudgetScenario} from '../domain/star-budget/model';
import type {PassPlan,ProductId} from '../domain/star-budget/model';
import {defaultSealBudgetScenario} from '../domain/seal-budget/model';
import {monthlyLimit} from '../domain/exchanges';
import {createResourceSimulation} from '../app/resources';
import type {ResourceResult} from '../app/resources';
import {trainingSettingsMarkup} from './training-settings';
import {escape as esc} from './collection-card';
import {num,monthlyResults,materialResults,weeklyResults} from './resource-results';

const check=(name:string,label:string,on:boolean,disabled=false)=>`<label class="resource-check"><input name="${name}" type="checkbox" ${disabled?'disabled':''} ${on?'checked':''}><span>${label}</span></label>`;
const field=(name:string,label:string,value?:number|null)=>`<label class="resource-field">${esc(label)}<input name="${name}" inputmode="numeric" type="text" value="${value??''}" placeholder="未設定"></label>`;
function controls(master:Masterdata,c:Collection) {
  const star=c.starBudgetScenario??defaultStarBudgetScenario(),seal=c.sealBudgetScenario??defaultSealBudgetScenario();
  const supply=c.supplyConditions??defaultSupplyConditions();
  const scores=new Set(master.supplyDefinition?.lives.filter(l=>l.mode==='play').map(l=>l.scoreRank));
  if(supply.scoreRank)scores.add(supply.scoreRank);
  const draws=(name:'paid'|'event',label:string)=>`<label class="resource-field">${label}<select name="${name}">${[0,1,2].map(i=>`<option value="${i}" ${(seal[name]??0)===i?'selected':''}>${i}回 / 日</option>`).join('')}</select></label>`;
  return `<h2>購入と支出</h2>
    ${check('eventPremium','イベントミッション Premium',star.eventPremium)}
    ${check('seasonPremium','シーズンミッション Premium',star.seasonPremium)}
    <details open data-controls="seal-budget"><summary>ガチャ・シール交換</summary>
    ${master.sealBudgetDefinition?`${check('cm','CMガチャ',seal.cm)}${check('pass','パスガチャ無料分',seal.pass)}${check('eventFree','イベントガチャ無料分<small>Premium特典。ガチャPtは付与されません。</small>',!!seal.eventFree)}
    ${draws('paid','通常の有償ガチャ')}${draws('event','イベント有償ガチャ')}
    <h3>シール交換 ／ 月</h3>
    ${master.sealBudgetDefinition.products.map(p=>{
      const max=monthlyLimit(p),on=seal.selectedProducts.includes(p.id);
      const count=on?(seal.partialExchanges?.find(e=>e.id===p.id)?.count??max):0;
      const label=esc(p.name)+`<small>${p.receipt?'受取 '+num(p.receipt.quantity)+' ／ ':''}${p.tiers.map(t=>num(t.sealCost)+'シール × '+num(t.monthlyLimit)+'回').join(' ＋ ')}</small>`;
      return `<div class="exchange-row">${check('seal-'+p.id,label,on,max===0&&!on)}
        ${max!==null&&max>1?`<label class="exchange-count" ${on?'':'hidden'}><input type="text" inputmode="numeric" aria-label="${esc(p.name)}の交換回数" name="count-${p.id}" value="${count}" data-max="${max}"> / ${num(max)}回</label>`:''}
        <small data-cost="${p.id}"></small></div>`;
    }).join('')}`:'シール予算定義を含むマスタを登録してください。'}</details>
    <details data-controls="star-budget"><summary>スター交換 ／ 週</summary>
    ${master.starBudgetDefinition?.products.map(p=>`<div class="exchange-row">${check('star-'+p.id,esc(p.name)+`<small>${p.receipt?'受取 '+num(p.receipt.quantity)+' ／ ':''}${p.tiers.map(t=>num(t.starCost.value)+'スター × '+num(t.weeklyLimit.value)+'回').join(' ＋ ')}</small>`,star.selectedProducts.includes(p.id))}
      <small data-weekly="${p.id}"></small></div>`).join('')??'スター予算定義を含むマスタを登録してください。'}</details>
    <details data-controls="economy"><summary>ランク・イベント・日常供給</summary>
    ${field('rank','T.G.Wランク',c.tgwRank)}${field('story','ストーリー付きイベント（%）',star.storyEventPercent)}
    ${field('lb','LB消費量 / 日',supply.lbPerDay)}
    <label class="resource-field">スコアランク<select name="scoreRank"><option value="">未設定</option>${[...scores].map(r=>`<option ${supply.scoreRank===r?'selected':''}>${esc(r)}</option>`).join('')}</select></label>
    ${master.bands.map(b=>field('band-'+b.id,b.name+' 練習Lv',supply.studioLevels.find(x=>x.bandId===b.id)?.level)).join('')}</details>`;
}

type Draft=Map<string,string|boolean>;
/** Apply only touched controls, retaining omitted fields and unrelated updates. */
export function applyResourceDraft(master:Masterdata,collection:Collection,draft:Draft) {
  const next={...collection};
  for(const [key,value] of draft){
    const integer=(min:number,max=Number.MAX_SAFE_INTEGER)=>{
      if(!/^\d+$/.test(String(value))||Number(value)<min||Number(value)>max||!Number.isSafeInteger(+value))
        throw Error(max===Number.MAX_SAFE_INTEGER?min+'以上の整数を入力してください。':'0〜'+max+'の整数を入力してください。');
      return Number(value);
    };
    if(key==='rank'){
      if(value==='')delete next.tgwRank;else next.tgwRank=integer(1);
    }else if(key==='lb'||key==='scoreRank'||key.startsWith('band-')){
      const s=next.supplyConditions=structuredClone(next.supplyConditions??defaultSupplyConditions());
      if(key==='lb')s.lbPerDay=integer(0);
      else if(key==='scoreRank')s.scoreRank=String(value)||null;
      else {
        const bandId=Number(key.slice(5));
        s.studioLevels=s.studioLevels.filter(b=>b.bandId!==bandId);
        if(value!==''){
          const level=integer(1);
          if(!master.supplyDefinition?.studios.some(b=>b.bandId===bandId&&b.level===level))throw Error('指定した練習Lvの報酬定義がありません。');
          s.studioLevels.push({bandId,level});
        }
      }
    }else if(key.startsWith('star-')||['story','eventPremium','seasonPremium','passPlan'].includes(key)){
      const s=next.starBudgetScenario={...(next.starBudgetScenario??defaultStarBudgetScenario())};
      if(key==='story')s.storyEventPercent=value===''?null:integer(0,100);
      else if(key==='eventPremium'||key==='seasonPremium')s[key]=!!value;
      else if(key==='passPlan')s.passPlan=value as PassPlan;
      else {
        const id=key.slice(5) as ProductId;
        s.selectedProducts=s.selectedProducts.filter(p=>p!==id);
        if(value)s.selectedProducts.push(id);
      }
    }else{
      const s=next.sealBudgetScenario={...(next.sealBudgetScenario??defaultSealBudgetScenario())};
      if(key==='cm'||key==='pass'||key==='eventFree')s[key]=!!value;
      else if(key==='event'||key==='paid')s[key]=integer(0,2) as 0|1|2;
      else {
        const id=key.slice(key.indexOf('-')+1);
        const p=master.sealBudgetDefinition!.products.find(p=>p.id===id)!;
        const max=monthlyLimit(p);
        const count=key.startsWith('count-')?integer(0,max!):value?max:0;
        s.selectedProducts=s.selectedProducts.filter(p=>p!==id);
        const partial=s.partialExchanges?.filter(e=>e.id!==id)??[];
        if(count!==0)s.selectedProducts.push(id);
        if(count!==null&&count>0&&count!==max)partial.push({id,count});
        if(partial.length)s.partialExchanges=partial;else delete s.partialExchanges;
      }
    }
  }
  return next;
}

export function createEconomyView(
  context:()=>{master:Masterdata;collection:Collection;protected:boolean;message:string},
  persist:(next:Collection)=>boolean,training:TrainingSettingsStore,changed:()=>void,
){
  const draft:Draft=new Map();
  const previous:Draft=new Map();
  let message='';
  function clearDraft(){draft.clear();previous.clear();message='';}
  function mount(host:HTMLElement){
    const state=context(),{master,collection}=state;
    host.innerHTML=`<div class="resource-layout">
      <form class="resource-controls panel" novalidate><fieldset ${state.protected?'disabled':''}>${controls(master,collection)}</fieldset></form>
      <div class="resource-output">
        <p role="status" class="resource-message"></p><button type="button" class="secondary" data-retry hidden>保存を再試行</button>
        <section class="panel" data-monthly></section>
        <section class="panel" data-materials></section>
        <details class="panel" data-goals><summary>共通育成条件</summary>${trainingSettingsMarkup(training)}</details>
        <section class="panel" data-week></section>
      </div></div>`;
    const form=host.querySelector('form')!;
    const status=host.querySelector<HTMLElement>('[role=status]')!;
    const control=(key:string)=>form.elements.namedItem(key) as HTMLInputElement|null;
    const read=(el:HTMLInputElement)=>el.type==='checkbox'?el.checked:el.value;
    const baseline:Draft=new Map();
    function remember(){
      for(const el of form.querySelectorAll<HTMLInputElement>('input,select'))baseline.set(el.name,read(el));
    }
    remember();
    const retry=host.querySelector<HTMLButtonElement>('[data-retry]')!;
    retry.onclick=()=>commit();
    const fieldLabel=(name:string)=>{
      if(name==='passPlan')return 'パス '+String(draft.get(name));
      const field=control(name);
      const label=field?.closest('label');
      return field?.getAttribute('aria-label')||label?.querySelector('span')?.firstChild?.textContent
        ||label?.firstChild?.textContent?.trim()||name;
    };
    const feedback=()=>{
      retry.hidden=state.protected||!draft.size;
      const pending=draft.size?' 未反映の入力があります（'+[...draft.keys()].map(fieldLabel).join('、')+'）。結果は変更前の条件です。':'';
      status.textContent=state.protected?'保存データを保護しています。JSON Import / Exportで復旧してください。':(message||context().message)+pending;
      status.classList.toggle('danger',!!message);
      changed();
    };
    function display(r:ResourceResult){
      const opened=new Set([...host.querySelectorAll<HTMLDetailsElement>('details[open][data-key]')].map(el=>el.dataset.key));
      const focus=host.querySelector<HTMLElement>('[data-plan]:focus')?.dataset.plan;
      host.querySelector('[data-monthly]')!.innerHTML=monthlyResults(r);
      host.querySelector('[data-materials]')!.innerHTML=materialResults(r);
      host.querySelector('[data-week]')!.innerHTML=weeklyResults(r);
      host.querySelectorAll<HTMLDetailsElement>('details[data-key]').forEach(el=>el.open=opened.has(el.dataset.key));
      for(const el of host.querySelectorAll<HTMLButtonElement>('[data-plan]')){
        el.onclick=()=>{
          const detail=host.querySelector<HTMLDetailsElement>('[data-key=plan]')!;
          detail.open=true;
          draft.set('passPlan',el.dataset.plan!);commit();
        };
        if(el.dataset.plan===focus)el.focus({preventScroll:true});
      }
      for(const el of form.querySelectorAll<HTMLElement>('[data-weekly]')){
        const row=r.weekly!.products.find(p=>p.id===el.dataset.weekly)!;
        el.textContent={off:'',locked:'未解放',unknown:'解放条件が未確認',unlocked:num(row.value)+' スター / 週'}[row.availability];
      }
      const expenses=new Map(r.active.plan?.seals.expenses.map(row=>[row.id,row]));
      const products=new Map(master.sealBudgetDefinition?.products.map(p=>[p.id,p]));
      for(const el of form.querySelectorAll<HTMLElement>('[data-cost]')){
        const row=expenses.get(el.dataset.cost!)!;
        if(monthlyLimit(products.get(row.id)!)===0)control('seal-'+row.id)!.disabled=!row.selected;
        const field=control('count-'+row.id);
        if(field&&!draft.has(field.name)&&!draft.has('seal-'+row.id)) {
          const n=context().collection.sealBudgetScenario?.partialExchanges?.find(p=>p.id===row.id)?.count;
          field.value=row.selected?String(n??field.dataset.max):'0';
          field.parentElement!.hidden=!row.selected;
          control('seal-'+row.id)!.checked=row.selected;
        }
        el.textContent=row.selected?num(row.total)+' シール / 月':'';
      }
    }
    const calculate=createResourceSimulation(master,collection,training.damaged()?null:training.current());
    function commit(){
      if(state.protected)return;
      let key='';
      if(!draft.size)return;
      try{
        let next=context().collection;
        for(const [name,value] of draft){
          key=name;
          next=applyResourceDraft(master,next,new Map([[name,value]]));
          control(name)?.removeAttribute('aria-invalid');
        }
        key='';
        const result=calculate(next);
        if(!persist(next))throw Error('保存に失敗しました。入力を保持しています。');
        clearDraft();
        display(result);
        remember();
      }catch(e){
        if(key)control(key)?.setAttribute('aria-invalid','true');
        message=e instanceof Error?e.message:'条件を確認してください。';
      }
      feedback();
    }
    for(const [key,value] of draft){
      const el=control(key);
      if(!el)continue;
      if(previous.get(key)!==read(el)){draft.delete(key);previous.delete(key);continue;}
      if(el.type==='checkbox')el.checked=!!value;else el.value=String(value);
      const section=el.closest('details');
      if(section)section.open=true;
      el.setAttribute('aria-invalid','true');
    }
    if(!draft.size)message='';
    form.oninput=e=>{
      const el=e.target as HTMLInputElement;
      const key=el.name;
      if(!previous.has(key))previous.set(key,baseline.get(key)!);
      if(key.startsWith('seal-')){
        const count='count-'+key.slice(5);
        draft.delete(count);previous.delete(count);
        control(count)?.removeAttribute('aria-invalid');
      }
      draft.set(key,read(el));
      commit();
    };
    form.onsubmit=e=>{e.preventDefault();commit();};
    if(!state.protected){
      try{display(calculate(collection));}catch(e){message=e instanceof Error?e.message:'試算条件を確認してください。';}
    }
    feedback();
    const link=location.hash.slice(1);
    const group=[...host.querySelectorAll<HTMLDetailsElement>('details[data-controls]')].find(d=>d.dataset.controls===link);
    if(group){
      group.open=true;
      requestAnimationFrame(()=>{if(host.isConnected)group.scrollIntoView({block:'nearest'});});
    }
  }
  return {mount,clearDraft,saveState:()=>({label:draft.size?'未反映の入力あり':'試算条件を自動保存',unsaved:!!draft.size||context().protected})};
}
