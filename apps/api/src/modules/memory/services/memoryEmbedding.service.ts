import { prisma } from '../../../infrastructure/database/prisma.js';
import { AIOrchestrator } from '../../../infrastructure/ai/AIOrchestrator.js';
import { logger } from '../../../config/logger.js';
import type { Prisma } from '@prisma/client';

export class MemoryEmbeddingService {
  // Real embeddings when a Gemini key is configured (mock vectors made "relevance" meaningless).
  private static get DEFAULT_PROVIDER(): string {
    return process.env['GOOGLE_AI_API_KEY'] || process.env['GEMINI_API_KEY'] ? 'google' : 'mock';
  }
  private static get DEFAULT_MODEL(): string {
    return process.env['GOOGLE_AI_API_KEY'] || process.env['GEMINI_API_KEY'] ? 'gemini-embedding-001' : 'text-embedding-3-small';
  }
  private static readonly EMBEDDING_VERSION = 'v1';
  private static readonly DIMENSION = 1536;

  /**
   * Generates a vector embedding for a given text.
   */
  public static async generateEmbedding(
    text: string,
    providerName: string = this.DEFAULT_PROVIDER,
    modelName: string = this.DEFAULT_MODEL,
  ): Promise<number[]> {
    try {
      const result = await AIOrchestrator.generateEmbedding(providerName, modelName, text);
      return result.embedding;
    } catch (err) {
      logger.warn(`Failed to generate embedding via ${providerName}/${modelName}, generating fallback pseudo-vector: ${err instanceof Error ? err.message : 'Unknown'}`);
      return this.generateDeterministicPseudoEmbedding(text);
    }
  }

  /**
   * Generates and persists embedding for a specific Memory entity.
   */
  public static async saveMemoryEmbedding(
    memoryId: string,
    text: string,
    providerName: string = this.DEFAULT_PROVIDER,
    modelName: string = this.DEFAULT_MODEL,
  ): Promise<void> {
    try {
      const embedding = await this.generateEmbedding(text, providerName, modelName);
      // With a real provider, anything but a full-size vector is a failed call (the adapter's mock or the
      // text fingerprint). Storing it would leave the memory without real search for good: store nothing,
      // and backfillMissingEmbeddings() embeds it later.
      if (providerName !== 'mock' && !this.isRealEmbedding(embedding, text)) {
        logger.warn(`Embedding not stored for memory ${memoryId} (provider call failed); it will be retried`);
        return;
      }

      await prisma.memoryEmbedding.create({
        data: {
          memoryId,
          modelName,
          embeddingVersion: this.EMBEDDING_VERSION,
          dimension: embedding.length || this.DIMENSION,
          embedding: embedding as unknown as Prisma.InputJsonValue,
        },
      });
    } catch (err) {
      logger.error(`Failed to save memory embedding for memoryId ${memoryId}: ${err instanceof Error ? err.message : 'Unknown'}`);
    }
  }

  /** A full-size vector that isn't our own text fingerprint. */
  private static isRealEmbedding(embedding: number[], text: string): boolean {
    if (!Array.isArray(embedding) || embedding.length !== this.DIMENSION) return false;
    const fingerprint = this.generateDeterministicPseudoEmbedding(text, this.DIMENSION);
    return embedding.some((v, i) => Math.abs(v - (fingerprint[i] ?? 0)) > 1e-9);
  }

  /**
   * Gives a real embedding to active memories that have none of full size — those whose embedding call
   * failed (old 128-number mock vectors, or nothing stored). Runs from the scheduled jobs; does nothing
   * without a configured provider. Returns how many memories were fixed.
   */
  public static async backfillMissingEmbeddings(limit = 50): Promise<number> {
    if (this.DEFAULT_PROVIDER === 'mock') return 0;
    const memories = await prisma.memory.findMany({
      where: {
        status: 'ACTIVE',
        deletedAt: null,
        embeddings: { none: { dimension: this.DIMENSION, modelName: this.DEFAULT_MODEL } },
      },
      select: { id: true, content: true },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    let fixed = 0;
    for (const m of memories) {
      const embedding = await this.generateEmbedding(m.content);
      if (!this.isRealEmbedding(embedding, m.content)) break; // provider still failing: try next round
      await prisma.$transaction([
        prisma.memoryEmbedding.deleteMany({ where: { memoryId: m.id } }),
        prisma.memoryEmbedding.create({
          data: {
            memoryId: m.id,
            modelName: this.DEFAULT_MODEL,
            embeddingVersion: this.EMBEDDING_VERSION,
            dimension: this.DIMENSION,
            embedding: embedding as unknown as Prisma.InputJsonValue,
          },
        }),
      ]);
      fixed++;
    }
    if (fixed) logger.info(`Re-embedded ${fixed} memories that had no real embedding`);
    return fixed;
  }

  /**
   * Computes cosine similarity between two numeric vector arrays.
   * Returns a float in [-1.0, 1.0].
   */
  public static computeCosineSimilarity(vecA: number[], vecB: number[]): number {
    if (!vecA || !vecB || vecA.length === 0 || vecB.length === 0) {
      return 0;
    }

    const length = Math.min(vecA.length, vecB.length);
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < length; i++) {
      const a = vecA[i] || 0;
      const b = vecB[i] || 0;
      dotProduct += a * b;
      normA += a * a;
      normB += b * b;
    }

    if (normA === 0 || normB === 0) {
      return 0;
    }

    const similarity = dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
    return Math.max(-1, Math.min(1, similarity));
  }

  /**
   * Fallback deterministic pseudo-embedding based on character n-grams and hashing.
   * Ensures offline / mock environments produce meaningful similarity tests.
   */
  public static generateDeterministicPseudoEmbedding(text: string, dimension: number = 1536): number[] {
    const vector = new Array(dimension).fill(0);
    const normalized = text.toLowerCase().replace(/[^a-z0-9\s]/g, '');
    const words = normalized.split(/\s+/).filter(Boolean);

    for (let w = 0; w < words.length; w++) {
      const word = words[w];
      if (!word) continue;

      let hash = 0;
      for (let i = 0; i < word.length; i++) {
        hash = (hash << 5) - hash + word.charCodeAt(i);
        hash |= 0;
      }
      const idx = Math.abs(hash) % dimension;
      vector[idx] += 1.0 / (w + 1);

      // Distribute bigram energy
      if (w > 0 && words[w - 1]) {
        const bigram = `${words[w - 1]}_${word}`;
        let biHash = 0;
        for (let i = 0; i < bigram.length; i++) {
          biHash = (biHash << 5) - biHash + bigram.charCodeAt(i);
          biHash |= 0;
        }
        const biIdx = Math.abs(biHash) % dimension;
        vector[biIdx] += 1.5;
      }
    }

    // Normalize to unit vector
    let norm = 0;
    for (let i = 0; i < dimension; i++) {
      norm += vector[i] * vector[i];
    }
    const sqrtNorm = Math.sqrt(norm) || 1.0;
    for (let i = 0; i < dimension; i++) {
      vector[i] = vector[i] / sqrtNorm;
    }

    return vector;
  }
}
