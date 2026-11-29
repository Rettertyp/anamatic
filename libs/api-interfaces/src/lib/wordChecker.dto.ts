import type { GameProgressDto } from './game.dto';

export function apiInterfaces(): string {
    return 'api-interfaces';
}

export type wordAnswer = {
    wordExists: boolean;
    points?: number;
    gameProgress?: GameProgressDto;
};

export type awakeAnswer = {
    awake: boolean;
};
