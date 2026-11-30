import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { CharacterService } from '../../services/character.service';
import { GameSessionService } from '../../services/game-session.service';
import { LettersDisplayComponent } from '../letters-display/letters-display.component';
import { ScoreDisplayComponent } from '../score-display/score-display.component';
import { InputComponent } from '../input/input.component';
import { WordDisplayComponent } from '../word-display/word-display.component';
import { GameService } from '../../services/game.service';
import { MIN_WORD_LENGTH } from '@retter/util';
import { GameProgressComponent } from '../game-progress/game-progress.component';
import { BackendStatusService } from '../../services/backend-status.service';

interface Draft {
    value: string;
    tileIndexes: (number | undefined)[];
}

const letterPattern = /\p{L}/u;

@Component({
    selector: 'app-game',
    imports: [
        LettersDisplayComponent,
        ScoreDisplayComponent,
        InputComponent,
        WordDisplayComponent,
        GameProgressComponent,
    ],
    templateUrl: './game.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ['./game.component.css'],
})
export class GameComponent implements OnInit {
    private readonly authService = inject(AuthService);
    private readonly gameSessionService = inject(GameSessionService);
    private readonly characterService = inject(CharacterService);
    private readonly route = inject(ActivatedRoute);
    private readonly gameService = inject(GameService);
    private readonly backendStatusService = inject(BackendStatusService);

    protected readonly progress = this.gameSessionService.progress;
    protected readonly gameId = this.gameSessionService.currentGameId;
    protected readonly serverIsAwake = this.backendStatusService.isAwake;
    private readonly letters = this.characterService.characterList;
    protected readonly uppercase = linkedSignal({
        source: this.letters,
        computation: () => true,
    });
    protected readonly tileLetters = computed(() => {
        const uppercase = this.uppercase();
        return this.letters().map((letter) => (uppercase ? letter.toUpperCase() : letter.toLowerCase()));
    });
    private readonly draft = linkedSignal<string[], Draft>({
        source: this.letters,
        computation: () => ({ value: '', tileIndexes: [] }),
    });
    protected readonly inputValue = computed(() => this.draft().value);
    protected readonly usedTiles = computed(
        () => new Set(this.draft().tileIndexes.filter((index) => index !== undefined))
    );
    protected readonly canSubmit = computed(() => Array.from(this.inputValue().trim()).length >= MIN_WORD_LENGTH);

    async ngOnInit() {
        const requestedGameId = this.route.snapshot.paramMap.get('gameId');

        if (this.authService.isLoggedIn() && (requestedGameId || this.backendStatusService.isAwake())) {
            const gameId = requestedGameId || this.gameSessionService.gameId;
            if (!gameId) {
                await this.gameService.newGame();
            } else {
                await this.gameService.resumeGame(gameId);
            }
        } else {
            this.gameSessionService.setGameId(null);
            this.characterService.generateNewCharacterList();
        }
    }

    protected toggleUppercase(): void {
        this.uppercase.update((uppercase) => !uppercase);
    }

    protected addLetter(index: number): void {
        const letter = this.tileLetters()[index];
        if (this.usedTiles().has(index) || letter === undefined) return;

        const { value, tileIndexes } = this.draft();
        this.updateDraft({ value: value + letter, tileIndexes: [...tileIndexes, index] });
    }

    protected removeLastCharacter(): void {
        const { value, tileIndexes } = this.draft();
        if (!value) return;

        this.draft.set({
            value: Array.from(value).slice(0, -1).join(''),
            tileIndexes: tileIndexes.slice(0, -1),
        });
    }

    protected updateInput(value: string, caret: number): void {
        const previous = this.draft();
        const oldLetters = Array.from(previous.value);
        const newLetters = Array.from(value);
        const tileIndexes = newLetters.map<number | undefined>(() => undefined);

        // Keep the tile identities of text on either side of the edit. The caret
        // anchors the suffix when an edit happens among identical letters.
        let suffix = 0;
        const lettersAfterCaret = Array.from(value.slice(caret)).length;
        while (
            suffix < Math.min(lettersAfterCaret, oldLetters.length) &&
            oldLetters[oldLetters.length - 1 - suffix] === newLetters[newLetters.length - 1 - suffix]
        ) {
            tileIndexes[newLetters.length - 1 - suffix] = previous.tileIndexes[oldLetters.length - 1 - suffix];
            suffix++;
        }
        for (
            let i = 0;
            i < Math.min(oldLetters.length, newLetters.length) - suffix && oldLetters[i] === newLetters[i];
            i++
        ) {
            tileIndexes[i] = previous.tileIndexes[i];
        }

        const usedTiles = new Set(tileIndexes);
        const letters = this.letters();
        newLetters.forEach((letter, i) => {
            if (tileIndexes[i] !== undefined) return;

            const index = letters.findIndex((tile, index) => tile === letter.toUpperCase() && !usedTiles.has(index));
            if (index !== -1) {
                tileIndexes[i] = index;
                usedTiles.add(index);
            }
        });
        this.updateDraft({ value, tileIndexes });
    }

    private updateDraft(next: Draft): void {
        if (this.uppercase() && !letterPattern.test(this.draft().value) && letterPattern.test(next.value)) {
            this.uppercase.set(false);
        }
        this.draft.set(next);
    }

    protected submitWord(): void {
        if (!this.canSubmit()) return;

        const word = this.inputValue().trim();
        this.draft.set({ value: '', tileIndexes: [] });
        void this.gameService.processInput(word);
    }
}
