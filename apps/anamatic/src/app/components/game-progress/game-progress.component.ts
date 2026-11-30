import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { GameProgressDto } from '@retter/api-interfaces';
import { GameHintComponent } from '../game-hint/game-hint.component';

@Component({
    selector: 'app-game-progress',
    imports: [GameHintComponent],
    templateUrl: './game-progress.component.html',
    styleUrl: './game-progress.component.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameProgressComponent {
    readonly progress = input.required<GameProgressDto>();
    readonly gameId = input<string | null>(null);

    protected readonly milestones = [
        { name: 'Anfänger', threshold: 0 },
        { name: 'Wortfinder', threshold: 15 },
        { name: 'Wortkünstler', threshold: 40 },
        { name: 'Wortmeister', threshold: 70 },
        { name: 'Wortgenie', threshold: 100 },
    ];
    protected readonly percentage = computed(() => {
        const { knownWordsFoundCount, possibleWordCount } = this.progress();
        return possibleWordCount > 0 ? Math.min(100, (knownWordsFoundCount / possibleWordCount) * 100) : 0;
    });
    protected readonly displayedPercentage = computed(() => Math.round(this.percentage()));
    protected readonly currentMilestone = computed(() => {
        const { knownWordsFoundCount, possibleWordCount } = this.progress();
        // Compare integers so a boundary such as 7/10 reaches 70% exactly.
        return this.milestones.reduce((current, milestone) => {
            const reached =
                possibleWordCount > 0 && knownWordsFoundCount * 100 >= milestone.threshold * possibleWordCount;
            return reached ? milestone : current;
        }, this.milestones[0]);
    });
    protected readonly remaining = computed(() => {
        const { knownWordsFoundCount, possibleWordCount } = this.progress();
        return Math.max(0, possibleWordCount - knownWordsFoundCount);
    });
}
