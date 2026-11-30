import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { dwdsFrequencyAnswer, dwdsWordbankAnswer } from '../../assets/types';
import { lastValueFrom } from 'rxjs';
import { wordAnswer, BatchWordCheckResponseDto } from '@retter/api-interfaces';
import { RequestUser } from '../user/user.schema';
import { GameService } from '../game/game.service';
import { GameDocument } from '../game/game.schema';
import { DictionaryService } from '../dictionary/dictionary.service';
import { MIN_WORD_LENGTH } from '@retter/util';

@Injectable()
export class WordService {
    private readonly _log = new Logger(WordService.name);

    constructor(
        private readonly httpService: HttpService,
        private readonly gameService: GameService,
        private readonly dictionary: DictionaryService
    ) {}

    private readonly dwdsUrl = 'https://www.dwds.de/api';

    /**
     * Checks if the word exists in the DWDS database and returns the frequency of the word.
     * If gameId and user are provided, adds the word to the game.
     * @param word The word to check.
     * @param gameId Optional game ID to add the word to.
     * @param user Optional user making the request.
     * @returns The frequency of the word / false if the word does not exist.
     */
    async checkWord(word: string, gameId?: string, user?: RequestUser): Promise<wordAnswer> {
        const answer = await this.validateWord(word);
        if (!answer.wordExists) return answer;

        if (gameId && user) {
            const game = await this.gameService.addWord(user, gameId, word, answer.points);
            return { ...answer, gameProgress: await this.gameService.getProgress(game) };
        }

        await this.dictionary.learnAcceptedWords([word]);
        return answer;
    }

    private async validateWord(word: string): Promise<{ wordExists: true; points: number } | { wordExists: false }> {
        if (!(await this.checkWordExists(word))) return { wordExists: false };

        const frequency = await this.getWordFrequency(word);
        return { wordExists: true, points: this.calculatePoints(word, frequency) };
    }

    /**
     * Checks if a word exists in the word bank.
     * @param word - The word to check.
     * @returns A promise that resolves to a boolean indicating whether the word exists or not.
     */
    private async checkWordExists(word: string): Promise<boolean> {
        if (word.length < MIN_WORD_LENGTH) return false;

        // check if the word exists
        const dwdsExistsData: dwdsWordbankAnswer[] = (
            await lastValueFrom(this.httpService.get(`${this.dwdsUrl}/wb/snippet/`, { params: { q: word } }))
        ).data;

        // if (dwdsExistsData.length === 0)
        return dwdsExistsData.length > 0;
    }

    /**
     * Retrieves the frequency of a word from the DWDS API.
     * @param word - The word to get the frequency for.
     * @returns A Promise that resolves to the frequency of the word.
     */
    private async getWordFrequency(word: string): Promise<number> {
        // check the frequency of the word
        const dwdsFrequencyData: dwdsFrequencyAnswer = (
            await lastValueFrom(this.httpService.get(`${this.dwdsUrl}/frequency/`, { params: { q: word } }))
        ).data;

        return dwdsFrequencyData.frequency;
    }

    /**
     * Calculates the number of points a word should give the player.
     * @param word - The word that was used.
     * @returns number of points the word should give
     */
    private calculatePoints(word: string, wordFrequency: number): number {
        const sum = word.length + (6 - wordFrequency) / 2;

        return Math.floor((sum * (sum + 1)) / 4);
    }

    /**
     * Checks multiple words and adds them to the game.
     * @param words Array of words to check.
     * @param gameId Game ID to add the words to.
     * @param user User making the request.
     * @returns Array of word answers.
     */
    async checkWordsInBatch(words: string[], gameId: string, user: RequestUser): Promise<BatchWordCheckResponseDto> {
        const results: BatchWordCheckResponseDto = [];

        let lastAccepted: { game: GameDocument; answer: wordAnswer } | undefined;
        for (const word of words) {
            const answer = await this.validateWord(word);
            if (answer.wordExists) {
                const game = await this.gameService.addWord(user, gameId, word, answer.points);
                lastAccepted = { game, answer };
            }
            results.push({ word, answer });
        }

        if (lastAccepted) {
            lastAccepted.answer.gameProgress = await this.gameService.getProgress(lastAccepted.game);
        }
        return results;
    }
}
