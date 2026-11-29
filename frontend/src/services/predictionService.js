import api from './api';

const predictionService = {
  predict: (payload) => api.post('/predictions', payload).then(({ data }) => data),
  list: (nodeKey, locationId, params = {}) => api.get(`/predictions/${nodeKey}/${locationId}`, { params }).then(({ data }) => data.predictions),
  metrics: () => api.get('/predictions/metrics').then(({ data }) => data),
  occupancy: (params) => api.get('/analytics/occupancy', { params }).then(({ data }) => data),
  revenue: (params) => api.get('/analytics/revenue', { params }).then(({ data }) => data),
  nodes: () => api.get('/analytics/nodes').then(({ data }) => data.nodeStatus),
};

export default predictionService;
