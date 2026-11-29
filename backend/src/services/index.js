import { DistributedQueryService } from './DistributedQueryService.js';
import { DigitalTwinService } from './DigitalTwinService.js';
import { PricingEngineService } from './PricingEngineService.js';
import { PredictionService } from './PredictionService.js';
import { ReservationService } from './ReservationService.js';

export function createServices(pools, options = {}) {
  const distributedQueryService = new DistributedQueryService(pools);
  const digitalTwinService = new DigitalTwinService(pools);
  const pricingEngine = new PricingEngineService();
  const reservationService = new ReservationService(pools, pricingEngine);
  const predictionService = new PredictionService(pools, {
    serviceUrl: options.aiServiceUrl,
    fetchImpl: options.fetchImpl ?? fetch,
  });
  return {
    distributedQueryService,
    digitalTwinService,
    pricingEngine,
    reservationService,
    predictionService,
  };
}
