import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Printable } from '../../util/printable.util';

@Component({
    selector: 'app-wordbox',
    imports: [CommonModule],
    templateUrl: './wordbox.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ['./wordbox.component.css'],
})
export class WordboxComponent<T extends Printable> {
    @Input() color: string = '0, 128, 0';

    @Input() wordlist: T[] = [];

    getBorderColorStyle() {
        return { 'border-color': `rgb(${this.color})` };
    }

    getBackgroundColorStyle() {
        return { 'background-color': `rgba(${this.color}, 0.3)` };
    }
}
