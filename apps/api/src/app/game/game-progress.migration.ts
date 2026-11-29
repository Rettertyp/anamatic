import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { DictionaryService } from '../dictionary/dictionary.service';
import { Game } from './game.schema';

@Injectable()
export class GameProgressMigration implements OnApplicationBootstrap {
    private readonly logger = new Logger(GameProgressMigration.name);

    constructor(
        @InjectModel(Game.name) private readonly games: Model<Game>,
        private readonly dictionary: DictionaryService
    ) {}

    async onApplicationBootstrap(): Promise<void> {
        const startedAt = Date.now();
        let migrated = 0;
        try {
            const version = await this.dictionary.getReadyVersion('oldest');
            // A null filter matches both null and missing fields.
            const pending = { possibleWordCount: null };
            const cursor = this.games.find(pending).select('_id characters').lean().cursor({ batchSize: 200 });
            const counts = new Map<string, number>();
            let batch: { _id: Types.ObjectId; possibleWordCount: number }[] = [];

            const flush = async () => {
                if (batch.length === 0) return;
                // The conditional write lets simultaneous replicas backfill safely.
                const result = await this.games.bulkWrite(
                    batch.map(({ _id, possibleWordCount }) => ({
                        updateOne: {
                            filter: { _id, ...pending },
                            update: { $set: { possibleWordCount, dictionaryVersion: version } },
                        },
                    }))
                );
                migrated += result.modifiedCount;
                batch = [];
            };

            try {
                for await (const { _id, characters } of cursor) {
                    // Tile order is irrelevant, but the original case can affect valid spellings.
                    const key = JSON.stringify([...characters].sort());
                    let possibleWordCount = counts.get(key);
                    if (possibleWordCount === undefined) {
                        possibleWordCount = await this.dictionary.countPossibleWords(characters, version);
                        if (counts.size === 10_000) counts.delete(counts.keys().next().value);
                        counts.set(key, possibleWordCount);
                    }
                    batch.push({ _id, possibleWordCount });
                    if (batch.length === 200) await flush();
                }
                await flush();
            } finally {
                await cursor.close();
            }
            this.logger.log(`Migrated ${migrated} games in ${Date.now() - startedAt} ms.`);
        } catch (error) {
            this.logger.error(
                `Game migration failed after ${migrated} acknowledged updates in ${Date.now() - startedAt} ms.`,
                error
            );
            throw error;
        }
    }
}
