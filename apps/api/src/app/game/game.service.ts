import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { checkWordConsistsOfChars } from '@retter/util';
import { Game, GameDocument } from './game.schema';
import { Model, Types } from 'mongoose';
import { RequestUser, UserDocument } from '../user/user.schema';
import { CreatedGameDto, GameProgressDto } from '@retter/api-interfaces';
import { DictionaryService } from '../dictionary/dictionary.service';
import { DICTIONARY_COLLATION } from '../dictionary/dictionary.schema';

@Injectable()
export class GameService {
    private readonly N_BEST_SHOWN = 4;
    private readonly N_BEST_KEPT = 50;
    private readonly N_LAST_SHOWN = 6;
    private readonly N_LAST_KEPT = 100;

    constructor(
        @InjectModel(Game.name) private readonly gameModel: Model<Game>,
        private readonly dictionary: DictionaryService
    ) {}

    /**
     * Retrieves all games associated with a user.
     * @param user - The user object.
     * @returns A promise that resolves to an array of GameDocument objects.
     */
    async findAll(user: RequestUser): Promise<GameDocument[]> {
        return this.gameModel.find({ user: user._id }).exec();
    }

    /**
     * Retrieves a game by id.
     * @param user - The user object.
     * @param id - The id of the game.
     * @returns A promise that resolves to the GameDocument object.
     */
    async findByIdOrThrow(user: RequestUser, gameId: string): Promise<GameDocument> {
        const game = await this.gameModel.findById(gameId).exec();

        if (!game) {
            throw new NotFoundException(`No game found with id ${gameId}`);
        }

        this.checkBelongsToUserOrThrow(user, game);

        return game;
    }

    /**
     * Creates a game.
     * @param user - The user object.
     * @param characters - The characters that the user has to use to make words.
     * @returns A promise that resolves to the created GameDocument object.
     */
    async create(user: RequestUser, characters: string[]): Promise<CreatedGameDto> {
        const dictionaryVersion = await this.dictionary.getReadyVersion();
        const possibleWordCount = await this.dictionary.countPossibleWords(characters, dictionaryVersion);
        try {
            const game = new this.gameModel({
                user: user._id,
                characters,
                words: [],
                possibleWordCount,
                dictionaryVersion,
                dictionaryProgressMigrated: true,
            });
            await game.save();

            // Clean up old games after creating a new one
            await this.cleanupOldGames(user);

            return { _id: game._id.toString(), possibleWordCount, knownWordsFoundCount: 0 };
        } catch (error) {
            throw new BadRequestException(`The game does not fit the schema!`);
        }
    }

    /**
     * Deletes a game.
     * @param user - The user object.
     * @param id - The id of the game.
     * @returns A promise that resolves when the game is deleted.
     */
    async delete(user: RequestUser, gameId: string): Promise<void> {
        // delete the game
        const deletedGame = await this.gameModel
            .findOneAndDelete({ _id: new Types.ObjectId(gameId), user: user._id })
            .exec();

        if (!deletedGame) {
            throw new NotFoundException(`No game found with id ${gameId}`);
        }
    }

    /**
     * Adds a word to a game.
     * @param user - The user object.
     * @param id - The id of the game.
     * @param wordDto - The word to add to the game.
     * @returns A promise that resolves to the updated GameDocument object.
     */
    async addWord(user: RequestUser, gameId: string, word: string, points: number): Promise<GameDocument> {
        const game = await this.findByIdOrThrow(user, gameId);

        // check if the word is already in the game
        if (game.words.some((entry) => entry.word === word)) {
            throw new BadRequestException(`Word ${word} is already in the game.`);
        }

        // check if the word can be made with the characters
        if (!checkWordConsistsOfChars(word, game.characters)) {
            throw new BadRequestException(`Word ${word} cannot be made with the characters of the game.`);
        }

        await this.dictionary.learnAcceptedWords([word]);

        const updated = await this.gameModel
            .findOneAndUpdate(
                { _id: game._id, 'words.word': { $ne: word } },
                {
                    $push: { words: { word, points } },
                    $inc: { totalScore: points },
                    $set: { lastPlayed: new Date() },
                },
                { returnDocument: 'after', runValidators: true, collation: DICTIONARY_COLLATION }
            )
            .exec();
        if (!updated) {
            throw new BadRequestException(`Word ${word} could not be added to the game.`);
        }
        return updated;
    }

