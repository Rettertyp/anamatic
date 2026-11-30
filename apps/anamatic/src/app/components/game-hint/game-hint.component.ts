import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    effect,
    inject,
    input,
    linkedSignal,
    NgZone,
} from '@angular/core';
import { GameHintStateDto } from '@retter/api-interfaces';
import { ApiService } from '../../services/api.service';
import { WordListService } from '../../services/word-list.service';

@Component({
    selector: 'app-game-hint',
    templateUrl: './game-hint.component.html',
    styleUrl: './game-hint.component.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { '(window:focus)': 'refresh()' },
})
export class GameHintComponent {
    readonly gameId = input.required<string>();
    private readonly api = inject(ApiService);
    private readonly words = inject(WordListService);
    private readonly destroyRef = inject(DestroyRef);
    private readonly zone = inject(NgZone);

    protected readonly state = linkedSignal<string, GameHintStateDto | null>({
        source: this.gameId,
        computation: () => null,
    });
    protected readonly busy = linkedSignal({ source: this.gameId, computation: () => false });
    protected readonly failed = linkedSignal({ source: this.gameId, computation: () => false });
    protected readonly solved = linkedSignal({ source: this.gameId, computation: () => false });
    protected readonly slots = computed(() => {
        const active = this.state()?.active;
        if (!active) return [];
        const revealed = [...active.prefix];
        return Array.from({ length: active.length }, (_, index) => revealed[index] ?? '');
    });

    constructor() {
        effect(() => {
            // The server can tell if an accepted spelling matches the hidden hint.
            this.words.correctWords();
            void this.refresh();
        });
        effect((onCleanup) => {
            if (this.state()?.remaining !== 0) return;
            const interval = this.zone.runOutsideAngular(() =>
                setInterval(() => this.zone.run(() => void this.refresh()), 60_000)
            );
            onCleanup(() => clearInterval(interval));
        });
    }

    protected async refresh(): Promise<void> {
        const gameId = this.gameId();
        try {
            this.apply(gameId, await this.api.getGameHint(gameId));
        } catch {
            if (this.isCurrent(gameId) && !this.state()) this.failed.set(true);
        }
    }

    protected async act(reveal: boolean): Promise<void> {
        if (this.busy()) return;
        const gameId = this.gameId();
        const revision = this.state()?.revision ?? 0;
        this.busy.set(true);
        this.failed.set(false);
        try {
            const state = reveal
                ? await this.api.revealGameHint(gameId, revision)
                : await this.api.requestGameHint(gameId, revision);
            this.apply(gameId, state);
        } catch {
            if (this.isCurrent(gameId)) this.failed.set(true);
        } finally {
            if (this.isCurrent(gameId)) this.busy.set(false);
        }
    }

    private isCurrent(gameId: string): boolean {
        return !this.destroyRef.destroyed && this.gameId() === gameId;
    }

    private apply(gameId: string, state: GameHintStateDto): void {
        if (!this.isCurrent(gameId)) return;
        const current = this.state();
        if (
            current &&
            (state.day < current.day ||
                state.revision < current.revision ||
                (state.revision === current.revision && current.solved && !state.solved))
        )
            return;

        if (current?.active && state.solved) this.solved.set(true);
        if (state.active) this.solved.set(false);
        this.state.set(state);
        this.failed.set(false);
    }
}
