import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
    selector: 'app-letters-display',
    templateUrl: './letters-display.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    styleUrls: ['./letters-display.component.css'],
})
export class LettersDisplayComponent {
    readonly letters = input.required<readonly string[]>();
    readonly usedTiles = input.required<ReadonlySet<number>>();
    readonly canSubmit = input.required<boolean>();
    readonly canBackspace = input.required<boolean>();
    readonly uppercase = input.required<boolean>();
    readonly caseToggled = output<void>();
    readonly letterSelected = output<number>();
    readonly backspaced = output<void>();
    readonly submitted = output<void>();
}
