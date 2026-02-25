
import { FuzzyDate } from './types';

export function sanitizeFilename(name: string): string {
    // biome-ignore lint/suspicious/noMisleadingCharacterClass: This is a standard sanitization regex.
    return name.replace(/[\\/:"*?<>|#^\[\]]/g, '').replace(/\s+/g, ' ').trim();
}

export function formatFuzzyDate(date: FuzzyDate | null): string | null {
    if (!date || !date.year) {
        return null;
    }
    const year = date.year;
    const month = date.month ? String(date.month).padStart(2, '0') : '01';
    const day = date.day ? String(date.day).padStart(2, '0') : '01';
    return `${year}-${month}-${day}`;
}
