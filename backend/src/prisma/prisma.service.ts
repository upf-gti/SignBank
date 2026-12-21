import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

// Review state is internal to SigneBML, so no query returns it unless it selects it explicitly.
// The client keeps its default type so transaction and payload types stay shared; the omitted
// columns still show up in those types.
const clientOptions: Prisma.PrismaClientOptions = {
  log: ['warn', 'error'],
  omit: {
    glossData: { reviewAccepted: true, reviewAcceptedById: true, reviewAcceptedAt: true },
  },
};

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super(clientOptions);
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  async cleanDatabase() {
    if (process.env.NODE_ENV === 'production') return;
    
    const models = Reflect.ownKeys(this).filter((key) => key[0] !== '_');
    
    return Promise.all(
      models.map((modelKey) => this[modelKey as string].deleteMany()),
    );
  }
}
