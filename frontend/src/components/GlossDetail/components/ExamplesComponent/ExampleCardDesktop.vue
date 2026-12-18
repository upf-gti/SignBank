<template>
  <q-item class="q-mb-lg q-pa-md q-hover:bg-grey-1 q-transition-all q-rounded-borders column full-width">
    <EditableModule
      :allow-edit="allowEdit"
      :inline-edit="inlineEdit"
      :initial-edit-state="example.isNew"
      :show-delete="!inlineEdit || Boolean(example.id) || example.isNew"
      @save="() => $emit('save', example)"
      @delete="() => $emit('delete', example)"
    >
      <template #default="{ isEditing }">
        <!-- Example Content -->
        <div
          class="q-mb-lg"
          :class="hideExampleVideo ? 'column' : 'row q-gutter-md q-items-start'"
        >
          <!-- Example Video Section -->
          <div
            v-if="!hideExampleVideo && (example.exampleVideoURL || isEditing)"
            class="col-auto"
          >
            <UploadVideoComponent
              v-if="isEditing && !example.exampleVideoURL"
              video-type="example"
              :custom-label="translate('addExampleVideo')"
              @upload-complete="(url) => $emit('uploadVideo', example, url)"
            />
            <div
              v-else-if="example.exampleVideoURL"
              class="column q-gutter-sm"
            >
              <video
                ref="videoPlayer"
                controls
                autoplay
                loop
                playsinline
                class="rounded-borders shadow-2"
                :src="getVideoUrl(example.exampleVideoURL)"
                muted
                style="max-width: 100%; max-height: 250px; width: auto; height: auto;"
                @error="$emit('videoError', $event)"
              />
              <q-btn
                v-if="isEditing"
                outline
                :label="translate('deleteExampleVideo')"
                icon="delete"
                class="self-start"
                style="min-width: 120px;"
                @click="$emit('deleteVideo', example)"
              />
            </div>
          </div>

          <!-- Example Text Section -->
          <div :class="hideExampleVideo ? '' : 'col'">
            <q-input
              v-if="isEditing"
              v-model="example.example"
              :label="translate('example')"
              outlined
              dense
              class="full-width"
              style="min-height: 80px;"
            />
            <div
              v-else
              class="text-body1 text-dark q-line-height-1-7"
            >
              {{ example.example }}
            </div>
          </div>
        </div>

        <!-- Example Translations -->
        <ExampleTranslationsComponent
          v-if="!example.isNew"
          :example="example"
          :allow-edit="allowEdit"
          @update:gloss-data="(data) => $emit('updateGlossData', data)"
        />
      </template>
    </EditableModule>
  </q-item>
</template>

<script setup lang="ts">
import { Example, GlossData } from 'src/types/models';
import translate from 'src/utils/translate';
import EditableModule from 'src/components/Shared/EditableModule.vue';
import UploadVideoComponent from 'src/components/UploadVideoComponent.vue';
import ExampleTranslationsComponent from '../ExampleTranslationsComponent.vue';
import { getVideoUrl } from 'src/utils/videoUrl';

defineProps<{
  example: Example;
  allowEdit: boolean;
  inlineEdit?: boolean;
  hideExampleVideo?: boolean;
}>();

defineEmits<{
  (e: 'save', example: Example): void;
  (e: 'delete', example: Example): void;
  (e: 'uploadVideo', example: Example, url: string): void;
  (e: 'deleteVideo', example: Example): void;
  (e: 'videoError', event: Event): void;
  (e: 'updateGlossData', glossData: GlossData): void;
}>();
</script> 