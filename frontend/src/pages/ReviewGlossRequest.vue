<template>
  <q-page>
    <div
      class="column full-width justify-center items-center"
      style="height: fit-content"
    >
      <div
        v-if="loading"
        class="column items-center q-pa-md"
      >
        <q-spinner
          color="primary"
          size="3em"
        />
        <div class="q-mt-sm">
          {{ translate('loading') }}
        </div>
      </div>

      <div
        v-else-if="error"
        class="text-negative q-pa-md"
      >
        {{ error }}
      </div>

      <template v-else>
        <div class="q-pa-md full-width">
          <div class="row items-center justify-between">
            <div class="text-h5">
              {{ isPendingReview ? translate('reviewRequest') : translate('details') }}
            </div>
            <q-btn
              flat
              icon="arrow_back"
              :label="translate('backToRequests')"
              @click="router.push('/confirm-requests')"
            />
          </div>
          <div class="text-body2 text-grey-6 q-mt-sm">
            {{ translate('requestedBy') }}: {{ glossRequest?.creator?.username }}
            ({{ new Date(glossRequest?.createdAt || '').toLocaleDateString() }})
          </div>

          <q-banner
            v-if="isPendingReview && glossRequest?.denyReason"
            class="q-mt-md bg-orange-1 text-orange-10"
            rounded
          >
            <template #avatar>
              <q-icon name="replay" />
            </template>
            {{ translate('resubmittedAfterDecline', { reason: glossRequest.denyReason }) }}
          </q-banner>

          <q-banner
            v-if="!isPendingReview"
            class="q-mt-md"
            rounded
            :class="glossRequest?.status === 'ACCEPTED' ? 'bg-positive text-white' : 'bg-grey-3'"
          >
            <template #avatar>
              <q-icon
                :name="glossRequest?.status === 'ACCEPTED' ? 'check_circle' : 'info'"
                :color="glossRequest?.status === 'ACCEPTED' ? 'white' : 'grey-7'"
              />
            </template>
            {{ glossRequest?.status === 'ACCEPTED' ? translate('requestAlreadyAccepted') : translate('requestAlreadyReviewed') }}
            <template
              v-if="glossRequest?.glossId"
              #action
            >
              <q-btn
                flat
                :color="glossRequest?.status === 'ACCEPTED' ? 'white' : 'primary'"
                :label="translate('viewGloss')"
                :to="`/gloss/${glossRequest.glossId}`"
              />
            </template>
          </q-banner>
        </div>

        <GlossDetailComponent
          class="col full-width"
          :gloss-data="glossData"
          :edit-mode="false"
          :allow-edit="false"
          :is-confirm-request-page="isPendingReview"
          :request-status="glossRequest?.status"
          @accept-request="acceptRequest"
          @decline-request="declineRequest"
        />
      </template>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import GlossDetailComponent from 'src/components/GlossDetail/GlossDetailComponent.vue';
import { GlossData, GlossRequest, RequestStatus } from 'src/types/models';
import api from 'src/services/api';
import { useRouter, useRoute } from 'vue-router';
import translate from 'src/utils/translate';
import { useQuasar } from 'quasar';
import { apiErrorMessage, isConflictError } from 'src/utils/apiError';

const router = useRouter();
const route = useRoute();
const $q = useQuasar();

const loading = ref(true);
const error = ref<string | null>(null);
const glossRequest = ref<GlossRequest | null>(null);
const glossData = ref<GlossData>({
  id: '',
  gloss: '',
  createdAt: '',
  updatedAt: '',
  editComment: '',
  currentVersion: 0,
  isCreatedFromRequest: false,
  minimalPairsAsSource: [],
  relationsAsSource: [],
  minimalPairsAsTarget: [],
  relationsAsTarget: [],
  definitions: [],
  examples: [],
  glossTranslations: [],
  glossRequest: null,
  isCreatedFromEdit: false,
  glossVideos: [],
});

const isPendingReview = computed(() =>
  glossRequest.value?.status === RequestStatus.WAITING_FOR_APPROVAL
);

const fetchGlossRequest = async () => {
  try {
    const requestId = route.params.id as string;
    const response = await api.glossRequests.get(requestId);
    glossRequest.value = response.data as unknown as GlossRequest;
    samePublishedGlossCount.value = (response.data as { samePublishedGlossCount?: number }).samePublishedGlossCount ?? 0;
    glossData.value = response.data.requestedGlossData;
  } catch (err) {
    console.error('Error fetching gloss request:', err);
    error.value = translate('errors.failedToLoadGlossRequest');
  } finally {
    loading.value = false;
  }
};

const samePublishedGlossCount = ref(0);

const acceptRequest = () => {
  if (!isPendingReview.value) return;
  if (samePublishedGlossCount.value === 0) {
    void doAcceptRequest();
    return;
  }

  $q.dialog({
    title: translate('accept'),
    message: translate('glossNameAlreadyPublished', { count: samePublishedGlossCount.value }),
    cancel: true,
    persistent: true
  }).onOk(() => {
    void doAcceptRequest();
  });
};

// A 409 means someone else reviewed it meanwhile; reload so the page shows the real status.
const handleReviewError = async (err: unknown, fallback: string) => {
  $q.notify({
    type: 'negative',
    message: apiErrorMessage(err, translate(fallback))
  });
  if (isConflictError(err)) {
    await fetchGlossRequest();
  }
};

const doAcceptRequest = async () => {
  try {
    loading.value = true;
    const requestId = route.params.id as string;
    await api.glossRequests.accept(requestId);

    $q.notify({
      type: 'positive',
      message: translate('requestAcceptedSuccessfully')
    });

    router.push('/confirm-requests').catch((err) => {
      console.error(err);
    });
  } catch (err) {
    await handleReviewError(err, 'errors.failedToAcceptRequest');
  } finally {
    loading.value = false;
  }
};

const declineRequest = () => {
  if (!isPendingReview.value) return;

  $q.dialog({
    title: translate('declineRequest'),
    message: translate('enterDeclineReason'),
    prompt: {
      model: '',
      type: 'text'
    },
    cancel: true,
    persistent: true
  }).onOk((reason: string) => {
    void submitDecline(reason);
  });
};

const submitDecline = async (reason: string) => {
  if (!reason.trim()) {
    $q.notify({
      type: 'negative',
      message: translate('declineReasonRequired')
    });
    return;
  }

  try {
    loading.value = true;
    const requestId = route.params.id as string;
    await api.glossRequests.decline(requestId, { denyReason: reason });

    $q.notify({
      type: 'positive',
      message: translate('requestDeclinedSuccessfully')
    });

    router.push('/confirm-requests').catch((err) => {
      console.error(err);
    });
  } catch (err) {
    await handleReviewError(err, 'errors.failedToDeclineRequest');
  } finally {
    loading.value = false;
  }
};

onMounted(async () => {
  await fetchGlossRequest();
});
</script>
