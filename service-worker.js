// =========================================
// VAULTKEY v1.5 — Service Worker
// Offline PWA support: caches app shell
// =========================================

const CACHE_NAME = "vaultkey-v1.5";

const APP_SHELL = [
    "./",
    "./index.html",
    "./app.js",
    "./style.css",
    "./manifest.json",
    "./icon-192.svg",
    "./icon-512.svg"
];

// Install: cache the app shell.

self.addEventListener("install", event => {

    event.waitUntil(

        caches.open(CACHE_NAME)

            .then(cache => cache.addAll(APP_SHELL))

            .then(() => self.skipWaiting())

    );

});

// Activate: clean up old caches.

self.addEventListener("activate", event => {

    event.waitUntil(

        caches.keys()

            .then(keys => {

                return Promise.all(

                    keys.filter(key => key !== CACHE_NAME)

                        .map(key => caches.delete(key))

                );

            })

            .then(() => self.clients.claim())

    );

});

// Fetch: serve from cache, fall back to network.

self.addEventListener("fetch", event => {

    event.respondWith(

        caches.match(event.request)

            .then(cached => {

                if (cached) {

                    return cached;

                }

                return fetch(event.request)

                    .then(response => {

                        // Cache successful GET requests for the app shell.

                        if (

                            event.request.method === "GET" &&

                            response.status === 200 &&

                            APP_SHELL.includes(event.request.url.replace(self.location.origin, ""))

                        ) {

                            const responseClone = response.clone();

                            caches.open(CACHE_NAME)

                                .then(cache => cache.put(event.request, responseClone));

                        }

                        return response;

                    });

            })

    );

});
