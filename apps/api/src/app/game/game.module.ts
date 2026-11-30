import { Module } from '@nestjs/common';
import { GameService } from './game.service';
import { GameController } from './game.controller';
import { MongooseModule } from '@nestjs/mongoose';
import { Game, GameSchema } from './game.schema';
import { DictionaryModule } from '../dictionary/dictionary.module';
import { GameHintController } from './game-hint.controller';
import { GameHintService } from './game-hint.service';
import { GameProgressMigration } from './game-progress.migration';

@Module({
    imports: [DictionaryModule, MongooseModule.forFeature([{ name: Game.name, schema: GameSchema }])],
    providers: [GameService, GameProgressMigration, GameHintService],
    controllers: [GameController, GameHintController],
    exports: [GameService],
})
export class GameModule {}
