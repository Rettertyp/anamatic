import { Body, Controller, Get, Header, Param, Post, UseGuards } from '@nestjs/common';
import { GameHintActionDto } from '@retter/api-interfaces';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { User } from '../auth/user.decorator';
import { RequestUser } from '../user/user.schema';
import { ObjectIdValidationPipe } from '../util/mongoObjectId.pipe';
import { GameHintService } from './game-hint.service';

@Controller('game/:gameId/hints')
@UseGuards(JwtAuthGuard)
export class GameHintController {
    constructor(private readonly hints: GameHintService) {}

    @Get()
    @Header('Cache-Control', 'no-store')
    getState(@User() user: RequestUser, @Param('gameId', ObjectIdValidationPipe) gameId: string) {
        return this.hints.getState(user, gameId);
    }

    @Post()
    request(
        @User() user: RequestUser,
        @Param('gameId', ObjectIdValidationPipe) gameId: string,
        @Body() action: GameHintActionDto
    ) {
        return this.hints.request(user, gameId, action.revision);
    }

    @Post('reveal')
    reveal(
        @User() user: RequestUser,
        @Param('gameId', ObjectIdValidationPipe) gameId: string,
        @Body() action: GameHintActionDto
    ) {
        return this.hints.reveal(user, gameId, action.revision);
    }
}
