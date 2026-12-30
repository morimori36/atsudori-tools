import type {Masterdata} from '../data/catalog/model';
import type {Collection} from '../storage/collection';
import type {TrainingSettings} from './hypothetical-training';
import {defaultStarBudgetScenario,PASS_GRADES} from '../domain/star-budget/model';
import {calculateStarBudget,calculateKnownMonthlyPlan} from '../domain/star-budget/calculate';
import {calculateCollectionBudgetPlan} from './seal-budget';
import {exchangeSupply} from '../domain/exchanges';
import {simulateEconomy} from './economy-simulation';

export const grades=['none',...PASS_GRADES] as const;

export function simulateResources(master:Masterdata,collection:Collection,training:TrainingSettings|null) {
  const star=collection.starBudgetScenario??defaultStarBudgetScenario();
  const selected=star.passPlan??'none';
  const input=master.starBudgetDefinition&&{definition:master.starBudgetDefinition,scenario:{...star,rank:collection.tgwRank??null}};
  const weekly=input&&calculateStarBudget(input);
  const plans=grades.map(passPlan=>{
    const starBudgetScenario={...star,passPlan};
    const plan=master.sealBudgetDefinition?calculateCollectionBudgetPlan(master,{...collection,starBudgetScenario}):undefined;
    const stars=plan?.stars??(input&&calculateKnownMonthlyPlan({...input,scenario:{...input.scenario,passPlan}},[]));
    const flags:string[]=[];
    if(plan?.unavailable)flags.push('回数上限');
    if(stars&&stars.balance<0)flags.push('総額不足');
    if(stars&&stars.paidBalance<0)flags.push('有償不足');
    if(plan&&plan.seals.balance<0)flags.push('シール不足');
    if(!plan?.stars||plan.hasUnknown||plan.stars.notes.length)flags.push('未確認');
    return {passPlan,plan,stars,flags};
  });
  const active=plans.find(p=>p.passPlan===selected)!;
  const {supplies,missing}=exchangeSupply(master,collection,weekly?.products??[]);
  const materials=training&&master.materialDefinition?.trackingVersion===1?simulateEconomy(master,collection,training,supplies):null;
  return {plans,active,weekly,materials,supplies,missing};
}
export type ResourceResult=ReturnType<typeof simulateResources>;
