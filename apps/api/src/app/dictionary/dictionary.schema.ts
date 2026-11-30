import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

export const DICTIONARY_COLLATION = { locale: 'simple' };

@Schema({ collection: 'dictionary_words' })
export class DictionaryWord {
    @Prop({ type: String, required: true })
    word: string;

    @Prop({ type: String, required: true })
    signature: string;

    @Prop({ type: Number, required: true })
    length: number;

    @Prop({ type: [String], required: true })
    versions: string[];

    @Prop({ type: Boolean })
    learned?: boolean;
}

export const DictionaryWordSchema = SchemaFactory.createForClass(DictionaryWord);
DictionaryWordSchema.index({ word: 1 }, { unique: true, collation: DICTIONARY_COLLATION });
DictionaryWordSchema.index({ signature: 1, versions: 1 }, { collation: DICTIONARY_COLLATION });
DictionaryWordSchema.index(
    { signature: 1 },
    {
        collation: DICTIONARY_COLLATION,
        partialFilterExpression: { learned: true },
    }
);

/** A version exists only after all its entries have been written successfully. */
@Schema({ collection: 'dictionary_versions' })
export class DictionaryVersion {
    @Prop({ type: String, required: true })
    _id: string;

    @Prop({ type: Date, required: true })
    importedAt: Date;

    @Prop({ type: Number, required: true, min: 1 })
    wordCount: number;
}

export const DictionaryVersionSchema = SchemaFactory.createForClass(DictionaryVersion);
