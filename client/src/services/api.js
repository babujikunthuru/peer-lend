import axios from 'axios'
import { clearAuthTokens, getAccessToken, getRefreshToken, saveAccessToken } from './session.js'
import translateApiMessage from '../utils/translateApiMessage.js'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000,
})

let refreshRequest

api.interceptors.request.use((config) => {
  const token = getAccessToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }

  return config
})

api.interceptors.response.use((response) => response, async (error) => {
  const request = error.config
  if (
    error.response?.status !== 401
    || !request
    || request.__retried
    || request.url?.includes('/auth/refresh')
  ) {
    return Promise.reject(error)
  }

  const refreshToken = getRefreshToken()
  if (!refreshToken) return Promise.reject(error)
  request.__retried = true
  try {
    refreshRequest ??= axios.post(
      `${api.defaults.baseURL}/auth/refresh`,
      { refreshToken },
      { timeout: api.defaults.timeout },
    ).then(({ data }) => {
      const token = data.data?.token
      if (!token) throw new Error('Refresh response did not contain an access token.')
      saveAccessToken(token)
      return token
    }).finally(() => {
      refreshRequest = null
    })
    const token = await refreshRequest
    request.headers.Authorization = `Bearer ${token}`
    return api(request)
  } catch (refreshError) {
    clearAuthTokens()
    window.dispatchEvent(new Event('peerlend:auth-expired'))
    return Promise.reject(refreshError)
  }
})

export const authApi = {
  register: (userDetails) => api.post('/auth/register', userDetails),
  login: (credentials) => api.post('/auth/login', credentials),
  sendBorrowerLoginOtp: (phone) => api.post('/auth/login/otp/send', { phone }),
  verifyBorrowerLoginOtp: (phone, code) => api.post('/auth/login/otp/verify', { phone, code }),
  getCurrentUser: () => api.get('/auth/me'),
  sendContactOtp: (channel) => api.post(`/auth/otp/${channel}/send`),
  verifyContactOtp: (channel, code) => api.post(`/auth/otp/${channel}/verify`, { code }),
  changePassword: (passwords) => api.post('/auth/change-password', passwords),
}

export const adminApi = {
  getOverview: () => api.get('/admin/overview'),
  getSettings: () => api.get('/admin/settings'),
  updateSettings: (settings) => api.patch('/admin/settings', settings),
  getLenders: (params) => api.get('/admin/lenders', { params }),
  createLender: (details) => api.post('/admin/lenders', details),
  updateLender: (id, action) => api.patch(`/admin/lenders/${id}/${action}`),
  getBorrowers: () => api.get('/admin/borrowers'),
  updateBorrower: (id, action) => api.patch(`/admin/borrowers/${id}/${action}`),
  getKycApplications: (params) => api.get('/admin/kyc', { params }),
  getKycApplication: (id) => api.get(`/admin/kyc/${id}`),
  reviewKyc: (id, details) => api.patch(`/admin/kyc/${id}/review`, details),
  reviewKycDocument: (applicationId, documentId, decision, details) => api.patch(`/admin/kyc/${applicationId}/documents/${documentId}/${decision}`, details),
  getLoans: (params) => api.get('/admin/loans', { params }),
  reviewLoan: (id, decision, details) => api.patch(`/admin/loans/${id}/${decision}`, details),
  getTransactions: (params) => api.get('/admin/transactions', { params }),
  getWithdrawals: (params) => api.get('/admin/withdrawals', { params }),
  reviewWithdrawal: (id, decision) => api.patch(`/admin/withdrawals/${id}/${decision}`),
  getDisputes: (params) => api.get('/admin/disputes', { params }),
  updateDispute: (id, action, details) => api.patch(`/admin/disputes/${id}/${action}`, details),
  getAuditLogs: () => api.get('/admin/audit-logs'),
}

