import type {ExchangeSupply} from '../domain/exchanges';
import type { Masterdata } from '../data/catalog/model';
import type { Collection } from '../storage/collection';
import type { TrainingSettings } from './hypothetical-training';
import { trainingConditions } from './hypothetical-training';
import { applyTrainingConditions } from './training-conditions';
import { calculateMaterialRequirementsToTarget } from '../domain/materials/calculate';
import { calculateEconomy } from '../domain/economy/calculate';

export function simulateEconomy(master:Masterdata,collection:Collection,settings:TrainingSettings, exchanges?:readonly ExchangeSupply[]) {
  const target=applyTrainingConditions(master,collection,trainingConditions(settings));
  const requirements=calculateMaterialRequirementsToTarget(master,collection,target);
  return {...calculateEconomy(master,exchanges?{...collection,resourceInventory:{}}:collection,requirements,exchanges),
    pendingRequirements:requirements.cards.flatMap(c=>c.axes.filter(a=>a.status==='unavailable').map(a=>({kind:c.kind,cardId:c.cardId,axis:a.axis,reason:a.reason})))};
}
