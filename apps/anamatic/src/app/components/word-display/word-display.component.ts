import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { PendingWord, WordListService } from '../../services/word-list.service';
import { CorrectWord } from '../../util/freqWord.util';
import { WordboxComponent } from '../wordbox/wordbox.component';

const pendingDisplayDelay = 2000;

@Component({
    selector: 'app-word-display',
    imports: [WordboxComponent],
    templateUrl: './word-display.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    styleUrls: ['./word-display.component.css'],
})
export class WordDisplayComponent {
    private readonly wordListService = inject(WordListService);
    protected readonly visiblePendingWords = signal<PendingWord[]>([]);
    protected readonly correctWords = this.wordListService.correctWords;
    protected readonly wrongWords = this.wordListService.wrongWords;
    protected readonly dictionaryLink = ({ word }: CorrectWord) => `https://www.dwds.de/wb/${encodeURIComponent(word)}`;

    constructor() {
        effect((onCleanup) => {
            const pendingWords = this.wordListService.pendingWords();
            let timeout: ReturnType<typeof setTimeout>;

            const updateVisibleWords = () => {
                const now = performance.now();
                const visibleWords: PendingWord[] = [];
                let nextDelay = Infinity;

                for (const word of pendingWords) {
                    const remaining = word.queuedAt + pendingDisplayDelay - now;
                    if (remaining <= 0) {
                        visibleWords.push(word);
                    } else {
                        nextDelay = Math.min(nextDelay, remaining);
                    }
                }
                this.visiblePendingWords.set(visibleWords);
                if (nextDelay < Infinity) {
                    timeout = setTimeout(updateVisibleWords, Math.ceil(nextDelay));
                }
            };

            updateVisibleWords();
            onCleanup(() => clearTimeout(timeout));
        });
    }
}
