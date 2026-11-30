import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { DictionaryService } from '../dictionary/dictionary.service';
import { Game } from './game.schema';

const pending = { dictionaryProgressMigrated: { $ne: true } };
const batchSize = 200;

@Injectable()
export class GameProgressMigration implements OnApplicationBootstrap {
    private readonly logger = new Logger(GameProgressMigration.name);

    constructor(
        @InjectModel(Game.name) private readonly games: Model<Game>,
        private readonly dictionary: DictionaryService
    ) {}

    async onApplicationBootstrap(): Promise<void> {
        const startedAt = Date.now();
        try {
            const initialVersion = await this.dictionary.getReadyVersion('oldest');
            await this.learnHistoricalWords();
            const migrated = await this.refreshTargets(initialVersion);
            this.logger.log(`Migrated ${migrated} games in ${Date.now() - startedAt} ms.`);
        } catch (error) {
            this.logger.error(`Game migration failed after ${Date.now() - startedAt} ms.`, error);
            throw error;
        }
    }

    private async learnHistoricalWords(): Promise<void> {
        const cursor = this.games.find(pending).select('words.word').lean().cursor({ batchSize });
        const spellings = new Set<string>();

        try {
            for await (const { words } of cursor) {
                for (const { word } of words ?? []) {
                    spellings.add(word);
                    if (spellings.size === batchSize) {
                        await this.dictionary.learnAcceptedWords([...spellings]);
                        spellings.clear();
                    }
                }
            }
            await this.dictionary.learnAcceptedWords([...spellings]);
        } finally {
            await cursor.close();
        }
    }

    private async refreshTargets(initialVersion: string): Promise<number> {
        const cursor = this.games.find(pending).select('characters dictionaryVersion').lean().cursor({ batchSize });
        const counts = new Map<string, number>();
        let batch: { _id: Types.ObjectId; possibleWordCount: number; dictionaryVersion: string }[] = [];
        let migrated = 0;

        const flush = async () => {
            if (batch.length === 0) return;
            // Concurrent replicas may repeat a batch, but only the first write marks each game complete.
            const result = await this.games.bulkWrite(
                batch.map(({ _id, possibleWordCount, dictionaryVersion }) => ({
                    updateOne: {
                        filter: { _id, ...pending },
                        update: { $set: { possibleWordCount, dictionaryVersion, dictionaryProgressMigrated: true } },
                    },
                }))
            );
            migrated += result.modifiedCount;
            batch = [];
        };

        try {
            for await (const { _id, characters, dictionaryVersion: savedVersion } of cursor) {
                const dictionaryVersion = savedVersion ?? initialVersion;
                // Tile order is irrelevant, but the original case can affect valid spellings.
                const key = JSON.stringify([dictionaryVersion, [...characters].sort()]);
                let possibleWordCount = counts.get(key);
                if (possibleWordCount === undefined) {
                    possibleWordCount = await this.dictionary.countPossibleWords(characters, dictionaryVersion);
                    if (counts.size === 10_000) counts.delete(counts.keys().next().value);
                    counts.set(key, possibleWordCount);
                }
                batch.push({ _id, possibleWordCount, dictionaryVersion });
                if (batch.length === batchSize) await flush();
            }
            await flush();
            return migrated;
        } finally {
            await cursor.close();
        }
    }
}
