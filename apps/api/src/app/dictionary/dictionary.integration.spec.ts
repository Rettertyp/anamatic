import { HttpService } from '@nestjs/axios';
import { Connection, createConnection, Model, Types } from 'mongoose';
import { of } from 'rxjs';
import { GameProgressMigration } from '../game/game-progress.migration';
import { Game, GameSchema } from '../game/game.schema';
import { GameService } from '../game/game.service';
import { WordService } from '../word/word.service';
import { importDwdsDictionary } from './dictionary-import';
import { DictionaryVersion, DictionaryVersionSchema, DictionaryWord, DictionaryWordSchema } from './dictionary.schema';
import { DictionaryService } from './dictionary.service';

const uri = process.env.TEST_MONGO_URI;
const describeMongo = uri ? describe : describe.skip;

describeMongo('dictionary and game progress with MongoDB', () => {
    const user = { _id: new Types.ObjectId(), name: 'Alex' };
    const letters = [...'EESSNAS'];
    let connection: Connection;
    let games: Model<Game>;
    let words: Model<DictionaryWord>;
    let versions: Model<DictionaryVersion>;
    let dictionary: DictionaryService;
    let gameService: GameService;
    let migration: GameProgressMigration;

    async function importWords(...headwords: string[]) {
        async function* xml() {
            const entries = headwords.map(
                (word) => `<LexicalEntry><Lemma><feat att="writtenForm" val="${word}"/></Lemma></LexicalEntry>`
            );
            yield `<LexicalResource><Lexicon>${entries.join('')}</Lexicon></LexicalResource>`;
        }
        return importDwdsDictionary(xml(), words, versions);
    }

    beforeAll(async () => {
        connection = await createConnection(uri, { dbName: `anamatic_test_${new Types.ObjectId()}` }).asPromise();
        await connection.db.createCollection('dictionary_words', { collation: { locale: 'de', strength: 2 } });
        games = connection.model(Game.name, GameSchema);
        words = connection.model(DictionaryWord.name, DictionaryWordSchema);
        versions = connection.model(DictionaryVersion.name, DictionaryVersionSchema);
        dictionary = new DictionaryService(words, versions);
        gameService = new GameService(games, dictionary);
        migration = new GameProgressMigration(games, dictionary);
        await Promise.all([games.init(), words.init(), versions.init()]);
    });

    afterAll(async () => {
        await connection?.dropDatabase();
        await connection?.close();
    });

    beforeEach(async () => {
        await Promise.all([games.deleteMany({}), words.deleteMany({}), versions.deleteMany({})]);
    });

    it('deduplicates imports and counts case-sensitive words using an indexed multiset query', async () => {
        const entries = ['Essen', 'essen', 'See', 'Essen', 'Sesee', 'Sehen', 'A', 'ABCDEFGHIJK', 'A&#x308;ra', 'Ära'];
        const imported = await importWords(...entries);
        expect(imported).toEqual(await importWords(...entries.reverse()));
        expect(imported.wordCount).toBe(7);
        expect(await words.countDocuments()).toBe(7);
        expect(await dictionary.countPossibleWords(letters)).toBe(3);
        expect(await dictionary.countPossibleWords([...letters, 'E'])).toBe(4);
        expect(await dictionary.countPossibleWords([...'ABCDEFGHIJK'])).toBe(1);
        expect(await dictionary.countPossibleWords([...'eEssN'])).toBe(2);
        expect(await dictionary.countKnownWords(['Essen', 'essen', 'ESSEN', 'Essen'], imported.version)).toBe(2);
        const plan = await words
            .find({ signature: { $in: ['eenss', 'ees'] }, versions: imported.version })
            .collation({ locale: 'simple' })
            .explain();
        expect(JSON.stringify(plan)).toContain('signature_1_versions_1');
    });

    it('snapshots new games, leaves scoring to DWDS, and guards concurrent duplicate submissions', async () => {
        await importWords('Essen', 'essen');
        const created = await gameService.create(user, letters);
        expect(created).toMatchObject({ possibleWordCount: 2, knownWordsFoundCount: 0 });
        await importWords('See');
        expect((await gameService.create(user, letters)).possibleWordCount).toBe(1);
        const get = jest.fn((url: string) => of({ data: url.includes('frequency') ? { frequency: 4 } : [{}] }));
        const service = new WordService({ get } as unknown as HttpService, gameService);

        const accepted = await service.checkWord('Essen', created._id, user);
        expect(accepted).toMatchObject({ wordExists: true, points: 10, gameProgress: { knownWordsFoundCount: 1 } });
        const batch = await service.checkWordsInBatch(['See', 'essen'], created._id, user);
        expect(batch[0].answer).toMatchObject({ wordExists: true, points: 5 });
        expect(batch[1].answer.gameProgress).toEqual({ possibleWordCount: 2, knownWordsFoundCount: 2 });
        const duplicates = await Promise.allSettled([
            service.checkWord('Ass', created._id, user),
            service.checkWord('Ass', created._id, user),
        ]);
        expect(duplicates.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
        const game = await gameService.findByIdOrThrow(user, created._id);
        expect(game.words.map(({ word }) => word)).toEqual(['Essen', 'See', 'essen', 'Ass']);
        expect(game.totalScore).toBe(30);
        expect(await gameService.getProgress(game)).toEqual({ possibleWordCount: 2, knownWordsFoundCount: 2 });
    });

    it('fails safely before import and backfills null or missing counts without changing game data', async () => {
        const lastPlayed = new Date('2024-01-01T00:00:00Z');
        const legacy = {
            user: user._id,
            characters: letters,
            words: [{ word: 'See', points: 7 }],
            totalScore: 7,
            lastPlayed,
        };
        const { insertedIds } = await games.collection.insertMany([
            legacy,
            { ...legacy, _id: new Types.ObjectId(), characters: [...letters].reverse(), possibleWordCount: null },
            { ...legacy, _id: new Types.ObjectId(), possibleWordCount: 8 },
        ]);
        await expect(migration.onApplicationBootstrap()).rejects.toThrow('dictionary is unavailable');
        expect(await games.countDocuments({ possibleWordCount: null })).toBe(2);

        const { version } = await importWords('See', 'Essen');
        const count = jest.spyOn(dictionary, 'countPossibleWords');
        await migration.onApplicationBootstrap();
        await migration.onApplicationBootstrap();
        expect(count).toHaveBeenCalledTimes(1);
        const migrated = await games.findById(insertedIds[0]).lean().exec();
        expect(migrated).toMatchObject({ ...legacy, possibleWordCount: 2, dictionaryVersion: version });
        expect((await games.findById(insertedIds[1]).lean().exec()).possibleWordCount).toBe(2);
        expect((await games.findById(insertedIds[2]).lean().exec()).possibleWordCount).toBe(8);
        count.mockRestore();
    });

    it('allows multiple replicas to retry after a failed migration', async () => {
        await importWords('See');
        const { insertedId } = await games.collection.insertOne({ user: user._id, characters: letters });
        const count = jest.spyOn(dictionary, 'countPossibleWords').mockRejectedValueOnce(new Error('query failed'));
        await expect(migration.onApplicationBootstrap()).rejects.toThrow('query failed');
        expect((await games.findById(insertedId).lean().exec()).possibleWordCount).toBeUndefined();

        await Promise.all([migration.onApplicationBootstrap(), migration.onApplicationBootstrap()]);
        expect((await games.findById(insertedId).lean().exec()).possibleWordCount).toBe(1);
        count.mockRestore();
    });
});
