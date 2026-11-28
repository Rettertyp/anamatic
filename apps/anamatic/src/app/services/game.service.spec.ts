import { describe, expect, it, vi } from 'vitest';
import { Router } from '@angular/router';
import { ApiService } from './api.service';
import { CharacterService } from './character.service';
import { GameSessionService } from './game-session.service';
import { GameService } from './game.service';
import { ScoreService } from './score.service';
import { WordCheckerService } from './word-checker.service';
import { WordListService } from './word-list.service';

describe('dictionary progress after a submission', () => {
    it('uses the server count and still scores words outside the dictionary', async () => {
        const session = new GameSessionService();
        session.setGameId('game');
        session.updateProgress('game', { knownWordsFoundCount: 0, possibleWordCount: 2 });
        const words = new WordListService();
        const score = new ScoreService();
        const checkWord = vi
            .fn()
            .mockResolvedValueOnce({
                wordExists: true,
                points: 2,
                gameProgress: { knownWordsFoundCount: 1, possibleWordCount: 2 },
            })
            .mockResolvedValueOnce({
                wordExists: true,
                points: 3,
                gameProgress: { knownWordsFoundCount: 1, possibleWordCount: 2 },
            })
            .mockResolvedValueOnce({
                wordExists: true,
                points: 4,
                gameProgress: { knownWordsFoundCount: 2, possibleWordCount: 2 },
            });
        const service = new GameService(
            { checkWord } as unknown as WordCheckerService,
            words,
            session,
            {} as CharacterService,
            {} as ApiService,
            score,
            {} as Router
        );

        await service.processInput('Essen');
        expect(session.progress()?.knownWordsFoundCount).toBe(1);
        await service.processInput('Essen');
        expect(checkWord).toHaveBeenCalledTimes(1);
        await service.processInput('See');
        expect(session.progress()?.knownWordsFoundCount).toBe(1);
        await service.processInput('essen');
        expect(session.progress()?.knownWordsFoundCount).toBe(2);
        expect(words.correctWords().map(({ word }) => word)).toEqual(expect.arrayContaining(['Essen', 'See', 'essen']));
        expect(score.currentScore()).toBe(9);
    });

    it('ignores progress received out of order or for a previous game', () => {
        const session = new GameSessionService();
        session.setGameId('first');
        session.updateProgress('first', { knownWordsFoundCount: 2, possibleWordCount: 2 });
        session.updateProgress('first', { knownWordsFoundCount: 1, possibleWordCount: 2 });
        expect(session.progress()?.knownWordsFoundCount).toBe(2);
        session.setGameId('second');
        session.updateProgress('first', { knownWordsFoundCount: 2, possibleWordCount: 2 });
        expect(session.progress()).toBeNull();
    });
});
