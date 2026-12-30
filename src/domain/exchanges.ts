import {strictObject} from '../data/json.ts';
import type {SealProduct,SealBudgetScenario} from './seal-budget/model';
import type {Masterdata} from '../data/catalog/model';
import type {Collection} from '../storage/collection';
import type {BudgetProductRow} from './star-budget/calculate';

/** Omitted = unknown. A known non-material product has a null resourceId. */
export interface Receipt {resourceId:string|null; quantity:number}
export const receiptSchema={
  type:'object',additionalProperties:false,required:['resourceId','quantity'],
  properties:{resourceId:{anyOf:[{type:'string',pattern:'^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$'},{type:'null'}]},
    quantity:{type:'integer',minimum:1,maximum:Number.MAX_SAFE_INTEGER}},
};
export function receipt(value:unknown):{receipt?:Receipt} {
  if(value===undefined)return {};
  const {resourceId,quantity}=strictObject(value,'receipt',['resourceId','quantity']);
  if((resourceId!==null&&(typeof resourceId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(resourceId)))
    ||typeof quantity!=='number'||!Number.isSafeInteger(quantity)||quantity<1)throw Error('交換商品の受取素材・数量が不正です');
  return {receipt:{resourceId,quantity}};
}
export function monthlyLimit(product:SealProduct) {
  return product.tiers.some(t=>t.monthlyLimit===null)?null:product.tiers.reduce((n,t)=>n+t.monthlyLimit!,0);
}
export function tierCounts(product:SealProduct,scenario:SealBudgetScenario) {
  let remaining=scenario.partialExchanges?.find(e=>e.id===product.id)?.count;
  return product.tiers.map(t=>{
    if(remaining===undefined)return t.monthlyLimit;
    const count=Math.min(remaining,t.monthlyLimit!);
    remaining-=count;
    return count;
  });
}
export interface ExchangeSupply {
  resourceId:string; name:string; period:7|30; count:number; quantity:number; price:number|null;
}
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
