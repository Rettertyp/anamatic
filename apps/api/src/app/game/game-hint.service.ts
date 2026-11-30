import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { GameHintStateDto } from '@retter/api-interfaces';
import { Model } from 'mongoose';
import { DICTIONARY_COLLATION } from '../dictionary/dictionary.schema';
import { DictionaryService } from '../dictionary/dictionary.service';
import { RequestUser } from '../user/user.schema';
import { Game, GameDocument, GameHints } from './game.schema';
import { GameService } from './game.service';

const dailyLimit = 3;
const germanDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

@Injectable()
export class GameHintService {
    constructor(
        @InjectModel(Game.name) private readonly games: Model<Game>,
        private readonly gameService: GameService,
        private readonly dictionary: DictionaryService
    ) {}

    async getState(user: RequestUser, gameId: string): Promise<GameHintStateDto> {
        return this.describe(await this.gameService.findByIdOrThrow(user, gameId));
    }

    async request(user: RequestUser, gameId: string, revision: number): Promise<GameHintStateDto> {
        const game = await this.gameService.findByIdOrThrow(user, gameId);
        const state = this.describe(game);
        if (revision !== state.revision || state.remaining === 0) return state;

        const issuedWords = game.hints?.day === state.day ? game.hints.issuedWords : [];
        const excluded = new Set([...this.foundWords(game), ...issuedWords]);
        if (game.hints) excluded.add(game.hints.word);
        const version = game.dictionaryVersion ?? (await this.dictionary.getReadyVersion('oldest'));
        const word = await this.dictionary.findHint(game.characters, version, [...excluded]);
        if (!word) return { ...state, noCandidate: true };

        return this.save(user, game, {
            day: state.day,
            issuedWords: [...issuedWords, word],
            revision: revision + 1,
            word,
            visibleCharacters: 1,
        });
    }

    async reveal(user: RequestUser, gameId: string, revision: number): Promise<GameHintStateDto> {
        const game = await this.gameService.findByIdOrThrow(user, gameId);
        const state = this.describe(game);
        if (!state.active || state.revision !== revision || game.hints.visibleCharacters >= state.active.length) {
            return state;
        }

        return this.save(user, game, {
            day: game.hints.day,
            issuedWords: game.hints.issuedWords,
            word: game.hints.word,
            revision: revision + 1,
            visibleCharacters: game.hints.visibleCharacters + 1,
        });
    }

    private async save(user: RequestUser, game: GameDocument, hints: GameHints): Promise<GameHintStateDto> {
        // Keep concurrent tabs and retries from consuming a second hint or revealing a different word.
        const updated = await this.games
            .findOneAndUpdate(
                {
                    _id: game._id,
                    'hints.revision': game.hints?.revision ?? { $exists: false },
                    'words.word': { $ne: hints.word },
                },
                { $set: { hints } },
                { returnDocument: 'after', collation: DICTIONARY_COLLATION }
            )
            .exec();
        return updated ? this.describe(updated) : this.getState(user, game._id.toString());
    }

    private foundWords(game: Game): Set<string> {
        return new Set(game.words.map(({ word }) => word.normalize('NFC')));
    }

    private describe(game: Game): GameHintStateDto {
        const day = germanDate.format(Date.now());
        const hint = game.hints;
        const solved = !!hint && this.foundWords(game).has(hint.word);
        const characters = hint && !solved ? [...hint.word] : [];
        return {
            day,
            revision: hint?.revision ?? 0,
            remaining: dailyLimit - (hint?.day === day ? hint.issuedWords.length : 0),
            active: characters.length
                ? {
                      prefix: characters.slice(0, hint.visibleCharacters).join(''),
                      length: characters.length,
                  }
                : null,
            solved,
        };
    }
}
