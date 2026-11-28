import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { LeaderboardEntryDto } from '@retter/api-interfaces';
import { catchError, map, of } from 'rxjs';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { CharacterService } from '../../services/character.service';
import { GameSessionService } from '../../services/game-session.service';
import { ScoreService } from '../../services/score.service';
import { WordListService } from '../../services/word-list.service';

type LeaderboardState =
    { status: 'loading' } | { status: 'loaded'; entries: LeaderboardEntryDto[] } | { status: 'error' };

@Component({
    selector: 'app-leaderboard',
    imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule, RouterLink],
    templateUrl: './leaderboard.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    styleUrls: ['./leaderboard.component.css'],
})
export class LeaderboardComponent {
    private readonly apiService = inject(ApiService);
    private readonly authService = inject(AuthService);
    private readonly characterService = inject(CharacterService);
    private readonly gameSessionService = inject(GameSessionService);
    private readonly scoreService = inject(ScoreService);
    private readonly wordListService = inject(WordListService);
    private readonly router = inject(Router);

    protected readonly leaderboard = toSignal<LeaderboardState, LeaderboardState>(
        this.apiService.getLeaderboard().pipe(
            map((entries): LeaderboardState => ({ status: 'loaded', entries })),
            catchError(() => of<LeaderboardState>({ status: 'error' })),
        ),
        { initialValue: { status: 'loading' } },
    );

    async challenge(characters: string[]): Promise<void> {
        if (!this.authService.isLoggedIn()) {
            // For anonymous users, just start a game with these characters
            this.characterService.setCharacterList(characters);
            this.gameSessionService.setGameId(null);
            this.wordListService.resetAll();
            this.scoreService.reset();
            await this.router.navigate(['/game']);
        } else {
            // For logged-in users, create a new game in the backend
            const created = await this.apiService.createGame(characters);
            this.characterService.setCharacterList(characters);
            this.gameSessionService.setGameId(created._id);
            this.wordListService.resetAll();
            this.scoreService.reset();
            await this.router.navigate(['/game', created._id]);
        }
    }

    goBack(): void {
        this.router.navigate(['/personal']);
    }
}
