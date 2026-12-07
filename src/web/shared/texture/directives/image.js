/**
 * @description
 *  isaCloud: an image that fails to load is retried in CORS mode before falling
 *  back to a plain link. A server may send `Cross-Origin-Resource-Policy:
 *  same-site`, which the browser enforces on the plain `<img>` (a no-cors
 *  request) even when its `Access-Control-Allow-Origin` would let the same
 *  file be read. Servers based on Snikket (e.g. chat.bolha.one) do exactly
 *  that, and every photo and sticker from them was shown as a bare URL: the
 *  browser blocked the image and `onError` replaced it with the link. The first
 *  attempt stays as it was, so a server without CORS headers keeps working.
 */
import { html, nothing } from 'lit';
import { AsyncDirective } from 'lit/async-directive.js';
import { directive } from 'lit/directive.js';
import { u } from '@converse/headless';
import { getHyperlinkTemplate } from 'utils/html.js';

const { isURLWithImageExtension } = u;

/**
 * @typedef {Object} ImageAttempt
 * @property {string} src
 * @property {boolean} cross_origin - Whether to request the image in CORS mode
 *  (`crossorigin="anonymous"`), which `Cross-Origin-Resource-Policy` doesn't
 *  apply to.
 */

/**
 * @param {ImageAttempt} o
 * @returns {string}
 */
const attemptKey = (o) => `${o.cross_origin ? 'cors' : 'nocors'}|${o.src}`;

/**
 * The attempt that loaded, per `src`, so that a re-render (a reaction, a
 * settings change) starts from the one that works instead of showing the URL
 * and being blocked again. Bounded, as every image of the session lands here.
 * @type {Map<string, ImageAttempt>}
 */
const loaded_attempts = new Map();
const LOADED_ATTEMPTS_LIMIT = 200;

/**
 * @param {string} src
 * @returns {boolean}
 */
function isCrossOriginURL(src) {
    try {
        return new URL(src, window.location.href).origin !== window.location.origin;
    } catch {
        return false;
    }
}

/**
 * The same URL with `.png` appended to its filename, for images served without
 * an extension. `undefined` when the URL can't be changed.
 * @param {string} src
 * @returns {string|undefined}
 */
function withPNGExtension(src) {
    try {
        const url = new URL(src);
        const filename = url.pathname.split('/').pop();
        if (!filename) return undefined;
        url.pathname = url.pathname.replace(filename, `${filename}.png`);
        return url.toString();
    } catch {
        return undefined;
    }
}

class ImageDirective extends AsyncDirective {
    /** Attempts already made, so that a failing fallback can't loop. */
    #attempted = new Set();

    /** The `src` the attempts belong to. A new one starts over. */
    #src = null;

    /**
     * @param {string} src - The source URL of the image.
     * @param {string} [href] - The optional hyperlink for the image.
     * @param {Function} [onLoad] - Callback function to be called once the image has loaded.
     * @param {Function} [onClick] - Callback function to be called when the image is clicked.
     * @param {string} [filename] - The original filename, used as the download name when
     *  the `src` is an opaque URL (e.g. a `blob:` URL for a decrypted OMEMO image).
     * @returns {import('lit').TemplateResult}
     */
    render(src, href, onLoad, onClick, filename) {
        if (src !== this.#src) {
            this.#src = src;
            this.#attempted.clear();
        }
        const loaded = loaded_attempts.get(src);
        return this.tpl(loaded?.src ?? src, href, onLoad, onClick, filename, loaded?.cross_origin ?? false);
    }

