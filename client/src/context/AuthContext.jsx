import { useCallback, useEffect, useMemo, useState } from 'react'
import { authApi } from '../services/api.js'
import { disconnectPeerLendSocket } from '../services/loanSocket.js'
import {
  clearAuthTokens,
  getAccessToken,
  saveAuthTokens,
  shouldRememberSession,
} from '../services/session.js'
import AuthContext from './authContext.js'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(() => Boolean(getAccessToken()))

  useEffect(() => {
    let active = true
    const token = getAccessToken()

    if (!token) {
      return undefined
    }

    authApi.getCurrentUser()
      .then(({ data }) => {
        if (active) setUser(data.data.user)
      })
      .catch((error) => {
        if (error.response?.status === 401) {
          clearAuthTokens()
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const expireSession = () => {
      disconnectPeerLendSocket()
      clearAuthTokens()
      setUser(null)
    }
    window.addEventListener('peerlend:auth-expired', expireSession)
    return () => window.removeEventListener('peerlend:auth-expired', expireSession)
  }, [])

  const register = useCallback(async (details) => {
    const { data } = await authApi.register(details)
    return data
  }, [])

  const establishSession = useCallback(async (data, rememberMe) => {
    const token = data.data?.token
    const refreshToken = data.data?.refreshToken

    if (!token || !refreshToken) {
      throw new Error('The server did not return a valid sign-in session.')
    }

    saveAuthTokens({ token, refreshToken }, rememberMe)

    try {
      const currentUserResponse = await authApi.getCurrentUser()
      const currentUser = currentUserResponse.data.data?.user

      if (!currentUser) {
        throw new Error('We could not load your account. Please try signing in again.')
      }

      setUser(currentUser)
      return currentUser
    } catch (error) {
      clearAuthTokens()
      setUser(null)
      throw error
    }
  }, [])

  const login = useCallback(async (credentials) => {
    const { rememberMe = false, ...loginCredentials } = credentials
    const { data } = await authApi.login(loginCredentials)
    return establishSession(data, rememberMe)
  }, [establishSession])

  const loginWithOtp = useCallback(async ({ phone, code, rememberMe = false }) => {
    const { data } = await authApi.verifyBorrowerLoginOtp(phone, code)
    return establishSession(data, rememberMe)
  }, [establishSession])

  const logout = useCallback(() => {
    disconnectPeerLendSocket()
    clearAuthTokens()
    setUser(null)
  }, [])

  const changePassword = useCallback(async (passwords) => {
    const { data } = await authApi.changePassword(passwords)
    saveAuthTokens(data.data, shouldRememberSession())
    const currentUserResponse = await authApi.getCurrentUser()
    const currentUser = currentUserResponse.data.data.user
    setUser(currentUser)
    return currentUser
  }, [])

  const refreshUser = useCallback(async () => {
    const { data } = await authApi.getCurrentUser()
    const currentUser = data.data?.user
    if (!currentUser) throw new Error('We could not load your account. Please try again.')
    setUser(currentUser)
    return currentUser
  }, [])

  const value = useMemo(
    () => ({ user, loading, register, login, loginWithOtp, logout, changePassword, refreshUser }),
    [user, loading, register, login, loginWithOtp, logout, changePassword, refreshUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
