import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    input,
    output,
    viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

@Component({
    selector: 'app-input',
    imports: [FormsModule, MatFormFieldModule, MatInputModule],
    templateUrl: './input.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    styleUrls: ['./input.component.css'],
})
export class InputComponent {
    readonly value = input.required<string>();
    readonly valueEdited = output<{ value: string; caret: number }>();
    readonly submitted = output<void>();
    private readonly wordInput = viewChild.required<ElementRef<HTMLInputElement>>('wordInput');

    constructor() {
        afterNextRender({
            write: () => {
                if (window.matchMedia('(pointer: fine)').matches) {
                    this.wordInput().nativeElement.focus();
                }
            },
        });
    }

    protected onEdit(value: string, field: HTMLInputElement): void {
        this.valueEdited.emit({ value, caret: field.selectionEnd ?? value.length });
    }
}
