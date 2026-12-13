import { boot } from 'quasar/wrappers'
import { useAuthentication } from 'src/hooks/useAuthentication'

export default boot(async () => {
  const { restoreSession } = useAuthentication()
  await restoreSession()
}) 