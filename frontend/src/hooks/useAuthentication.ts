import { ref, computed } from 'vue'
import { api } from 'src/services/api'
import useUser from 'src/stores/user.store'
import router from 'src/router'

export function useAuthentication() {
  const userStore = useUser()
  const isLoading = ref(false)
  const error = ref<string | null>(null)
  const isRefreshing = ref(false)

  const isAuthenticated = computed(() => userStore.isLoggedIn)
  const isAdmin = computed(() => userStore.isAdmin)

  // Uses the HttpOnly refresh cookie, if any, to start a session on page load.
  async function restoreSession() {
    try {
      const { data } = await api.auth.refresh()
      userStore.setSession(data)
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

  async function refreshToken() {
    if (isRefreshing.value) {
      // If a refresh is already in progress, wait for it
      return new Promise((resolve) => {
        const checkRefreshing = setInterval(() => {
          if (!isRefreshing.value) {
            clearInterval(checkRefreshing)
            resolve(true)
          }
        }, 100)
      })
    }

    try {
      isRefreshing.value = true
      const { data } = await api.auth.refresh()
      userStore.setSession(data)
      return data
    } catch (err: any) {
      error.value = err.response?.data?.message || 'Token refresh failed'
      userStore.logout()
      throw err
    } finally {
      isRefreshing.value = false
    }
  }

  function logout() {
    // Ends the server session and clears the refresh cookie; the local state is cleared regardless.
    void api.auth.logout().catch(() => undefined)
    userStore.logout()
    router.push('/')
  }

  return {
    login,
    logout,
    refreshToken,
    restoreSession,
    isLoading,
    error,
    isAuthenticated,
    isAdmin
  }
}
