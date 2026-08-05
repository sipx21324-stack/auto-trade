import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QdrantClient } from '@qdrant/js-client-rest';

@Injectable()
export class QdrantService implements OnModuleInit {
  private readonly logger = new Logger(QdrantService.name);
  private client: QdrantClient | null = null;
  readonly collection = 'celorax_knowledge';
  private ready = false;

  constructor(private readonly config: ConfigService) {}

  get isReady(): boolean {
    return this.ready && !!this.client;
  }

  getClient(): QdrantClient | null {
    return this.client;
  }

  async onModuleInit() {
    const url = (
      this.config.get<string>('QDRANT_URL') ?? 'http://127.0.0.1:6333'
    ).replace(/\/$/, '');
    try {
      this.client = new QdrantClient({ url, checkCompatibility: false });
      await this.client.getCollections();
      this.ready = true;
      this.logger.log(`Qdrant connected @ ${url}`);
    } catch (err) {
      this.ready = false;
      this.client = null;
      this.logger.warn(
        `Qdrant unavailable (${(err as Error).message}) — RAG disabled until QDRANT_URL is up`,
      );
    }
  }

  async ensureCollection(vectorSize: number): Promise<boolean> {
    if (!this.client || !this.ready) return false;
    try {
      const cols = await this.client.getCollections();
      const exists = (cols.collections ?? []).some(
        (c) => c.name === this.collection,
      );
      if (!exists) {
        await this.client.createCollection(this.collection, {
          vectors: { size: vectorSize, distance: 'Cosine' },
        });
        this.logger.log(
          `Created Qdrant collection ${this.collection} dim=${vectorSize}`,
        );
      }
      return true;
    } catch (err) {
      this.logger.warn(`ensureCollection: ${(err as Error).message}`);
      return false;
    }
  }
}
