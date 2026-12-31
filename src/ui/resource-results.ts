import {escape as esc} from './collection-card';
import type {ResourceResult} from '../app/resources';
import {resourcesForDisplay} from './resource-order';
import type {BudgetAmount} from '../domain/star-budget/calculate';

export const num=(n:number|null|undefined)=>n==null?'未確認':n!==0&&Math.abs(n)<0.01?n.toExponential(1):n.toLocaleString('ja-JP',{maximumFractionDigits:2});
const grade={none:'なし',lite:'Lite',standard:'Standard',premium:'Premium'};
const amount=(a:BudgetAmount)=>a.value===null?`保留（既知 ${num(a.knownSubtotal)}）`:num(a.value);
const signed=(n?:number)=>n===undefined?'—':`<b class="${n<0?'deficit':n>0?'surplus':''}">${n>0?'+':''}${num(n)}</b>`;
const days=(n:number|null)=>n===null?'充足不可':num(n)+'日';
const list=(items:string[])=>`<ul>${items.map(s=>`<li>${esc(s)}</li>`).join('')}</ul>`;
const table=(labels:string[],rows:string[][])=>`<div class="resource-scroll" tabindex="0"><table><thead><tr>${labels.map(l=>`<th scope="col">${l}</th>`).join('')}</tr></thead><tbody>${rows.map(([name,...cells])=>`<tr><th scope="row">${name}</th>${cells.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

export function monthlyResults({plans,active}:ResourceResult) {
  const {plan,stars,passPlan}=active;
  const gachaRows=plan?.paidDraws.map(g=>[esc(g.name)+(g.id==="event"||g.id==="paid"?"（有償分）":""),num(g.draws),num(g.member),num(g.snap),num(g.points),num(g.total)])??[];
  for(const g of plan?.freeBenefits??[])gachaRows.push([esc(g.name),num(g.draws),num(g.member),num(g.snap),'0',num(g.total)]);
  return `<div class="result-heading"><h2>30日の収支</h2><small>有償分は総スターの内数</small></div>
    <div class="plan-grid"><div class="plan-labels"><span>パス</span><span>総スター</span><span>有償分</span><span>シール期待値</span><span>判定</span></div>
    ${plans.map(p=>`<button type="button" data-plan="${p.passPlan}" aria-pressed="${p===active}">
      <strong>${p===active?'✓ ':''}${grade[p.passPlan]}</strong>
      <span data-label="総スター">${signed(p.stars?.balance)}</span><span data-label="有償分">${signed(p.stars?.paidBalance)}</span>
      <span data-label="シール期待値">${signed(p.plan?.seals.balance)}</span><small>${p.flags.join('・')||'予算内の目安'}</small></button>`).join('')}</div>
    <details data-key="plan"><summary>${grade[passPlan]} の内訳と前提</summary>
      ${stars?`<p>スター収入 <span data-plan-income>${num(stars.income)}</span>（無償 ${num(stars.freeIncome)} ／ 有償 ${num(stars.paidIncome)}）<br>週次交換の30日分 −<span data-plan-exchange>${num(stars.exchange)}</span>（うち有償 ${num(stars.paidExchange)}）<br>有償ガチャ −<span data-plan-gacha-expense>${num(stars.gachaExpense)}</span></p>
        <details data-key="sources"><summary>30日分のスター収入源</summary>${list(stars.sources.map(s=>s.name+'　'+num(s.knownSubtotal)+(s.value===null?'（既知分）':'')))}</details>`:'スター予算定義が未登録です。'}
      ${plan?`<p>シール期待収入 <span data-seal-income>${num(plan.seals.totalIncome)}</span> ／ 月間交換費 <span data-seal-expense>${num(plan.seals.totalExpense)}</span></p>
        ${table(['ガチャ','回数','メンバー','スナップ','Pt交換','計'],gachaRows)}
        <div class="seal-notes">${list(plan.notes)}</div>
        <p>無料特典にPtは付きません。通常の有償分はPtを保有し、イベントの余剰Ptは期限内に交換します。全ガチャ共通の仮想プールで、試算開始時に完凸済みのカードの重複だけを数えます。開催日程、ピックアップ、新規完凸は考慮しません。</p>`:'シール予算定義が未登録です。ガチャの収支は含みません。'}
      <p>スター交換には無償分を優先します。希望回数が上限を超える場合は利用できる回数分だけを計上します。未確認分は除外します。月中の残高や実際の獲得数を保証するものではありません。</p>
    </details>`;
}

export function weeklyResults({weekly}:ResourceResult){
  if(!weekly)return '';
  const rows=weekly.comparisons.map(c=>[grade[c.grade],amount(c.totalSupply),amount(c.weeklyCost),
    `<span data-budget-balance="${c.grade}">${c.balance.value===null?'算出不可':signed(c.balance.value)}</span>`,
    ...[c.freeSupply,c.paidSupply,c.freeBalance,c.paidBalance,c.passSupply,c.yenPer30Days].map(amount)]);
  const reasons=[...new Set(weekly.comparisons.flatMap(c=>[...c.totalSupply.reasons,...c.weeklyCost.reasons,...c.balance.reasons,...c.yenPer30Days.reasons]))];
  return `<details data-key="weekly"><summary>週次スター比較・参考価格（ガチャ費を除く）</summary>
    ${table(['パス','総供給','交換費','差引','無償供給','有償供給','無償差引','有償差引','パス追加分','円／30日'],rows)}
    ${list(reasons)}${list(weekly.assumptions)}
    <details data-key="evidence"><summary>供給・価格の内訳と根拠</summary>
    ${list([...weekly.supply,...weekly.products].map(r=>r.name+'　'+amount(r)+' ／ '+r.evidence.join('、')))}
    ${list(weekly.comparisons.map(c=>grade[c.grade]+'　'+c.evidence.join('、')))}</details></details>`;
}

export function materialResults({materials,supplies,missing,active}:ResourceResult) {
  const warning=missing.length?`<p class="danger">受取情報・上限が不明な交換は供給に未反映です。マスタを更新してください。${missing.map(esc).join('、')}</p>`:'';
  if(!materials)return warning+'<p>素材定義と共通育成条件を確認してください。</p>';
  const reasons=[...new Set([...materials.issues.map(i=>i.reason),...materials.pendingRequirements.map(i=>i.reason??'必要量が未確認です')])];
  const byId=new Map(materials.rows.map(row=>[row.resource.id,row]));
  const inventory=new Map<string,typeof materials.breakdown>();
  for(const entry of materials.breakdown){
    if(entry.destination!=='inventory')continue;
    const group=inventory.get(entry.resourceId)??[];
    group.push(entry);
    inventory.set(entry.resourceId,group);
  }
  const rows=resourcesForDisplay(materials.rows.map(r=>r.resource)).map(resource=>{
    const r=byId.get(resource.id)!;
    const sources=inventory.get(resource.id)??[];
    const rates=supplies.filter(e=>e.resourceId===resource.id).map(e=>{
      const unit=e.period===7?'スター':'シール';
      return `${e.name} ／ 1回 ${num(e.price)}${unit}で ${num(e.quantity)}（${r.beforeSupply?num(e.quantity/r.beforeSupply)+'日分':'通常供給なしのため換算不可'}）× ${num(e.count)}回 ＝ ${num(e.quantity*e.count)} / ${e.period===7?"週":"月"}`;
    });
    const detail=`<details data-key="material-${esc(resource.id)}"><summary>${esc(resource.name)}</summary>
      <p>日平均 ${num(r.beforeSupply)} → ${num(r.dailySupply)}</p>${list(sources.map(e=>e.sourceName+'　'+num(e.dailyQuantity)+' / 日'+(e.certainty==='expected'?'（抽選期待値）':e.certainty==='estimated'?'（推計）':'')))}
      ${list(rates)}</details>`;
    return [detail,num(r.required),days(r.beforeDays),days(r.clearanceDays),r.beforeDays===null||r.clearanceDays===null?'—':days(r.beforeDays-r.clearanceDays)];
  });
  return `<div class="result-heading"><h2>素材の充足日数</h2><small>在庫を除いた目安</small></div>
    <p>素材名を開くと、日平均供給と交換1回分の効果を確認できます。</p>
    ${active.flags.some(f=>f.includes('不足'))?'<p class="deficit">予算不足です。日数は希望数を交換できた場合の試算です。</p>':''}
    ${warning}
    ${reasons.length?`<details data-key="reasons"><summary>未確認の需要・供給を除いています</summary>${list(reasons)}</details>`:''}
    ${table(['素材','必要量','交換なし','交換込み','短縮'],rows)}
    ${materials.rows.some(r=>r.beforeDays===null)?'<p>必要量に対して通常供給がない場合、短縮日数は算出できません。</p>':''}`;
}
