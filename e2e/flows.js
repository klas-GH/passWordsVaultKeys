"use strict";

/* The checks. Each step() is one thing a user relies on. */

const fs = require("fs");
const os = require("os");
const path = require("path");

const PKG = require("../package.json");
const PW1 = "Correct-Horse-1234";
const PW2 = "Battery-Staple-5678";
const ROOT = path.resolve(__dirname, "..");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "vaultkey-e2e-"));

class Skip extends Error {}

const eq = (a, b, message) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${message || "mismatch"}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
const ok = (condition, message) => { if (!condition) throw new Error(message || "assertion failed"); };

module.exports = async function flows({ browser, browserName, base, origin, controls }) {

    const results = [];
    const metrics = {};
    const problems = [];
    const foreignRequests = new Set();
    const chromiumOnly = browserName === "chromium";
    let currentStep = "start-up";

    async function step(name, fn) {
        currentStep = name;
        try { await fn(); results.push(["PASS", name]); }
        catch (error) { results.push([error instanceof Skip ? "SKIP" : "FAIL", name + (error instanceof Skip ? `  (${error.message})` : `  ->  ${String(error.message).split("\n")[0]}`)]); }
    }

    // ---- dialog helpers (the app uses its own <dialog>, not window.alert)
    const waitDialog = (page, title) => page.waitForFunction(t => { const d = document.getElementById("appDialog"); return d.open && document.getElementById("appDialogTitle").textContent === t; }, title, { timeout: 10000 });
    const answer = async (page, title, value) => { await waitDialog(page, title); if (value !== undefined) await page.fill("#appDialogInput", value); await page.click("#appDialogFooter button.primary"); };
    const decline = async (page, title) => { await waitDialog(page, title); await page.click("#appDialogFooter button:not(.primary)"); };
    const waitClosed = page => page.waitForFunction(() => !document.getElementById("appDialog").open, null, { timeout: 10000 });
    const waitUnlocked = page => page.waitForFunction(() => vaultLocked === false && !!vaultPassword, null, { timeout: 20000 });
    const openTab = (page, id) => page.click(`[data-tab="${id}"]`);
    const openTools = async page => { if (!(await page.evaluate(() => document.querySelector("details.vault-tools").open))) await page.click(".vault-tools summary"); };
    const names = page => page.$$eval("#accountList .saved-account strong", els => els.map(e => e.textContent));
    const storedBlob = page => page.evaluate(() => idbGet(BLOB_KEY));
    const settle = (page, ms = 1800) => page.waitForTimeout(ms);          // lets the 600,000-round key derivation finish
    const needChromium = what => { if (!chromiumOnly) throw new Skip(`${what} is only automated on Chromium`); };
    // quiet = this profile is expected to log errors (for example storage blocked on purpose).
    const freshPage = async (opts = {}) => {
        const { quiet, ...contextOptions } = opts;
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true, colorScheme: "light", ...(chromiumOnly ? { permissions: ["clipboard-read", "clipboard-write"] } : {}), ...contextOptions });
        ctx.on("request", r => { const u = r.url(); if (/^https?:/.test(u) && new URL(u).origin !== origin) foreignRequests.add(u); });
        const page = await ctx.newPage();
        page.on("pageerror", e => problems.push(`script error: ${e.message}   [during: ${currentStep}]`));
        page.on("console", m => { const t = m.text(); if (/Content Security Policy|Refused to/.test(t)) problems.push(`CSP: ${t}   [during: ${currentStep}]`); else if (!quiet && m.type() === "error" && !/Vault (unlock|restore) error/.test(t)) problems.push(`console error: ${t}   [during: ${currentStep}]`); });
        return { ctx, page };
    };

    const { ctx, page } = await freshPage();
    await page.goto(base); await page.waitForSelector("#password"); await page.waitForTimeout(600);

    // ================= start-up =================
    await step("loads; footer shows the package version; dark theme by default", async () => {
        eq((await page.textContent(".version-label")).trim(), `VaultKey v${PKG.version}`, "footer version");
        eq(await page.evaluate(() => document.documentElement.dataset.theme), "dark", "theme");
    });
    await step("service worker registers (offline support)", async () => {
        await page.evaluate(() => navigator.serviceWorker.ready);
        ok(await page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => !!r)), "no registration");
    });

    // ================= generator =================
    await step("generator: 300 passwords satisfy length + minimum per category, all different", async () => {
        const r = await page.evaluate(() => { const seen = new Set(); let bad = 0; for (let i = 0; i < 300; i++) { generatePassword(); const p = currentPassword; seen.add(p); if (p.length !== 16 || (p.match(/[a-z]/g) || []).length < 2 || (p.match(/[A-Z]/g) || []).length < 2 || (p.match(/[0-9]/g) || []).length < 2 || (p.match(/[^a-zA-Z0-9]/g) || []).length < 2) bad++; } return { bad, unique: seen.size }; });
        eq(r.bad, 0, "invalid passwords"); eq(r.unique, 300, "unique passwords");
    });
    await step("generator: length 12 / 32 and raised category minimums are respected", async () => {
        eq(await page.evaluate(() => { const out = []; for (const L of [12, 32]) { elements.length.value = String(L); updatePasswordLength(); out.push(currentPassword.length); } changeCategory("symbols", 1); changeCategory("digits", 1); const p = currentPassword; out.push((p.match(/[^a-zA-Z0-9]/g) || []).length >= 3, (p.match(/[0-9]/g) || []).length >= 3); elements.length.value = "16"; updatePasswordLength(); return out; }), [12, 32, true, true]);
    });
    await step("generator: hidden by default, show/hide toggle, entropy label", async () => {
        ok(/^•+$/.test(await page.textContent("#password")), "should start hidden");
        await page.click("#toggleVisibilityBtn"); ok(!/^•+$/.test(await page.textContent("#password")), "should show");
        await page.click("#toggleVisibilityBtn"); ok(/^•+$/.test(await page.textContent("#password")), "should hide again");
        ok(/^(STRONG|EXCELLENT) · \d+ bits$/.test(await page.textContent("#strengthText")), "entropy label");
    });
    await step("generator: Copy puts the password on the clipboard", async () => {
        needChromium("clipboard"); await page.click("#generateBtn"); await page.click("#copyBtn");
        eq(await page.evaluate(() => navigator.clipboard.readText()), await page.evaluate(() => currentPassword), "clipboard");
    });
    await step("passphrase mode: words from the bundled 7,776-word list; switching back works", async () => {
        await page.click("#modePassphrase");
        ok(await page.evaluate(() => currentPassword.split("-").length >= 6 && VAULTKEY_WORDLIST.length === 7776), "6+ words");
        await page.click("#modeChars"); eq(await page.evaluate(() => currentPassword.length), 16, "back to characters");
    });

    // ================= vault =================
    await step("save to vault: asks for a confirmed vault password and stores the account", async () => {
        const t0 = Date.now(); await page.click("#saveGeneratedBtn");
        await answer(page, "Save account", "Gmail"); await answer(page, "Username / email", "me@example.com");
        await answer(page, "Vault password", PW1); await answer(page, "Confirm vault password", PW1); await answer(page, "Saved"); await waitClosed(page);
        metrics["first save"] = Date.now() - t0; ok(metrics["first save"] < 15000, "first save is very slow");
        await openTab(page, "accountsPanel"); eq(await names(page), ["Gmail"]);
    });
    await step("encryption is real: AES-GCM + PBKDF2 600,000 rounds, no readable data in storage", async () => {
        const raw = await storedBlob(page), blob = JSON.parse(raw);
        eq(blob.iterations, 600000, "iterations"); ok(/^[0-9a-f]+$/.test(blob.ciphertext) && blob.salt.length === 32 && blob.iv.length === 24, "blob format");
        const pw = await page.evaluate(() => accounts[0].password);
        ok(pw.length >= 12, "the generated password should be stored with the account");
        ok(!raw.includes("Gmail") && !raw.includes("me@example.com") && !raw.includes(pw), "plaintext found in the stored vault");
    });
    await step("storage hygiene: only the theme choice and last-backup date in localStorage; no cookies, no sessionStorage", async () => {
        const s = await page.evaluate(() => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage), cookie: document.cookie }));
        ok(s.local.every(k => ["vaultkey_theme", "vaultkey_last_backup"].includes(k)), "localStorage keys: " + s.local); eq(s.session, [], "sessionStorage"); eq(s.cookie, "", "cookies");
    });
    await step("lock: banner appears, list hidden, form cleared, secrets wiped from memory", async () => {
        await page.fill("#accountName", "half typed"); await page.click("#vaultLockBtn");
        ok(await page.isVisible("#vaultStatus"), "banner"); eq(await page.inputValue("#accountName"), "", "form"); eq(await names(page), [], "list");
        eq(await page.evaluate(() => accounts.length + (vaultPassword === null ? 0 : 1)), 0, "memory");
    });
    await step("unlock: wrong password refused, right password works", async () => {
        await page.click("#unlockVaultBtn"); await answer(page, "Unlock vault", "Wrong-password-xx"); await answer(page, "Wrong password");
        const t0 = Date.now(); await answer(page, "Unlock vault", PW1); await waitUnlocked(page); metrics["unlock"] = Date.now() - t0;
        eq(await names(page), ["Gmail"]); ok(!(await page.isVisible("#vaultStatus")), "banner should hide");
    });
    await step("the vault survives a page reload (still locked until unlocked)", async () => {
        await page.reload(); await page.waitForSelector("#password"); await page.waitForTimeout(500); await openTab(page, "accountsPanel");
        ok(await page.isVisible("#vaultStatus"), "should be locked after reload"); await page.click("#unlockVaultBtn"); await answer(page, "Unlock vault", PW1); await waitUnlocked(page); eq(await names(page), ["Gmail"]);
    });

    await step("tampering: a changed vault file is refused, nothing is deleted, the original still opens", async () => {
        await page.click("#vaultLockBtn");
        const original = await page.evaluate(async () => { const raw = await idbGet(BLOB_KEY); const b = JSON.parse(raw); b.ciphertext = b.ciphertext.slice(0, -1) + (b.ciphertext.slice(-1) === "0" ? "1" : "0"); await idbPut(BLOB_KEY, JSON.stringify(b)); return raw; });
        await page.click("#unlockVaultBtn"); await answer(page, "Unlock vault", PW1); await answer(page, "Wrong password"); await waitDialog(page, "Unlock vault"); await page.click("#appDialogClose"); await waitClosed(page);
        ok(await page.isVisible("#vaultStatus"), "should stay locked"); ok(!!(await storedBlob(page)), "the vault was deleted!");
        await page.evaluate(raw => idbPut(BLOB_KEY, raw), original);
        await page.click("#unlockVaultBtn"); await answer(page, "Unlock vault", PW1); await waitUnlocked(page); eq(await names(page), ["Gmail"], "original vault opens again");
    });
    await step("every save uses a fresh salt and IV", async () => {
        eq(await page.evaluate(async () => { const a = JSON.parse(await idbGet(BLOB_KEY)); await saveAccounts(); const b = JSON.parse(await idbGet(BLOB_KEY)); return { saltChanged: a.salt !== b.salt, ivChanged: a.iv !== b.iv, ciphertextChanged: a.ciphertext !== b.ciphertext }; }), { saltChanged: true, ivChanged: true, ciphertextChanged: true });
    });
    await step("clickjacking protection: the app refuses to run inside another page", async () => {
        const host = await ctx.newPage();
        await host.setContent(`<iframe id="f" src="${base}" width="600" height="400"></iframe>`);
        const frame = await (await host.waitForSelector("#f")).contentFrame();
        await frame.waitForFunction(() => document.body && document.body.textContent.includes("does not run inside another page"), null, { timeout: 10000 });
        eq(await frame.$("#password"), null, "the app UI must not be present");
        await host.close();
    });

    // ================= accounts =================
    await step("add account with URL + notes; a bare domain becomes https://", async () => {
        await page.fill("#accountName", "GitHub"); await page.fill("#accountUsername", "octo"); await page.fill("#accountPassword", "p@ss w0rd!"); await page.fill("#accountUrl", "github.com"); await page.fill("#accountNotes", "work\nline2");
        await page.click("#accountSubmit"); await settle(page); ok((await names(page)).includes("GitHub"), "not added");
        eq(await page.getAttribute("#accountList a.saved-account-link", "href"), "https://github.com/", "url"); eq(await page.getAttribute("#accountList a.saved-account-link", "rel"), "noopener noreferrer", "rel");
    });
    await step("security: HTML in fields stays plain text; javascript: links are refused", async () => {
        await page.fill("#accountName", "<img src=x onerror=window.__xss=1>"); await page.fill("#accountNotes", "<script>window.__xss=2</script>"); await page.click("#accountSubmit"); await settle(page);
        eq(await page.evaluate(() => window.__xss), undefined, "script ran!"); ok((await names(page)).includes("<img src=x onerror=window.__xss=1>"), "shown as text");
        await page.fill("#accountName", "Evil"); await page.fill("#accountUrl", "javascript:alert(1)"); await page.click("#accountSubmit"); await answer(page, "Invalid URL"); await waitClosed(page);
        ok(!(await names(page)).includes("Evil"), "unsafe link saved"); await page.evaluate(() => resetAccountForm());
    });
    await step("edit keeps the saved password; delete asks first", async () => {
        await page.click('#accountList .saved-account:has(strong:text-is("GitHub")) button[data-action=edit]');
        eq(await page.inputValue("#accountPassword"), "p@ss w0rd!", "prefilled password"); await page.fill("#accountName", "GitHub Inc"); await page.click("#accountSubmit"); await settle(page);
        eq(await page.evaluate(() => accounts.find(a => a.name === "GitHub Inc").password), "p@ss w0rd!", "password kept");
        const del = '#accountList .saved-account:has(strong:text-is("GitHub Inc")) button[data-action=delete]';
        await page.click(del); await decline(page, "Delete account"); ok((await names(page)).includes("GitHub Inc"), "cancel must keep it");
        await page.click(del); await answer(page, "Delete account"); await settle(page); ok(!(await names(page)).includes("GitHub Inc"), "should be deleted");
    });
    await step("search finds accounts by name and by website", async () => {
        await page.evaluate(() => resetAccountForm()); await page.fill("#accountName", "Mail"); await page.fill("#accountUrl", "https://mail.example.org"); await page.click("#accountSubmit"); await settle(page);
        await page.fill("#accountSearch", "example.org"); eq(await names(page), ["Mail"], "by website"); await page.fill("#accountSearch", "gma"); eq(await names(page), ["Gmail"], "by name"); await page.fill("#accountSearch", "");
    });
    await step("copy a saved password to the clipboard", async () => {
        needChromium("clipboard"); await page.click('#accountList .saved-account:has(strong:text-is("Gmail")) button[data-action=copy]'); await answer(page, "Copied"); await waitClosed(page);
        eq(await page.evaluate(() => navigator.clipboard.readText()), await page.evaluate(() => accounts.find(a => a.name === "Gmail").password), "clipboard");
    });

    // ================= backup / import / export =================
    await step("backup is an encrypted file; restoring it brings the old data back (locked)", async () => {
        ok(await page.isVisible("#backupBadge"), "a Backup due badge should show before the first backup"); await openTools(page); eq((await page.textContent("#backupStatus")).includes("never"), true, "status says never"); const before = await names(page);
        const [download] = await Promise.all([page.waitForEvent("download"), page.click("#backupVault")]); await answer(page, "Backup created"); await waitClosed(page);
        const file = path.join(TMP, "backup.json"); await download.saveAs(file); const text = fs.readFileSync(file, "utf8");
        eq(JSON.parse(text).application, "VaultKey"); ok(!text.includes("Gmail"), "backup is readable!"); ok(!(await page.isVisible("#backupBadge")), "badge should clear after a backup"); ok((await page.textContent("#backupStatus")).includes("today"), "status says today");
        await page.click('#accountList .saved-account:has(strong:text-is("Mail")) button[data-action=delete]'); await answer(page, "Delete account"); await settle(page); ok(!(await names(page)).includes("Mail"), "setup delete");
        await page.setInputFiles("#restoreVaultInput", file); await answer(page, "Restore backup"); await answer(page, "Backup restored"); await waitClosed(page);
        ok(await page.isVisible("#vaultStatus"), "locked after restore"); await page.click("#unlockVaultBtn"); await answer(page, "Unlock vault", PW1); await waitUnlocked(page); eq(await names(page), before, "restored list");
    });
    await step("restoring a wrong or damaged file is refused and changes nothing", async () => {
        const keep = await names(page);
        for (const [file, text] of [["bad1.json", '{"hello":1}'], ["bad2.json", '{"application":"VaultKey","encryptedVault":"{\\"junk\\":true}"}']]) {
            fs.writeFileSync(path.join(TMP, file), text); await page.setInputFiles("#restoreVaultInput", path.join(TMP, file)); await answer(page, "Restore error"); await waitClosed(page);
        }
        eq(await names(page), keep, "list changed"); ok(!!(await storedBlob(page)), "vault lost");
    });
    await step("CSV import: duplicates skipped, passwords kept exactly; CSV and TXT export", async () => {
        const csv = path.join(TMP, "in.csv"); fs.writeFileSync(csv, 'name,url,username,password,note\nGmail,,me@example.com,x,dup\nBank,bank.example,"me, jr","=pw""1",multi\nline\n');
        await page.setInputFiles("#importCsvInput", csv); await answer(page, "Import accounts"); await answer(page, "Import complete"); await waitClosed(page);
        ok((await names(page)).includes("Bank"), "Bank imported"); eq((await names(page)).filter(n => n === "Gmail").length, 1, "duplicate skipped");
        eq(await page.evaluate(() => accounts.find(a => a.name === "Bank").password), '=pw"1', "password");
        for (const [format, needle] of [["csv", '"=pw""1"'], ["txt", "Name: Bank"]]) {
            await page.selectOption("#exportFormat", format);
            const [d] = await Promise.all([page.waitForEvent("download"), page.click("#exportAccounts").then(() => answer(page, "Plain-text export"))]);
            const f = path.join(TMP, "export." + format); await d.saveAs(f); ok(fs.readFileSync(f, "utf8").includes(needle), format + " content");
        }
    });
    await step("PDF export opens a print view and removes it afterwards", async () => {
        await page.evaluate(() => { window.__prints = 0; window.print = () => { window.__prints++; }; }); await page.selectOption("#exportFormat", "pdf"); await page.click("#exportAccounts"); await answer(page, "Plain-text export"); await page.waitForSelector("#print-export");
        eq(await page.evaluate(() => window.__prints), 1, "print() calls"); await page.evaluate(() => window.dispatchEvent(new Event("afterprint"))); eq(await page.$("#print-export"), null, "overlay removed"); await page.selectOption("#exportFormat", "txt");
    });
    await step("export is refused while the vault is locked", async () => {
        await page.click("#vaultLockBtn"); await page.click("#exportAccounts"); await answer(page, "Vault locked"); await waitClosed(page);
    });

    // ================= passwords, lockout, reset =================
    await step("change vault password: short refused; new one works after reload; old one fails", async () => {
        await page.click("#unlockVaultBtn"); await answer(page, "Unlock vault", PW1); await waitUnlocked(page);
        await page.click("#changeVaultPassword"); await answer(page, "Change vault password", PW1); await answer(page, "New vault password", "short"); await answer(page, "Password too short");
        await answer(page, "New vault password", PW2); await answer(page, "Confirm new vault password", PW2); await answer(page, "Vault password changed"); await waitClosed(page);
        await page.reload(); await page.waitForSelector("#password"); await page.waitForTimeout(500); await openTab(page, "accountsPanel");
        await page.click("#unlockVaultBtn"); await answer(page, "Unlock vault", PW1); await answer(page, "Wrong password"); await answer(page, "Unlock vault", PW2); await waitUnlocked(page); ok((await names(page)).includes("Gmail"), "data intact");
    });
    await step("3 wrong passwords: lockout without deleting; Delete vault needs a typed DELETE", async () => {
        await page.click("#vaultLockBtn"); await page.click("#unlockVaultBtn");
        for (let i = 0; i < 3; i++) { await answer(page, "Unlock vault", "nope-nope-nope"); if (i < 2) await answer(page, "Wrong password"); }
        await answer(page, "Vault still locked"); await waitClosed(page); ok(!!(await storedBlob(page)), "vault was deleted by failed attempts!");
        await page.click("#unlockVaultBtn"); await answer(page, "Too many attempts"); await waitClosed(page);
        await openTools(page); await page.click("#resetVault"); await answer(page, "Delete vault"); await answer(page, "Confirm deletion", "delete"); await answer(page, "Deletion cancelled"); await waitClosed(page); ok(!!(await storedBlob(page)), "deleted without typing DELETE");
        await page.click("#resetVault"); await answer(page, "Delete vault"); await answer(page, "Confirm deletion", "DELETE"); await answer(page, "Vault deleted"); await waitClosed(page); eq(await storedBlob(page), undefined, "vault should be gone");
    });

    // ================= interface =================
    await step("dialogs: Escape cancels, Enter confirms", async () => {
        const a = page.evaluate(() => appPrompt("T", "M", "", "text").then(v => "got:" + v)); await waitDialog(page, "T"); await page.keyboard.press("Escape"); eq(await a, "got:null"); await waitClosed(page);
        const b = page.evaluate(() => appPrompt("T2", "M").then(v => "got:" + v)); await waitDialog(page, "T2"); await page.fill("#appDialogInput", "abc"); await page.keyboard.press("Enter"); eq(await b, "got:abc");
    });
    await step("theme: choice survives reload; 'Match system' follows the OS live", async () => {
        await openTab(page, "settingsPanel"); await page.selectOption("#themeSelect", "light"); eq(await page.evaluate(() => document.documentElement.dataset.theme), "light");
        await page.reload(); await page.waitForSelector("#password"); eq(await page.evaluate(() => document.documentElement.dataset.theme), "light", "after reload");
        await openTab(page, "settingsPanel"); await page.selectOption("#themeSelect", "auto"); await page.emulateMedia({ colorScheme: "dark" }); await page.waitForTimeout(250);
        eq(await page.evaluate(() => document.documentElement.dataset.theme), "dark", "follows OS"); await page.selectOption("#themeSelect", "dark");
    });
    await step("layout: tabs fit the window on desktop sizes; nothing overflows sideways on phones", async () => {
        const bad = [];
        for (const [w, h] of [[1920, 1080], [1366, 768], [1280, 600], [390, 844], [360, 640]]) {
            await page.setViewportSize({ width: w, height: h });
            for (const t of ["generatorPanel", "accountsPanel", "settingsPanel"]) {
                await openTab(page, t);
                const m = await page.evaluate(() => { const p = document.querySelector(".tab-panel.active"); return { fits: p.scrollHeight <= p.clientHeight + 1, sideways: document.documentElement.scrollWidth > innerWidth + 1 }; });
                if (w >= 700 && !m.fits) bad.push(`${w}x${h} ${t} scrolls`); if (m.sideways) bad.push(`${w}x${h} ${t} overflows sideways`);
            }
        }
        eq(bad, [], "layout problems");
    });
    await step("layout: with the vault tools open, the tab still fits on a normal laptop screen", async () => {
        await page.evaluate(() => { for (let i = 1; i <= 6; i++) accounts.push({ id: "L" + i, name: "Layout " + i, username: "u" + i, password: "p", url: "", notes: "" }); renderAccounts(); });
        const bad = [];
        for (const [w, h] of [[1920, 1080], [1366, 768], [390, 844]]) {
            await page.setViewportSize({ width: w, height: h }); await openTab(page, "accountsPanel"); await openTools(page);
            const m = await page.evaluate(() => { const p = document.querySelector(".tab-panel.active"); return { fits: p.scrollHeight <= p.clientHeight + 1, sideways: document.documentElement.scrollWidth > innerWidth + 1, rows: document.getElementById("accountList").clientHeight }; });
            if (w >= 700 && !m.fits) bad.push(`${w}x${h} tools-open tab scrolls`); if (m.sideways) bad.push(`${w}x${h} overflows sideways`); if (m.rows < 90) bad.push(`${w}x${h} account list squeezed to ${m.rows}px`);
        }
        await page.evaluate(() => { accounts = accounts.filter(a => !a.id.startsWith("L")); renderAccounts(); }); await page.setViewportSize({ width: 1280, height: 800 });
        eq(bad, [], "layout problems");
    });
    await step("layout: still fits with taller system fonts (Windows/Android) - tools open, 1366x768", async () => {
        // A constructed stylesheet is allowed by the page's strict CSP; it simulates taller line spacing.
        await page.setViewportSize({ width: 1366, height: 768 });
        const applied = await page.evaluate(() => { try { const s = new CSSStyleSheet(); s.replaceSync("*{line-height:1.45 !important}"); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; return true; } catch (e) { return false; } });
        if (!applied) throw new Skip("this browser cannot inject a test stylesheet");
        await page.evaluate(() => { for (let i = 1; i <= 6; i++) accounts.push({ id: "T" + i, name: "Tall " + i, username: "u" + i, password: "p", url: "", notes: "" }); renderAccounts(); });
        const bad = [];
        for (const t of ["generatorPanel", "accountsPanel", "settingsPanel"]) {
            await openTab(page, t); if (t === "accountsPanel") await openTools(page);
            const m = await page.evaluate(() => { const p = document.querySelector(".tab-panel.active"); return { over: p.scrollHeight - p.clientHeight, list: document.getElementById("accountList").clientHeight }; });
            if (m.over > 1) bad.push(`${t} is ${m.over}px too tall`); if (t === "accountsPanel" && m.list < 70) bad.push(`account list only ${m.list}px`);
        }
        await page.evaluate(() => { accounts = accounts.filter(a => !a.id.startsWith("T")); renderAccounts(); document.adoptedStyleSheets = []; }); await page.setViewportSize({ width: 1280, height: 800 });
        eq(bad, [], "layout problems with taller fonts");
    });
    await step("accessibility basics: buttons and fields have names; no duplicate ids", async () => {
        const r = await page.evaluate(() => ({
            unnamedButtons: [...document.querySelectorAll("button")].filter(b => !(b.textContent.trim() || b.getAttribute("aria-label") || b.title)).map(b => b.id || b.className),
            unnamedFields: [...document.querySelectorAll("input,select,textarea")].filter(f => f.type !== "hidden" && !(f.getAttribute("aria-label") || f.placeholder || (f.labels && f.labels.length))).map(f => f.id),
            duplicateIds: [...document.querySelectorAll("[id]")].map(e => e.id).filter((id, i, a) => a.indexOf(id) !== i)
        }));
        eq(r, { unnamedButtons: [], unnamedFields: [], duplicateIds: [] });
    });
    await step("offline cache: the service worker stored every app file (including the icon)", async () => {
        await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(800);
        const cachedPaths = await page.evaluate(async () => { const out = []; for (const name of await caches.keys()) { const c = await caches.open(name); out.push(...(await c.keys()).map(r => new URL(r.url).pathname)); } return out; });
        const basePath = new URL(base).pathname.replace(/index\.html$/, "");
        const shell = [...fs.readFileSync(path.join(ROOT, "service-worker.js"), "utf8").matchAll(/"\.\/([^"]*)"/g)].map(m => m[1]);
        const missing = shell.filter(file => !cachedPaths.includes(basePath + file));
        eq(missing, [], "files missing from the offline cache");
    });
    await step("offline: with the network really gone, the app still loads from its cache and works", async () => {
        // The test server drops every connection, so the page AND the service worker are truly offline.
        await page.setViewportSize({ width: 1280, height: 800 }); await page.goto(base); await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForTimeout(800);
        const failed = []; const onFail = r => failed.push(r.url().replace(origin, "") + " (" + (r.failure() && r.failure().errorText) + ")"); page.on("requestfailed", onFail);
        controls.setOffline(true);
        try {
            await page.reload(); await page.waitForSelector("#password", { timeout: 15000 }); await page.waitForTimeout(800);
            ok((await page.textContent("#password")).length > 5, "no password generated offline");
            ok(await page.evaluate(() => typeof VAULTKEY_WORDLIST !== "undefined" && typeof encryptAccounts === "function"), "scripts missing offline");
            eq(failed, [], "files that could not be served offline");
            ok(await page.evaluate(() => new Promise(resolve => { const i = new Image(); i.onload = () => resolve(true); i.onerror = () => resolve(false); i.src = "icon-192.svg?offline-check=" + Date.now(); })), "the app icon could not be loaded offline");
        } finally { controls.setOffline(false); page.off("requestfailed", onFail); }
    });

    // ================= timers (fake clock) =================
    const second = await freshPage(); const p2 = second.page; await p2.clock.install({ time: new Date("2026-01-01T10:00:00Z") });
    await p2.goto(base); await p2.waitForSelector("#password"); await p2.waitForTimeout(400);
    await step("auto-lock: locks after 10 idle minutes; any click restarts the timer", async () => {
        await p2.click("#saveGeneratedBtn"); await answer(p2, "Save account", "Timed"); await answer(p2, "Username / email", "u"); await answer(p2, "Vault password", PW1); await answer(p2, "Confirm vault password", PW1); await answer(p2, "Saved"); await waitClosed(p2);
        await openTab(p2, "accountsPanel"); await p2.clock.runFor(9 * 60 * 1000); ok(!(await p2.isVisible("#vaultStatus")), "locked too early");
        await p2.mouse.click(5, 5); await p2.clock.runFor(9 * 60 * 1000); ok(!(await p2.isVisible("#vaultStatus")), "activity did not restart the timer");
        await p2.clock.runFor(61 * 1000); ok(await p2.isVisible("#vaultStatus"), "did not auto-lock"); ok((await p2.textContent("#vaultStatusText")).includes("automatically"), "reason text"); eq(await p2.evaluate(() => accounts.length), 0, "accounts cleared");
    });
    await step("clipboard is cleared 30 s after copying (but newer clipboard content is left alone)", async () => {
        needChromium("clipboard"); await openTab(p2, "generatorPanel"); await p2.click("#copyBtn"); ok((await p2.evaluate(() => navigator.clipboard.readText())).length >= 12, "copied");
        await p2.clock.runFor(31 * 1000); await p2.waitForTimeout(300); eq(await p2.evaluate(() => navigator.clipboard.readText()), "", "cleared");
        await p2.click("#copyBtn"); await p2.evaluate(() => navigator.clipboard.writeText("something else")); await p2.clock.runFor(31 * 1000); await p2.waitForTimeout(300); eq(await p2.evaluate(() => navigator.clipboard.readText()), "something else", "newer content kept");
    });


    // ================= extra user journeys (each in its own brand-new browser profile) =================
    const FIRST_PW = "Fresh-Start-Phrase-42";
    const x = await freshPage(); const px = x.page;
    await px.goto(base); await px.waitForSelector("#password"); await px.waitForTimeout(500);

    await step("first-time user: passphrase mode -> Save creates the vault; the account shows in Accounts", async () => {
        await px.click("#modePassphrase"); await px.click("#saveGeneratedBtn");
        await answer(px, "Save account", "Wi-Fi"); await answer(px, "Username / email", "");
        await answer(px, "Vault password", FIRST_PW); await answer(px, "Confirm vault password", FIRST_PW); await answer(px, "Saved"); await waitClosed(px);
        await openTab(px, "accountsPanel"); eq(await names(px), ["Wi-Fi"]);
        ok(await px.evaluate(() => accounts[0].password.split("-").length >= 6), "a passphrase should be stored");
    });
    await step("Settings: moving the slider and pressing + really changes the next password", async () => {
        await openTab(px, "generatorPanel"); await px.click("#modeChars"); await openTab(px, "settingsPanel");
        await px.$eval("#length", el => { el.value = "24"; el.dispatchEvent(new Event("input", { bubbles: true })); });
        for (let i = 0; i < 3; i++) await px.click('.counter-btn[data-type="digits"][data-delta="1"]');
        eq(await px.textContent("#lengthValue"), "24", "length label"); eq(await px.textContent("#digitsCount"), "5", "digits counter");
        await openTab(px, "generatorPanel"); await px.click("#generateBtn");
        const r = await px.evaluate(() => ({ length: currentPassword.length, digits: (currentPassword.match(/[0-9]/g) || []).length }));
        eq(r.length, 24, "password length"); ok(r.digits >= 5, "at least 5 digits, got " + r.digits);
        await openTab(px, "settingsPanel"); await px.$eval("#length", el => { el.value = "16"; el.dispatchEvent(new Event("input", { bubbles: true })); });
        for (let i = 0; i < 3; i++) await px.click('.counter-btn[data-type="digits"][data-delta="-1"]');
    });
    await step("saving while the vault is locked: asks to unlock first, then saves", async () => {
        await openTab(px, "accountsPanel"); await px.click("#vaultLockBtn"); await openTab(px, "generatorPanel"); await px.click("#generateBtn"); await px.click("#saveGeneratedBtn");
        await answer(px, "Save account", "Router"); await answer(px, "Username / email", "admin"); await answer(px, "Unlock vault", FIRST_PW); await answer(px, "Saved"); await waitUnlocked(px); await waitClosed(px);
        await openTab(px, "accountsPanel"); eq(await names(px), ["Wi-Fi", "Router"]);
    });
    await step("editing can be cancelled without changing anything", async () => {
        await px.click('#accountList .saved-account:has(strong:text-is("Router")) button[data-action=edit]'); await px.fill("#accountName", "Changed!");
        ok(await px.isVisible("#cancelEdit"), "Cancel edit should show"); await px.click("#cancelEdit");
        eq(await px.inputValue("#accountName"), "", "form cleared"); ok(!(await px.isVisible("#cancelEdit")), "Cancel edit should hide"); eq(await names(px), ["Wi-Fi", "Router"]);
    });
    await step("Delete all accounts: needs confirmation; the empty vault stays and still opens", async () => {
        await openTools(px); await px.click("#clearAccounts"); await decline(px, "Delete all accounts"); eq((await names(px)).length, 2, "cancel must keep both");
        await px.click("#clearAccounts"); await answer(px, "Delete all accounts"); await settle(px); eq(await names(px), [], "emptied"); ok(!!(await storedBlob(px)), "the empty vault should stay");
        await px.click("#vaultLockBtn"); await px.click("#unlockVaultBtn"); await answer(px, "Unlock vault", FIRST_PW); await waitUnlocked(px); eq(await names(px), []);
    });

    const UNI_PW = "Pässwörd-🔑-Ünicode-123";
    const y = await freshPage(); const py = y.page;
    await py.goto(base); await py.waitForSelector("#password"); await py.waitForTimeout(500);
    await step("unicode everywhere: vault password, names, notes and passwords survive saving, reload and CSV export", async () => {
        await openTab(py, "accountsPanel"); await py.fill("#accountName", "Café ☕ 日本語"); await py.fill("#accountUsername", "żółć@example.com"); await py.fill("#accountPassword", "p@ss🔒wörd-日本"); await py.fill("#accountNotes", "Zażółć gęślą jaźń 🎉");
        await py.click("#accountSubmit"); await answer(py, "Vault password", UNI_PW); await answer(py, "Confirm vault password", UNI_PW); await settle(py, 2500);
        await py.reload(); await py.waitForSelector("#password"); await py.waitForTimeout(500); await openTab(py, "accountsPanel");
        await py.click("#unlockVaultBtn"); await answer(py, "Unlock vault", UNI_PW); await waitUnlocked(py);
        eq(await py.evaluate(() => { const a = accounts[0]; return [a.name, a.username, a.password, a.notes]; }), ["Café ☕ 日本語", "żółć@example.com", "p@ss🔒wörd-日本", "Zażółć gęślą jaźń 🎉"], "unicode data");
        await openTools(py); await py.selectOption("#exportFormat", "csv");
        const [d] = await Promise.all([py.waitForEvent("download"), py.click("#exportAccounts").then(() => answer(py, "Plain-text export"))]);
        const file = path.join(TMP, "unicode.csv"); await d.saveAs(file); const csv = fs.readFileSync(file, "utf8");
        ok(csv.includes("Café ☕ 日本語") && csv.includes("p@ss🔒wörd-日本") && csv.includes("Zażółć gęślą jaźń 🎉"), "unicode in CSV");
    });
    await step("bigger vault: importing 1,000 accounts, searching, saving and unlocking stay quick", async () => {
        const rows = ["name,url,username,password,note"]; for (let i = 1; i <= 1000; i++) rows.push(`Site ${i},https://site${i}.example.com,user${i}@example.com,Pw-${i}-Xy!z9,note ${i}`);
        const file = path.join(TMP, "big.csv"); fs.writeFileSync(file, rows.join("\n"));
        let t0 = Date.now(); await py.setInputFiles("#importCsvInput", file); await answer(py, "Import accounts"); await answer(py, "Import complete"); await waitClosed(py); metrics["import 1000"] = Date.now() - t0;
        ok(metrics["import 1000"] < 30000, "import is very slow"); eq(await py.evaluate(() => accounts.length), 1001, "account count");
        t0 = Date.now(); await py.fill("#accountSearch", "Site 777"); eq(await names(py), ["Site 777"], "search result"); metrics["search"] = Date.now() - t0; ok(metrics["search"] < 3000, "search is very slow"); await py.fill("#accountSearch", "");
        await py.click("#vaultLockBtn"); t0 = Date.now(); await py.click("#unlockVaultBtn"); await answer(py, "Unlock vault", UNI_PW); await waitUnlocked(py); metrics["unlock 1000"] = Date.now() - t0; ok(metrics["unlock 1000"] < 15000, "unlock is very slow");
    });
    let z;
    await step("moving to another device: a backup restores into a brand-new browser profile and opens with the backup's password", async () => {
        await openTools(py); const [d] = await Promise.all([py.waitForEvent("download"), py.click("#backupVault")]); await answer(py, "Backup created"); await waitClosed(py);
        const file = path.join(TMP, "big-backup.json"); await d.saveAs(file);
        z = await freshPage(); await z.page.goto(base); await z.page.waitForSelector("#password"); await z.page.waitForTimeout(500); await openTab(z.page, "accountsPanel"); await openTools(z.page);
        await z.page.setInputFiles("#restoreVaultInput", file); await answer(z.page, "Restore backup"); await answer(z.page, "Backup restored"); await waitClosed(z.page);
        ok(await z.page.isVisible("#vaultStatus"), "locked after restore"); await z.page.click("#unlockVaultBtn"); await answer(z.page, "Unlock vault", UNI_PW); await waitUnlocked(z.page);
        eq(await z.page.evaluate(() => accounts.length), 1001, "all accounts restored"); eq(await z.page.evaluate(() => accounts[0].name), "Café ☕ 日本語", "unicode intact");
    });
    await step("a backup made before a password change still needs the OLD password", async () => {
        const zp = z.page; const NEWER = "Brand-New-Phrase-777";
        await zp.click("#changeVaultPassword"); await answer(zp, "Change vault password", UNI_PW); await answer(zp, "New vault password", NEWER); await answer(zp, "Confirm new vault password", NEWER); await answer(zp, "Vault password changed"); await waitClosed(zp);
        await zp.setInputFiles("#restoreVaultInput", path.join(TMP, "big-backup.json")); await answer(zp, "Restore backup"); await answer(zp, "Backup restored"); await waitClosed(zp);
        await zp.click("#unlockVaultBtn"); await answer(zp, "Unlock vault", NEWER); await answer(zp, "Wrong password"); await answer(zp, "Unlock vault", UNI_PW); await waitUnlocked(zp);
        eq(await zp.evaluate(() => accounts.length), 1001, "old backup opens with its own password");
    });

    await step("an updated file on the server is picked up on the next load (service worker is not stale)", async () => {
        if (!controls.override) throw new Skip("test server cannot simulate a new deployment");
        const u = await freshPage(); await u.page.goto(base); await u.page.evaluate(() => navigator.serviceWorker.ready); await u.page.reload(); await u.page.waitForTimeout(500);
        controls.override("/theme.js", fs.readFileSync(path.join(ROOT, "theme.js"), "utf8") + "\nwindow.__UPDATED_SENTINEL = true;\n");
        try { await u.page.reload(); await u.page.waitForTimeout(600); eq(await u.page.evaluate(() => window.__UPDATED_SENTINEL === true), true, "the old file was served"); }
        finally { controls.override("/theme.js", null); await u.ctx.close(); }
    });

    await step("phone with touch: generate, save, lock and unlock using taps", async () => {
        const m = await freshPage({ viewport: { width: 390, height: 844 }, hasTouch: true }); const pm = m.page;
        try {
            await pm.goto(base); await pm.waitForSelector("#password"); await pm.waitForTimeout(500);
            await pm.tap("#generateBtn"); await pm.tap("#saveGeneratedBtn"); await answer(pm, "Save account", "Phone"); await answer(pm, "Username / email", "me"); await answer(pm, "Vault password", FIRST_PW); await answer(pm, "Confirm vault password", FIRST_PW); await answer(pm, "Saved"); await waitClosed(pm);
            await pm.tap('[data-tab="accountsPanel"]'); eq(await names(pm), ["Phone"]); await pm.tap("#vaultLockBtn"); ok(await pm.isVisible("#vaultStatus"), "locked");
            await pm.tap("#unlockVaultBtn"); await answer(pm, "Unlock vault", FIRST_PW); await waitUnlocked(pm); eq(await names(pm), ["Phone"]);
            for (const t of ["generatorPanel", "accountsPanel", "settingsPanel"]) { await pm.tap(`[data-tab="${t}"]`); ok(!(await pm.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), t + " overflows sideways"); }
        } finally { await m.ctx.close(); }
    });

    await step("private-browsing style: storage blocked -> passwords still generate and saving explains the problem", async () => {
        const e = await freshPage({ quiet: true }); const pe = e.page;
        try {
            await e.ctx.addInitScript(() => { Object.defineProperty(window, "indexedDB", { get() { throw new DOMException("blocked", "SecurityError"); } }); });
            await pe.goto(base); await pe.waitForSelector("#password"); await answer(pe, "Load error"); await waitClosed(pe);
            await pe.click("#generateBtn"); eq(await pe.evaluate(() => currentPassword.length), 16, "generator still works");
            await pe.click("#saveGeneratedBtn"); await answer(pe, "Storage unavailable"); await waitClosed(pe);   // explained at once, no name / password questions first
            await openTab(pe, "accountsPanel"); await pe.click("#accountSubmit").catch(() => {}); await pe.fill("#accountName", "Blocked"); await pe.click("#accountSubmit"); await answer(pe, "Storage unavailable"); await waitClosed(pe);
            eq(await pe.evaluate(() => accounts.length), 0, "nothing half-saved in memory");
        } finally { await e.ctx.close(); }
    });
    await step("site data partly blocked: with localStorage unavailable the app still works (dark theme, vault, backup)", async () => {
        const l = await freshPage(); const pl = l.page;
        try {
            await l.ctx.addInitScript(() => { Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked", "SecurityError"); } }); });
            await pl.goto(base); await pl.waitForSelector("#password"); await pl.waitForTimeout(500);
            eq(await pl.evaluate(() => document.documentElement.dataset.theme), "dark", "default theme");
            await pl.click("#saveGeneratedBtn"); await answer(pl, "Save account", "NoLocalStorage"); await answer(pl, "Username / email", ""); await answer(pl, "Vault password", FIRST_PW); await answer(pl, "Confirm vault password", FIRST_PW); await answer(pl, "Saved"); await waitClosed(pl);
            await openTab(pl, "accountsPanel"); await openTools(pl); const [d] = await Promise.all([pl.waitForEvent("download"), pl.click("#backupVault")]); await answer(pl, "Backup created"); await waitClosed(pl);
            ok(!!d, "backup downloaded"); ok(await pl.isVisible("#backupBadge"), "reminder stays because the date cannot be stored");
        } finally { await l.ctx.close(); }
    });

    // ================= whole-run guarantees =================
    await step("PRIVACY: during the whole run the app contacted no other website", async () => {
        eq([...foreignRequests], [], "requests to other origins");
    });
    await step("no script errors and no Content-Security-Policy violations during the whole run", async () => {
        eq([...new Set(problems)], [], "problems");
    });

    await ctx.close(); await second.ctx.close(); await x.ctx.close(); await y.ctx.close(); if (z) await z.ctx.close();
    return { results, metrics };
};
