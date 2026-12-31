import {strictObject} from '../data/json.ts';
import type {SealProduct,SealBudgetScenario} from './seal-budget/model';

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
