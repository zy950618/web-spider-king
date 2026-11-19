// DIAGNOSTIC ONLY: known semantic gaps; never use placeholder crypto/URL/proxy output as production proof. See references/runtime-policy.md.
/**
 * @env-module URL/URLSearchParams
 * @description URL和URLSearchParams模拟
 * @compatibility Chrome 80+, Firefox 75+, Edge 79+
 */

(function() {
    // Web IDL USVString conversion (including string-hint coercion and Symbol errors).
    function usv(value) {
        const str = `${value}`;
        let out = '';
        for (let i = 0; i < str.length; i++) {
            const c = str.charCodeAt(i);
            if (c >= 0xD800 && c <= 0xDBFF) {
                const next = str.charCodeAt(i + 1);
                if (next >= 0xDC00 && next <= 0xDFFF) out += str[i] + str[++i];
                else out += '\uFFFD';
            } else out += c >= 0xDC00 && c <= 0xDFFF ? '\uFFFD' : str[i];
        }
        return out;
    }
    function required(args, count) {
        if (args.length < count) throw new TypeError('Not enough arguments');
    }
    // Form decoding: percent-decode bytes, then forgiving UTF-8 (no host codec).
    function formDecode(str) {
        const bytes = [];
        for (let i = 0; i < str.length; i++) {
            if (str[i] === '%' && /^[0-9a-f]{2}$/i.test(str.slice(i + 1, i + 3))) {
                bytes.push(parseInt(str.slice(i + 1, i + 3), 16)); i += 2;
            } else {
                const c = str[i] === '+' ? 32 : str.codePointAt(i);
                if (c < 0x80) bytes.push(c);
                else if (c < 0x800) bytes.push(0xC0 | c >> 6, 0x80 | c & 63);
                else if (c < 0x10000) bytes.push(0xE0 | c >> 12, 0x80 | c >> 6 & 63, 0x80 | c & 63);
                else { bytes.push(0xF0 | c >> 18, 0x80 | c >> 12 & 63, 0x80 | c >> 6 & 63, 0x80 | c & 63); i++; }
            }
        }
        let out = '';
        for (let i = 0; i < bytes.length;) {
            const b = bytes[i++];
            if (b < 0x80) { out += String.fromCharCode(b); continue; }
            let remaining, cp, low = 0x80, high = 0xBF;
            if (b >= 0xC2 && b <= 0xDF) { remaining = 1; cp = b & 31; }
            else if (b >= 0xE0 && b <= 0xEF) {
                remaining = 2; cp = b & 15;
                if (b === 0xE0) low = 0xA0;
                if (b === 0xED) high = 0x9F;
            } else if (b >= 0xF0 && b <= 0xF4) {
                remaining = 3; cp = b & 7;
                if (b === 0xF0) low = 0x90;
                if (b === 0xF4) high = 0x8F;
            } else { out += '\uFFFD'; continue; }
            while (remaining && i < bytes.length && bytes[i] >= low && bytes[i] <= high) {
                cp = cp << 6 | bytes[i++] & 63;
                remaining--; low = 0x80; high = 0xBF;
            }
            out += remaining ? '\uFFFD' : String.fromCodePoint(cp);
        }
        return out;
    }
    function objectLike(value) {
        return value !== null && (typeof value === 'object' || typeof value === 'function');
    }
    function URLSearchParams(init) {
        if (!new.target) throw new TypeError('Constructor requires new');
        this._params = [];
        if (init === undefined) return;
        if (objectLike(init)) {
            const iterator = init[Symbol.iterator];
            if (iterator != null) {
                if (typeof iterator !== 'function') throw new TypeError('Invalid iterator');
                // Capture the iterator method once, as required by union conversion.
                for (const pair of { [Symbol.iterator]: () => iterator.call(init) }) {
                    if (!objectLike(pair)) throw new TypeError('Expected a pair sequence');
                    const values = Array.from({ [Symbol.iterator]: () => {
                        const method = pair[Symbol.iterator];
                        if (typeof method !== 'function') throw new TypeError('Expected a pair sequence');
                        return method.call(pair);
                    } }, usv);
                    if (values.length !== 2) throw new TypeError('Expected exactly two items');
                    this._params.push(values);
                }
            } else {
                const record = new Map();
                for (const key of Reflect.ownKeys(init)) {
                    if (Object.prototype.propertyIsEnumerable.call(init, key)) {
                        const name = usv(key);
                        record.set(name, usv(init[key]));
                    }
                }
                this._params = Array.from(record);
            }
        } else this._parseString(usv(init));
    }
    function paramIterator(owner, kind) {
        let index = 0;
        return {
            next() {
                if (index >= owner._params.length) return {value: undefined, done: true};
                const pair = owner._params[index++];
                return {value: kind === 'keys' ? pair[0] : kind === 'values' ? pair[1] : pair.slice(), done: false};
            },
            [Symbol.iterator]() { return this; }
        };
    }
    URLSearchParams.prototype = {
        _parseString: function(str) {
            str = str.replace(/^\?/, '');
            for (const pair of str.split('&')) {
                if (!pair) continue;
                const eq = pair.indexOf('=');
                this._params.push([formDecode(eq < 0 ? pair : pair.slice(0, eq)), formDecode(eq < 0 ? '' : pair.slice(eq + 1))]);
            }
        },
        append: function(name, value) {
            required(arguments, 2);
            this._params.push([usv(name), usv(value)]);
            if (this._onChange) this._onChange();
        },
        delete: function(name, value) {
            required(arguments, 1); name = usv(name);
            if (value !== undefined) value = usv(value);
            this._params = this._params.filter(([key, val]) => key !== name || (value !== undefined && val !== value));
            if (this._onChange) this._onChange();
        },
        get: function(name) {
            required(arguments, 1); name = usv(name);
            const param = this._params.find(([key]) => key === name);
            return param ? param[1] : null;
        },
        getAll: function(name) {
            required(arguments, 1); name = usv(name);
            return this._params.filter(([key]) => key === name).map(([, value]) => value);
        },
        has: function(name, value) {
            required(arguments, 1); name = usv(name);
            if (value !== undefined) value = usv(value);
            return this._params.some(([key, val]) => key === name && (value === undefined || val === value));
        },
        set: function(name, value) {
            required(arguments, 2); name = usv(name); value = usv(value);
            let found = false;
            this._params = this._params.filter(pair => {
                if (pair[0] !== name) return true;
                if (found) return false;
                pair[1] = value; found = true; return true;
            });
            if (!found) this._params.push([name, value]);
            if (this._onChange) this._onChange();
        },
        sort: function() {
            // Explicit tie-breaker preserves order even on engines with unstable sort.
            this._params = this._params.map((pair, index) => ({pair, index}))
                .sort((a, b) => a.pair[0] < b.pair[0] ? -1 : a.pair[0] > b.pair[0] ? 1 : a.index - b.index)
                .map(item => item.pair);
            if (this._onChange) this._onChange();
        },
        toString: function() {
            const encode = s => encodeURIComponent(s).replace(/%20/g, '+').replace(/[!'()~]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
            return this._params.map(([key, value]) => `${encode(key)}=${encode(value)}`).join('&');
        },
        forEach: function(callback, thisArg) {
            required(arguments, 1);
            if (typeof callback !== 'function') throw new TypeError('Callback must be callable');
            for (let i = 0; i < this._params.length; i++) {
                const [key, value] = this._params[i];
                callback.call(thisArg, value, key, this);
            }
        },
        entries: function() { return paramIterator(this, 'entries'); },
        keys: function() { return paramIterator(this, 'keys'); },
        values: function() { return paramIterator(this, 'values'); },
        [Symbol.iterator]: function() { return this.entries(); },
        get size() { return this._params.length; }
    };

    // Hierarchical fallback; standard providers remain preferred when available.
    function normalizePath(path) {
        const result = [];
        const parts = path.split('/');
        parts.forEach((part, i) => {
            const dot = part.replace(/%2e/ig, '.');
            if (dot === '..') {
                if (result.length > 1) result.pop();
            } else if (dot !== '.') {
                result.push(part);
            }
            if ((dot === '.' || dot === '..') && i === parts.length - 1) result.push('');
        });
        return result.join('/') || '/';
    }
    function normalizePort(protocol, port) {
        const defaults = {'http:':'80','https:':'443','ws:':'80','wss:':'443','ftp:':'21'};
        return port && String(Number(port)) !== defaults[protocol] ? String(Number(port)) : '';
    }
    function special(protocol) { return /^(https?|wss?|ftp|file):$/.test(protocol); }
    // URL percent-encode sets; existing escapes and URL delimiters stay intact.
    function encodeURL(value, kind, protocol) {
        let out = '';
        for (const c of value) {
            const n = c.codePointAt(0);
            const extra = kind === 'path' ? ' "#<>?^`{}' : kind === 'query'
                ? ' "#<>' + (special(protocol) ? "'" : '') : kind === 'fragment' ? ' "<>`' : '';
            out += n < 32 || n > 126 || extra.includes(c) ? encodeURIComponent(c).replace(/'/g, '%27') : c;
        }
        return out;
    }
    function setterInput(value) { return usv(value).replace(/[\t\n\r]/g, ''); }
    function validHost(value, protocol) {
        if (!special(protocol)) return !/[\x00-\x20#/:<>?@[\\\]^|]/.test(value);
        // Domain-to-ASCII rejects replacement characters, including decoded ones.
        try { value = decodeURIComponent(value); } catch { return false; }
        return !/[\x00-\x20\x7f#%/:<>?@[\\\]^|\uFFFD]/.test(value);
    }
    function URL(url, base) {
        url = usv(url).replace(/^[\x00-\x20]+|[\x00-\x20]+$/g, '').replace(/[\t\n\r]/g, '');
        let fullUrl = url;
        if (base !== undefined && !/^[a-z][a-z\d+.-]*:/i.test(url)) {
            const b = new URL(usv(base));
            if (b._opaque && !url.startsWith('#')) throw new TypeError('Invalid relative opaque URL');
            const origin = b.href.slice(0, b.href.length - b._pathname.length - b._search.length - b._hash.length);
            if (url.startsWith('//')) fullUrl = b.protocol + url;
            else if (url.startsWith('/')) fullUrl = origin + url;
            else if (url.startsWith('?')) fullUrl = origin + b.pathname + url;
            else if (url.startsWith('#')) fullUrl = origin + b.pathname + b._search + url;
            else if (!url) fullUrl = origin + b.pathname + b._search;
            else fullUrl = origin + b.pathname.replace(/[^/]*$/, '') + url;
        }

        const scheme = fullUrl.match(/^([a-z][a-z\d+.-]*:)(.*)$/i);
        this._opaque = !!scheme && !special(scheme[1].toLowerCase()) && !scheme[2].startsWith('/');
        if (this._opaque) {
            const parts = scheme[2].match(/^([^?#]*)(\?[^#]*)?(#.*)?$/);
            this._protocol = scheme[1].toLowerCase();
            this._username = this._password = this._hostname = this._port = '';
            // A terminal space before a query/fragment is percent-encoded by
            // the opaque-path state; preceding spaces are not path separators.
            this._pathname = encodeURL(parts[1], 'opaque').replace(/ $/, '%20');
            this._search = parts[2] ? '?' + encodeURL(parts[2].slice(1), 'query', this._protocol) : '';
            this._hash = parts[3] ? '#' + encodeURL(parts[3].slice(1), 'fragment') : '';
        } else {
            const match = fullUrl.match(/^([a-z][a-z\d+.-]*:)\/\/(?:([^:@]+)(?::([^@]+))?@)?([^:\/\?#]+)(?::(\d+))?(\/[^\?#]*)?(\?[^#]*)?(#.*)?$/i);
            if (!match) throw new TypeError(`Invalid URL: ${fullUrl}`);
            this._protocol = match[1].toLowerCase();
            this._username = match[2] || '';
            this._password = match[3] || '';
            this._hostname = match[4].toLowerCase();
            this._port = normalizePort(this._protocol, match[5] || '');
            this._pathname = normalizePath(match[6] || '/');
            this._search = match[7] || '';
            this._hash = match[8] || '';
        }
        this._searchParams = new URLSearchParams(this._search);
        this._searchParams._onChange = () => {
            const query = this._searchParams.toString();
            this._search = query ? '?' + query : '';
        };
    }

    Object.defineProperties(URL.prototype, {
        href: {
            get: function() {
                if (this._opaque) return this._protocol + this._pathname + this._search + this._hash;
                let auth = '';
                if (this._username) {
                    auth = this._password 
                        ? `${this._username}:${this._password}@` 
                        : `${this._username}@`;
                }
                const port = this._port ? `:${this._port}` : '';
                return `${this._protocol}//${auth}${this._hostname}${port}${this._pathname}${this._search}${this._hash}`;
            },
            set: function(value) {
                const url = new URL(value);
                this._opaque = url._opaque;
                this._protocol = url._protocol;
                this._username = url._username;
                this._password = url._password;
                this._hostname = url._hostname;
                this._port = url._port;
                this._pathname = url._pathname;
                this._search = url._search;
                this._hash = url._hash;
                this._searchParams._params = new URLSearchParams(this._search)._params;
            }
        },
        protocol: {
            get: function() { return this._protocol; },
            set: function(value) { this._protocol = value.endsWith(':') ? value : value + ':'; }
        },
        username: {
            get: function() { return this._username; },
            set: function(value) { value = usv(value); if (!this._opaque) this._username = value; }
        },
        password: {
            get: function() { return this._password; },
            set: function(value) { value = usv(value); if (!this._opaque) this._password = value; }
        },
        hostname: {
            get: function() { return this._hostname; },
            set: function(value) {
                value = setterInput(value);
                if (!this._opaque && value && validHost(value, this._protocol)) this._hostname = value.toLowerCase();
            }
        },
        port: {
            get: function() { return this._port; },
            set: function(value) { value = usv(value); if (!this._opaque) this._port = normalizePort(this._protocol, value); }
        },
        host: {
            get: function() { return this._port ? `${this._hostname}:${this._port}` : this._hostname; },
            set: function(value) {
                value = setterInput(value);
                if (this._opaque) return;
                const parts = value.split(':');
                if (!parts[0] || !validHost(parts[0], this._protocol)) return;
                this._hostname = parts[0].toLowerCase();
                if (parts.length > 1) this._port = normalizePort(this._protocol, parts[1]);
            }
        },
        pathname: {
            get: function() { return this._pathname; },
            set: function(value) {
                value = setterInput(value);
                if (this._opaque) return;
                if (special(this._protocol)) value = value.replace(/\\/g, '/');
                value = encodeURL(value, 'path');
                this._pathname = normalizePath(value.startsWith('/') ? value : '/' + value);
            }
        },
        search: {
            get: function() { return this._search === '?' ? '' : this._search; },
            set: function(value) {
                value = setterInput(value);
                this._search = value ? '?' + encodeURL(value.replace(/^\?/, ''), 'query', this._protocol) : '';
                this._searchParams._params = new URLSearchParams(this._search)._params;
            }
        },
        hash: {
            get: function() { return this._hash === '#' ? '' : this._hash; },
            set: function(value) {
                value = setterInput(value);
                this._hash = value ? '#' + encodeURL(value.replace(/^#/, ''), 'fragment') : '';
            }
        },
        origin: {
            get: function() {
                if (this._opaque) return 'null';
                const port = this._port ? `:${this._port}` : '';
                return `${this._protocol}//${this._hostname}${port}`;
            }
        },
        searchParams: {
            get: function() { return this._searchParams; }
        }
    });

    URL.prototype.toString = function() {
        return this.href;
    };

    URL.prototype.toJSON = function() {
        return this.href;
    };

    // 静态方法
    URL.createObjectURL = function(object) {
        return `blob:${window.location?.origin || 'https://example.com'}/${Math.random().toString(36).slice(2)}`;
    };

    URL.revokeObjectURL = function(url) {
        // 清理blob URL
    };

    URL.canParse = function(url, base) {
        try {
            new URL(url, base);
            return true;
        } catch {
            return false;
        }
    };

    // 挂载到window
    const provider = globalThis.__webSpiderStandardProviders || {};
    window.URL = provider.URL || window.URL || URL;
    window.URLSearchParams = provider.URLSearchParams || window.URLSearchParams || URLSearchParams;
    window.webkitURL = window.webkitURL || window.URL;
})();
