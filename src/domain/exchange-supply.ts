import {tierCounts} from './exchanges';
import type {ExchangeSupply,Receipt} from './exchanges';
import type {Masterdata} from '../data/catalog/model';
import type {Collection} from '../storage/collection';
import type {BudgetProductRow} from './star-budget/calculate';

export function exchangeSupply(master:Masterdata,collection:Collection,weekly:BudgetProductRow[]){
  const supplies:ExchangeSupply[]=[],missing:string[]=[];
  function add(product:{name:string;receipt?:Receipt},period:7|30,count:number|null,price:number|null){
    if(count===0||product.receipt?.resourceId===null)return;
    if(!product.receipt||count===null){missing.push(product.name);return;}
    if(!Number.isSafeInteger(count*product.receipt.quantity))throw Error('交換数量が計算範囲を超えています');
    supplies.push({resourceId:product.receipt.resourceId!,name:product.name,period,count,quantity:product.receipt.quantity,price});
  }
  for(const p of master.starBudgetDefinition?.products??[]){
    if(weekly.find(r=>r.id===p.id)?.availability==='unlocked')for(const t of p.tiers)add(p,7,t.weeklyLimit.value,t.starCost.value);
  }
  const s=collection.sealBudgetScenario;
  for(const p of master.sealBudgetDefinition?.products??[]){
    if(!s?.selectedProducts.includes(p.id))continue;
    const counts=tierCounts(p,s);
    p.tiers.forEach((t,i)=>add(p,30,counts[i]!,t.sealCost));
  }
  return {supplies,missing:[...new Set(missing)]};
}
