import {expect,it} from 'vitest';
import {budgetPlanFixture,selectPlan} from '../helpers/budget-plan';
import {simulateResources} from '../../src/app/resources';
import {monthlyResults,materialResults} from '../../src/ui/resource-results';

it('keeps free and paid event draws separate, even when both are enabled',()=>{
  const {master,collection}=selectPlan(budgetPlanFixture(),'premium');
  const scenario=collection.sealBudgetScenario!;
  const read=()=>monthlyResults(simulateResources(master,collection,null));
  expect(read()).not.toContain('パス付属無料分');
  scenario.eventFree=true;
  expect(read()).toContain('パス付属無料分');
  expect(read()).toContain('data-seal-income>60<');
  scenario.event=1;
  expect(read()).toContain('data-seal-income>570<');
  scenario.eventFree=false;
  expect(read()).toContain('data-seal-income>510<');
  expect(read()).not.toContain('パス付属無料分');
});

it('preserves known expenses without receipts and treats imported names as text',()=>{
  const {master,collection,definition}=budgetPlanFixture();
  const p=definition.products[0]!;
  p.name='<img src=x>';
  definition.gachas[0]!.name='<b>日次</b>';
  collection.sealBudgetScenario!.selectedProducts=[p.id];
  const r=simulateResources(master,collection,null);
  expect(monthlyResults(r)).toContain('data-seal-expense>67<');
  expect(monthlyResults(r)).toContain('&lt;b&gt;日次&lt;/b&gt;');
  expect(materialResults(r)).toContain('&lt;img src=x&gt;');
  expect(materialResults(r)).toContain('未反映');
});
