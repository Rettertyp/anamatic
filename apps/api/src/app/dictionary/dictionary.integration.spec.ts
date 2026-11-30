import { HttpService } from '@nestjs/axios';
import { Connection, createConnection, Model, Types } from 'mongoose';
import { of } from 'rxjs';
import { GameHintService } from '../game/game-hint.service';
import { GameController } from '../game/game.controller';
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
        const plan = await words
            .find({ signature: { $in: ['eenss', 'ees'] }, versions: imported.version })
            .collation({ locale: 'simple' })
            .explain();
        expect(JSON.stringify(plan)).toContain('signature_1_versions_1');
    });

    it('learns verified spellings and updates targets after submissions and on reload', async () => {
        await importWords('Essen');
        const created = await gameService.create(user, letters);
        const other = await gameService.create(user, letters);
        expect(created).toMatchObject({ possibleWordCount: 1, knownWordsFoundCount: 0 });
        const get = jest.fn((url: string, options: { params: { q: string } }) =>
            of({ data: url.includes('frequency') ? { frequency: 4 } : options.params.q === 'nein' ? [] : [{}] })
        );
        const service = new WordService({ get } as unknown as HttpService, gameService, dictionary);
        const controller = new GameController(gameService);

        await expect(service.checkWord('nein')).resolves.toEqual({ wordExists: false });
        await expect(service.checkWordsInBatch(['Zebra'], created._id, user)).rejects.toThrow('cannot be made');
        expect(await words.countDocuments()).toBe(1);

        const accepted = await service.checkWord('essen', created._id, user);
        expect(accepted).toEqual({
            wordExists: true,
            points: 10,
            gameProgress: { possibleWordCount: 2, knownWordsFoundCount: 1 },
        });
        expect(await games.findById(other._id).lean().exec()).toMatchObject({ possibleWordCount: 1 });
        await expect(controller.getGame(user, other._id)).resolves.toMatchObject({
            possibleWordCount: 2,
            knownWordsFoundCount: 0,
        });
        expect(await games.findById(other._id).lean().exec()).toMatchObject({ possibleWordCount: 2 });

        const batch = await service.checkWordsInBatch(['See', 'Ass'], created._id, user);
        expect(batch[0].answer).toMatchObject({ wordExists: true, points: 5 });
        expect(batch[1].answer.gameProgress).toEqual({ possibleWordCount: 4, knownWordsFoundCount: 3 });
        await Promise.all([service.checkWord('As'), service.checkWord('As')]);
        await expect(controller.getGame(user, other._id)).resolves.toMatchObject({ possibleWordCount: 5 });

        const duplicates = await Promise.allSettled([
            service.checkWord('Essen', created._id, user),
            service.checkWord('Essen', created._id, user),
        ]);
        expect(duplicates.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
        const game = await gameService.findByIdOrThrow(user, created._id);
        expect(game.words.map(({ word }) => word)).toEqual(['essen', 'See', 'Ass', 'Essen']);
        expect(game.totalScore).toBe(30);
        expect(await words.countDocuments({ learned: true })).toBe(5);

        await importWords('Sehen');
        expect((await gameService.create(user, letters)).possibleWordCount).toBe(5);
        expect(await gameService.getProgress(game)).toEqual({ possibleWordCount: 5, knownWordsFoundCount: 4 });
    });

    it('counts a learned spelling that can use the uppercase equivalent of a tile', async () => {
        await importWords('Essen');
        const game = await gameService.create(user, letters);
        const updated = await gameService.addWord(user, game._id, 'ſee', 5);

        expect(await gameService.getProgress(updated)).toEqual({ possibleWordCount: 2, knownWordsFoundCount: 1 });
        expect(await dictionary.countPossibleWords([...'ees'])).toBe(0);
    });

    it('issues playable hints once per request, persists reveals and enforces the daily limit per game', async () => {
        await importWords('As', 'Ass', 'Essen', 'Nase', 'See', 'Sehen');
        const hints = new GameHintService(games, gameService, dictionary);
        const { _id } = await gameService.create(user, letters);
        const other = await gameService.create(user, letters);
        await gameService.addWord(user, _id, 'As', 2);

        const concurrent = await Promise.all([hints.request(user, _id, 0), hints.request(user, _id, 0)]);
        expect(concurrent[0]).toEqual(concurrent[1]);
        const first = concurrent[0];
        expect(first).toMatchObject({ remaining: 2, active: { prefix: 'A', length: 3 } });
        expect(JSON.stringify(first)).not.toContain('Ass');
        expect(await hints.getState(user, _id)).toEqual(first);

        const partial = await hints.reveal(user, _id, first.revision);
        expect(partial).toMatchObject({ remaining: 2, active: { prefix: 'As', length: 3 } });
        expect(await hints.reveal(user, _id, first.revision)).toEqual(partial);
        const full = await hints.reveal(user, _id, partial.revision);
        expect(full.active?.prefix).toBe('Ass');
        expect(await hints.reveal(user, _id, full.revision)).toEqual(full);

        expect(await hints.request(user, _id, full.revision)).toEqual(full);
        await gameService.addWord(user, _id, 'Ass', 5);
        const second = await hints.request(user, _id, full.revision);
        expect(second).toMatchObject({ remaining: 1, active: { prefix: 'S', length: 3 } });
        await gameService.addWord(user, _id, 'See', 5);
        expect(await hints.getState(user, _id)).toMatchObject({ remaining: 1, active: null, solved: true });

        const third = await hints.request(user, _id, second.revision);
        expect(third).toMatchObject({ remaining: 0, active: { prefix: 'N', length: 4 } });
        expect(await hints.request(user, _id, third.revision)).toEqual(third);
        expect((await hints.request(user, other._id, 0)).remaining).toBe(2);

        // Move the stored quota to yesterday while keeping the active hint.
        await games.updateOne({ _id }, { $set: { 'hints.day': '2000-01-01' } }).exec();
        const refreshed = await hints.getState(user, _id);
        expect(refreshed).toMatchObject({ remaining: 3, active: third.active });
        expect(await hints.request(user, _id, third.revision)).toEqual(refreshed);
        await gameService.addWord(user, _id, 'Nase', 5);
        const nextDay = await hints.request(user, _id, third.revision);
        expect(nextDay).toMatchObject({ remaining: 2, active: { prefix: 'E', length: 5 } });
        await expect(hints.getState({ ...user, _id: new Types.ObjectId() }, _id)).rejects.toThrow('does not belong');
    });

    it('does not charge for a hint when no undetected word can be made', async () => {
        await importWords('As', 'Sehen');
        const { _id } = await gameService.create(user, letters);
        await gameService.addWord(user, _id, 'As', 2);
        const hints = new GameHintService(games, gameService, dictionary);
        expect(await hints.request(user, _id, 0)).toMatchObject({ remaining: 3, noCandidate: true, active: null });
    });

    it('learns all historical words before refreshing even previously saved targets', async () => {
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
            {
                ...legacy,
                _id: new Types.ObjectId(),
                words: [
                    { word: 'See', points: 7 },
                    { word: 'Ass', points: 5 },
                ],
                totalScore: 12,
                possibleWordCount: 8,
            },
        ]);
        await expect(migration.onApplicationBootstrap()).rejects.toThrow('dictionary is unavailable');
        expect(await games.countDocuments({ possibleWordCount: null })).toBe(2);

        const { version } = await importWords('See', 'Essen');
        const count = jest.spyOn(dictionary, 'countPossibleWords');
        await migration.onApplicationBootstrap();
        await migration.onApplicationBootstrap();
        expect(count).toHaveBeenCalledTimes(1);
        const migrated = await games.findById(insertedIds[0]).lean().exec();
        expect(migrated).toMatchObject({ ...legacy, possibleWordCount: 3, dictionaryVersion: version });
        expect((await games.findById(insertedIds[1]).lean().exec()).possibleWordCount).toBe(3);
        expect(await games.findById(insertedIds[2]).lean().exec()).toMatchObject({
            possibleWordCount: 3,
            words: [
                { word: 'See', points: 7 },
                { word: 'Ass', points: 5 },
            ],
            totalScore: 12,
            lastPlayed,
        });
        expect(await words.countDocuments({ learned: true })).toBe(2);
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
