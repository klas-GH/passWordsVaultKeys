"use strict";

/* =========================================
   VaultKey full check-up (real browser)
   Usage:
     npm run e2e                      Chromium, site root
     npm run e2e:full                 Chromium + Firefox + WebKit, root and /sub/ folder
     node e2e/run.js --browser=firefox --subpath --headed
   First time only:  npm run e2e:install
========================================= */

const http = require("http");
const fs = require("fs");
const path = require("path");
const flows = require("./flows");

const ROOT = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const option = name => (args.find(a => a.startsWith(`--${name}=`)) || "").split("=")[1];
const wantsSubpath = args.includes("--subpath");
const headed = args.includes("--headed");
const browserArg = option("browser") || "chromium";
const browserNames = browserArg === "all" ? ["chromium", "firefox", "webkit"] : browserArg.split(",");

const TYPES = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".json": "application/json", ".svg": "image/svg+xml"
};

// Tiny static server. Serves the project at "/" and again under "/sub/" so the
// "hosted in a sub-folder" case (e.g. GitHub Pages) can be tested too.
function startServer(controls) {

    const server = http.createServer((req, res) => {

        // "Offline": drop the connection, as if the network were gone (works the same in every browser).
        if (controls.offline) { req.socket.destroy(); return; }

        let urlPath = decodeURIComponent(req.url.split("?")[0]);

        if (urlPath === "/sub") urlPath = "/sub/";

        if (urlPath.startsWith("/sub/")) urlPath = urlPath.slice(4);

        if (urlPath.endsWith("/")) urlPath += "index.html";

        // A "new deployment": serve different content for one file (used by the update check).
        if (controls.overrides[urlPath] !== undefined) {

            res.writeHead(200, { "Content-Type": TYPES[path.extname(urlPath)] || "text/plain", "Cache-Control": "no-store" });

            res.end(controls.overrides[urlPath]);

            return;

        }

        const file = path.join(ROOT, urlPath);

        if (!file.startsWith(ROOT) || /node_modules|\.git/.test(urlPath) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {

            res.writeHead(404); res.end("not found"); return;

        }

        res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });

        fs.createReadStream(file).pipe(res);

    });

    return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(server)));

}

(async () => {

    const playwright = require("playwright");

    const controls = {
        offline: false,
        overrides: {},
        setOffline(value) { this.offline = value; },
        override(urlPath, content) { if (content === null) { delete this.overrides[urlPath]; } else { this.overrides[urlPath] = content; } }
    };

    const server = await startServer(controls);

    const origin = `http://127.0.0.1:${server.address().port}`;

    const bases = [`${origin}/index.html`].concat(wantsSubpath ? [`${origin}/sub/index.html`] : []);

    let totalFailed = 0;

    let totalRun = 0;

    console.log(`VaultKey check-up  |  browsers: ${browserNames.join(", ")}  |  locations: ${bases.length === 1 ? "site root" : "site root + /sub/ folder"}\n`);

    for (const browserName of browserNames) {

        let browser;

        try {

            browser = await playwright[browserName].launch({ headless: !headed });

        } catch (error) {

            console.log(`== ${browserName}: NOT RUN (${String(error.message).split("\n")[0]})\n   Install it with:  npm run e2e:install\n`);

            continue;

        }

        for (const base of bases) {

            const label = `${browserName} @ ${base.replace(origin, "") || "/"}`;

            console.log(`== ${label}`);

            const started = Date.now();

            const { results, metrics } = await flows({ browser, browserName, base, origin, controls });

            results.forEach(([status, name]) => console.log(`  ${status.padEnd(4)} ${name}`));

            const failed = results.filter(r => r[0] === "FAIL").length;

            const skipped = results.filter(r => r[0] === "SKIP").length;

            totalFailed += failed;

            totalRun += results.length - skipped;

            console.log(`  -> ${results.length - failed - skipped} passed, ${failed} failed, ${skipped} skipped  (${((Date.now() - started) / 1000).toFixed(0)} s)`);

            console.log(`  timings: ${Object.entries(metrics).map(([k, v]) => `${k} ${v} ms`).join(", ")}\n`);

        }

        await browser.close();

    }

    server.close();

    console.log(totalRun === 0 ? "No browser could be started." : totalFailed === 0 ? `ALL CHECKS PASSED (${totalRun} checks)` : `${totalFailed} CHECK(S) FAILED`);

    process.exit(totalRun === 0 || totalFailed ? 1 : 0);

})();
