import {ratingLayoutFixture} from './rating-layout';
import {budgetPlanFixture} from './budget-plan';
import {economyFixture,grant,reward} from './economy';
import {measure} from './currency-budget';

/** Fictional rehearsal for local review only. Never imported by the production entry. */
export function prototypeFixture(){
  const {master,collection}=ratingLayoutFixture();
  const {m,supply}=economyFixture();
  const budget=budgetPlanFixture(18);
  const names=['ハル','イオ','リツ','ナギ','ミナ','ユズ','アオ','ノノ'];
  master.bands[0]!.name='紙飛行機';
  master.bands[1]!.name='折り紙楽団';
  master.characters.forEach((c,i)=>c.name=names[i]!);
  master.bandItems.forEach((b,i)=>b.name=['譜面台','ピアノ','ドラム','アンプ','マイク','タンバリン'][i]!);
  collection.bandItems[8699]=null;
  const base=master.members.slice(0,8);
  const owned=collection.members[0]!;
  master.members=[];
  collection.members=[];
  for(let color=1;color<=5;color++)for(const [i,card] of base.entries()){
    for(let k=0;k<(i+color)%3+1;k++){
      const id=10000+color*100+i*10+k;
      master.members.push({...card,id,cardType:color,name:names[i]!,title:['朝','風','虹'][k]!});
      collection.members.push({...owned,cardId:id,awakeningStage:k===0?2:1,liveSkillLevel:k===0?2:1});
    }
  }
  const snap=master.snaps[0]!;
  master.snaps=[];collection.snaps=[];
  for(let i=0;i<10;i++){
    const id=14000+i;
    master.snaps.push({...snap,id,cardType:1+Math.floor(i/2),name:'紙の空',title:i%2?'星':'月',characterIds:i%2?[8262,8297,8239]:snap.characterIds});
    collection.snaps.push({supportCardId:id,level:i%2?1:2,rank:i%2?1:2});
  }
  collection.characterRanks={8201:3};
  collection.characterProgress=Object.fromEntries(master.characters.map((c,i)=>[c.id,{bondRankTotal:4+i%6,liveClears:i%2}]));
  const rank=master.rankDefinition!;
  rank.manualProgress=[{key:'bondRankTotal',label:'絆合計'},{key:'liveClears',label:'クリア数'}];
  rank.achievements[1]={...rank.achievements[1]!,kind:'liveClears',label:'クリア数'};
  rank.achievements[0]!.label='絆合計';
  const mat=master.materialDefinition=m.materialDefinition!;
  mat.resources=mat.resources.slice(0,4);
  mat.resources.forEach((r,i)=>r.name=['練習チケット','メンバーEXP','スナップEXP','スナップ複製'][i]!);
  const bindings=mat.bindings;
  mat.bindings=[...master.members.flatMap(c=>bindings.filter(b=>b.kind==='member').map(b=>({...b,cardId:c.id}))),
    ...master.snaps.flatMap(c=>bindings.filter(b=>b.kind==='snap').map(b=>({...b,cardId:c.id})))];
  const schedule=mat.schedules.find(s=>s.id==='geki')!;
  Object.assign(schedule,{mode:'steps',stages:[{stage:1,amounts:[]},{stage:2,amounts:[{resourceId:'paper',quantity:5}]}]});
  delete schedule.reason;
  master.supplyDefinition=supply;
  supply.currencies=[];
  supply.fixedSources[1]!.rewards=reward(grant('paper',65));
  supply.fixedSources[3]!.rewards=reward(grant('member-exp',800));
  collection.tgwRank=6;
  collection.supplyConditions={lbPerDay:1,scoreRank:'Alto',studioLevels:[]};
  master.starBudgetDefinition=budget.master.starBudgetDefinition!;
  master.starBudgetDefinition.products.forEach((p,i)=>{
    p.name=['練習チケット','メンバーEXP','スナップEXP'][i]??'紙の飾り '+(i-2);
    p.receipt={resourceId:['paper','member-exp','snap-exp'][i]??null,quantity:i===0?84:210};
    if(i===8)p.unlockRank=measure(8);
  });
  collection.starBudgetScenario={...budget.collection.starBudgetScenario!,passPlan:'standard'};
  const d=master.sealBudgetDefinition=budget.definition;
  d.products=[{id:'paper',name:'練習チケット',receipt:{resourceId:'paper',quantity:75},tiers:[{sealCost:100,monthlyLimit:10}]},
    {id:'folio',name:'メンバーEXP',receipt:{resourceId:'member-exp',quantity:900},tiers:[{sealCost:800,monthlyLimit:1}]}];
  const ids=new Map([[8301,10100],[8302,10101],[8501,14000],[8502,14001]]);
  for(const r of [...d.cards,...d.pools.flatMap(p=>p.cards)])r.cardId=ids.get(r.cardId)!;
  d.gachas.forEach(g=>{g.name={cm:'CM',event:'イベント',paid:'通常',pass:'パス'}[g.id];if(g.id==='cm'){g.draws=1;g.pointsPerDraw=0;}});
  collection.sealBudgetScenario={cm:true,pass:true,paid:1,event:0,eventFree:true,selectedProducts:['paper'],partialExchanges:[{id:'paper',count:3}]};
  return {master,collection};
}
