import {expect,it} from 'vitest';
import {evaluateCollection,summarizeCharacters,summarizeBands} from '../../src/app/evaluate-collection';
import {potentialCollection} from '../../src/app/potential-collection';
import {simulateTrainingEvaluation} from '../../src/app/training-simulation';
import {DEFAULT_TRAINING} from '../../src/app/hypothetical-training';
import {calculateRating} from '../../src/domain/rating/calculate';
import {snapOptimizationFixture as fixture} from '../helpers/snap-optimization';

it.each([false,true])('combines dedicated and shared Snaps using effective Snap scores (potential=%s)',potential=>{
  const {master,collection}=fixture(),before=JSON.stringify({master,collection});
  const owned=potential ? potentialCollection(master,collection) : collection;
  const color=evaluateCollection(master,owned,collection)[0]!;
  expect(color.slots.map(s=>s.selection.snap.status==='selected' && s.selection.snap.candidate.id)).toEqual([8501,8504,8501]);
  // Member B=767/1086, K=1.118. Dedicated score 350 yields floor(7500*.035)=262.
  expect(color.slots.map(slot=>slot.result?.bandRating)).toEqual(potential ? [1214,262,1214] : [857,262,857]);
  expect(color.rating).toBe(potential ? 2690 : 1976);
  expect(summarizeCharacters(color).map(row=>row.rating)).toEqual(potential ? [1476,1214] : [1119,857]);
  expect(summarizeBands([color])[0]!.rating).toBe(color.rating);
  for(const slot of color.slots.filter(slot=>slot.input))expect(slot.result).toEqual(calculateRating(slot.input!));
  master.members.reverse();master.snaps.reverse();owned.members.reverse();owned.snaps.reverse();
  expect(evaluateCollection(master,owned,collection)).toEqual([color]);
  master.members.reverse();master.snaps.reverse();owned.members.reverse();owned.snaps.reverse();
  expect(JSON.stringify({master,collection})).toBe(before);
});
it('evaluates a wholly Snap-only collection in both modes without member bonuses',()=>{
  const {master,collection}=fixture();
  collection.members=[];
  collection.bandItems={};
  collection.characterRanks={};
  delete collection.totalRankBonus;
  collection.snaps[0]!.rank=2;
  // The shared Snap contributes score 1380 at Lv1 and 2362 at Lv2.
  // The dedicated Snap contributes floor(7500*350/10000)=262 in both modes.
  const result=simulateTrainingEvaluation(master,collection,DEFAULT_TRAINING);
  expect(result.before.rating).toBe(2*1035+262);
  expect(result.after.rating).toBe(2*1771+262);
  expect(result.before.colors[0]!.slots.every(slot=>slot.selection.member.status==='none' && !slot.input)).toBe(true);
  for (const mode of [result.before, result.after]) {
    const [color] = mode.colors;
    expect(color!.provisional).toBe(false);
    expect(summarizeBands(mode.colors)[0]!.provisional).toBe(false);
    expect(color!.slots.every(slot => slot.selection.notices.length === 0)).toBe(true);
  }
  expect(result.snaps).toHaveLength(2);
});
it.each(['rank','item','bonus','calculation'] as const)('does not invent a zero rating when %s is unavailable',kind=>{
  const {master,collection}=fixture();
  if(kind==='rank')delete collection.characterRanks['8202'];
  if(kind==='item')collection.bandItems={};
  if(kind==='bonus')delete collection.totalRankBonus;
  if(kind==='calculation')collection.members[1]!.liveSkillLevel=0;
  const color=evaluateCollection(master,collection)[0]!;
  expect(color.rating).toBeNull();
  expect(color.slots.map(s=>s.selection.snap.status==='selected' && s.selection.snap.candidate.id)).toEqual([8501,8504,8501]);
  const pending=color.slots.filter(s=>s.status==='pending');
  expect(pending.length).toBe(kind==='rank' || kind==='calculation' ? 1 : 2);
  expect(pending.every(s=>!s.result && s.reasons.length>0 && s.selection.status==='resolved')).toBe(true);
  expect(color.subtotal).toBe(color.slots.reduce((sum,s)=>sum+(s.result?.bandRating ?? 0),0));
});
