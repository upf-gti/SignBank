import { boot } from 'quasar/wrappers';
import { watch } from 'vue';
import { usePhonologyCatalogStore } from 'src/stores/phonology-catalog.store';
import useUser from 'src/stores/user.store';

// The catalog endpoint requires login, so load it once a session exists.
export default boot(() => {
  const catalog = usePhonologyCatalogStore();
  const userStore = useUser();

  watch(
    () => userStore.isLoggedIn,
    async (isLoggedIn) => {
      if (!isLoggedIn) return;
      try {
        await catalog.ensureLoaded();
      } catch (error) {
        console.error('Failed to load phonology catalog', error);
      }
    },
    { immediate: true },
  );
});
