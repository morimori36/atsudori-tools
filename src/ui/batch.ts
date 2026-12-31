import type {Masterdata} from '../data/catalog/model';
import type {Collection} from '../storage/collection';
import {estimateCharacterRanks} from '../domain/character-rank/estimate';
import {estimateBondRankTheory} from '../domain/character-rank/bond-theory';
import {editableProgressKeys} from '../domain/character-rank/definitions';
import {catalogRankRules} from '../domain/character-rank/rules';
import {progressCharacters} from './character-order';
import {bandItemsForDisplay} from './band-item-order';
import {escape as esc} from './collection-card';

type BatchOptions = {
  master:Masterdata; collection:Collection; target:()=>Collection;
  bandId:number; items:boolean; drafts:ReadonlyMap<string,string>;
  levels:(id:number)=>number[];
  commit:(next:Collection, keys:string[])=>void;
};

export function openBatchEditor({master,collection,target,bandId,items,drafts,levels,commit}:BatchOptions) {
  const dialog=document.createElement('dialog');
  dialog.className='batch';
  dialog.setAttribute('aria-labelledby','batch-title');
  const title=items?'バンドアイテム':'キャラランク';
  const initial=new Map<string,string>(), labels=new Map<string,string>();
  const rules=catalogRankRules(master);
  const trained=items?undefined:target();
  const input=(name:string,label:string,value:number|undefined,stepId?:number)=>{
    const raw=drafts.get(name)??String(value??'');
    initial.set(name,raw);
    labels.set(name,label);
    const field=`<input type="text" inputmode="numeric" name="${name}" aria-label="${esc(label)}" value="${esc(raw)}" placeholder="${items?'未設定':'不明'}">`;
    return stepId===undefined?field:`<div class="batch-step"><button type="button" data-step="-1" aria-label="${esc(label)}を下げる">−</button>${field}<button type="button" data-step="1" aria-label="${esc(label)}を上げる">＋</button></div>`;
  };
  const panels=master.bands.map(b=>{
    const theory=trained&&estimateBondRankTheory(master,trained,b.id);
    const rows=items?bandItemsForDisplay(master.bandItems.filter(i=>i.bandId===b.id)).map(i=>{
      const value=collection.bandItems[i.id];
      return `<div class="batch-row"><strong>${esc(i.name)}</strong>${input('item-'+i.id,b.name+' '+i.name+' Lv',value===null?0:value,i.id)}</div>`;
    }):progressCharacters(master.characters.filter(c=>c.bandId===b.id)).map(c=>{
      const final=theory?.status==='ready'?theory.characters.find(r=>r.id===c.id)?.finalRank:undefined;
      return `<div class="batch-row"><strong>${esc(c.name)}</strong><div class="batch-ranks"><span>現在 <b data-now="${c.id}"></b><small data-auto="${c.id}"></small></span><span>理論 <b>${final??'未算出'}</b></span></div>
        ${editableProgressKeys.map(key=>{
          const label=key==='bondRankTotal'?'絆合計':'クリア数';
          return `<label>${label}${input('progress-'+c.id+'-'+key,b.name+' '+c.name+' '+label,collection.characterProgress?.[c.id]?.[key])}</label>`;
        }).join('')}</div>`;
    });
    return `<section data-panel="${b.id}" ${b.id===bandId?'':'hidden'}>${rows.join('')||'対象がありません。'}</section>`;
  });
  dialog.innerHTML=`<h2 id="batch-title">${title}の一括編集</h2>
    <p class="muted">${items?'0 は未解放です。未設定のままの項目は変更しません。':'現在ランクは入力中の値で推定します。理論ランクは保存後に更新します。'}</p>
    <div class="progress-targets">${master.bands.map(b=>`<button type="button" data-band-id="${b.id}" aria-pressed="${b.id===bandId}">${esc(b.name)}</button>`).join('')}</div>
    <form novalidate>${panels.join('')}<p data-summary></p><p class="danger" role="alert"></p>
    <div class="batch-actions"><button type="button" class="secondary">キャンセル</button><button type="submit" class="primary">まとめて保存</button></div></form>`;
  const form=dialog.querySelector('form')!;
  const fields=[...form.querySelectorAll('input')];
  const changed=()=>fields.filter(el=>el.value!==initial.get(el.name));
  const alert=form.querySelector<HTMLElement>('[role=alert]')!;
  function select(id:string) {
    for(const row of form.querySelectorAll<HTMLElement>('[data-panel]'))row.hidden=row.dataset.panel!==id;
    for(const el of dialog.querySelectorAll<HTMLElement>('[data-band-id]'))el.setAttribute('aria-pressed',String(el.dataset.bandId===id));
  }
  dialog.querySelectorAll<HTMLButtonElement>('[data-band-id]').forEach(el=>el.onclick=()=>select(el.dataset.bandId!));
  function update() {
    const changes=changed();
    const touched=new Set(changes);
    const next={...collection,bandItems:{...collection.bandItems},characterProgress:{...collection.characterProgress}};
    let bad:HTMLInputElement|undefined;
    for(const el of fields) {
      const [,rawId,k]=el.name.split('-'), id=Number(rawId), value=Number(el.value);
      const valid=(!items&&el.value==='')||(/^\d+$/.test(el.value)&&Number.isSafeInteger(value)&&(!items||levels(id).includes(value)));
      const edited=touched.has(el);
      el.setAttribute('aria-invalid',String(!valid&&edited));
      if(!valid&&edited)bad??=el;
      if(items) {
        if(edited&&valid)next.bandItems[id]=value||null;
        const choices=levels(id), index=valid?choices.indexOf(value):-1;
        for(const button of el.parentElement!.querySelectorAll('button')){
          const choice=choices[index+Number(button.dataset.step)];
          button.disabled=choice===undefined||(!valid&&el.value!=='');
          button.onclick=()=>{el.value=String(choice);update();};
        }
      } else if(edited&&valid) {
        const key=k as typeof editableProgressKeys[number];
        const entry={...next.characterProgress[id]};
        if(el.value==='')delete entry[key];else entry[key]=value;
        if(Object.keys(entry).length)next.characterProgress[id]=entry;else delete next.characterProgress[id];
      }
    }
    if(!items) {
      // Only dialog changes are committed. Unchanged drafts are previewed separately.
      const preview={...next,characterProgress:{...next.characterProgress}};
      for(const el of fields)if(!touched.has(el)&&drafts.has(el.name)){
        const [,rawId,k]=el.name.split('-'),id=Number(rawId),key=k as typeof editableProgressKeys[number];
        const entry={...preview.characterProgress[id]};
        if(!el.value)delete entry[key];else if(/^\d+$/.test(el.value)&&Number.isSafeInteger(+el.value))entry[key]=+el.value;
        preview.characterProgress[id]=entry;
      }
      for(const r of estimateCharacterRanks(master,preview,rules)){
        const cell=form.querySelector(`[data-now="${r.id}"]`);
        if(cell)cell.textContent=String(r.effectiveRank??'未算出');
        const auto=form.querySelector(`[data-auto="${r.id}"]`);
        if(auto)auto.textContent=r.overrideRank!==undefined?`上書き中・推定 ${r.estimatedRank??'—'}`:'';
      }
    }
    alert.textContent=bad?labels.get(bad.name)+(items?' は登録済みのLvか0を入力してください。':' は0以上の整数を入力してください。'):'';
    form.querySelector('[data-summary]')!.textContent=changes.length?`変更 ${changes.length}件　`+changes.map(e=>labels.get(e.name)+' → '+(e.value||'不明')).join('、'):'ここで変更した項目だけを保存します。';
    form.querySelector<HTMLButtonElement>('[type=submit]')!.disabled=!changes.length;
    // An item-only save must preserve the distinction between omitted and empty progress.
    return {next:items ? {...collection,bandItems:next.bandItems} : next,bad};
  }
  form.oninput=update;
  form.onsubmit=e=>{
    e.preventDefault();
    const {next,bad}=update();
    if(bad){select(bad.closest<HTMLElement>('[data-panel]')!.dataset.panel!);bad.focus();return;}
    if(!changed().length)return;
    try{commit(next,changed().map(el=>el.name));dialog.close();}
    catch(e){alert.textContent=e instanceof Error?e.message:'保存できませんでした。入力を保持しています。';}
  };
  const discard=()=>!changed().length||window.confirm('ここでの変更を破棄しますか？ 開く前の下書きは残ります。');
  dialog.oncancel=e=>{if(!discard())e.preventDefault();};
  form.querySelector<HTMLButtonElement>('.secondary')!.onclick=()=>{if(discard())dialog.close();};
  dialog.onclose=()=>dialog.remove();
  update();
  document.body.append(dialog);
  const first=form.querySelector<HTMLInputElement>('section:not([hidden]) input');
  if(first)first.autofocus=true;
  dialog.showModal();
  dialog.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
