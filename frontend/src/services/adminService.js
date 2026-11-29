import api from './api';

const adminService = {
  kpis: () => api.get('/admin/kpis').then(({ data }) => data),
  nodes: () => api.get('/admin/nodes').then(({ data }) => data.nodeStatus),
  list: (resource, params = {}) => api.get(`/admin/${resource}`, { params }).then(({ data }) => data),
  get: (resource, id, params = {}) => api.get(`/admin/${resource}/${id}`, { params }).then(({ data }) => data),
  create: (resource, payload) => api.post(`/admin/${resource}`, payload).then(({ data }) => data),
  update: (resource, id, payload, params = {}) => api.patch(`/admin/${resource}/${id}`, payload, { params }).then(({ data }) => data),
  remove: (resource, id, params = {}) => api.delete(`/admin/${resource}/${id}`, { params }),
  updateSlotStatus: (nodeKey, slotId, status) => api.patch(`/slots/${nodeKey}/${slotId}/status`, { status }).then(({ data }) => data),
};

export default adminService;
