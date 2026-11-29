import { Injectable, signal } from '@angular/core';
import { GameProgressDto } from '@retter/api-interfaces';

@Injectable({
    providedIn: 'root',
})
export class GameSessionService {
    private readonly gameIdSignal = signal<string | null>(null);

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

        // Successful submissions can finish in a different order from their writes.
        if (progress.knownWordsFoundCount >= (this.progress()?.knownWordsFoundCount ?? 0)) {
            this.progressSignal.set({
                possibleWordCount: progress.possibleWordCount,
                knownWordsFoundCount: progress.knownWordsFoundCount,
            });
        }
    }
}
