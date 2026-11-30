import { requireInteger } from '../rating/calculate';
import { maximumAssignment } from './maximum-assignment';
import { selectionRarityPriority, usesProvisionalRarity, provisionalRarityNotice } from './rarity';

export interface MemberCandidate { id: number; bandId: number; characterId: number; cardType: number; rarity: number; /** Displayed P+T+V before Snap. Optional for standalone selection fixtures. */ preSnapStatTotal?: number }
export interface SnapCandidate { id: number; characterIds: readonly number[]; cardType: number; rarity: number; /** Derived from owned Lv/U, never persisted. */ scoreBp: number }
export type Choice<T> =
  | { status: 'selected'; candidate: T; provisional: boolean }
  | { status: 'none' }
  | { status: 'ambiguous'; candidates: readonly T[]; reason: string };
export interface CollisionPolicy {
  id: string;
  contenders<T extends { rarity: number }>(candidates: readonly T[]): { candidates: readonly T[]; reason: string };
}
/** SRC-016 provisionally treats EX as SSR and BD as SR. Other unknown codes stay unknown. */
export const provisionalHigherRarity: CollisionPolicy = {
  id: 'higher-rarity-with-provisional-ex-bd-and-id-ties',
  contenders(candidates) {
    if (new Set(candidates.map(c => c.rarity)).size > 1 && candidates.some(c => selectionRarityPriority(c.rarity) === undefined)) {
      return { candidates, reason: 'unknown-rarity-order' };
    }
    const priority = (rarity: number) => selectionRarityPriority(rarity) ?? rarity;
    const highest = Math.max(...candidates.map(c => priority(c.rarity)));
    return { candidates: candidates.filter(c => priority(c.rarity) === highest), reason: 'equal-rarity' };
  },
};
// Isolated application tie order; replace when the game's order is observed.
const provisionalCardOrder = (a: { id: number }, b: { id: number }): number => a.id - b.id;
function choose<T extends { id: number; rarity: number }>(candidates: readonly T[], policy: CollisionPolicy): Choice<T> {
  if (!candidates.length) return { status: 'none' };
  if (candidates.length === 1) return { status: 'selected', candidate: candidates[0]!, provisional: false };
  const result = policy.contenders(candidates);
  if (!result.candidates.length || result.candidates.some(c => !candidates.includes(c))) throw new Error(`invalid collision policy ${policy.id}`);
  if (result.candidates.length === 1) return { status: 'selected', candidate: result.candidates[0]!, provisional: false };
  if (result.reason !== 'equal-rarity') return { status: 'ambiguous', candidates: result.candidates, reason: result.reason };
  return { status: 'selected', candidate: [...result.candidates].sort(provisionalCardOrder)[0]!, provisional: true };
}
const snapScoreTieNotice = '実効補正が同点のスナップはID順を使います。ゲーム内の同点順位は未確認です。';
const snapAssignmentNotice = '複数の枠への割り当てには装着前の表示P/T/V合計とID順を使います。ゲーム内の割り当て順は未確認です。';
export interface SelectedSlot {
  characterId: number;
  member: Choice<MemberCandidate>;
  snap: Choice<SnapCandidate>;
  issues: { code: 'unknown-recipient-order'; snapId: number; characterIds: number[] }[];
  notices: string[];
  allocationReason?: string;
  status: 'resolved' | 'ambiguous' | 'unresolved';
}
export interface ColorSelection {
  bandId: number;
  cardType: number;
  collisionPolicy: string;
  slots: SelectedSlot[];
  status: 'resolved' | 'ambiguous' | 'unresolved';
}
export const equalRarityNotice = '同レアリティの重複は暫定順で選出しています。ゲーム内の選出順は未確認です。';

const maxCardsPerCharacterColor = 3;

