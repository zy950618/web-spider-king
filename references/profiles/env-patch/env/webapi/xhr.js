// DIAGNOSTIC ONLY: known semantic gaps; never use placeholder crypto/URL/proxy output as production proof. See references/runtime-policy.md.
/**
 * @env-module XMLHttpRequest
 * @description XMLHttpRequest模拟
 * @compatibility Chrome 80+, Firefox 75+, Edge 79+
 */

(function() {
    if (typeof window.XMLHttpRequest === 'function') return;
    function XMLHttpRequest() {
        this.readyState = 0;
        this.response = null;
        this.responseText = '';
        this.responseType = '';
        this.responseURL = '';
        this.responseXML = null;
        this.status = 0;
        this.statusText = '';
        this.timeout = 0;
        this.withCredentials = false;
        
        this._method = '';
        this._url = '';
        this._async = true;
        this._headers = {};
        this._responseHeaders = {};
        this._aborted = false;
        this._sent = false;
        
        // Event handlers
        this.onreadystatechange = null;
        this.onload = null;
        this.onerror = null;
        this.onabort = null;
        this.ontimeout = null;
        this.onloadstart = null;
        this.onloadend = null;
        this.onprogress = null;
        
        this._listeners = {};
    }

    XMLHttpRequest.UNSENT = 0;
    XMLHttpRequest.OPENED = 1;
    XMLHttpRequest.HEADERS_RECEIVED = 2;
    XMLHttpRequest.LOADING = 3;
    XMLHttpRequest.DONE = 4;

    XMLHttpRequest.prototype = {
        open: function(method, url, async, user, password) {
            this._method = method.toUpperCase();
            this._url = url;
            this._async = async !== false;
            this._aborted = false;
            this._sent = false;
            this.status = 0;
            this.statusText = '';
            this.response = null;
            this.responseText = this.responseURL = '';
            this._headers = {};
            delete this.transportError;
            this._responseHeaders = {};
            this.readyState = XMLHttpRequest.OPENED;
            this._dispatchReadyStateChange();
        },

        setRequestHeader: function(name, value) {
            this._headers[name.toLowerCase()] = value;
        },

        getResponseHeader: function(name) {
            return this._responseHeaders[name.toLowerCase()] || null;
        },

        getAllResponseHeaders: function() {
            return Object.entries(this._responseHeaders)
                .map(([name, value]) => `${name}: ${value}`)
                .join('\r\n');
        },

        overrideMimeType: function(mime) {
            this._mimeType = mime;
        },

        send: function(body) {
            if (this.readyState !== XMLHttpRequest.OPENED || this._sent) {
                const error = new Error('XMLHttpRequest is not OPENED or already sent');
                error.name = 'InvalidStateError';
                throw error;
            }
            this._sent = true;
            
            console.log('[XMLHttpRequest.send]', this._method, typeof this._url === 'string' ? this._url.split(/[?#]/, 1)[0] : `[${typeof this._url}]`);
            
            if (this._async) this._dispatchEvent('loadstart');
            const fail = () => {
                if (this._aborted || !this._sent) return;
                this._sent = false;
                this.readyState = XMLHttpRequest.DONE;
                this.status = 0;
                this.transportError = 'ERR_NETWORK_TRANSPORT_UNSUPPORTED';
                this._dispatchReadyStateChange();
                this._dispatchEvent('error');
                this._dispatchEvent('loadend');
            };
            if (this._async) setTimeout(fail, 0);
            else {
                this._sent = false;
                this.readyState = XMLHttpRequest.DONE;
                const error = new Error('HTTP transport is not implemented');
                error.name = 'NetworkError';
                error.code = this.transportError = 'ERR_NETWORK_TRANSPORT_UNSUPPORTED';
                throw error;
            }
        },

        abort: function() {
            // OPENED without send() stays OPENED and emits no abort events.
            const active = this._sent && this.readyState !== XMLHttpRequest.DONE;
            if (!active) {
                if (this.readyState === XMLHttpRequest.DONE) this.readyState = XMLHttpRequest.UNSENT;
                return;
            }
            this._aborted = true;
            this._sent = false;
            this.readyState = XMLHttpRequest.DONE;
            this.status = 0;
            this.statusText = '';
            this.response = null;
            this.responseText = '';
            this._dispatchReadyStateChange();
            this._dispatchEvent('abort');
            this._dispatchEvent('loadend');
            this.readyState = XMLHttpRequest.UNSENT;
        },

        addEventListener: function(type, listener) {
            if (!this._listeners[type]) {
                this._listeners[type] = [];
            }
            this._listeners[type].push(listener);
        },

        removeEventListener: function(type, listener) {
            if (this._listeners[type]) {
                this._listeners[type] = this._listeners[type].filter(l => l !== listener);
            }
        },

        _dispatchEvent: function(type, props) {
            const event = {
                type: type,
                target: this,
                currentTarget: this,
                loaded: props?.loaded || 0,
                total: props?.total || 0,
                lengthComputable: props?.total > 0
            };
            
            // 调用on*处理器
            const handler = this['on' + type];
            if (typeof handler === 'function') {
                handler.call(this, event);
            }
            
            // 调用addEventListener添加的处理器
            const listeners = this._listeners[type] || [];
            listeners.forEach(listener => {
                if (typeof listener === 'function') {
                    listener.call(this, event);
                }
            });
        },

        _dispatchReadyStateChange: function() {
            this._dispatchEvent('readystatechange');
        }
    };

    XMLHttpRequest.__envFallback = true;
    // 挂载到window
    window.XMLHttpRequest = XMLHttpRequest;
    globalThis.XMLHttpRequest = XMLHttpRequest;
})();
