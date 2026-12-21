import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { GlossStatus, PhonologyDimension, PhonologyReviewField, Role } from '@prisma/client';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { BulkImportService } from '../src/bulk-import/bulk-import.service';
import { PhonologyReviewsService } from '../src/phonology-reviews/phonology-reviews.service';
import { videoDataFromCodes } from '../src/phonology-values/phonology-video-data';

// SigneBML review endpoints and bulk re-import, against the real database and the whole app.
describe('SigneBML reviews (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let reviews: PhonologyReviewsService;
  let editor: { id: string; username: string };
  let editorToken: string;
  let userToken: string;
  let locationCode: string;
  const userIds: string[] = [];
  const glossIds: string[] = [];
  const suffix = Math.random().toString(36).slice(2, 10);

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'e2e-secret-0123456789abcdef0123456789';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    reviews = app.get(PhonologyReviewsService);

    const token = async (role: Role) => {
      const user = await prisma.user.create({
        data: { email: `e2e-${role}-${suffix}@example.com`, username: `e2e-${role}-${suffix}`, name: 'E2E', lastName: role, password: 'x', role },
      });
      userIds.push(user.id);
      return { user, token: app.get(JwtService).sign({ sub: user.id, email: user.email, role: user.role, ver: user.tokenVersion }) };
    };
    const editorLogin = await token(Role.EDITOR);
    editor = editorLogin.user;
    editorToken = editorLogin.token;
    userToken = (await token(Role.USER)).token;

    const location = await prisma.phonologyValue.findFirstOrThrow({
      where: { dimension: PhonologyDimension.LOCATION, active: true, code: { not: 'EMPTY' } },
    });
    locationCode = location.code;
  });

  afterAll(async () => {
    const glosses = await prisma.glossData.findMany({
      where: { id: { in: glossIds } },
      select: { glossVideos: { select: { videoDataId: true } }, compoundParts: { select: { inlinePhonologyId: true } } },
    });
    const videoDataIds = glosses.flatMap((gloss) => [
      ...gloss.glossVideos.map((video) => video.videoDataId),
      ...gloss.compoundParts.map((part) => part.inlinePhonologyId).filter((id): id is string => Boolean(id)),
    ]);
    await prisma.glossData.deleteMany({ where: { id: { in: glossIds } } });
    await prisma.videoData.deleteMany({ where: { id: { in: videoDataIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app?.close();
  });

  const api = () => request(app.getHttpServer());

  async function createGloss() {
    const gloss = await prisma.glossData.create({
      data: {
        gloss: `E2E-REVIEW-${suffix}-${glossIds.length}`,
        dictionaryEntry: { create: { status: GlossStatus.PUBLISHED } },
        glossVideos: { create: { title: 'front', videoData: { create: videoDataFromCodes({ handedness: 'ONE' }) } } },
      },
      include: { glossVideos: true },
    });
    glossIds.push(gloss.id);
    return { glossId: gloss.id, videoDataId: gloss.glossVideos[0].videoDataId };
  }

  describe('field reviews', () => {
    it('saves a review with a suggestion and returns it with labels and author', async () => {
      const { videoDataId } = await createGloss();

      const res = await api()
        .put(`/video-data/${videoDataId}/reviews/location`)
        .set('Authorization', `Bearer ${editorToken}`)
        .send({ suggestion: locationCode, notes: 'higher' })
        .expect(200);

      expect(res.body).toMatchObject({
        field: 'location',
        suggestion: { code: locationCode },
        notes: 'higher',
        updatedBy: { id: editor.id, username: editor.username },
      });
      expect(res.body.suggestion.labelCa).toEqual(expect.any(String));
    });

    it('rejects an unknown field, a value from another dimension and a missing body field', async () => {
      const { videoDataId } = await createGloss();
      const put = (field: string, body: object) =>
        api().put(`/video-data/${videoDataId}/reviews/${field}`).set('Authorization', `Bearer ${editorToken}`).send(body);

      await put('vocalization', { suggestion: null }).expect(400);
      await put('handedness', { suggestion: locationCode }).expect(400);
      await put('location', { notes: 'no suggestion key' }).expect(400);
      await put('location', { suggestion: null, notes: 'x'.repeat(5001) }).expect(400);
    });

    it('answers 404 for a phonology record that does not exist', async () => {
      await api()
        .put('/video-data/00000000-0000-4000-8000-000000000000/reviews/location')
        .set('Authorization', `Bearer ${editorToken}`)
        .send({ suggestion: null })
        .expect(404);
    });

    it('unflags a field', async () => {
      const { videoDataId } = await createGloss();
      await reviews.flagField(videoDataId, PhonologyReviewField.location, { suggestion: null, notes: '' }, editor.id);

      await api().delete(`/video-data/${videoDataId}/reviews/location`).set('Authorization', `Bearer ${editorToken}`).expect(204);

      expect(await prisma.phonologyReview.count({ where: { videoDataId } })).toBe(0);
    });

    it('forbids regular users', async () => {
      const { glossId, videoDataId } = await createGloss();
      const auth = { Authorization: `Bearer ${userToken}` };

      await api().put(`/video-data/${videoDataId}/reviews/location`).set(auth).send({ suggestion: null }).expect(403);
      await api().delete(`/video-data/${videoDataId}/reviews/location`).set(auth).expect(403);
      await api().put(`/glosses/${glossId}/review-accepted`).set(auth).send({ accepted: true }).expect(403);
      await api().get(`/glosses/${glossId}/draft`).set(auth).expect(403);
    });
  });

  describe('gloss draft', () => {
    it('returns field reviews on each phonology record and the accepted flag', async () => {
      const { glossId, videoDataId } = await createGloss();
      await reviews.flagField(videoDataId, PhonologyReviewField.location, { suggestion: locationCode, notes: 'n' }, editor.id);

      const accepted = await api()
        .put(`/glosses/${glossId}/review-accepted`)
        .set('Authorization', `Bearer ${editorToken}`)
        .send({ accepted: true })
        .expect(200);
      expect(accepted.body).toMatchObject({ accepted: true, acceptedBy: { id: editor.id } });

      const draft = await api().get(`/glosses/${glossId}/draft`).set('Authorization', `Bearer ${editorToken}`).expect(200);

      expect(draft.body.review).toMatchObject({ accepted: true, acceptedBy: { id: editor.id, username: editor.username } });
      expect(draft.body.glossVideos[0].videoData.reviews).toEqual([
        expect.objectContaining({ field: 'location', suggestion: expect.objectContaining({ code: locationCode }), notes: 'n' }),
      ]);
      expect(draft.body.glossVideos[0].videoData.location).toBe('EMPTY');
    });

    it('answers 404 for a gloss that does not exist', async () => {
      await api()
        .put('/glosses/00000000-0000-4000-8000-000000000000/review-accepted')
        .set('Authorization', `Bearer ${editorToken}`)
        .send({ accepted: true })
        .expect(404);
      await api().get('/glosses/00000000-0000-4000-8000-000000000000/draft').set('Authorization', `Bearer ${editorToken}`).expect(404);
    });

    it('keeps review state out of the published gloss', async () => {
      const { glossId } = await createGloss();
      await reviews.setGlossAccepted(glossId, true, editor.id);

      const published = await api().get(`/glosses/${glossId}`).set('Authorization', `Bearer ${userToken}`).expect(200);

      expect(published.body).not.toHaveProperty('reviewAccepted');
      expect(published.body).not.toHaveProperty('reviewAcceptedById');
      expect(published.body).not.toHaveProperty('review');
    });
  });

  describe('bulk re-import', () => {
    const fitxa = (name: string, componentCount: number) => ({
      name,
      tr_ca: 'PROVA',
      definitions: ['Nom – Fitxa de prova.'],
      lexical_category: 'Nom',
      phonology: { nombre_mans: '1', localitzacio: 'Boca' },
      compound: {
        is_compound: true,
        components: Array.from({ length: componentCount }, (_, index) => ({
          ordinal: index + 1,
          name: `PART-${index + 1}`,
          phonology: { nombre_mans: '1' },
        })),
      },
    });
    const importFitxa = (body: object) =>
      app.get(BulkImportService).importFiles([{ originalname: 'e2e.json', buffer: Buffer.from(JSON.stringify(body)) }], true);

    it('puts reviews back on the sign video and compound parts at the same positions', async () => {
      const name = `E2E-REIMPORT-${suffix}`;
      const first = await importFitxa(fitxa(name, 2));
      expect(first.errors.filter((issue) => issue.field !== 'search')).toEqual([]);

      const gloss = await prisma.glossData.findFirstOrThrow({
        where: { gloss: name },
        select: { id: true, glossVideos: { select: { videoDataId: true } }, compoundParts: { orderBy: { position: 'asc' } } },
      });
      glossIds.push(gloss.id);
      await reviews.flagField(gloss.glossVideos[0].videoDataId, PhonologyReviewField.location, { suggestion: locationCode, notes: 'sign' }, editor.id);
      await reviews.flagField(gloss.compoundParts[0].inlinePhonologyId!, PhonologyReviewField.handedness, { suggestion: null, notes: 'part 1' }, editor.id);
      await reviews.flagField(gloss.compoundParts[1].inlinePhonologyId!, PhonologyReviewField.handedness, { suggestion: null, notes: 'part 2' }, editor.id);

      const second = await importFitxa(fitxa(name, 1));

      expect(second).toMatchObject({ updated: 1, reviewsDropped: 1 });
      const after = await prisma.glossData.findUniqueOrThrow({
        where: { id: gloss.id },
        select: {
          glossVideos: { select: { videoData: { select: { id: true, phonologyReviews: true } } } },
          compoundParts: { select: { inlinePhonology: { select: { id: true, phonologyReviews: true } } } },
        },
      });
      const signVideoData = after.glossVideos[0].videoData;
      expect(signVideoData.id).not.toBe(gloss.glossVideos[0].videoDataId);
      expect(signVideoData.phonologyReviews).toEqual([
        expect.objectContaining({ field: 'location', notes: 'sign', updatedById: editor.id }),
      ]);
      expect(after.compoundParts).toHaveLength(1);
      expect(after.compoundParts[0].inlinePhonology!.phonologyReviews).toEqual([
        expect.objectContaining({ field: 'handedness', notes: 'part 1' }),
      ]);
    });
  });
});