    async getProgress(game: GameDocument): Promise<GameProgressDto> {
        const dictionaryVersion = game.dictionaryVersion ?? (await this.dictionary.getReadyVersion('oldest'));
        const count = await this.dictionary.countPossibleWords(game.characters, dictionaryVersion);
        const possibleWordCount = Math.max(game.possibleWordCount ?? 0, count);
        if (possibleWordCount !== game.possibleWordCount) {
            // A slower request must not overwrite a target calculated after more words were learned.
            await this.gameModel.updateOne({ _id: game._id }, { $max: { possibleWordCount } }).exec();
        }
        return {
            possibleWordCount,
            knownWordsFoundCount: new Set(game.words.map(({ word }) => word.normalize('NFC'))).size,
        };
    }

    /**
     * Finds the best games for a user.
     * @param user The user to find the best games for.
     * @returns A promise that resolves to an array of GameDocument objects.
     */
    async findBest(user: RequestUser): Promise<GameDocument[]> {
        return this.gameModel.find({ user: user._id }).sort({ totalScore: 'desc' }).limit(this.N_BEST_SHOWN).exec();
    }

    /**
     * Finds the most recently played games for a user.
     * Sorted by lastPlayed timestamp in descending order.
     */
    async findLast(user: RequestUser): Promise<GameDocument[]> {
        return this.gameModel.find({ user: user._id }).sort({ lastPlayed: 'desc' }).limit(this.N_LAST_SHOWN).exec();
    }

    /**
     * Finds the global top 10 games across all users.
     * @returns A promise that resolves to an array of games with populated user information.
     */
    async findGlobalLeaderboard() {
        return this.gameModel
            .find()
            .populate<{ user: Pick<UserDocument, '_id' | 'name'> | null }>('user', 'name')
            .sort({ totalScore: -1 })
            .limit(10)
            .exec();
    }

    /**
     * Checks if a game belongs to a specific user.
     * @param user - The user object.
     * @param game - The game object.
     * @returns True if the game belongs to the user, false otherwise.
     */
    private checkBelongsToUserOrThrow(user: RequestUser, game: GameDocument): void {
        if (!game.user.equals(user._id)) {
            throw new UnauthorizedException(`Game with id ${game._id} does not belong to user ${user.name}`);
        }
    }

    /**
     * Cleans up old games for a user, keeping only:
     * - Best 10 games (by totalScore)
     * - Last 20 games (by lastPlayed)
     * @param user - The user object.
     */
    private async cleanupOldGames(user: RequestUser): Promise<void> {
        // Get best 10 games by score
        const bestGames = await this.gameModel
            .find({ user: user._id })
            .sort({ totalScore: -1 })
            .limit(this.N_BEST_KEPT)
            .select('_id')
            .exec();

        // Get last 20 games by lastPlayed
        const lastGames = await this.gameModel
            .find({ user: user._id })
            .sort({ lastPlayed: -1 })
            .limit(this.N_LAST_KEPT)
            .select('_id')
            .exec();

        // Combine IDs to keep (union of both sets)
        const idsToKeep = new Set<string>();
        bestGames.forEach((game) => idsToKeep.add(game._id.toString()));
        lastGames.forEach((game) => idsToKeep.add(game._id.toString()));

        // Delete all games that are not in the idsToKeep set
        await this.gameModel
            .deleteMany({
                user: user._id,
                _id: { $nin: Array.from(idsToKeep).map((id) => new Types.ObjectId(id)) },
            })
            .exec();
    }
}
