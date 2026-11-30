import { TestBed } from '@angular/core/testing';
import { GameHintStateDto } from '@retter/api-interfaces';
import { describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../services/api.service';
import { WordListService } from '../../services/word-list.service';
import { GameHintComponent } from './game-hint.component';

describe('word hints', () => {
    it.each([0, 1])('hides new hint controls until the word is found with %i hints left', async (remaining) => {
        const initial: GameHintStateDto = {
            day: '2026-11-30',
            revision: 2,
            remaining: remaining + 1,
            active: null,
            solved: false,
        };
        const issued: GameHintStateDto = {
            ...initial,
            revision: 3,
            remaining,
            active: { prefix: 'S', length: 3 },
        };
        const revealed: GameHintStateDto = { ...issued, revision: 4, active: { prefix: 'Se', length: 3 } };
        const getGameHint = vi.fn().mockResolvedValue(initial);
        const requestGameHint = vi.fn().mockResolvedValue(issued);
        const revealGameHint = vi.fn().mockResolvedValue(revealed);
        TestBed.configureTestingModule({
            providers: [{ provide: ApiService, useValue: { getGameHint, requestGameHint, revealGameHint } }],
        });
        const fixture = TestBed.createComponent(GameHintComponent);
        fixture.componentRef.setInput('gameId', 'game');
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        const root: HTMLElement = fixture.nativeElement;
        const getButton = (): HTMLButtonElement => root.querySelector('.hint-actions button');

        expect(getButton().disabled).toBe(false);
        getButton().click();
        await fixture.whenStable();
        fixture.detectChanges();
        expect(requestGameHint).toHaveBeenCalledWith('game', 2);
        expect(getButton()).toBeNull();
        expect(root.querySelector('.hint-actions')).toBeNull();
        expect(root.querySelector('.hint-letters')?.textContent?.trim()).toBe('S••');
        expect(root.textContent).not.toContain('See');
        root.querySelector<HTMLButtonElement>('.hint-word button')?.click();
        await fixture.whenStable();
        fixture.detectChanges();
        expect(revealGameHint).toHaveBeenCalledWith('game', 3);
        expect(root.querySelector('.hint-letters')?.textContent?.trim()).toBe('Se•');
        expect(root.querySelector('.hint-actions')).toBeNull();

        getGameHint.mockResolvedValue({ ...revealed, active: null, solved: true });
        TestBed.inject(WordListService).addToCorrect('See', 5);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        expect(root.querySelector('.hint-letters')).toBeNull();
        expect(root.textContent).toContain('Du hast das gesuchte Wort gefunden');
        expect(getButton().disabled).toBe(remaining === 0);
        expect(root.querySelector('.hint-actions')?.textContent).toContain(
            remaining === 0 ? 'Heute hast du alle drei Hinweise genutzt' : 'Heute noch ein Hinweis'
        );
        fixture.destroy();
    });
});