/** Select Snap identities first, then pair them with the member slots using the existing tie policy. */
function assignSnaps(slots: SelectedSlot[], candidates: SnapCandidate[]): void {
  const snaps = candidates.sort((a, b) => b.scoreBp - a.scoreBp || provisionalCardOrder(a, b))
    .slice(0, maxCardsPerCharacterColor).sort(provisionalCardOrder);
  const memberId = (slot: SelectedSlot) => slot.member.status === 'selected' ? slot.member.candidate.id : Infinity;
  const orderedSlots = [...slots].sort((a, b) => memberId(a) - memberId(b));
  const weights = orderedSlots.map(({member}) => {
    const stat = BigInt(member.status === 'selected' ? member.candidate.preSnapStatTotal ?? 0 : 0);
    return [...snaps.map(snap => BigInt(snap.scoreBp) * stat),
      ...Array<bigint>(slots.length - snaps.length).fill(0n)];
  });
  const hasAlternativeAssignments = orderedSlots.length > 1
    && orderedSlots.some(slot => slot.member.status === 'selected');
  for (const [i, column] of maximumAssignment(weights).entries()) {
    const snap = snaps[column];
    if (!snap) continue;
    const slot = orderedSlots[i]!;
    const hasScoreTie = candidates.some(candidate => candidate.id !== snap.id && candidate.scoreBp === snap.scoreBp);
    slot.snap = { status: 'selected', candidate: snap, provisional: hasScoreTie || hasAlternativeAssignments };
    if (hasScoreTie) slot.notices.push(snapScoreTieNotice);
    if (hasAlternativeAssignments) slot.notices.push(snapAssignmentNotice);
  }
}
export function selectByColor(
  members: readonly MemberCandidate[], snaps: readonly SnapCandidate[],
  characters: readonly { id: number; bandId: number }[],
  policy: CollisionPolicy = provisionalHigherRarity,
): ColorSelection[] {
  if (new Set(members.map(m => m.id)).size !== members.length || new Set(snaps.map(s => s.id)).size !== snaps.length) {
    throw new Error('duplicate owned card identities');
  }
  for (const snap of snaps) requireInteger(snap.scoreBp, 'スナップ scoreBp');
  for (const member of members) if (member.preSnapStatTotal !== undefined) requireInteger(member.preSnapStatTotal, 'メンバーのSnap適用前ステータス合計');
  const bandByCharacter = new Map(characters.map(c => [c.id, c.bandId]));
  const groups = new Map<string, {
    bandId: number; cardType: number; characterId: number; members: MemberCandidate[]; snaps: SnapCandidate[];
  }>();
  const groupFor = (bandId: number, cardType: number, characterId: number) => {
    const key = `${bandId}:${cardType}:${characterId}`;
    const group = groups.get(key) ?? {bandId, cardType, characterId, members: [], snaps: []};
    groups.set(key, group);
    return group;
  };
  for (const member of members) groupFor(member.bandId, member.cardType, member.characterId).members.push(member);
  for (const snap of snaps) {
    for (const characterId of new Set(snap.characterIds)) {
      const bandId = bandByCharacter.get(characterId);
      if (bandId === undefined) throw new Error(`unknown character ${characterId}`);
      groupFor(bandId, snap.cardType, characterId).snaps.push(snap);
    }
  }

  const colors = new Map<string, ColorSelection>();
  const orderedGroups = [...groups.values()].sort((a, b) =>
    a.bandId - b.bandId || a.cardType - b.cardType || a.characterId - b.characterId);
  for (const {bandId, cardType, characterId, members, snaps} of orderedGroups) {
    const slots: SelectedSlot[] = [];
    let candidates = members.sort(provisionalCardOrder);
    const addSlot = (member: Choice<MemberCandidate>, status: SelectedSlot['status'], notices: string[] = []) => {
      slots.push({ characterId, member, snap: { status: 'none' }, issues: [], notices, status });
    };
    for (let seat = 0; seat < maxCardsPerCharacterColor && candidates.length; seat++) {
      const member = choose(candidates, policy);
      const notices = member.status === 'selected' && member.provisional ? [equalRarityNotice] : [];
      if (candidates.some(c => usesProvisionalRarity(c.rarity))) notices.push(provisionalRarityNotice);
      addSlot(member, member.status === 'ambiguous' ? 'ambiguous' : 'resolved', notices);
      if (member.status !== 'selected') break;
      candidates = candidates.filter(c => c.id !== member.candidate.id);
    }
    const memberOrderPending = slots.some(slot => slot.status === 'ambiguous');
    const possibleMemberCount = Math.min(members.length, maxCardsPerCharacterColor);
    const snapCount = Math.min(snaps.length, maxCardsPerCharacterColor);
    while (slots.length < snapCount) {
      const pending = memberOrderPending && slots.length < possibleMemberCount;
      addSlot({status: 'none'}, pending ? 'unresolved' : 'resolved');
      if (pending) slots.at(-1)!.allocationReason = 'この枠のメンバー選出が未確定です';
    }
    assignSnaps(slots, snaps);
    const key = `${bandId}:${cardType}`;
    const color: ColorSelection = colors.get(key) ?? { bandId, cardType, collisionPolicy: policy.id, slots: [], status: 'resolved' };
    color.slots.push(...slots);
    if (slots.some(slot => slot.status === 'unresolved')) color.status = 'unresolved';
    else if (color.status === 'resolved' && memberOrderPending) color.status = 'ambiguous';
    colors.set(key, color);
  }
  return [...colors.values()];
}
