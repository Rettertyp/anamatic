import { MIN_WORD_LENGTH } from '@retter/util';

// Letters supported by the German tile set, including either spelling of eszett.
export const DICTIONARY_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜẞabcdefghijklmnopqrstuvwxyzäöüß';

function foldLetter(letter: string): string {
    const uppercase = letter.toUpperCase();
    // Match the game's single-tile uppercase fallback, including ſ → S and ı → I.
    return (uppercase.length === 1 ? uppercase : letter).toLowerCase();
}

export function getSignature(input: string | string[]): string {
    const parts = typeof input === 'string' ? [input] : input;
    const letters = parts.flatMap((part) => [...part.normalize('NFC')].map(foldLetter));
    return [...letters.join('')].sort().join('');
}

export function getSubsetSignatures(letters: string[]): string[] {
    const groups = new Map<string, number>();
    for (const letter of getSignature(letters)) {
        groups.set(letter, (groups.get(letter) ?? 0) + 1);
    }

    const entries = [...groups];
    const signatures: string[] = [];
    function collect(group: number, signature: string): void {
        if (group === entries.length) {
            if (signature.length >= MIN_WORD_LENGTH) signatures.push(signature);
            return;
        }
        const [letter, available] = entries[group];
        for (let used = 0; used <= available; used++) {
            collect(group + 1, signature + letter.repeat(used));
        }
    }

    collect(0, '');
    return signatures;
}

// The existing validator accepts an exact tile first, then an uppercase tile.
// Folded signatures cover regular uppercase tiles. For arbitrary tiles, also
// cap each spelling by the number of tiles that the validator can use for it.
export function getTileRestrictions(letters: string[]): RegExp[] {
    const folded = [...getSignature(letters)];
    const restrictions: RegExp[] = [];
    for (const character of DICTIONARY_LETTERS + 'ſı') {
        const foldedCount = folded.filter((tile) => tile === foldLetter(character)).length;
        const upper = character.toUpperCase();
        const usableCount = letters.filter((tile) => tile === character || tile === upper).length;
        if (usableCount < foldedCount) {
            const literal = RegExp.escape(character);
            restrictions.push(new RegExp(`(?:[^${literal}]*${literal}){${usableCount + 1}}`));
        }
    }
    return restrictions;
}
