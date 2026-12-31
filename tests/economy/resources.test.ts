import {expect,it} from 'vitest';
import {prototypeFixture} from '../helpers/prototype';
import {economyFixture,grant,reward} from '../helpers/economy';
import {calculateEconomy} from '../../src/domain/economy/calculate';
import {calculateCollectionBudgetPlan} from '../../src/app/seal-budget';
import {createResourceSimulation,simulateResources} from '../../src/app/resources';
import {DEFAULT_TRAINING} from '../../src/app/hypothetical-training';
import {importCatalog,exportCatalog} from '../../src/data/catalog/validate';
import {importCollection,exportCollection,validateCollection} from '../../src/storage/collection';
import {applyResourceDraft} from '../../src/ui/economy';

it('combines weekly and monthly receipts before rounding and handles no supply',()=>{
  const {m,c,supply,requirements}=economyFixture();
  requirements.totals[0]!.quantity=1200;
  supply.standardEvent=null;
  supply.fixedSources[0]!.rewards=reward(grant('paper',100));
  supply.fixedSources[1]!.rewards=reward(grant('paper',50));
  const monthly={resourceId:'paper',period:30 as const,count:10,quantity:30,price:100,name:'折り紙'};
  const row=(exchanges=[monthly] as Parameters<typeof calculateEconomy>[3])=>calculateEconomy(m,c,requirements,exchanges).rows.find(r=>r.resource.id==='paper');
  expect(row()).toMatchObject({beforeDays:120,clearanceDays:60,dailySupply:20});
  c.starBudgetScenario={eventPremium:true,seasonPremium:false,storyEventPercent:null,selectedProducts:[]};
  expect(row()).toMatchObject({beforeDays:80,clearanceDays:48,dailySupply:25});
  expect(row([])).toMatchObject({beforeDays:80,clearanceDays:80});
  supply.fixedSources[0]!.rewards=reward();
  supply.fixedSources[1]!.rewards=reward();
  requirements.totals[0]!.quantity=60;
  expect(row([{...monthly,count:1}])).toMatchObject({beforeDays:null,clearanceDays:60});
  expect(row([{...monthly,count:1},{...monthly,count:1,period:7,quantity:14}])).toMatchObject({dailySupply:3,clearanceDays:20});
});

it('round-trips partial exchanges, retains omitted fields and leaves actual stock unchanged',()=>{
  const f=prototypeFixture();
  const master=importCatalog(exportCatalog(f.master));
  const c=importCollection(exportCollection(f.collection,master),master);
  const input=structuredClone(c);
  const simulate=(collection=c)=>simulateResources(master,collection,DEFAULT_TRAINING);
  const r=simulate();
  expect(r.active.plan!.seals.totalExpense).toBe(300);
  expect(r.supplies.map(x=>x.quantity*x.count)).toEqual([84,225]);
  expect(simulate({...c,resourceInventory:{paper:600}}).materials).toEqual(r.materials);
  expect(c).toEqual(input);
  const patch=(key:string,value:boolean|string,base=c)=>applyResourceDraft(master,base,new Map([[key,value]]));
  const off=patch('count-paper','0');
  expect(simulate(off).active.plan!.seals.totalExpense).toBe(0);
  const full=patch('seal-paper',true,off);
  expect(full.sealBudgetScenario?.partialExchanges).toBeUndefined();
  expect(simulate(full).active.plan!.seals.totalExpense).toBe(1000);
  expect(patch('lb','0',full).supplyConditions?.lbPerDay).toBe(0);
  expect(patch('rank','',full)).not.toHaveProperty('tgwRank');
  for(const bad of ['-1','', '2.5','11'])expect(()=>patch('count-paper',bad)).toThrow();
  delete master.sealBudgetDefinition!.products[0]!.receipt;
  expect(simulate().missing).toEqual(['練習チケット']);
  expect(simulate().active.plan!.seals.totalExpense).toBe(300);
  master.sealBudgetDefinition!.products[0]!.tiers[0]!.monthlyLimit=2;
  expect(()=>validateCollection(c,master)).toThrow(/月上限/);
});

it('uses tier order and per-plan limits, skips locked items and rejects bad references',()=>{
  const {master,collection}=prototypeFixture();
  const product=master.sealBudgetDefinition!.products[0]!;
  product.tiers=[{monthlyLimit:2,sealCost:10},{monthlyLimit:4,sealCost:20}];
  collection.sealBudgetScenario!.paid=2;
  collection.starBudgetScenario!.selectedProducts.push(master.starBudgetDefinition!.products[8]!.id);
  const result=simulateResources(master,collection,DEFAULT_TRAINING);
  expect(result.plans.map(p=>p.stars!.gachaExpense)).toEqual([240,480,480,480]);
  expect(result.plans[0]!.flags).toContain('回数上限');
  expect(result.plans[1]!.flags).not.toContain('回数上限');
  expect(result.active.plan!.seals.totalExpense).toBe(40);
  expect(collection.sealBudgetScenario!.paid).toBe(2);
  expect(result.weekly!.products[8]!.availability).toBe('locked');
  expect(result.supplies.map(s=>[s.period,s.count])).toEqual([[7,1],[30,2],[30,1]]);
  product.receipt!.resourceId='absent';
  expect(()=>importCatalog(JSON.stringify(master))).toThrow();
  product.receipt!.resourceId='paper';
  product.receipt!.quantity=0;
  expect(()=>importCatalog(JSON.stringify(master))).toThrow();
});

it('reuses only fixed inputs across changes of plan, rank and premium conditions',()=>{
  const {master,collection}=prototypeFixture();
  const snapshot=structuredClone({master,collection});
  const calculate=createResourceSimulation(master,collection,DEFAULT_TRAINING);
  for(const passPlan of ['none','lite','standard','premium'] as const){
    const next={...collection,starBudgetScenario:{...collection.starBudgetScenario!,passPlan,eventPremium:passPlan==='lite'}};
    if(passPlan==='none')delete next.tgwRank;
    const result=calculate(next);
    expect(result.active.plan).toEqual(calculateCollectionBudgetPlan(master,next));
    expect(result.supplies.some(e=>e.period===7)).toBe(passPlan!=='none');
    expect(result.materials).toEqual(simulateResources(master,next,DEFAULT_TRAINING).materials);
  }
  expect({master,collection}).toEqual(snapshot);
});

it('rejects malformed partial selections, invalid prices and receipt overflows',()=>{
  const {master,collection}=prototypeFixture();
  const s=collection.sealBudgetScenario!;
  for(const rows of [
    [{id:'folio',count:1}], [{id:'paper',count:1},{id:'paper',count:2}],
    ...[0,-1,1.2,11].map(count=>[{id:'paper',count}]),
  ])expect(()=>validateCollection({...collection,sealBudgetScenario:{...s,partialExchanges:rows}},master)).toThrow();
  const p=master.sealBudgetDefinition!.products[0]!;
  p.tiers[0]!.monthlyLimit=null;
  expect(()=>validateCollection(collection,master)).toThrow(/月上限/);
  p.tiers[0]!.monthlyLimit=10;
  p.tiers[0]!.sealCost=-1;
  expect(()=>importCatalog(JSON.stringify(master))).toThrow();
  p.tiers[0]!.sealCost=100;
  p.receipt!.quantity=Number.MAX_SAFE_INTEGER;
  expect(()=>simulateResources(master,collection,DEFAULT_TRAINING)).toThrow(/計算範囲/);
});
