import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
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
        const signatures = getSubsetSignatures(letters);
        if (signatures.length === 0) return 0;

        const restrictions = getTileRestrictions(letters);
        return this.words
            .countDocuments({
                signature: { $in: signatures },
                $or: [{ versions: dictionaryVersion }, { learned: true }],
                ...(restrictions.length > 0 && { $nor: restrictions.map((word) => ({ word })) }),
            })
            .collation(DICTIONARY_COLLATION)
            .exec();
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
