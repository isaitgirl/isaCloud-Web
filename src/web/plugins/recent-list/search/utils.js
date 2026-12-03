/**
 * @description
 *  Text helpers for the conversation search: the same accent- and
 *  case-insensitive comparison as the daemon's local search, the preview
 *  window, and the highlighted segments shown in the results.
 * @copyright 2026, the Converse.js contributors
 * @license Mozilla Public License (MPLv2)
 */

/** Messages are only searched from this many characters on. */
export const MIN_MESSAGE_LENGTH = 2;

/** How many code points of a message the preview shows, at most. */
export const PREVIEW_LENGTH = 140;

/**
 * Text as a search compares it: neither case nor accents count.
 * @param {string} text
 * @returns {string}
 */
export function fold(text) {
    return String(text ?? '')
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .toLowerCase();
}

/**
 * The words of a query, folded the same way the texts are.
 * @param {string} query
 * @returns {string[]}
 */
export function getWords(query) {
    return fold(query).trim().split(/\s+/).filter(Boolean);
}

/**
 * Whether all the words occur in `texts` (logical AND, not the exact phrase).
 * @param {string|string[]} texts
 * @param {string[]} words
 * @returns {boolean}
 */
export function matchesWords(texts, words) {
    const haystack = fold(Array.isArray(texts) ? texts.filter(Boolean).join(' ') : texts);
    return words.every((word) => haystack.includes(word));
}

/**
 * Folds `text` while remembering, for every folded character, which code point
 * of the original text produced it. This lets a match found in the folded text
 * be mapped back to the text the user actually sees, accents and all.
 * @param {string} text
 * @returns {{ folded: string, map: number[] }}
 */
function foldWithMap(text) {
    const code_points = Array.from(text);
    let folded = '';
    /** @type {number[]} */
    const map = [];
    code_points.forEach((char, index) => {
        const normalized = fold(char);
        folded += normalized;
        // `toLowerCase` can expand one code point into several (İ, for
        // example); every resulting unit points back to the same original.
        for (let i = 0; i < normalized.length; i += 1) map.push(index);
    });
    return { folded, map };
}

/**
 * The ranges of `text`, in code points, that match any of `words`.
 * @param {string} text
 * @param {string[]} words
 * @returns {[number, number][]}
 */
function matchRanges(text, words) {
    if (!text || !words.length) return [];
    const { folded, map } = foldWithMap(text);
    /** @type {[number, number][]} */
    const ranges = [];
    const unique = [...new Set(words)].filter(Boolean).sort((a, b) => b.length - a.length);
    for (const word of unique) {
        let from = folded.indexOf(word);
        while (from !== -1) {
            const start = map[from];
            const end = (map[from + word.length - 1] ?? start) + 1;
            if (start !== undefined) ranges.push([start, end]);
            from = folded.indexOf(word, from + word.length);
        }
    }
    return mergeRanges(ranges);
}

/**
 * Sorts and merges overlapping ranges, so each character is in one segment.
 * @param {[number, number][]} ranges
 * @returns {[number, number][]}
 */
function mergeRanges(ranges) {
    const sorted = ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    /** @type {[number, number][]} */
    const merged = [];
    for (const range of sorted) {
        const last = merged[merged.length - 1];
        if (last && range[0] <= last[1]) {
            last[1] = Math.max(last[1], range[1]);
        } else {
            merged.push([...range]);
        }
    }
    return merged;
}

/**
 * Splits `text` into segments, marking the ones that match a query word.
 * @param {string} text
 * @param {string[]} words
 * @returns {{ text: string, match: boolean }[]}
 */
export function highlightSegments(text, words) {
    const chars = Array.from(text ?? '');
    if (!chars.length) return [];
    const ranges = matchRanges(chars.join(''), words);
    if (!ranges.length) return [{ text: chars.join(''), match: false }];

    /** @type {{ text: string, match: boolean }[]} */
    const segments = [];
    let cursor = 0;
    for (const [start, end] of ranges) {
        if (start > cursor) segments.push({ text: chars.slice(cursor, start).join(''), match: false });
        segments.push({ text: chars.slice(Math.max(start, cursor), end).join(''), match: true });
        cursor = Math.max(cursor, end);
    }
    if (cursor < chars.length) segments.push({ text: chars.slice(cursor).join(''), match: false });
    return segments.filter((segment) => segment.text);
}

/**
 * The message preview: a window around the first match, so the excerpt shows
 * what was searched for instead of always starting at the beginning. The words
 * are highlighted in the returned segments.
 * @param {string} text
 * @param {string[]} words
 * @param {number} [max_length]
 * @returns {{ text: string, match: boolean }[]}
 */
export function previewSegments(text, words, max_length = PREVIEW_LENGTH) {
    const normalized = (text ?? '').replace(/\s+/g, ' ').trim();
    const chars = Array.from(normalized);
    if (!chars.length) return [];

    const { folded, map } = foldWithMap(normalized);
    const positions = words.map((word) => folded.indexOf(word)).filter((index) => index > -1);
    const match_at = positions.length ? Math.min(...positions) : -1;
    const match_index = match_at > -1 ? map[match_at] : -1;

    let start = 0;
    if (match_index > -1) start = Math.max(0, match_index - Math.floor(max_length / 3));
    const end = Math.min(chars.length, start + max_length);
    if (end - start < max_length) start = Math.max(0, end - max_length);

    const segments = highlightSegments(chars.slice(start, end).join(''), words);
    if (start > 0) segments.unshift({ text: '…', match: false });
    if (end < chars.length) segments.push({ text: '…', match: false });
    return segments;
}
