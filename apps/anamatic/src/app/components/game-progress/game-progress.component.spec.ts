import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { GameProgressComponent } from './game-progress.component';

describe('game progress milestones', () => {
    it.each([
        [0, 100, 'Anfänger', 1],
        [149, 1000, 'Anfänger', 1],
        [15, 100, 'Wortfinder', 2],
        [399, 1000, 'Wortfinder', 2],
        [40, 100, 'Wortkünstler', 3],
        [699, 1000, 'Wortkünstler', 3],
        [7, 10, 'Wortmeister', 4],
        [999, 1000, 'Wortmeister', 4],
        [100, 100, 'Wortgenie', 5],
    ])('uses the exact milestone when finding %i of %i', (found, total, milestone, reached) => {
        const { root } = render(found, total);
        expect(root.querySelectorAll('.marker.reached')).toHaveLength(reached);
        expect(root.querySelector('.marker.current')?.getAttribute('title')).toContain(milestone);
        expect(root.querySelector('.progress-footer strong')?.textContent).toBe(milestone);
    });

    it('shows no completion message at zero and caps completion at 100%', () => {
        const { root, fixture } = render(0, 0);
        const bar = root.querySelector('progress')!;
        expect(bar.value).toBe(0);
        expect(root.textContent).toContain('Für diese Buchstaben gibt es keine bekannten Wörter.');
        expect(root.textContent).not.toContain('Glückwunsch');

        fixture.componentRef.setInput('progress', { knownWordsFoundCount: 11, possibleWordCount: 10 });
        fixture.detectChanges();
        expect(bar.value).toBe(100);
        expect(root.textContent).toContain('Glückwunsch');
    });

    function render(knownWordsFoundCount: number, possibleWordCount: number) {
        const fixture = TestBed.createComponent(GameProgressComponent);
        fixture.componentRef.setInput('progress', { knownWordsFoundCount, possibleWordCount });
        fixture.detectChanges();
        return { fixture, root: fixture.nativeElement as HTMLElement };
    }
});
