import axios from 'axios';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api' });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('parkwise_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  else delete config.headers.Authorization;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('parkwise_token');
      localStorage.removeItem('parkwise_user');
      window.dispatchEvent(new Event('parkwise:unauthorized'));
    }
    return Promise.reject(error);
  },
);

export default api;

