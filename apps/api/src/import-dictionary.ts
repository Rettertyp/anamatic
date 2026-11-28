import 'reflect-metadata';
import { createReadStream } from 'node:fs';
import { createConnection } from 'mongoose';
import { importDwdsDictionary } from './app/dictionary/dictionary-import';
import {
    DictionaryVersion,
    DictionaryVersionSchema,
    DictionaryWord,
    DictionaryWordSchema,
} from './app/dictionary/dictionary.schema';

async function main(): Promise<void> {
    const path = process.argv[2];
    const uri = process.env.DB_URI;
    if (!uri || !path) {
        throw new Error('Set DB_URI and run yarn dictionary:import <path-to-dwdswb-headwords.lmf.xml>.');
    }

    const connection = createConnection(uri);
    try {
        await connection.asPromise();
        const result = await importDwdsDictionary(
            createReadStream(path, { encoding: 'utf8' }),
            connection.model(DictionaryWord.name, DictionaryWordSchema),
            connection.model(DictionaryVersion.name, DictionaryVersionSchema)
        );
        console.log(`Imported ${result.wordCount} DWDS headwords (version ${result.version}).`);
    } finally {
        await connection.close();
    }
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});
