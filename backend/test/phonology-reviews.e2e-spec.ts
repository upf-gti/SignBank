import { Test } from '@nestjs/testing';
import { PhonologyDimension, PhonologyReviewField, Role } from '@prisma/client';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { PrismaModule } from '../src/prisma/prisma.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { PhonologyReviewsModule } from '../src/phonology-reviews/phonology-reviews.module';
import { PhonologyReviewsService } from '../src/phonology-reviews/phonology-reviews.service';

// Runs against the real database so the unique key, cascade and SET NULL rules are checked.
describe('phonology reviews (database)', () => {
  let prisma: PrismaService;
  let service: PhonologyReviewsService;
  let editorId: string;
  let glossId: string;
  let videoDataId: string;
  let valueId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [EventEmitterModule.forRoot(), PrismaModule, PhonologyReviewsModule] }).compile();
    prisma = moduleRef.get(PrismaService);
    service = moduleRef.get(PhonologyReviewsService);
  });

  beforeEach(async () => {
    const suffix = Math.random().toString(36).slice(2, 10);
    editorId = (
      await prisma.user.create({
        data: { email: `e2e-editor-${suffix}@example.com`, username: `e2e-editor-${suffix}`, name: 'E2E', lastName: 'Editor', password: 'x', role: Role.EDITOR },
      })
    ).id;
    valueId = (
      await prisma.phonologyValue.create({
        data: { dimension: PhonologyDimension.LOCATION, code: `E2E_LOC_${suffix.toUpperCase()}`, labelCa: 'E2E' },
      })
    ).id;
    videoDataId = (await prisma.videoData.create({ data: { vocalization: '', nonManualComponent: '', inicialization: '' } })).id;
    glossId = (
      await prisma.glossData.create({
        data: { gloss: `E2E-${suffix}`, glossVideos: { create: { title: 'v', videoData: { connect: { id: videoDataId } } } } },
      })
    ).id;
  });

  afterEach(async () => {
    await prisma.glossData.deleteMany({ where: { id: glossId } });
    await prisma.videoData.deleteMany({ where: { id: videoDataId } });
    await prisma.phonologyValue.deleteMany({ where: { id: valueId } });
    await prisma.user.deleteMany({ where: { id: editorId } });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  const locationCode = () => prisma.phonologyValue.findUniqueOrThrow({ where: { id: valueId } }).then((v) => v.code);

  it('keeps one review per field and replaces it on each save', async () => {
    await service.flagField(videoDataId, PhonologyReviewField.location, { suggestion: null, notes: 'first' }, editorId);
    await service.flagField(videoDataId, PhonologyReviewField.location, { suggestion: await locationCode(), notes: 'second' }, editorId);

    const reviews = await prisma.phonologyReview.findMany({ where: { videoDataId } });
    expect(reviews).toHaveLength(1);
    expect(reviews[0]).toMatchObject({ notes: 'second', suggestionId: valueId, updatedById: editorId });
  });

  it('removes reviews with their phonology record', async () => {
    await service.flagField(videoDataId, PhonologyReviewField.location, { suggestion: null, notes: '' }, editorId);

    await prisma.glossData.delete({ where: { id: glossId } });
    await prisma.videoData.delete({ where: { id: videoDataId } });

    expect(await prisma.phonologyReview.count({ where: { videoDataId } })).toBe(0);
  });

  it('keeps reviews and the accepted flag when the reviewer or the suggested value is deleted', async () => {
    await service.flagField(videoDataId, PhonologyReviewField.location, { suggestion: await locationCode(), notes: 'kept' }, editorId);
    await service.setGlossAccepted(glossId, true, editorId);

    await prisma.user.delete({ where: { id: editorId } });
    await prisma.phonologyValue.delete({ where: { id: valueId } });

    const review = await prisma.phonologyReview.findUniqueOrThrow({
      where: { videoDataId_field: { videoDataId, field: PhonologyReviewField.location } },
    });
    expect(review).toMatchObject({ notes: 'kept', suggestionId: null, updatedById: null });
    const gloss = await prisma.glossData.findUniqueOrThrow({
      where: { id: glossId },
      select: { reviewAccepted: true, reviewAcceptedById: true },
    });
    expect(gloss).toMatchObject({ reviewAccepted: true, reviewAcceptedById: null });
  });
});
