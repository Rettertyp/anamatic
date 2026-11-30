import { IsInt, Min } from 'class-validator';

export class GameHintActionDto {
    @IsInt()
    @Min(0)
    revision: number;
}

export interface GameHintStateDto {
    day: string;
    revision: number;
    remaining: number;
    active: { prefix: string; length: number } | null;
    solved: boolean;
    noCandidate?: boolean;
}
