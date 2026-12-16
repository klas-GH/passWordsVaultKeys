import { JSDOM } from "jsdom";
import fs from "fs";
import path from "path";

const html = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");
// Every <script src="..."> from index.html, in document order (wordlist.js, app.js, ...).
const scriptSources = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(match => match[1]);

const dom = new JSDOM(html, {

    url: "http://localhost/",

    runScripts: "dangerously"

});

// Inject each script into the jsdom window, in order, so its functions are defined.

for (const src of scriptSources) {

    const script = dom.window.document.createElement("script");

    script.textContent = fs.readFileSync(path.resolve(__dirname, "..", src), "utf8");

    dom.window.document.body.appendChild(script);

}

// Expose the jsdom window as the vitest global window/document.

global.window = dom.window;

global.document = dom.window.document;

global.navigator = dom.window.navigator;

global.Element = dom.window.Element;

global.HTMLElement = dom.window.HTMLElement;

global.HTMLButtonElement = dom.window.HTMLButtonElement;

global.HTMLInputElement = dom.window.HTMLInputElement;

global.HTMLSelectElement = dom.window.HTMLSelectElement;

global.HTMLDialogElement = dom.window.HTMLDialogElement;

global.Node = dom.window.Node;

global.URL = dom.window.URL;

global.URL.createObjectURL = dom.window.URL.createObjectURL;

global.URL.revokeObjectURL = dom.window.URL.revokeObjectURL;

dom.window.idbGet = async () => undefined;

dom.window.idbPut = async () => {};

dom.window.idbDelete = async () => {};

// Stub browser dialogs / APIs not available in jsdom test env.

global.alert = () => {};

global.confirm = () => true;

global.prompt = () => null;

dom.window.alert = () => {};

dom.window.confirm = () => true;

dom.window.prompt = () => null;

// Stub <dialog> showModal/close (not fully implemented in jsdom).

if (typeof HTMLDialogElement.prototype.showModal === "undefined") {

    HTMLDialogElement.prototype.showModal = function () {

        this.open = true;

    };

    HTMLDialogElement.prototype.close = function () {

        this.open = false;

    };

}

if (typeof dom.window.indexedDB === "undefined") {

    dom.window.indexedDB = undefined;

}

// Mock Web Crypto subtle for vault encryption tests (deterministic,
// password-dependent XOR so a wrong password yields garbage).

let lastPassword = "";

const encoder = new TextEncoder();

const decoder = new TextDecoder();

dom.window.TextEncoder = TextEncoder;

dom.window.TextDecoder = TextDecoder;

const subtleMock = {

    async importKey(type, keyData) {

        if (type === "raw" && keyData) {

            try {

                lastPassword = decoder.decode(new Uint8Array(Array.from(keyData)));

            } catch {}

        }

        return {};

    },

    async deriveKey() {

        return {};

    },

    async encrypt(algorithm, key, data) {

        const bytes = new Uint8Array(data);

        const out = new Uint8Array(bytes.length);

        const pw = encoder.encode(lastPassword);

        for (let i = 0; i < bytes.length; i++) {

            out[i] = bytes[i] ^ pw[i % pw.length] ^ 0x5a;

        }

        return out.buffer;

    },

    async decrypt(algorithm, key, data) {

        const bytes = new Uint8Array(data);

        const out = new Uint8Array(bytes.length);

        const pw = encoder.encode(lastPassword);

        for (let i = 0; i < bytes.length; i++) {

            out[i] = bytes[i] ^ pw[i % pw.length] ^ 0x5a;

        }

        return out.buffer;

    }

};

if (!dom.window.crypto.subtle) {

    dom.window.crypto.subtle = subtleMock;

}
