import { Injectable, signal } from '@angular/core';
import { GameProgressDto } from '@retter/api-interfaces';

@Injectable({
    providedIn: 'root',
})
export class GameSessionService {
    private readonly gameIdSignal = signal<string | null>(null);
    readonly currentGameId = this.gameIdSignal.asReadonly();

    private readonly progressSignal = signal<GameProgressDto | null>(null);
    readonly progress = this.progressSignal.asReadonly();

    get gameId(): string | null {
        return this.gameIdSignal();
    }

    setGameId(gameId: string | null): void {
        if (this.gameId !== gameId) this.progressSignal.set(null);
        this.gameIdSignal.set(gameId);
    }

    updateProgress(gameId: string | null, progress: GameProgressDto): void {
        if (!gameId || this.gameId !== gameId) return;

        // Either count can be newer when successful requests finish out of order.
        this.progressSignal.update((current) => ({
            possibleWordCount: Math.max(progress.possibleWordCount, current?.possibleWordCount ?? 0),
            knownWordsFoundCount: Math.max(progress.knownWordsFoundCount, current?.knownWordsFoundCount ?? 0),
        }));
    }
}
