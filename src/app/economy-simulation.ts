import type {ExchangeSupply} from '../domain/exchanges';
import type { Masterdata } from '../data/catalog/model';
import type { Collection } from '../storage/collection';
import type { TrainingSettings } from './hypothetical-training';
import { trainingConditions } from './hypothetical-training';
import { applyTrainingConditions } from './training-conditions';
import { calculateMaterialRequirementsToTarget } from '../domain/materials/calculate';
import { calculateEconomy } from '../domain/economy/calculate';

// Ownership and training targets stay fixed while a user adjusts purchases.
export function prepareEconomy(master:Masterdata,collection:Collection,settings:TrainingSettings) {
  const target=applyTrainingConditions(master,collection,trainingConditions(settings));
  const requirements=calculateMaterialRequirementsToTarget(master,collection,target);
  const pendingRequirements=requirements.cards.flatMap(c=>c.axes
    .filter(a=>a.status==='unavailable')
    .map(a=>({kind:c.kind,cardId:c.cardId,axis:a.axis,reason:a.reason})));
  return (conditions:Collection,exchanges:readonly ExchangeSupply[])=>({
    ...calculateEconomy(master,conditions,requirements,exchanges),pendingRequirements,
  });
}

/** Stock-aware calculation used for inventory projections outside the comparison. */
export function simulateEconomy(master:Masterdata,collection:Collection,settings:TrainingSettings) {
  return prepareEconomy(master,collection,settings)(collection,[]);
}