export const lenderApi = {
  getOverview: () => api.get('/lender/summary'),
  getSummary: () => api.get('/lender/summary'),
  getRequests: (params) => api.get('/lender/requests', { params }),
  getRequest: (id) => api.get(`/lender/requests/${id}`),
  requestCorrections: (id, reason) => api.post(`/lender/requests/${id}/more-info`, { reason }),
  reviewRequest: (id, review) => api.post(`/lender/requests/${id}/review`, review),
  getRequestDocument: (loanId, documentId) => api.get(`/lender/requests/${loanId}/documents/${documentId}`, { responseType: 'blob' }),
  getMarketplace: (params) => api.get('/lender/marketplace', { params }),
  getLoanDetails: (id) => api.get(`/lender/loans/${id}`),
  fundLoan: (id, amount) => api.post(`/lender/loans/${id}/fund`, { amount }),
  getInvestments: (params) => api.get('/lender/investments', { params }),
  getInvestment: (id) => api.get(`/lender/investments/${id}`),
  getRepayments: () => api.get('/lender/repayments'),
  getTransactions: (params) => api.get('/lender/transactions', { params }),
  getWallet: () => api.get('/lender/wallet'),
  addFunds: (amount) => api.post('/lender/wallet/deposit', { amount }),
  requestWithdrawal: (amount) => api.post('/lender/wallet/withdrawals', { amount }),
  getProfile: () => api.get('/lender/profile'),
  updateProfile: (details) => api.patch('/lender/profile', details),
}

export const loanApi = {
  create: (request) => api.post('/loans', request),
  saveDraft: (request, id) => id ? api.patch(`/loans/${id}/draft`, request) : api.post('/loans/draft', request),
  submitDraft: (id, request) => api.patch(`/loans/${id}/submit`, request),
  getMine: () => api.get('/loans/'),
  getMarketplace: () => api.get('/loans/marketplace'),
  getMarketplaceLoan: (loanId) => api.get(`/loans/marketplace/${loanId}`),
  fund: (loanId, amount) => api.post(`/loans/${loanId}/fund`, { amount }),
  getRepayments: (loanId) => api.get(`/loans/${loanId}/repayments`),
  repay: (loanId, amount) => api.post(`/loans/${loanId}/repay`, { amount }),
  getBorrowerWallet: () => api.get('/loans/wallet'),
  addBorrowerWalletFunds: (amount) => api.post('/loans/wallet/deposit', { amount }),
}

export const kycApi = {
  getMine: () => api.get('/kyc/me'),
  saveStep: (step, data) => api.patch('/kyc/me', { step, data }),
  sendOtp: (channel) => api.post(`/kyc/otp/${channel}/send`),
  verifyOtp: (channel, code) => api.post(`/kyc/otp/${channel}/verify`, { code }),
  uploadDocument: (type, file) => {
    const formData = new FormData()
    formData.append('file', file)
    return api.post(`/kyc/documents/${type}`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 30000,
    })
  },
  submit: () => api.post('/kyc/submit'),
  getSettings: () => api.get('/kyc/settings'),
  lookupIfsc: (ifsc) => api.get(`/kyc/ifsc/${encodeURIComponent(ifsc)}`),
  getDocument: (id) => api.get(`/kyc/documents/${id}`, { responseType: 'blob' }),
}

export const notificationApi = {
  getAll: () => api.get('/notifications'),
  markRead: (notificationId) => api.put(`/notifications/${notificationId}/read`),
  markUnread: (notificationId) => api.patch(`/notifications/${notificationId}/unread`),
}

export const transactionApi = {
  getAll: (params) => api.get('/transactions', { params }),
}

export function getApiErrorMessage(error, fallback) {
  if (axios.isAxiosError(error)) {
    if (error.response?.data?.message) return translateApiMessage(error.response.data.message)
    if (error.code === 'ECONNABORTED') {
      return 'సర్వర్ స్పందించడానికి ఎక్కువ సమయం తీసుకుంది. దయచేసి మళ్లీ ప్రయత్నించండి.'
    }
    if (!error.response) {
      return 'సర్వర్‌ను చేరుకోలేకపోయాం. MongoDB మరియు PeerLend సర్వర్ నడుస్తున్నాయో తనిఖీ చేసి, మళ్లీ ప్రయత్నించండి.'
    }
  }

  return fallback
}

export default api
