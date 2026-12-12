import { Prisma } from '@prisma/client';

export const publicUserSelect = {
  id: true,
  username: true,
  name: true,
  lastName: true,
} satisfies Prisma.UserSelect;
