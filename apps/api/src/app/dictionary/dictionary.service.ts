import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { checkWordConsistsOfChars } from '@retter/util';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter } from 'mongoose';
import { DICTIONARY_COLLATION, DictionaryVersion, DictionaryWord } from './dictionary.schema';
import { getSignature, getSubsetSignatures, getTileRestrictions } from './dictionary-signature';

@Injectable()
export class DictionaryService {
    constructor(
        @InjectModel(DictionaryWord.name) private readonly words: Model<DictionaryWord>,
        @InjectModel(DictionaryVersion.name) private readonly versions: Model<DictionaryVersion>
    ) {}

    async getReadyVersion(order: 'newest' | 'oldest' = 'newest'): Promise<string> {
        const direction = order === 'newest' ? -1 : 1;
        const version = await this.versions
            .findOne({ wordCount: { $gt: 0 } })
            .sort({ importedAt: direction, _id: direction })
            .exec();
        if (!version || !(await this.words.exists({ versions: version._id }).exec())) {
            throw new ServiceUnavailableException(
                'The DWDS dictionary is unavailable. Run yarn dictionary:import before starting the API. See README.md.'
            );
        }
        return version._id;
    }

    async countPossibleWords(letters: string[], version?: string): Promise<number> {
        const dictionaryVersion = version ?? (await this.getReadyVersion());
        return this.words
            .countDocuments(this.getPlayableWords(letters, dictionaryVersion))
            .collation(DICTIONARY_COLLATION)
            .exec();
    }

    async findHint(letters: string[], version: string, excluded: string[]): Promise<string | undefined> {
        const cursor = this.words
            .find({ ...this.getPlayableWords(letters, version), word: { $nin: excluded } })
            .collation(DICTIONARY_COLLATION)
            .select('word -_id')
            .sort({ length: 1, word: 1 })
            .lean()
            .cursor({ batchSize: 20 });
        try {
            for await (const { word } of cursor) {
                if (checkWordConsistsOfChars(word, letters)) return word;
            }
        } finally {
            await cursor.close();
        }
        return undefined;
    }

    private getPlayableWords(letters: string[], version: string): QueryFilter<DictionaryWord> {
        const restrictions = getTileRestrictions(letters);
        return {
            signature: { $in: getSubsetSignatures(letters) },
            $or: [{ versions: version }, { learned: true }],
            ...(restrictions.length > 0 && { $nor: restrictions.map((word) => ({ word })) }),
        };
    }

    async learnAcceptedWords(words: string[]): Promise<void> {
        const spellings = [...new Set(words.map((word) => word.normalize('NFC')))];
        if (spellings.length === 0) return;

        await this.words.bulkWrite(
            spellings.map((word) => ({
                updateOne: {
                    filter: { word },
                    update: {
                        $set: { learned: true },
                        $setOnInsert: { signature: getSignature(word), length: word.length, versions: [] },
                    },
                    upsert: true,
                    collation: DICTIONARY_COLLATION,
                },
            })),
            { ordered: false }
        );
    }
}
