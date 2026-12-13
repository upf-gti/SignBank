import { ref, computed } from 'vue'
import { Notify } from 'quasar'
import { api } from 'src/services/api'
import useUser from 'src/stores/user.store'
import translate from 'src/utils/translate'

// Shared by every caller: refresh tokens rotate on use, so two parallel refreshes
// would make the second one fail and log the user out.
let refreshInFlight: Promise<void> | null = null

export function useAuthentication() {
  const userStore = useUser()
  const isLoading = ref(false)
  const error = ref<string | null>(null)

  const isAuthenticated = computed(() => userStore.isLoggedIn)
  const isAdmin = computed(() => userStore.isAdmin)

  // Uses the HttpOnly refresh cookie, if any, to start a session on page load.
  async function restoreSession() {
    try {
      await refreshToken()
      return true
    } catch {
      return false
    }
  }

  async function login(email: string, password: string) {
    try {
      isLoading.value = true
      error.value = null
      const { data } = await api.auth.login({ email, password })
      if (!data?.access_token || !data?.user) {
        throw new Error('Invalid credentials')
      }
      userStore.setSession(data)
      return data
    } catch (err: any) {
      error.value = err.response?.data?.message || 'Login failed'
      throw err
    } finally {
      isLoading.value = false
    }
  }

  function refreshToken(): Promise<void> {
    if (!refreshInFlight) {
      refreshInFlight = api.auth
        .refresh()
        .then(({ data }) => {
          userStore.setSession(data)
        })
        .finally(() => {
          refreshInFlight = null
        })
    }
    return refreshInFlight
  }

  function logout() {
    // Ends the server session and clears the refresh cookie; the local state is cleared regardless.
    void api.auth.logout().catch(() => undefined)
    userStore.logout()
  }

  function expireSession() {
    if (!userStore.isLoggedIn) return
    userStore.logout()
    Notify.create({ type: 'warning', message: translate('sessionExpired') })
  }

  return {
    login,
    logout,
    expireSession,
    refreshToken,
    restoreSession,
    isLoading,
    error,
    isAuthenticated,
    isAdmin
  }
}
