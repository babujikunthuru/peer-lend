const ACCESS_KEY = 'peerlend.token'
const REFRESH_KEY = 'peerlend.refreshToken'
const REMEMBER_KEY = 'peerlend.remember'

function activeStorage() {
  return localStorage.getItem(REMEMBER_KEY) === 'true' ? localStorage : sessionStorage
}

export function getAccessToken() {
  return activeStorage().getItem(ACCESS_KEY)
    || sessionStorage.getItem(ACCESS_KEY)
    || localStorage.getItem(ACCESS_KEY)
}

export function getRefreshToken() {
  return activeStorage().getItem(REFRESH_KEY)
    || sessionStorage.getItem(REFRESH_KEY)
    || localStorage.getItem(REFRESH_KEY)
}

export function saveAuthTokens({ token, refreshToken }, rememberMe = false) {
  clearAuthTokens()
  const storage = rememberMe ? localStorage : sessionStorage
  if (rememberMe) localStorage.setItem(REMEMBER_KEY, 'true')
  if (token) storage.setItem(ACCESS_KEY, token)
  if (refreshToken) storage.setItem(REFRESH_KEY, refreshToken)
}

export function saveAccessToken(token) {
  if (token) activeStorage().setItem(ACCESS_KEY, token)
}

export function shouldRememberSession() {
  return localStorage.getItem(REMEMBER_KEY) === 'true'
}

export function clearAuthTokens() {
  for (const storage of [sessionStorage, localStorage]) {
    storage.removeItem(ACCESS_KEY)
    storage.removeItem(REFRESH_KEY)
    storage.removeItem(REMEMBER_KEY)
  }
}
