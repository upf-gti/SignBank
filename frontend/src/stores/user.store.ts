import { defineStore } from 'pinia'
import { Cookies } from 'quasar'
import { ref, computed } from 'vue'
import type { User } from 'src/types/models'
import router from 'src/router'

// Older versions kept tokens in cookies readable by page scripts; remove any leftovers.
for (const name of ['access_token', 'refresh_token', 'role']) {
    Cookies.remove(name, { path: '/' })
}

// The access token lives only in memory; the refresh token is an HttpOnly cookie
// the browser sends to /api/auth, so a page reload restores the session through it.
const useUser = defineStore('user', () => {
    const access_token = ref('')
    const role = ref('')

    const isLoggedIn = computed(() => access_token.value !== '')
    const isAdmin = computed(() => role.value === 'ADMIN')

    function setSession(data: { access_token: string, user: Pick<User, 'role'> }) {
        access_token.value = data.access_token
        role.value = data.user.role as string
    }

    function logout() {
        access_token.value = ''
        role.value = ''
        router.push('/')
    }

    return {
        isLoggedIn,
        isAdmin,
        setSession,
        access_token,
        role,
        logout
    }
})

export default useUser
