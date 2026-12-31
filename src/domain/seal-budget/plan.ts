import {calculateValidatedSeals} from './calculate';
import {validateSealBudgetDefinition, validateSealBudgetScenario} from './validate';
import type {SealBudgetDefinition, SealBudgetScenario} from './model';
import type {PassPlan} from '../star-budget/model';
import type {Collection} from '../../storage/collection';

/** Resolve once: both currencies use these same actual draw counts. Never mutate saved choices. */
export function calculatePlannedSeals(
  definition: SealBudgetDefinition, scenario: SealBudgetScenario, plan: PassPlan,
  collection: Pick<Collection, 'members' | 'snaps'> | null,
) {
  return prepareSealPlans(definition, scenario, collection)(plan);
}

export function prepareSealPlans(
  definition: SealBudgetDefinition, scenario: SealBudgetScenario,
  collection: Pick<Collection, 'members' | 'snaps'> | null,
) {
  const d = validateSealBudgetDefinition(definition);
  const s = validateSealBudgetScenario(scenario, d);
  return (plan:PassPlan) => resolvePlan(d, s, plan, collection);
}

function resolvePlan(
  d:SealBudgetDefinition, s:SealBudgetScenario, plan:PassPlan,
  collection: Pick<Collection, 'members' | 'snaps'> | null,
) {
  const benefits = d.planBenefits?.[plan];
  const notes = new Set<string>();
  const limits=new Set<string>();
  let unavailable = false;
  const count = (kind: 'paid' | 'event'): 0 | 1 | 2 => {
    const requested = s[kind] ?? 0;
    if (!requested) return 0;
    const limit = benefits?.[kind === 'paid' ? 'paidDailyLimit' : 'eventDailyLimit'];
    if (limit === null || limit === undefined) {
      notes.add(`${kind === 'paid' ? 'アワーノーツ' : 'イベント'}有償ガチャの利用上限は未確認のため除外`);
      return 0;
    }
    if (requested > limit) {
      unavailable = true;
      const reason=`${kind === 'paid' ? 'アワーノーツ' : 'イベント'}有償ガチャは選択パスの上限を超える分を除外`;
      notes.add(reason);
      limits.add(reason);
    }
    return Math.min(requested, limit) as 0 | 1 | 2;
  };
  const effective = {...s, pass: false, paid: count('paid'), event: count('event')};
  const result = calculateValidatedSeals(d, effective, collection);
  const paidDraws = result.income.map(g => {
    const source = d.gachas.find(row => row.id === g.id)!;
    return {...g, quantity: source.draws * Number(effective[g.id] ?? 0), periodDays: source.periodDays};
  });
  const freeBenefits: {gachaId: 'pass' | 'paid' | 'event'; name: string; draws: number; member: number; snap: number; points: number; total: number}[] = [];
  if ((s.pass || s.eventFree) && plan !== 'none') {
    if (!benefits || benefits.passGachas === null) notes.add('パス付属ガチャの回数・条件は未確認のため除外');
    else for (const benefit of benefits.passGachas) {
      // `paid` predates the independent event switch and remains governed by `pass`.
      const selected = benefit.gachaId === 'event' ? (s.eventFree ?? false) : s.pass;
      if (!selected) continue;
      if (benefit.draws === null || benefit.periodDays === null) {
        notes.add('パス付属ガチャの回数・条件は未確認のため除外');
        continue;
      }
      // Only this entitlement's row differs. Never clone or change the shared card pools.
      const {draws, periodDays} = benefit;
      const gachas = d.gachas.map(g => g.id !== benefit.gachaId ? g : {
        ...g, draws, periodDays, poolId: benefit.poolId ?? g.poolId, pointsPerDraw: 0,
      });
      const bonus = calculateValidatedSeals({...d, gachas}, {cm: false, pass: false, eventFree: false, paid: 0, event: 0,
        selectedProducts: [], [benefit.gachaId]: benefit.gachaId === 'pass' ? true : 1}, collection);
      for (const row of bonus.income) {
        if (row.id === benefit.gachaId) freeBenefits.push({...row, gachaId: benefit.gachaId,
          name: benefit.gachaId === 'event' ? `${row.name}（パス付属無料分）` : `${row.name}（パスガチャ無料分）`});
        const target = result.income.find(g => g.id === row.id)!;
        for (const key of ['draws', 'member', 'snap', 'points', 'total'] as const) target[key] += row[key];
      }
      result.totalIncome += bonus.totalIncome;
      result.notes.push(...bonus.notes);
    }
  }
  result.balance = result.totalIncome - result.totalExpense;
  if ([result.totalIncome, result.balance, ...result.income.flatMap(g => [g.draws, g.total])]
    .some(n => !Number.isFinite(n) || Math.abs(n) > Number.MAX_SAFE_INTEGER)) throw new Error('ガチャ計画の計算範囲を超えています');
  result.notes = [...new Set([...result.notes, ...notes])];
  return {seals: result, paidDraws, freeBenefits, unavailable, hasUnknown:result.notes.some(n=>!limits.has(n)), planNotes: [...notes]};
}
