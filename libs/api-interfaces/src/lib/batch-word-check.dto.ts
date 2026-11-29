import { IsArray, IsString } from 'class-validator';
import type { wordAnswer } from './wordChecker.dto';

export class BatchWordCheckDto {
    @IsArray()
    @IsString({ each: true })
    words!: string[];
}

export type BatchWordCheckResponseDto = Array<{
    word: string;
    answer: wordAnswer;
}>;