    /**
     * `load` handler: remembers the attempt that worked, then calls the caller's.
     * @param {string} src
     * @param {boolean} cross_origin
     * @param {Function} [onLoad]
     */
    #onLoad(src, cross_origin, onLoad) {
        const key = this.#src ?? src;
        loaded_attempts.delete(key);
        loaded_attempts.set(key, { src, cross_origin });
        if (loaded_attempts.size > LOADED_ATTEMPTS_LIMIT) {
            const oldest = loaded_attempts.keys().next().value;
            if (oldest !== undefined) loaded_attempts.delete(oldest);
        }
        onLoad?.();
    }

    /**
     * The image, wrapped in its link when there is a `href`.
     * @param {string} src
     * @param {string} [href]
     * @param {Function} [onLoad]
     * @param {Function} [onClick]
     * @param {string} [filename]
     * @param {boolean} [cross_origin]
     * @returns {import('lit').TemplateResult}
     */
    tpl(src, href, onLoad, onClick, filename, cross_origin = false) {
        const img = this.renderImage(src, href, onLoad, onClick, filename, cross_origin);
        return href
            ? html`<a
                  href="${href}"
                  class="chat-image__link"
                  target="_blank"
                  rel="noopener"
                  download="${filename || nothing}"
                  >${img}</a
              >`
            : img;
    }

    /**
     * Every way of loading `src`, in order: as it is, in CORS mode when it's
     * cross-origin, and with `.png` appended when it has no image extension.
     * @param {string} src
     * @returns {ImageAttempt[]}
     */
    #attempts(src) {
        /** @type {ImageAttempt[]} */
        const attempts = [{ src, cross_origin: false }];
        if (isCrossOriginURL(src)) attempts.push({ src, cross_origin: true });
        if (!isURLWithImageExtension(src)) {
            const png = withPNGExtension(src);
            if (png) attempts.push({ src: png, cross_origin: false });
        }
        return attempts;
    }

    /**
     * @param {string} src
     * @returns {ImageAttempt|null} The next attempt left, if the current one has
     *  failed.
     */
    #nextAttempt(src) {
        return this.#attempts(src).find((o) => !this.#attempted.has(attemptKey(o))) ?? null;
    }

    /**
     * @param {string} src - The source URL of the image.
     * @param {string} [href] - The optional hyperlink for the image.
     * @param {Function} [onLoad] - Callback function to be called once the image has loaded.
     * @param {Function} [onClick] - Callback function to be called when the image is clicked.
     * @param {string} [filename] - The original filename of the image.
     * @param {boolean} [cross_origin] - Whether to request the image in CORS mode.
     * @returns {import('lit').TemplateResult}
     */
    renderImage(src, href, onLoad, onClick, filename, cross_origin = false) {
        return html`<img
            class="chat-image img-thumbnail"
            loading="lazy"
            src="${src}"
            crossorigin="${cross_origin ? 'anonymous' : nothing}"
            data-filename="${filename || nothing}"
            @click=${onClick}
            @error=${() => this.onError(src, href, onLoad, onClick, filename, cross_origin)}
            @load=${() => this.#onLoad(src, cross_origin, onLoad)}
        />`;
    }

    /**
     * Handles errors that occur during image loading.
     * @param {string} src - The source URL of the image that failed to load.
     * @param {string} [href] - The optional hyperlink for the image.
     * @param {Function} [onLoad] - Callback function to be called once the image has loaded.
     * @param {Function} [onClick] - Callback function to be called when the image is clicked.
     * @param {string} [filename] - The original filename of the image.
     * @param {boolean} [cross_origin] - Whether the failed request was in CORS mode.
     */
    onError(src, href, onLoad, onClick, filename, cross_origin = false) {
        this.#attempted.add(attemptKey({ src, cross_origin }));

        if (!this.isConnected) {
            return href ? getHyperlinkTemplate(href) : html`<span>Image failed to load</span>`;
        }

        const next = this.#nextAttempt(src);
        if (next) {
            return this.setValue(this.tpl(next.src, href, onLoad, onClick, filename, next.cross_origin));
        }
        href && this.setValue(getHyperlinkTemplate(href));
    }
}

/**
 * lit directive which attempts to render an <img> element from a URL.
 * It will fall back to rendering an <a> element if it can't.
 *
 * @param { String } src - The value that will be assigned to the `src` attribute of the `<img>` element.
 * @param { String } href - The value that will be assigned to the `href` attribute of the `<img>` element.
 * @param { Function } onLoad - Callback function to be called once the image has loaded.
 * @param { Function } onClick - Callback function to be called when the image is clicked.
 * @param { String } filename - The original filename of the image.
 */
export const renderImage = directive(ImageDirective);
