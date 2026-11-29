import api from './api';

const authService = {
  login: (credentials) => api.post('/auth/login', credentials).then(({ data }) => data),
  register: (details) => api.post('/auth/register', details).then(({ data }) => data),
  me: () => api.get('/auth/me').then(({ data }) => data.user),
  profile: () => api.get('/users/profile').then(({ data }) => data.user),
  updateProfile: (changes) => api.patch('/users/profile', changes).then(({ data }) => data.user),
};

export default authService;
