import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DictionaryService } from './dictionary.service';
import { DictionaryVersion, DictionaryVersionSchema, DictionaryWord, DictionaryWordSchema } from './dictionary.schema';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: DictionaryWord.name, schema: DictionaryWordSchema },
            { name: DictionaryVersion.name, schema: DictionaryVersionSchema },
        ]),
    ],
    providers: [DictionaryService],
    exports: [DictionaryService],
})
export class DictionaryModule {}
