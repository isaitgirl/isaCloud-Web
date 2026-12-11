import { html } from 'lit';

/**
 * The box-archive glyph, inlined instead of referencing the shared sprite with
 * `<use>`. Safari mispaints a sprite reference inside the scrolling list: when
 * one instance is hovered, the other instances of the same symbol jump until
 * the next repaint.
 * @param {number} [size]
 */
export default (size = 14) =>
    html`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 512 512">
        <path d="M32 64h448v96H32V64zm32 128h384v288H64V192zm128 64h128v48H192v-48z" />
    </svg>`;
