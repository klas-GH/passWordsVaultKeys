// =========================================
// VAULTKEY v2.1.2 — Service Worker
// Offline PWA support: caches the app shell.
// Network-first for app files (so updates are always picked up),
// cached copy when offline. Works at the site root and in a
// sub-folder (e.g. https://user.github.io/repo/).
// =========================================

const CACHE_NAME = "vaultkey-v2.1.2";

const APP_SHELL = [
    "./",
    "./index.html",
    "./app.js",
    "./wordlist.js",
    "./core.js",
    "./dialogs.js",
    "./vault.js",
    "./generator.js",
    "./accounts.js",
    "./csv.js",
    "./theme.js",
    "./style.css",
    "./manifest.json",
    "./icon-192.svg",
    "./icon-512.svg"
];

// Absolute URLs of the shell files, resolved against the worker's scope.
const SHELL_URLS = new Set(
    APP_SHELL.map(path => new URL(path, self.registration.scope).href)
);

function isShellRequest(request) {

    if (request.method !== "GET") {

        return false;

    }

    const url = new URL(request.url);

    url.search = "";

    url.hash = "";

    return SHELL_URLS.has(url.href);

}

// Install: cache a fresh copy of every shell file. "reload" bypasses the
// browser HTTP cache so a new version never caches old files.

self.addEventListener("install", event => {

    event.waitUntil(

        caches.open(CACHE_NAME)

            .then(cache => cache.addAll(
                APP_SHELL.map(path => new Request(path, { cache: "reload" }))
            ))

            .then(() => self.skipWaiting())

    );

});

// Activate: remove caches from older versions.

self.addEventListener("activate", event => {

    event.waitUntil(

        caches.keys()

            .then(keys => Promise.all(
                keys.filter(key => key !== CACHE_NAME)
                    .map(key => caches.delete(key))
            ))

            .then(() => self.clients.claim())

    );

});

// Look a file up in this worker's own cache by plain URL (query ignored). Matching by URL
// avoids browser differences in how a Request object (mode, credentials, destination) is compared.
async function findCached(request) {

    const cache = await caches.open(CACHE_NAME);

    let hit = await cache.match(request.url, { ignoreSearch: true, ignoreVary: true });

    if (!hit && request.mode === "navigate") {

        hit = await cache.match(new URL("./index.html", self.registration.scope).href);

    }

    return hit;

}

async function networkFirst(request) {

    try {

        const response = await fetch(request, { cache: "no-cache" });

        if (response.status === 200) {

            const responseClone = response.clone();

            caches.open(CACHE_NAME)

                .then(cache => cache.put(request, responseClone));

        }

        return response;

    } catch {

        const cached = await findCached(request);

        // A normal HTTP answer (not a network error) when the file is not cached either.
        return cached || new Response("Offline, and this file is not cached.", {
            status: 504,
            statusText: "Offline",
            headers: { "Content-Type": "text/plain" }
        });

    }

}

// Fetch: app files come from the network (revalidated), falling back to the
// cache when offline. Everything else is left to the browser.

self.addEventListener("fetch", event => {

    if (!isShellRequest(event.request)) {

        return;

    }

    event.respondWith(networkFirst(event.request));

});
