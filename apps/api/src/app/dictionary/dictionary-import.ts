import { createHash } from 'node:crypto';
import { Model } from 'mongoose';
import { SaxesParser } from 'saxes';
import { MIN_WORD_LENGTH } from '@retter/util';
import { DICTIONARY_LETTERS, getSignature } from './dictionary-signature';
import { DICTIONARY_COLLATION, DictionaryVersion, DictionaryWord } from './dictionary.schema';

const unsupportedCharacter = new RegExp(`[^${DICTIONARY_LETTERS}]`);
const batchSize = 1000;

export async function readDwdsHeadwords(xml: AsyncIterable<string>): Promise<string[]> {
    const words = new Set<string>();
    const path: string[] = [];
    const parser = new SaxesParser();
    parser.on('opentag', ({ name, attributes }) => {
        path.push(name);
        if (name !== 'feat' || attributes.att !== 'writtenForm' || path.length !== 5) return;
        const [resource, lexicon, entry, form] = path;
        if (resource !== 'LexicalResource' || lexicon !== 'Lexicon' || entry !== 'LexicalEntry') return;
        if (form !== 'Lemma' && form !== 'WordForm') return;

        const word = attributes.val?.normalize('NFC');
        if (word?.length >= MIN_WORD_LENGTH && !unsupportedCharacter.test(word)) words.add(word);
    });
    parser.on('closetag', () => path.pop());

    for await (const chunk of xml) parser.write(chunk);
    parser.close();
    if (words.size === 0) throw new Error('No playable headwords found in the DWDS LMF XML.');
    return [...words].sort();
}

export async function importDwdsDictionary(
    xml: AsyncIterable<string>,
    words: Model<DictionaryWord>,
    versions: Model<DictionaryVersion>,
): Promise<{ version: string; wordCount: number }> {
    const headwords = await readDwdsHeadwords(xml);
    // Fingerprint the playable list so equivalent imports share one snapshot.
    const hash = createHash('sha256');
    for (const word of headwords) hash.update(word + '\n');
    const version = hash.digest('hex');

    await words.createIndexes();
    for (let offset = 0; offset < headwords.length; offset += batchSize) {
        console.log(
            `Importing headwords ${offset + 1} to ${Math.min(offset + batchSize, headwords.length)} of ${headwords.length}...`,
        );
        await words.bulkWrite(
            headwords.slice(offset, offset + batchSize).map((word) => ({
                updateOne: {
                    filter: { word },
                    update: {
                        $setOnInsert: { word, signature: getSignature(word), length: word.length },
                        $addToSet: { versions: version },
                    },
                    upsert: true,
                    collation: DICTIONARY_COLLATION,
                },
            })),
            { ordered: false },
        );
    }

    const wordCount = headwords.length;
    await versions
        .updateOne({ _id: version }, { $setOnInsert: { wordCount, importedAt: new Date() } }, { upsert: true })
        .exec();
    return { version, wordCount };
}
