import { readDwdsHeadwords } from './dictionary-import';
import { getSignature, getSubsetSignatures, getTileRestrictions } from './dictionary-signature';

describe('DWDS headword parser', () => {
    it('normalizes Unicode, preserves case and long words, and reads playable variants once', async () => {
        const xml = `<LexicalResource><Lexicon><LexicalEntry>
            <feat att="writtenForm" val="Metadaten"/>
            <Lemma><feat att="writtenForm" val="Essen"/></Lemma>
            <WordForm><feat att="writtenForm" val="Essen"/></WordForm>
            <WordForm><feat att="writtenForm" val="essen"/></WordForm>
            <WordForm><feat att="writtenForm" val="A&#x308;ra"/></WordForm>
            <WordForm><feat att="writtenForm" val="Ära"/></WordForm>
            <WordForm><feat att="writtenForm" val="Straße"/></WordForm>
            <WordForm><feat att="writtenForm" val="Autobahnkreuz"/></WordForm>
            <WordForm><feat att="writtenForm" val="A-B"/></WordForm>
            <WordForm><feat att="writtenForm" val="H"/></WordForm>
        </LexicalEntry></Lexicon></LexicalResource>`;
        async function* chunks() {
            yield xml.slice(0, 203);
            yield xml.slice(203);
        }
        expect(await readDwdsHeadwords(chunks())).toEqual(['Autobahnkreuz', 'Essen', 'Straße', 'essen', 'Ära']);
    });

    it('rejects incomplete or empty imports', async () => {
        async function* chunk(xml: string) {
            yield xml;
        }
        await expect(readDwdsHeadwords(chunk('<LexicalResource>'))).rejects.toThrow();
        await expect(readDwdsHeadwords(chunk('<LexicalResource/>'))).rejects.toThrow('No playable headwords');
    });
});

describe('dictionary signatures', () => {
    it('shares a canonical signature across anagrams, case and Unicode forms', () => {
        expect(['Ampel', 'Palme', 'Lampe'].map(getSignature)).toEqual(['aelmp', 'aelmp', 'aelmp']);
        expect(['Essen', 'essen'].map(getSignature)).toEqual(['eenss', 'eenss']);
        expect(getSignature('A\u0308ra')).toBe(getSignature('Ära'));
    });

    it('enumerates unique multiset subsets of at least the minimum length', () => {
        expect(getSubsetSignatures(['E', 'E', 'S'])).toEqual(['es', 'ee', 'ees']);
        expect(getSubsetSignatures(['E'])).toEqual([]);
        expect(getSubsetSignatures([...'ABCDEFGHIJK'])).toHaveLength(2 ** 11 - 12);
    });

    it('keeps tile restrictions literal and preserves uppercase fallback', () => {
        const tiles = ['S', 'ſ', 'E', 'E'];
        const restrictions = getTileRestrictions(tiles);

        expect(getTileRestrictions([...tiles, '[', '-', ']', '\\', '.'])).toEqual(restrictions);
        expect(restrictions.some((pattern) => pattern.test('SeS'))).toBe(true);
        expect(restrictions.some((pattern) => pattern.test('ſeſ'))).toBe(false);
    });
});
