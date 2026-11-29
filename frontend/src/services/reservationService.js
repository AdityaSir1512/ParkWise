import api from './api';

const reservationService = {
  list: () => api.get('/reservations').then(({ data }) => data),
  create: (payload) => api.post('/reservations', payload).then(({ data }) => data.reservation),
  cancel: (nodeKey, reservationId) => api.delete(`/reservations/${nodeKey}/${reservationId}`).then(({ data }) => data),
  removeFromHistory: (nodeKey, reservationId) => api.delete(`/reservations/${nodeKey}/${reservationId}/history`).then(({ data }) => data),
  get: (nodeKey, reservationId) => api.get(`/reservations/${nodeKey}/${reservationId}`).then(({ data }) => data.reservation),
  byCode: (nodeKey, code) => api.get(`/reservations/${nodeKey}/code/${encodeURIComponent(code)}`).then(({ data }) => data.reservation),
};

export default reservationService;
