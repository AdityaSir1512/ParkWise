import api from './api';

const parkingService = {
  overview: () => api.get('/parking/overview').then(({ data }) => data),
  locations: (params = {}) => api.get('/locations', { params }).then(({ data }) => data),
  location: (nodeKey, locationId) => api.get(`/locations/${nodeKey}/${locationId}`).then(({ data }) => data),
  twin: (nodeKey, locationId) => api.get(`/parking/${nodeKey}/${locationId}/twin`).then(({ data }) => data),
  slots: (params) => api.get('/slots', { params }).then(({ data }) => data),
  rates: (params) => api.get('/rates', { params }).then(({ data }) => data),
  estimate: (payload) => api.post('/rates/estimate', payload).then(({ data }) => data),
};

export default parkingService;
