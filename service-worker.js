// =========================================
// VAULTKEY v2.1.1 — Service Worker
// Offline PWA support: caches the app shell.
// Network-first for app files (so updates are always picked up),
// cached copy when offline. Works at the site root and in a
// sub-folder (e.g. https://user.github.io/repo/).
// =========================================

const CACHE_NAME = "vaultkey-v2.1.1";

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

// Fetch: app files come from the network (revalidated), falling back to the
// cache when offline. Everything else is left to the browser.

self.addEventListener("fetch", event => {

    if (!isShellRequest(event.request)) {

        return;

    }

    event.respondWith(

        fetch(event.request, { cache: "no-cache" })

            .then(response => {

                if (response.status === 200) {

                    const responseClone = response.clone();

                    caches.open(CACHE_NAME)

                        .then(cache => cache.put(event.request, responseClone));

                }

                return response;

            })

            .catch(() => caches.match(event.request, { ignoreSearch: true })

                .then(cached => cached || (
                    event.request.mode === "navigate"
                        ? caches.match(new URL("./index.html", self.registration.scope).href)
                        : undefined
                ))

                .then(cached => cached || Response.error())
            )

    );

});
