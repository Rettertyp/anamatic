import { Component, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CharacterService } from '../../services/character.service';

@Component({
    selector: 'app-letters-display',
    imports: [CommonModule],
    templateUrl: './letters-display.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ['./letters-display.component.css'],
})
export class LettersDisplayComponent {
    letters = this.characterService.characterList;

    constructor(private readonly characterService: CharacterService) {}
}
