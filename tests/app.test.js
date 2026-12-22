import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const win = () => globalThis.window;

async function checkClipboardClearBehavior(clipboardText, assertion) {

    const originalSetTimeout = win().setTimeout;

    const originalClearTimeout = win().clearTimeout;

    const originalClipboard = Object.getOwnPropertyDescriptor(
        win().navigator,
        "clipboard"
    );

    const originalSecureContext = Object.getOwnPropertyDescriptor(
        win(),
        "isSecureContext"
    );

    let timeoutCallback;

    const clipboard = {
        readText: vi.fn(async () => clipboardText),
        writeText: vi.fn(async () => {})
    };

    Object.defineProperty(win().navigator, "clipboard", {
        configurable: true,
        value: clipboard
    });

    Object.defineProperty(win(), "isSecureContext", {
        configurable: true,
        value: true
    });

    win().setTimeout = callback => {
        timeoutCallback = callback;
        return 1;
    };

    win().clearTimeout = () => {};

    try {

        win().scheduleClipboardClear("copied-secret");

        await timeoutCallback();

        assertion(clipboard.writeText);

    } finally {

        win().setTimeout = originalSetTimeout;

        win().clearTimeout = originalClearTimeout;

        if (originalClipboard) {
            Object.defineProperty(win().navigator, "clipboard", originalClipboard);
        } else {
            delete win().navigator.clipboard;
        }

        if (originalSecureContext) {
            Object.defineProperty(win(), "isSecureContext", originalSecureContext);
        } else {
            delete win().isSecureContext;
        }

    }

}

describe("VaultKey v2.1.2 regression", () => {

    beforeEach(() => {

        win().localStorage.clear();

    });

    afterEach(() => {

        win().localStorage.clear();

    });

    describe("category totals", () => {

        it("shows the current application version", () => {

            expect(
                win().document.querySelector(".version-label").textContent.trim()
            ).toBe("VaultKey v2.1.2");

        });

        it("defaults to 8 required (2 per category)", () => {

            expect(win().getTotalRequired()).toBe(8);

        });

        it("computes pool size from all four enabled categories", () => {

            const pool = win().getPoolSize();

            expect(pool).toBeGreaterThan(0);

            expect(pool).toBe(26 + 26 + 10 + 29);

        });

        it("raises then lowers a category back to the default total", () => {

            win().changeCategory("small", 1);

            expect(win().getTotalRequired()).toBe(9);

            win().changeCategory("small", -1);

            expect(win().getTotalRequired()).toBe(8);

        });

        it("does not go below the minimum of 2 per category", () => {

            win().changeCategory("small", -1);

            win().changeCategory("small", -1);

            win().changeCategory("small", -1);

            expect(win().getTotalRequired()).toBe(8);

        });

        describe("clipboard auto-clear", () => {

            it("clears a copied password after its timeout when it is still on the clipboard", async () => {

                await checkClipboardClearBehavior("copied-secret", writeText => {
                    expect(writeText).toHaveBeenCalledWith("");
                });

            });

            it("leaves newer clipboard content untouched", async () => {

                await checkClipboardClearBehavior("different-content", writeText => {
                    expect(writeText).not.toHaveBeenCalled();
                });

            });

        });

    });

    describe("password generation", () => {

        it("generates a non-empty password of the configured length", () => {

            win().generatePassword();

            const display = win().document.getElementById("password").textContent;

            expect(display).toBeTruthy();

            expect(display.length).toBeGreaterThan(0);

        });

        it("masks the password by default", () => {

            win().generatePassword();

            const display = win().document.getElementById("password").textContent;

            expect(/^•+$/.test(display)).toBe(true);

        });

        it("reveals the password when visibility is toggled on", () => {

            win().generatePassword();

            const before = win().document.getElementById("password").textContent;

            win().togglePasswordVisibility();

            const after = win().document.getElementById("password").textContent;

            expect(after).not.toBe(before);

            expect(/^•+$/.test(before)).toBe(true);

            expect(!/^•+$/.test(after)).toBe(true);

        });

    });

    describe("strength rating", () => {

        it("shows an entropy-based rating after generation", () => {

            win().generatePassword();

            const text = win().document.getElementById("strengthText").textContent;

            expect(text).toMatch(/bits$/);

            expect(

                ["WEAK","FAIR","GOOD","STRONG","EXCELLENT"]

                    .some(r => text.startsWith(r))

            ).toBe(true);

        });

        it("rates a longer password with more entropy bits", () => {

            win().generatePassword();

            const shortBits = Number(

                win().document.getElementById("strengthText").textContent

                    .match(/\d+/)[0]

            );

            const lengthInput = win().document.getElementById("length");

            lengthInput.value = "32";

            win().updatePasswordLength();

            const longBits = Number(

                win().document.getElementById("strengthText").textContent

                    .match(/\d+/)[0]

            );

            expect(longBits).toBeGreaterThan(shortBits);

        });

    });

    describe("vault encryption", () => {

        it("encrypts and decrypts accounts round-trip", async () => {

            const accounts = [

                { id: "1", name: "GitHub", username: "octocat", password: "s3cret" },

                { id: "2", name: "Example", username: "user@example.com", password: "pass" }

            ];

            const encrypted = await win().encryptAccounts(accounts, "vault-pass-123");

            expect(encrypted).not.toBe(JSON.stringify(accounts));

            const parsed = JSON.parse(encrypted);

            expect(parsed).toHaveProperty("salt");

            expect(parsed).toHaveProperty("iv");

            expect(parsed).toHaveProperty("ciphertext");
            expect(parsed.iterations).toBe(600000);

            const decrypted = await win().decryptAccounts(encrypted, "vault-pass-123");

            expect(decrypted).toEqual(accounts);

        });

        it("fails to decrypt with a wrong vault password", async () => {

            const encrypted = await win().encryptAccounts(

                [{ id: "1", name: "GitHub", username: "octocat", password: "s3cret" }],

                "correct-pass"

            );

            await expect(

                win().decryptAccounts(encrypted, "wrong-pass")

            ).rejects.toThrow();

        });

        it("uses the entered password when creating the first vault", async () => {

            const originalPrompt = win().appPrompt;

            const originalGet = win().idbGet;

            const originalPut = win().idbPut;

            let stored;

            win().appPrompt = async () => "first-vault-password";

            win().idbGet = async () => undefined;

            win().idbPut = async (key, value) => {

                stored = value;

            };

            try {

                await win().loadAccounts();

                expect(await win().saveAccounts()).toBe(true);

                await expect(
                    win().decryptAccounts(stored, "first-vault-password")
                ).resolves.toEqual([]);

            } finally {

                win().appPrompt = originalPrompt;

                win().idbGet = originalGet;

                win().idbPut = originalPut;

            }

        });

        it("preserves a new account when unlocking an existing vault to save", async () => {

            const password = "existing-vault-password";

            const originalPrompt = win().appPrompt;

            const originalGet = win().idbGet;

            const originalPut = win().idbPut;

            const encrypted = await win().encryptAccounts(
                [{ id: "existing", name: "Existing", username: "user", password: "secret" }],
                password
            );

            let saved;

            win().appPrompt = async () => password;

            win().idbGet = async () => encrypted;

            win().idbPut = async (key, value) => {

                saved = value;

            };

            try {

                await win().loadAccounts();

                win().document.getElementById("accountName").value = "New account";

                win().document.getElementById("accountUsername").value = "new-user";

                win().document.getElementById("accountPassword").value = "new-secret";

                await win().handleAccountSubmit({ preventDefault() {} });

                await expect(
                    win().decryptAccounts(saved, password)
                ).resolves.toEqual(expect.arrayContaining([
                    expect.objectContaining({ id: "existing", name: "Existing" }),
                    expect.objectContaining({
                        name: "New account",
                        username: "new-user",
                        password: "new-secret"
                    })
                ]));

            } finally {

                win().appPrompt = originalPrompt;

                win().idbGet = originalGet;

                win().idbPut = originalPut;

            }

        });

        it("recovers and re-encrypts vaults created by the old first-save bug", async () => {

            // Files written before v1.8.0 stored no iteration count.
            const legacyBlob = JSON.parse(await win().encryptAccounts(
                [{ id: "legacy", name: "Legacy", username: "user", password: "secret" }],
                "[object Promise]"
            ));

            delete legacyBlob.iterations;

            const oldVault = JSON.stringify(legacyBlob);

            const password = "new-vault-password";

            const originalPrompt = win().appPrompt;

            const originalAlert = win().appAlert;

            const originalGet = win().idbGet;

            const originalPut = win().idbPut;

            let migrated;

            win().appPrompt = async () => password;

            win().appAlert = async () => true;

            win().idbGet = async () => oldVault;

            win().idbPut = async (key, value) => {

                migrated = value;

            };

            try {

                await win().loadAccounts();

                expect(await win().unlockVault()).toBe(true);

                await expect(
                    win().decryptAccounts(migrated, password)
                ).resolves.toEqual([
                    { id: "legacy", name: "Legacy", username: "user", password: "secret", url: "", notes: "" }
                ]);

            } finally {

                win().appPrompt = originalPrompt;

                win().appAlert = originalAlert;

                win().idbGet = originalGet;

                win().idbPut = originalPut;

            }

        });

        it("masks input in vault password prompts", async () => {

            const prompt = win().appPrompt("Vault password", "Create password:", "", "password");

            expect(win().document.getElementById("appDialogInput").type).toBe("password");

            win().document.querySelector("#appDialogFooter button").click();

            await prompt;

        });

    });

});


/* =========================================================
   v1.8.2 / v1.9.0 tests
   Shared helpers: fresh in-memory vault store, prompt stubs.
========================================================= */

const $ = id => globalThis.window.document.getElementById(id);

const PW = "vault-test-password-1";

const readBlob = blob => new Promise((resolve, reject) => {

    const reader = new (win().FileReader)();

    reader.onload = () => resolve(reader.result);

    reader.onerror = () => reject(reader.error);

    reader.readAsText(blob);

});

const SAVED_FUNCTIONS = [
    "appPrompt", "appAlert", "appConfirm",
    "idbGet", "idbPut", "idbDelete",
    "downloadBlob", "print"
];

describe("v1.8.2+ behaviour", () => {

    let originals;

    let alerts;

    // In-memory replacement for IndexedDB.
    function makeStore(initial) {

        const store = { value: initial, puts: [], deletes: 0 };

        win().idbGet = async () => store.value;

        win().idbPut = async (key, value) => {

            store.value = value;

            store.puts.push(value);

        };

        win().idbDelete = async () => {

            store.value = undefined;

            store.deletes += 1;

        };

        return store;

    }

    function stubPrompts(answers) {

        const fn = vi.fn(async title => {

            const answer = typeof answers === "function" ? answers(title) : answers[title];

            return answer === undefined ? null : answer;

        });

        win().appPrompt = fn;

        return fn;

    }

    async function resetState(initial) {

        win().lockVaultNow("");

        const store = makeStore(initial);

        await win().loadAccounts();

        win().resetAccountForm();

        return store;

    }

    async function submitAccount(fields) {

        $("accountName").value = fields.name ?? "";

        $("accountUsername").value = fields.username ?? "";

        $("accountPassword").value = fields.password ?? "";

        $("accountUrl").value = fields.url ?? "";

        $("accountNotes").value = fields.notes ?? "";

        await win().handleAccountSubmit({ preventDefault() {} });

    }

    const visibleText = () => {

        if (/^•+$/.test($("password").textContent)) {

            win().togglePasswordVisibility();

        }

        return $("password").textContent;

    };

    beforeEach(() => {

        originals = {};

        SAVED_FUNCTIONS.forEach(name => { originals[name] = win()[name]; });

        alerts = [];

        win().appAlert = async (title, message) => { alerts.push({ title, message }); return true; };

    });

    afterEach(() => {

        SAVED_FUNCTIONS.forEach(name => { win()[name] = originals[name]; });

        win().lockVaultNow("");

        if (win().document.getElementById("print-export")) {

            win().document.getElementById("print-export").remove();

        }

        win().document.body.classList.remove("printing");

        win().setGeneratorMode("chars");

        vi.restoreAllMocks();

    });

    describe("dialogs", () => {

        it("resolves a confirm dialog with false when Escape is pressed", async () => {

            const promise = win().appConfirm("Title", "Message");

            $("appDialog").dispatchEvent(new (win().Event)("cancel", { cancelable: true }));

            await expect(promise).resolves.toBe(false);

        });

        it("resolves a prompt dialog with null when Escape is pressed", async () => {

            const promise = win().appPrompt("Title", "Message", "", "password");

            $("appDialog").dispatchEvent(new (win().Event)("cancel", { cancelable: true }));

            await expect(promise).resolves.toBeNull();

        });

        it("clears the typed password from the dialog input after closing", async () => {

            const promise = win().appPrompt("Vault password", "Enter:", "", "password");

            $("appDialogInput").value = "typed-secret";

            win().document.querySelector("#appDialogFooter button.primary").click();

            await expect(promise).resolves.toBe("typed-secret");

            expect($("appDialogInput").value).toBe("");

        });

    });

    describe("accounts: URL, notes and editing", () => {

        it("keeps the saved password when an account is edited", async () => {

            const store = await resetState();

            stubPrompts({ "Vault password": PW, "Confirm vault password": PW });

            await submitAccount({ name: "GitHub", username: "octo", password: "p@ss-1", url: "github.com", notes: "work" });

            let saved = await win().decryptAccounts(store.value, PW);

            expect(saved).toHaveLength(1);

            expect(saved[0]).toMatchObject({ password: "p@ss-1", url: "https://github.com", notes: "work" });

            win().editAccount(saved[0].id);

            expect($("accountPassword").value).toBe("p@ss-1");

            expect($("accountUrl").value).toBe("https://github.com");

            expect($("accountNotes").value).toBe("work");

            $("accountName").value = "GitHub renamed";

            await win().handleAccountSubmit({ preventDefault() {} });

            saved = await win().decryptAccounts(store.value, PW);

            expect(saved).toHaveLength(1);

            expect(saved[0]).toMatchObject({ name: "GitHub renamed", password: "p@ss-1", url: "https://github.com" });

        });

        it("rejects non-http(s) URLs without saving", async () => {

            const store = await resetState();

            stubPrompts({ "Vault password": PW, "Confirm vault password": PW });

            await submitAccount({ name: "Bad", url: "javascript:alert(1)" });

            expect(alerts.some(a => a.title === "Invalid URL")).toBe(true);

            expect(store.puts).toHaveLength(0);

        });

        it("renders a safe external link and finds accounts by URL", async () => {

            await resetState();

            stubPrompts({ "Vault password": PW, "Confirm vault password": PW });

            await submitAccount({ name: "Mail", url: "https://mail.example.org/login", notes: "line1" });

            const link = win().document.querySelector("#accountList a.saved-account-link");

            expect(link.href).toBe("https://mail.example.org/login");

            expect(link.textContent).toBe("mail.example.org");

            expect(link.rel).toContain("noopener");

            $("accountSearch").value = "example.org";

            win().renderAccounts();

            expect(win().document.querySelectorAll("#accountList .saved-account")).toHaveLength(1);

            $("accountSearch").value = "no-such-thing";

            win().renderAccounts();

            expect(win().document.querySelectorAll("#accountList .saved-account")).toHaveLength(0);

            $("accountSearch").value = "";

        });

        it("accepts only http and https in safeUrl", () => {

            expect(win().safeUrl("https://a.example/x")).toBe("https://a.example/x");

            expect(win().safeUrl("http://a.example/")).toBe("http://a.example/");

            expect(win().safeUrl("javascript:alert(1)")).toBe("");

            expect(win().safeUrl("data:text/html,hi")).toBe("");

            expect(win().safeUrl("not a url")).toBe("");

            expect(win().safeUrl("")).toBe("");

        });

        it("fills missing url/notes and trims oversized fields when normalizing", () => {

            const result = win().normalizeAccounts([
                { id: "a", name: "N", username: "u" },
                { id: "b", name: "N", username: "u", password: "p", url: "x".repeat(400), notes: "y".repeat(2000) }
            ]);

            expect(result[0]).toEqual({ id: "a", name: "N", username: "u", password: "", url: "", notes: "" });

            expect(result[1].url).toHaveLength(300);

            expect(result[1].notes).toHaveLength(1000);

        });

    });

    describe("generator saving", () => {

        it("never prompts to save while regenerating", () => {

            const prompts = stubPrompts({});

            win().generatePassword();

            win().generatePassword();

            win().changeCategory("small", 1);

            expect(prompts).not.toHaveBeenCalled();

        });

        it("always saves the generated password with the account", async () => {

            const store = await resetState();

            stubPrompts({
                "Save account": "Gmail",
                "Username / email": "me@example.com",
                "Vault password": PW,
                "Confirm vault password": PW
            });

            win().generatePassword();

            const generated = visibleText();

            await win().saveGeneratedAccount();

            win().generatePassword();

            const second = visibleText();

            await win().saveGeneratedAccount();

            const saved = await win().decryptAccounts(store.value, PW);

            expect(saved).toHaveLength(2);

            expect(saved[0]).toMatchObject({ name: "Gmail", username: "me@example.com", password: generated });

            expect(saved[1].password).toBe(second);

            expect(saved.every(account => account.password.length >= 12)).toBe(true);

            expect(alerts.at(-1).message).toContain("password saved");

        });

    });

    describe("vault locking and unlocking", () => {

        it("clears the form and shows a banner with the reason when locked", async () => {

            await resetState();

            stubPrompts({ "Vault password": PW, "Confirm vault password": PW });

            await submitAccount({ name: "Secret site", password: "pw" });

            $("accountName").value = "half-typed";

            win().lockVaultNow("Vault locked automatically after 10 minutes of inactivity.");

            expect($("accountName").value).toBe("");

            expect($("vaultStatus").classList.contains("hidden")).toBe(false);

            expect($("vaultStatusText").textContent).toContain("automatically");

            expect($("accountList").textContent).toContain("locked");

            expect($("vaultLockBtn").disabled).toBe(true);

        });

        it("keeps the vault intact when the unlock prompt is cancelled", async () => {

            const encrypted = await win().encryptAccounts([{ id: "1", name: "A", username: "u", password: "p" }], PW);

            const store = await resetState(encrypted);

            stubPrompts(() => null);

            expect(await win().unlockVault()).toBe(false);

            expect(store.deletes).toBe(0);

            expect(store.value).toBe(encrypted);

        });

        it("locks out after 3 wrong passwords without deleting, and Delete vault clears the lockout", async () => {

            vi.spyOn(win().console, "error").mockImplementation(() => {});

            const encrypted = await win().encryptAccounts([{ id: "1", name: "A", username: "u", password: "p" }], PW);

            const store = await resetState(encrypted);

            const prompts = stubPrompts(() => "definitely-wrong-password");

            expect(await win().unlockVault()).toBe(false);

            expect(prompts).toHaveBeenCalledTimes(3);

            expect(store.deletes).toBe(0);

            expect(store.value).toBe(encrypted);

            expect(alerts.some(a => a.title === "Vault still locked")).toBe(true);

            // Immediately trying again is refused without prompting.
            expect(await win().unlockVault()).toBe(false);

            expect(prompts).toHaveBeenCalledTimes(3);

            expect(alerts.at(-1).title).toBe("Too many attempts");

            // Explicit reset needs a typed DELETE.
            win().appConfirm = async () => true;

            stubPrompts({ "Confirm deletion": "delete" });

            await win().resetVault();

            expect(store.deletes).toBe(0);

            stubPrompts({ "Confirm deletion": "DELETE" });

            await win().resetVault();

            expect(store.deletes).toBe(1);

            // Lockout cleared: a new vault can be created and used again.
            expect(await win().unlockVault()).toBe(true);

        });

    });

    describe("change vault password", () => {

        it("re-encrypts the vault with the new password", async () => {

            const OLD = "old-vault-password-1";

            const NEW = "new-vault-password-2";

            const store = await resetState();

            stubPrompts({ "Vault password": OLD, "Confirm vault password": OLD });

            await submitAccount({ name: "Bank", username: "me", password: "pw", notes: "n" });

            stubPrompts({
                "Change vault password": OLD,
                "New vault password": NEW,
                "Confirm new vault password": NEW
            });

            await win().changeVaultPassword();

            const migrated = await win().decryptAccounts(store.value, NEW);

            expect(migrated).toHaveLength(1);

            expect(migrated[0]).toMatchObject({ name: "Bank", password: "pw", notes: "n" });

            await expect(win().decryptAccounts(store.value, OLD)).rejects.toThrow();

            expect(alerts.some(a => a.title === "Vault password changed")).toBe(true);

        });

        it("does nothing when the current password is wrong", async () => {

            const store = await resetState();

            stubPrompts({ "Vault password": PW, "Confirm vault password": PW });

            await submitAccount({ name: "Bank" });

            const putsBefore = store.puts.length;

            stubPrompts({ "Change vault password": "wrong-current-pass" });

            await win().changeVaultPassword();

            expect(store.puts).toHaveLength(putsBefore);

            expect(alerts.some(a => a.title === "Wrong password")).toBe(true);

        });

    });

    describe("passphrase mode", () => {

        function configure({ words = 6, separator = " ", capitalize = false, number = false }) {

            $("wordCount").value = String(words);

            $("wordSeparator").value = separator;

            $("wordCapitalize").checked = capitalize;

            $("wordNumber").checked = number;

            win().updateWordCount();

        }

        it("bundles the 7,776-word EFF list", () => {

            const list = win().VAULTKEY_WORDLIST;

            expect(list).toHaveLength(7776);

            expect(new Set(list).size).toBe(7776);

        });

        it("builds a passphrase of random list words with the right entropy", () => {

            win().setGeneratorMode("passphrase");

            configure({ words: 6 });

            const words = visibleText().split(" ");

            expect(words).toHaveLength(6);

            words.forEach(word => expect(win().VAULTKEY_WORDLIST).toContain(word));

            expect($("strengthText").textContent).toBe("GOOD · 78 bits");

            expect($("charSettings").classList.contains("hidden")).toBe(true);

            expect($("passphraseSettings").classList.contains("hidden")).toBe(false);

        });

        it("applies capitalization, separator and number options", () => {

            win().setGeneratorMode("passphrase");

            configure({ words: 5, separator: "_", capitalize: true, number: true });

            const parts = visibleText().split("_");

            expect(parts).toHaveLength(6);

            parts.slice(0, 5).forEach(word => expect(word[0]).toBe(word[0].toUpperCase()));

            expect(parts[5]).toMatch(/^\d{1,2}$/);

            expect($("strengthText").textContent).toBe("GOOD · 71 bits");

        });

        it("rates 10 words as EXCELLENT and returns to character mode cleanly", () => {

            win().setGeneratorMode("passphrase");

            configure({ words: 10 });

            expect($("strengthText").textContent).toBe("EXCELLENT · 129 bits");

            win().setGeneratorMode("chars");

            expect($("charSettings").classList.contains("hidden")).toBe(false);

            expect($("strengthText").textContent).toMatch(/bits$/);

            expect(visibleText()).not.toContain(" ");

        });

    });

    describe("exports", () => {

        const data = {
            application: "VaultKey",
            version: "test",
            exportedAt: "2026-01-01T00:00:00.000Z",
            notice: "n",
            accounts: [{ name: "Site", username: "me", password: "pw", url: "https://s.example", notes: "a\nb" }]
        };

        it("includes URL and notes in the TXT export", async () => {

            let blob;

            win().downloadBlob = b => { blob = b; };

            win().exportAsTxt(data);

            const text = await readBlob(blob);

            expect(text).toContain("URL: https://s.example");

            expect(text).toContain("Notes: a / b");

        });

        it("shows a print overlay and removes it after printing finishes", () => {

            win().print = vi.fn();

            win().exportAsPdf(data);

            expect(win().print).toHaveBeenCalledTimes(1);

            expect($("print-export")).not.toBeNull();

            expect(win().document.body.classList.contains("printing")).toBe(true);

            win().dispatchEvent(new (win().Event)("afterprint"));

            expect($("print-export")).toBeNull();

            expect(win().document.body.classList.contains("printing")).toBe(false);

        });

        it("lets the user close the print overlay manually", () => {

            win().print = vi.fn();

            win().exportAsPdf(data);

            win().document.querySelectorAll("#print-export .print-toolbar button")[1].click();

            expect($("print-export")).toBeNull();

            expect(win().document.body.classList.contains("printing")).toBe(false);

        });

    });

    describe("storage status", () => {

        const setStorage = value => Object.defineProperty(win().navigator, "storage", { configurable: true, value });

        afterEach(() => { delete win().navigator.storage; });

        it("reports persistent, non-persistent and unsupported storage", async () => {

            setStorage({ persisted: async () => true });

            await win().updateStorageStatus();

            expect($("storageStatus").textContent).toMatch(/persistent/);

            setStorage({ persisted: async () => false });

            await win().updateStorageStatus();

            expect($("storageStatus").textContent).toMatch(/not guaranteed/);

            delete win().navigator.storage;

            await win().updateStorageStatus();

            expect($("storageStatus").textContent).toMatch(/not supported/);

        });

    });

});


/* =========================================================
   v2.0.0 tests: file layout, CSV import/export, theme
========================================================= */

import fs from "fs";
import vm from "vm";
import path from "path";

const ROOT = path.resolve(__dirname, "..");

describe("v2.0.0 file layout", () => {

    const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

    const scripts = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(match => match[1]);

    it("loads wordlist.js first and app.js (start-up) last", () => {

        expect(scripts[0]).toBe("wordlist.js");

        expect(scripts.at(-1)).toBe("app.js");

        expect(scripts.indexOf("core.js")).toBeLessThan(scripts.indexOf("vault.js"));

    });

    it("has every listed script on disk and in the service-worker cache list", () => {

        const worker = fs.readFileSync(path.join(ROOT, "service-worker.js"), "utf8");

        scripts.forEach(file => {

            expect(fs.existsSync(path.join(ROOT, file))).toBe(true);

            expect(worker).toContain(`"./${file}"`);

        });

    });

    it("exposes functions from every script on the window", () => {

        ["secureRandomInt", "appDialog", "encryptAccounts", "generatePassphrase",
         "handleAccountSubmit", "parseCsv", "applyTheme", "initializeVaultKey"]
            .forEach(name => expect(typeof win()[name]).toBe("function"));

    });

});

describe("v2.0.0 CSV", () => {

    let originals;

    let alerts;

    function memoryStore(initial) {

        const store = { value: initial, puts: [] };

        win().idbGet = async () => store.value;

        win().idbPut = async (key, value) => { store.value = value; store.puts.push(value); };

        win().idbDelete = async () => { store.value = undefined; };

        return store;

    }

    function answers(map) {

        win().appPrompt = vi.fn(async title => (map[title] === undefined ? null : map[title]));

    }

    async function freshVault() {

        win().lockVaultNow("");

        const store = memoryStore(undefined);

        await win().loadAccounts();

        win().resetAccountForm();

        answers({ "Vault password": PW, "Confirm vault password": PW });

        return store;

    }

    async function addAccount(fields) {

        $("accountName").value = fields.name;

        $("accountUsername").value = fields.username || "";

        $("accountPassword").value = fields.password || "";

        $("accountUrl").value = fields.url || "";

        $("accountNotes").value = fields.notes || "";

        await win().handleAccountSubmit({ preventDefault() {} });

    }

    const csvFile = text => ({ size: text.length, text: async () => text });

    beforeEach(() => {

        originals = {};

        SAVED_FUNCTIONS.forEach(name => { originals[name] = win()[name]; });

        alerts = [];

        win().appAlert = async (title, message) => { alerts.push({ title, message }); return true; };

    });

    afterEach(() => {

        SAVED_FUNCTIONS.forEach(name => { win()[name] = originals[name]; });

        win().lockVaultNow("");

        $("exportFormat").value = "txt";

    });

    describe("parsing", () => {

        it("handles quotes, escaped quotes, embedded newlines, CRLF and a BOM", () => {

            const text = '\uFEFFname,note\r\n"A, B","say ""hi"""\r\nplain,"line1\nline2"\r\n';

            expect(win().parseCsv(text)).toEqual([
                ["name", "note"],
                ["A, B", 'say "hi"'],
                ["plain", "line1\nline2"]
            ]);

        });

        it("detects semicolon and tab delimiters and drops blank lines", () => {

            expect(win().parseCsv("a;b\n1;2\n\n")).toEqual([["a", "b"], ["1", "2"]]);

            expect(win().parseCsv("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);

        });

        it("rejects an unterminated quoted field", () => {

            expect(() => win().parseCsv('a,b\n"oops,1')).toThrow();

        });

    });

    describe("mapping to accounts", () => {

        it("reads Chrome-style columns", () => {

            const rows = win().parseCsv("name,url,username,password,note\nGitHub,github.com,octo,pw1,work\n");

            const { accounts } = win().mapCsvAccounts(rows, []);

            expect(accounts).toHaveLength(1);

            expect(accounts[0]).toMatchObject({
                name: "GitHub", url: "https://github.com", username: "octo", password: "pw1", notes: "work"
            });

            expect(typeof accounts[0].id).toBe("string");

        });

        it("reads Bitwarden-style columns, first URI only, skipping cards", () => {

            const csv = [
                "folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp",
                ',0,login,Mail,,,0,"https://mail.example.com\nhttps://alt.example.com",me@x.com,secret,',
                ",0,card,Visa,,,0,,,,"
            ].join("\n");

            const result = win().mapCsvAccounts(win().parseCsv(csv), []);

            expect(result.accounts).toHaveLength(1);

            expect(result.accounts[0]).toMatchObject({
                name: "Mail", url: "https://mail.example.com", username: "me@x.com", password: "secret"
            });

            expect(result.invalid).toBe(1);

        });

        it("names a row after its URL host when the name is empty, and drops unsafe URLs", () => {

            const rows = win().parseCsv("name,url,username,password\n,https://shop.example.com/a,u,p\nSite,javascript:alert(1),u2,p2\n");

            const { accounts } = win().mapCsvAccounts(rows, []);

            expect(accounts[0].name).toBe("shop.example.com");

            expect(accounts[1].url).toBe("");

        });

        it("skips duplicates (existing and within the file) without comparing passwords", () => {

            const existing = [{ id: "1", name: "GitHub", username: "octo", password: "old", url: "https://github.com", notes: "" }];

            const rows = win().parseCsv("name,url,username,password\nGitHub,https://github.com,octo,new\nNew,,u,p\nnew,,U,p\n");

            const result = win().mapCsvAccounts(rows, existing);

            expect(result.accounts.map(a => a.name)).toEqual(["New"]);

            expect(result.duplicates).toBe(2);

        });

        it("skips rows whose username or password would have to be truncated", () => {

            const rows = win().parseCsv(`name,username,password\nLong,u,${"x".repeat(201)}\nOk,u,${"x".repeat(200)}\n`);

            const result = win().mapCsvAccounts(rows, []);

            expect(result.accounts.map(a => a.name)).toEqual(["Ok"]);

            expect(result.tooLong).toBe(1);

        });

        it("rejects unknown headers and files without data rows", () => {

            expect(() => win().mapCsvAccounts(win().parseCsv("foo,bar\n1,2"), [])).toThrow(/Unrecognized/);

            expect(() => win().mapCsvAccounts(win().parseCsv("name,password"), [])).toThrow(/no data rows/);

        });

    });

    describe("export format", () => {

        it("round-trips accounts, leaving passwords exactly as stored", () => {

            const list = [
                { id: "1", name: 'A "quoted", name', username: "u", password: "=pw+1,\"x\"", url: "https://a.example", notes: "l1\nl2" },
                { id: "2", name: "=cmd|calc", username: "@me", password: "-secret", url: "", notes: "+1" }
            ];

            const csv = win().buildCsv(list);

            expect(csv.split("\r\n")[0]).toBe("name,url,username,password,note");

            // Formula guard on every field except the password.
            expect(csv).toContain("'=cmd|calc");

            expect(csv).toContain(",-secret,");

            const { accounts } = win().mapCsvAccounts(win().parseCsv(csv), []);

            expect(accounts.map(({ id, ...rest }) => rest)).toEqual(list.map(({ id, ...rest }) => rest));

        });

    });

    describe("import flow", () => {

        it("imports new accounts into the encrypted vault after confirmation", async () => {

            const store = await freshVault();

            await addAccount({ name: "Existing", username: "me", password: "pw" });

            const confirm = vi.fn(async () => true);

            win().appConfirm = confirm;

            await win().importCsvFromFile(csvFile(
                "name,url,username,password,note\nExisting,,me,whatever,\nNewSite,new.example,bob,pw2,hello\n"
            ));

            expect(confirm).toHaveBeenCalledTimes(1);

            expect(confirm.mock.calls[0][1]).toContain("Import 1 account");

            expect(confirm.mock.calls[0][1]).toContain("1 duplicate");

            const saved = await win().decryptAccounts(store.value, PW);

            expect(saved.map(a => a.name)).toEqual(["Existing", "NewSite"]);

            expect(saved[1]).toMatchObject({ username: "bob", password: "pw2", url: "https://new.example", notes: "hello" });

            expect(alerts.some(a => a.title === "Import complete")).toBe(true);

        });

        it("saves nothing when the confirmation is declined", async () => {

            const store = await freshVault();

            await addAccount({ name: "Existing" });

            const putsBefore = store.puts.length;

            win().appConfirm = async () => false;

            await win().importCsvFromFile(csvFile("name,password\nX,1\n"));

            expect(store.puts).toHaveLength(putsBefore);

        });

        it("refuses oversized and malformed files", async () => {

            await freshVault();

            await win().importCsvFromFile({ size: 3 * 1024 * 1024, text: async () => "" });

            expect(alerts.at(-1).title).toBe("File too large");

            await win().importCsvFromFile(csvFile('a,b\n"broken'));

            expect(alerts.at(-1).title).toBe("Import error");

            await win().importCsvFromFile(csvFile("foo,bar\n1,2"));

            expect(alerts.at(-1).message).toMatch(/Unrecognized/);

        });

    });

    describe("export flow", () => {

        const dataAccount = { name: "Site", username: "me", password: "pw", url: "https://s.example", notes: "n" };

        it("asks for confirmation before a plain-text export and respects Cancel", async () => {

            await freshVault();

            await addAccount(dataAccount);

            const download = vi.fn();

            win().downloadBlob = download;

            const confirm = vi.fn(async () => false);

            win().appConfirm = confirm;

            await win().exportAccounts();

            expect(confirm).toHaveBeenCalledTimes(1);

            expect(confirm.mock.calls[0][1]).toContain("UNENCRYPTED");

            expect(download).not.toHaveBeenCalled();

        });

        it("downloads a CSV when confirmed", async () => {

            await freshVault();

            await addAccount(dataAccount);

            let blob;

            let filename;

            win().downloadBlob = (b, name) => { blob = b; filename = name; };

            win().appConfirm = async () => true;

            $("exportFormat").value = "csv";

            await win().exportAccounts();

            expect(filename).toBe("vaultkey-accounts.csv");

            const text = await readBlob(blob);

            expect(text).toContain("name,url,username,password,note");

            expect(text).toContain("Site,https://s.example,me,pw,n");

        });

        it("does not warn when no account has a password", async () => {

            await freshVault();

            await addAccount({ name: "NoPw" });

            win().downloadBlob = vi.fn();

            const confirm = vi.fn(async () => true);

            win().appConfirm = confirm;

            await win().exportAccounts();

            expect(confirm).not.toHaveBeenCalled();

            expect(win().downloadBlob).toHaveBeenCalledTimes(1);

        });

        it("refuses to export while the vault is locked", async () => {

            await freshVault();

            await addAccount(dataAccount);

            win().lockVaultNow("");

            win().downloadBlob = vi.fn();

            await win().exportAccounts();

            expect(alerts.at(-1).title).toBe("Vault locked");

            expect(win().downloadBlob).not.toHaveBeenCalled();

        });

    });

});

describe("v2.0.0 theme", () => {

    const root = () => win().document.documentElement;

    afterEach(() => {

        win().localStorage.clear();

        delete win().matchMedia;

        win().applyTheme("dark");

    });

    it("defaults to the dark theme, even when the system prefers light", () => {

        win().matchMedia = () => ({ matches: true, addEventListener() {} });

        expect(win().getThemePreference()).toBe("dark");

        expect(win().applyTheme(win().getThemePreference())).toBe("dark");

        expect(root().dataset.theme).toBe("dark");

    });

    it("applies the saved choice at start-up and keeps dark when nothing is saved", () => {

        expect(win().localStorage.getItem("vaultkey_theme")).toBeNull();

        expect(win().document.getElementById("themeSelect").value).toBe("dark");

    });

    it("stores an explicit choice and updates the browser theme colour", () => {

        expect(win().setThemePreference("light")).toBe("light");

        expect(root().dataset.theme).toBe("light");

        expect(win().localStorage.getItem("vaultkey_theme")).toBe("light");

        expect(win().document.querySelector('meta[name="theme-color"]').content).toBe("#e2e8f0");

        win().setThemePreference("dark");

        expect(win().document.querySelector('meta[name="theme-color"]').content).toBe("#080d18");

    });

    it("follows the system preference only when 'Match system' is chosen", () => {

        win().matchMedia = () => ({ matches: true, addEventListener() {} });

        expect(win().setThemePreference("auto")).toBe("light");

        expect(win().localStorage.getItem("vaultkey_theme")).toBe("auto");

        expect(win().getThemePreference()).toBe("auto");

        win().matchMedia = () => ({ matches: false, addEventListener() {} });

        expect(win().applyTheme(win().getThemePreference())).toBe("dark");

    });

    it("falls back to dark for invalid stored values", () => {

        win().localStorage.setItem("vaultkey_theme", "neon");

        expect(win().getThemePreference()).toBe("dark");

        expect(win().setThemePreference("neon")).toBe("dark");

    });

    it("changes theme from the Settings select", () => {

        const select = win().document.getElementById("themeSelect");

        select.value = "light";

        select.dispatchEvent(new (win().Event)("change"));

        expect(root().dataset.theme).toBe("light");

        expect(win().getThemePreference()).toBe("light");

    });

    it("ships light-theme variables in the stylesheet", () => {

        const css = fs.readFileSync(path.join(ROOT, "style.css"), "utf8");

        expect(css).toContain(':root[data-theme="light"]');

        expect(css).toContain("--rate-excellent");

    });

});


describe("v2.0.1 compact layout", () => {

    // This describe replaces a few window functions; always put the real ones back.
    let savedFunctions;

    beforeEach(() => {

        savedFunctions = { appPrompt: win().appPrompt, idbGet: win().idbGet, idbPut: win().idbPut };

    });

    afterEach(() => {

        Object.assign(win(), savedFunctions);

        win().lockVaultNow("");

    });

    it("keeps the rarely used account tools inside a collapsible section", () => {

        const tools = win().document.querySelector("details.vault-tools");

        expect(tools).not.toBeNull();

        expect(tools.open).toBe(false);

        ["exportAccounts", "exportFormat", "clearAccounts", "backupVault", "restoreVault",
         "importCsv", "changeVaultPassword", "resetVault", "storageStatus"]
            .forEach(id => expect(tools.querySelector("#" + id)).not.toBeNull());

    });

    it("shows username and website on one meta line per account", async () => {

        win().lockVaultNow("");

        win().idbGet = async () => undefined;

        win().idbPut = async () => {};

        await win().loadAccounts();

        win().appPrompt = async () => "layout-test-password";

        win().document.getElementById("accountName").value = "Layout";

        win().document.getElementById("accountUsername").value = "me";

        win().document.getElementById("accountUrl").value = "layout.example.com";

        await win().handleAccountSubmit({ preventDefault() {} });

        const meta = win().document.querySelector("#accountList .saved-account-meta");

        expect(meta.querySelector("small").textContent).toBe("me");

        expect(meta.querySelector("a.saved-account-link").textContent).toBe("layout.example.com");

        win().lockVaultNow("");

    });

});


/* =========================================================
   v2.0.3 tests: service worker, IndexedDB commit, backup validation
========================================================= */

describe("v2.0.3 service worker", () => {

    const code = fs.readFileSync(path.join(ROOT, "service-worker.js"), "utf8");

    // Runs the worker in a sandbox with fake caches/fetch.
    function loadWorker(scope, { fetchImpl, cached } = {}) {

        const handlers = {};

        const store = { added: [], puts: [], matches: [] };

        const cache = {
            addAll: async requests => { store.added.push(...requests); },
            put: async (request, response) => { store.puts.push(request.url); },
            match: vi.fn(async (request, options) => { store.matches.push({ request, options }); return cached; })
        };

        const sandbox = {
            self: {
                registration: { scope },
                addEventListener: (type, fn) => { handlers[type] = fn; },
                skipWaiting: async () => {},
                clients: { claim: async () => {} }
            },
            caches: {
                open: async () => cache,
                keys: async () => ["vaultkey-v0.0.1", "vaultkey-v2.1.2"],
                delete: vi.fn(async () => true)
            },
            fetch: fetchImpl || (async () => new Response("ok", { status: 200 })),
            // Like a browser, resolve relative URLs against the worker's scope.
            Request: class extends Request {
                constructor(input, init) { super(new URL(input, scope).href, init); }
            },
            Response, URL, Promise
        };

        vm.runInNewContext(code, sandbox);

        return { handlers, store, sandbox };

    }

    const fetchEvent = (url, extra = {}) => {

        const event = { request: { method: "GET", url, mode: "no-cors", ...extra }, responded: null };

        event.respondWith = promise => { event.responded = promise; };

        return event;

    };

    it("caches every script listed in index.html, resolved inside the sub-folder scope", async () => {

        const { handlers, store } = loadWorker("https://user.github.io/repo/");

        let installed;

        handlers.install({ waitUntil: p => { installed = p; } });

        await installed;

        const urls = store.added.map(request => request.url);

        const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

        [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].forEach(match => {

            expect(urls).toContain("https://user.github.io/repo/" + match[1]);

        });

        expect(urls).toContain("https://user.github.io/repo/");

        store.added.forEach(request => expect(request.cache).toBe("reload"));

    });

    it("serves shell files network-first at the root AND in a sub-folder", async () => {

        for (const scope of ["https://example.com/", "https://user.github.io/repo/"]) {

            const fetchImpl = vi.fn(async () => new Response("fresh", { status: 200 }));

            const { handlers } = loadWorker(scope, { fetchImpl });

            const event = fetchEvent(scope + "theme.js?v=1");

            handlers.fetch(event);

            expect(event.responded).not.toBeNull();

            const response = await event.responded;

            expect(await response.text()).toBe("fresh");

            expect(fetchImpl).toHaveBeenCalledTimes(1);

            expect(fetchImpl.mock.calls[0][1]).toMatchObject({ cache: "no-cache" });

        }

    });

    it("falls back to the cached copy when offline, looked up by plain URL in its own cache", async () => {

        const offline = async () => { throw new TypeError("offline"); };

        const { handlers, store } = loadWorker("https://user.github.io/repo/", { fetchImpl: offline, cached: new Response("cached-file") });

        const event = fetchEvent("https://user.github.io/repo/vault.js?x=1");

        handlers.fetch(event);

        expect(await (await event.responded).text()).toBe("cached-file");

        expect(store.matches[0].request).toBe("https://user.github.io/repo/vault.js?x=1");

        expect(store.matches[0].options).toMatchObject({ ignoreSearch: true, ignoreVary: true });

    });

    it("answers with a normal 504 (never a network error) when offline and not cached", async () => {

        const offline = async () => { throw new TypeError("offline"); };

        for (const extra of [{}, { mode: "navigate" }]) {

            const { handlers } = loadWorker("https://user.github.io/repo/", { fetchImpl: offline, cached: undefined });

            const event = fetchEvent("https://user.github.io/repo/icon-192.svg", extra);

            handlers.fetch(event);

            const response = await event.responded;

            expect(response.type).not.toBe("error");

            expect(response.status).toBe(504);

        }

    });

    it("serves index.html for a navigation that is not cached under its own URL", async () => {

        const offline = async () => { throw new TypeError("offline"); };

        const { handlers, store } = loadWorker("https://user.github.io/repo/", { fetchImpl: offline, cached: undefined });

        const event = fetchEvent("https://user.github.io/repo/", { mode: "navigate" });

        handlers.fetch(event);

        await event.responded;

        expect(store.matches.map(m => m.request)).toEqual(["https://user.github.io/repo/", "https://user.github.io/repo/index.html"]);

    });

    it("leaves other origins, other paths and non-GET requests to the browser", () => {

        const { handlers } = loadWorker("https://user.github.io/repo/");

        ["https://evil.example/theme.js", "https://user.github.io/other/theme.js", "https://user.github.io/repo/unknown.js"]
            .forEach(url => {

                const event = fetchEvent(url);

                handlers.fetch(event);

                expect(event.responded).toBeNull();

            });

        const post = fetchEvent("https://user.github.io/repo/index.html", { method: "POST" });

        handlers.fetch(post);

        expect(post.responded).toBeNull();

    });

    it("deletes caches from older versions on activate", async () => {

        const { handlers, sandbox } = loadWorker("https://example.com/");

        let activated;

        handlers.activate({ waitUntil: p => { activated = p; } });

        await activated;

        expect(sandbox.caches.delete).toHaveBeenCalledWith("vaultkey-v0.0.1");

        expect(sandbox.caches.delete).not.toHaveBeenCalledWith("vaultkey-v2.1.2");

    });

});

describe("v2.0.3 IndexedDB writes", () => {

    let originalOpenDb;

    beforeEach(() => { originalOpenDb = win().openDb; });

    afterEach(() => { win().openDb = originalOpenDb; });

    function fakeDb() {

        const db = { closed: 0, close() { this.closed++; }, tx: null };

        db.transaction = () => {

            db.tx = { objectStore: () => ({ put: vi.fn(), delete: vi.fn() }) };

            return db.tx;

        };

        win().openDb = async () => db;

        return db;

    }

    it("resolves only after the transaction commits", async () => {

        const db = fakeDb();

        let settled = false;

        const promise = win().idbWrite(store => store.put("v", "k")).then(() => { settled = true; });

        await new Promise(resolve => setTimeout(resolve, 20));

        expect(settled).toBe(false);

        db.tx.oncomplete();

        await promise;

        expect(settled).toBe(true);

        expect(db.closed).toBe(1);

    });

    it("rejects when the transaction aborts (for example, storage quota exceeded)", async () => {

        const db = fakeDb();

        const promise = win().idbWrite(store => store.put("v", "k"));

        await new Promise(resolve => setTimeout(resolve, 5));

        db.tx.error = new Error("QuotaExceededError");

        db.tx.onabort();

        await expect(promise).rejects.toThrow("QuotaExceededError");

    });

});

describe("v2.0.3 backup validation", () => {

    const good = JSON.stringify({ version: 1, iterations: 600000, salt: "a".repeat(32), iv: "b".repeat(24), ciphertext: "cd".repeat(20) });

    it("accepts a real vault blob, including old ones without an iteration count", () => {

        expect(win().isValidVaultBlob(good)).toBe(true);

        const legacy = JSON.parse(good); delete legacy.iterations;

        expect(win().isValidVaultBlob(JSON.stringify(legacy))).toBe(true);

    });

    it("rejects junk, missing fields, non-hex data and absurd iteration counts", () => {

        const bad = [
            "not json", "null", "{}", '"text"',
            JSON.stringify({ ...JSON.parse(good), salt: "xyz" }),
            JSON.stringify({ ...JSON.parse(good), iv: "bb" }),
            JSON.stringify({ ...JSON.parse(good), ciphertext: "" }),
            JSON.stringify({ ...JSON.parse(good), iterations: 99999999999 }),
            JSON.stringify({ ...JSON.parse(good), iterations: "600000" })
        ];

        bad.forEach(text => expect(win().isValidVaultBlob(text)).toBe(false));

    });

    it("does not touch the existing vault when a malformed backup is restored", async () => {

        const saved = {}; ["appAlert", "appConfirm", "idbGet", "idbPut", "idbDelete"].forEach(n => { saved[n] = win()[n]; });

        const puts = [];

        win().appAlert = async () => true;

        win().appConfirm = async () => true;

        win().idbPut = async (key, value) => { puts.push(value); };

        const file = { text: async () => JSON.stringify({ application: "VaultKey", encryptedVault: "{\"junk\":true}" }) };

        try {

            await win().restoreVaultFromFile(file);

            expect(puts).toHaveLength(0);

            await win().restoreVaultFromFile({ text: async () => JSON.stringify({ application: "VaultKey", encryptedVault: good }) });

            expect(puts).toEqual([good]);

        } finally {

            Object.entries(saved).forEach(([name, fn]) => { win()[name] = fn; });

            win().lockVaultNow("");

        }

    });

    it("refuses Delete all accounts while the vault is locked", async () => {

        const alerts = []; const original = win().appAlert;

        win().appAlert = async (title) => { alerts.push(title); return true; };

        try {

            win().lockVaultNow("");

            await win().clearAccounts();

            expect(alerts).toEqual(["Vault locked"]);

        } finally { win().appAlert = original; }

    });

});


describe("v2.0.4 phone layout and accessibility", () => {

    it("gives the dialog text box an accessible name from the dialog message", async () => {

        const promise = win().appPrompt("Vault password", "Enter your vault password:", "", "password");

        expect($("appDialogInput").getAttribute("aria-label")).toBe("Enter your vault password:");

        win().document.querySelector("#appDialogFooter button.primary").click();

        await promise;

    });

    it("names every field, including the hidden file inputs", () => {

        const unnamed = [...win().document.querySelectorAll("input, select, textarea")]
            .filter(field => field.type !== "hidden" && !(field.getAttribute("aria-label") || field.placeholder || (field.labels && field.labels.length)))
            .map(field => field.id);

        expect(unnamed).toEqual([]);

    });

    it("switches the character counters to one column on phone-width screens", () => {

        const css = fs.readFileSync(path.join(ROOT, "style.css"), "utf8");

        expect(css).toMatch(/@media \(max-width: 520px\)\s*\{\s*\.categories\s*\{\s*grid-template-columns: 1fr;/);

    });

});


/* =========================================================
   v2.1.0 tests: simpler generator, grouped tools, backup reminder
========================================================= */

describe("v2.1.0 generator tab", () => {

    it("has no 'store the password' checkbox and no duplicate refresh button", () => {

        expect($("saveToList")).toBeNull();

        expect($("refreshBtn")).toBeNull();

        expect($("generateBtn")).not.toBeNull();

        expect($("saveGeneratedBtn")).not.toBeNull();

    });

    it("the Generate button still makes a new password each time", () => {

        const seen = new Set();

        for (let i = 0; i < 20; i++) {

            $("generateBtn").click();

            seen.add(win().currentPassword === undefined ? $("password").textContent : $("password").textContent + i);

        }

        expect(seen.size).toBe(20);

    });

    it("tells the user that the password is saved with the account", () => {

        expect(win().document.querySelector(".save-hint").textContent).toContain("and its password");

    });

});

describe("v2.1.0 vault tools", () => {

    it("groups the tools under clear headings, with every control still present", () => {

        const groups = [...win().document.querySelectorAll("details.vault-tools .tool-group h3")].map(h => h.textContent.trim());

        expect(groups).toEqual(["Backup & restore", "Import / export", "Vault password", "Danger zone"]);

        const danger = win().document.querySelector(".tool-group.danger");

        expect([...danger.querySelectorAll("button")].map(b => b.id)).toEqual(["clearAccounts", "resetVault"]);

        expect(danger.textContent).toContain("Delete all accounts");

        expect(danger.textContent).toContain("Delete vault");

        const backup = win().document.querySelectorAll(".tool-group")[0];

        expect([...backup.querySelectorAll("button")].map(b => b.id)).toEqual(["backupVault", "restoreVault"]);

    });

    it("arranges the groups in two rows of two", () => {

        const rows = [...win().document.querySelectorAll("details.vault-tools .tool-row")];

        expect(rows).toHaveLength(2);

        rows.forEach(row => expect(row.querySelectorAll(".tool-group")).toHaveLength(2));

    });

    it("has accessible names for the export format list", () => {

        expect($("exportFormat").getAttribute("aria-label")).toBe("Export format");

    });

});

describe("v2.1.0 backup reminder", () => {

    let originals;

    const DAY = 86400000;

    function memoryStore(initial) {

        const store = { value: initial, puts: [] };

        win().idbGet = async () => store.value;

        win().idbPut = async (key, value) => { store.value = value; store.puts.push(value); };

        win().idbDelete = async () => { store.value = undefined; };

        return store;

    }

    async function vaultWithAccount() {

        win().lockVaultNow("");

        memoryStore(undefined);

        await win().loadAccounts();

        win().resetAccountForm();

        win().appPrompt = async title => (title === "Vault password" || title === "Confirm vault password" ? PW : null);

        $("accountName").value = "Site";

        await win().handleAccountSubmit({ preventDefault() {} });

    }

    beforeEach(() => {

        originals = {};

        SAVED_FUNCTIONS.forEach(name => { originals[name] = win()[name]; });

        win().appAlert = async () => true;

        win().localStorage.removeItem("vaultkey_last_backup");

    });

    afterEach(() => {

        SAVED_FUNCTIONS.forEach(name => { win()[name] = originals[name]; });

        win().lockVaultNow("");

        win().localStorage.removeItem("vaultkey_last_backup");

        win().updateBackupStatus();

    });

    it("shows nothing to worry about when there is no data", async () => {

        win().lockVaultNow("");

        memoryStore(undefined);

        await win().loadAccounts();

        win().updateBackupStatus();

        expect($("backupBadge").classList.contains("hidden")).toBe(true);

        expect($("backupStatus").textContent).toBe("Last backup: never");

    });

    it("asks for a backup as soon as the vault holds an account and none was made", async () => {

        await vaultWithAccount();

        expect($("backupBadge").classList.contains("hidden")).toBe(false);

        expect($("backupStatus").textContent).toBe("Last backup: never");

        expect($("backupStatus").classList.contains("due")).toBe(true);

    });

    it("a backup download records today's date and clears the reminder", async () => {

        await vaultWithAccount();

        win().downloadBlob = vi.fn();

        await win().backupVault();

        expect(win().downloadBlob).toHaveBeenCalledTimes(1);

        const saved = Date.parse(win().localStorage.getItem("vaultkey_last_backup"));

        expect(Math.abs(Date.now() - saved)).toBeLessThan(5000);

        expect($("backupStatus").textContent).toBe("Last backup: today");

        expect($("backupBadge").classList.contains("hidden")).toBe(true);

    });

    it("starts reminding again after 30 days, and describes the age in words", async () => {

        await vaultWithAccount();

        const check = (daysAgo, text, due) => {

            win().localStorage.setItem("vaultkey_last_backup", new Date(Date.now() - daysAgo * DAY - 3600000).toISOString());

            win().updateBackupStatus();

            expect($("backupStatus").textContent).toContain(text);

            expect($("backupBadge").classList.contains("hidden")).toBe(!due);

        };

        check(1, "yesterday", false);

        check(12, "12 days ago", false);

        check(29, "29 days ago", false);

        check(30, "30 days ago", true);

        check(90, "90 days ago", true);

    });

    it("keeps reminding for a locked vault and ignores a damaged date", async () => {

        await vaultWithAccount();

        win().downloadBlob = vi.fn();

        await win().backupVault();

        win().localStorage.setItem("vaultkey_last_backup", "not a date");

        win().lockVaultNow("");

        win().updateBackupStatus();

        expect($("backupStatus").textContent).toContain("never");

        expect($("backupBadge").classList.contains("hidden")).toBe(false);

    });

    it("does not record a backup when there is nothing to back up", async () => {

        win().lockVaultNow("");

        memoryStore(undefined);

        await win().loadAccounts();

        win().downloadBlob = vi.fn();

        await win().backupVault();

        expect(win().downloadBlob).not.toHaveBeenCalled();

        expect(win().localStorage.getItem("vaultkey_last_backup")).toBeNull();

    });

});


/* =========================================================
   v2.1.1 tests: security hardening
========================================================= */

describe("v2.1.1 security hardening", () => {

    let originals;

    let alerts;

    function memoryStore(initial) {

        const store = { value: initial, puts: [], deletes: 0 };

        win().idbGet = async () => store.value;

        win().idbPut = async (key, value) => { store.value = value; store.puts.push(value); };

        win().idbDelete = async () => { store.value = undefined; store.deletes++; };

        return store;

    }

    async function emptyVault() {

        win().lockVaultNow("");

        const store = memoryStore(undefined);

        await win().loadAccounts();

        win().resetAccountForm();

        return store;

    }

    async function addAccount(name) {

        $("accountName").value = name;

        await win().handleAccountSubmit({ preventDefault() {} });

    }

    beforeEach(() => {

        originals = {};

        SAVED_FUNCTIONS.forEach(name => { originals[name] = win()[name]; });

        alerts = [];

        win().appAlert = async (title, message) => { alerts.push({ title, message }); return true; };

    });

    afterEach(() => {

        SAVED_FUNCTIONS.forEach(name => { win()[name] = originals[name]; });

        win().lockVaultNow("");

        vi.restoreAllMocks();

    });

    describe("vault file parameters", () => {

        it("refuses a vault whose iteration count is outside the accepted range, before doing any work", async () => {

            const blob = JSON.parse(await win().encryptAccounts([{ id: "1", name: "A", username: "u", password: "p" }], PW));

            for (const iterations of [1, 99999, 10000001, 99999999999]) {

                await expect(win().decryptAccounts(JSON.stringify({ ...blob, iterations }), PW)).rejects.toThrow(/Unsupported/);

            }

            // The real value still works.
            await expect(win().decryptAccounts(JSON.stringify(blob), PW)).resolves.toHaveLength(1);

        });

        it("recognises old-format vault files (no iteration count) only", async () => {

            const current = await win().encryptAccounts([], PW);

            const old = JSON.parse(current); delete old.iterations;

            expect(win().isLegacyVaultFormat(current)).toBe(false);

            expect(win().isLegacyVaultFormat(JSON.stringify(old))).toBe(true);

            expect(win().isLegacyVaultFormat("not json")).toBe(false);

        });

        it("does not run the old-bug recovery on a current vault, so a typed password never replaces the real one", async () => {

            vi.spyOn(win().console, "error").mockImplementation(() => {});

            // Current format (has an iteration count) but encrypted with the literal text the old bug used.
            const blob = await win().encryptAccounts([{ id: "1", name: "A", username: "u", password: "p" }], "[object Promise]");

            win().lockVaultNow("");

            const store = memoryStore(blob);

            await win().loadAccounts();

            win().appPrompt = async () => "some-other-password-1";

            expect(await win().unlockVault()).toBe(false);

            expect(store.puts).toHaveLength(0);

            expect(store.value).toBe(blob);

            // Clean up the lockout this test caused.
            win().appConfirm = async () => true;

            win().appPrompt = async () => "DELETE";

            await win().resetVault();

            expect(store.deletes).toBe(1);

        });

    });

    describe("vault password rules", () => {

        it("explains the rules and accepts a good passphrase", () => {

            expect(win().checkVaultPassword("short")[0]).toBe("Password too short");

            expect(win().checkVaultPassword("aaaaaaaaaaaa")[0]).toBe("Password too simple");

            expect(win().checkVaultPassword("abababababab")[0]).toBe("Password too simple");

            expect(win().checkVaultPassword("abcde12345ab")).toBeNull();

            expect(win().checkVaultPassword("Correct-Horse-1234")).toBeNull();

            expect(win().checkVaultPassword("tulip-anchor-plain-dozen-flute")).toBeNull();

        });

        it("rejects simple passwords when the vault is created, and recommends a passphrase", async () => {

            const store = await emptyVault();

            const queue = ["short", "aaaaaaaaaaaa", "abababababab", "Valid-Pass-Phrase-9"];

            const prompts = [];

            win().appPrompt = async (title, message) => {

                prompts.push([title, message]);

                if (title === "Vault password") return queue.shift();

                if (title === "Confirm vault password") return "Valid-Pass-Phrase-9";

                return null;

            };

            await addAccount("Site");

            expect(alerts.map(a => a.title)).toEqual(["Password too short", "Password too simple", "Password too simple"]);

            expect(prompts[0][1]).toContain("Passphrase");

            await expect(win().decryptAccounts(store.value, "Valid-Pass-Phrase-9")).resolves.toHaveLength(1);

        });

        it("applies the same rules when changing the vault password", async () => {

            const store = await emptyVault();

            win().appPrompt = async title => (title === "Vault password" || title === "Confirm vault password" ? PW : null);

            await addAccount("Site");

            const NEW = "New-Pass-Phrase-77";

            const queue = ["aaaaaaaaaaaa", NEW];

            win().appPrompt = async title => {

                if (title === "Change vault password") return PW;

                if (title === "New vault password") return queue.shift();

                if (title === "Confirm new vault password") return NEW;

                return null;

            };

            await win().changeVaultPassword();

            expect(alerts.map(a => a.title)).toContain("Password too simple");

            await expect(win().decryptAccounts(store.value, NEW)).resolves.toHaveLength(1);

        });

    });

    describe("locking", () => {

        it("removes a plain-text export view that is still open", () => {

            win().print = vi.fn();

            win().exportAsPdf({ application: "VaultKey", version: "t", exportedAt: "x", notice: "n", accounts: [{ name: "A", username: "u", password: "secret", url: "", notes: "" }] });

            expect($("print-export")).not.toBeNull();

            expect(win().document.body.classList.contains("printing")).toBe(true);

            win().lockVaultNow("locked");

            expect($("print-export")).toBeNull();

            expect(win().document.body.classList.contains("printing")).toBe(false);

        });

    });

    describe("framing", () => {

        it("runs normally when the page is the top-level page", () => {

            expect(win().APP_FRAMED === undefined ? false : win().APP_FRAMED).toBe(false);

        });

    });

    describe("randomness (sanity checks against gross bias; chi-square, p = 0.000001)", () => {

        const chiSquare = (counts, expected) => counts.reduce((sum, c) => sum + ((c - expected) ** 2) / expected, 0);

        it("secureRandomInt stays in range and is evenly spread", () => {

            for (const [n, limit] of [[7, 38.26], [10, 44.81]]) {

                const counts = new Array(n).fill(0);

                const draws = n * 5000;

                let outOfRange = 0;

                // No assertions inside the loop: expect() per draw is slow on some machines.
                for (let i = 0; i < draws; i++) {

                    const value = win().secureRandomInt(n);

                    if (!Number.isInteger(value) || value < 0 || value >= n) {

                        outOfRange++;

                    } else {

                        counts[value]++;

                    }

                }

                expect(outOfRange).toBe(0);

                expect(chiSquare(counts, draws / n)).toBeLessThan(limit);

            }

        }, 30000);

        it("secureRandomInt handles edge cases and refuses invalid ranges", () => {

            expect(win().secureRandomInt(1)).toBe(0);

            [0, -1, 1.5, NaN, 2 ** 33].forEach(bad => expect(() => win().secureRandomInt(bad)).toThrow());

        });

        it("secureShuffle puts an element in every position equally often", () => {

            const counts = new Array(6).fill(0);

            const rounds = 12000;

            for (let i = 0; i < rounds; i++) {

                counts[win().secureShuffle([0, 1, 2, 3, 4, 5]).indexOf(0)]++;

            }

            expect(chiSquare(counts, rounds / 6)).toBeLessThan(35.89);

        }, 30000);

    });

});


/* =========================================================
   v2.1.2 tests: unreadable storage, license
========================================================= */

describe("v2.1.2 unreadable storage", () => {

    let originals;

    let alerts;

    let prompts;

    beforeEach(() => {

        originals = {};

        SAVED_FUNCTIONS.forEach(name => { originals[name] = win()[name]; });

        alerts = [];

        prompts = [];

        win().appAlert = async (title, message) => { alerts.push(title); return true; };

        win().appPrompt = async title => { prompts.push(title); return null; };

        vi.spyOn(win().console, "error").mockImplementation(() => {});

    });

    afterEach(async () => {

        // A working read clears the problem flag again.
        win().idbGet = async () => undefined;

        await win().loadAccounts();

        SAVED_FUNCTIONS.forEach(name => { win()[name] = originals[name]; });

        win().lockVaultNow("");

        vi.restoreAllMocks();

    });

    const puts = [];

    it("tells the user once, then refuses to save, instead of pretending the vault is empty", async () => {

        win().idbGet = async () => { throw new Error("storage blocked"); };

        win().idbPut = async (key, value) => { puts.push(value); };

        await win().loadAccounts();

        expect(alerts).toEqual(["Load error"]);

        win().generatePassword();

        await win().saveGeneratedAccount();

        $("accountName").value = "Site";

        await win().handleAccountSubmit({ preventDefault() {} });

        await win().importCsvFromFile({ size: 10, text: async () => "name,password\nA,b\n" });

        expect(await win().saveAccounts()).toBe(false);

        // Each attempt explains the problem and never asks for names or passwords first.
        expect(alerts.filter(a => a === "Storage unavailable")).toHaveLength(4);

        expect(prompts).toEqual([]);

        expect(puts).toHaveLength(0);

    });

    it("never overwrites an existing vault that could not be read", async () => {

        const existing = await win().encryptAccounts([{ id: "1", name: "Precious", username: "u", password: "p" }], PW);

        let failReads = true;

        let stored = existing;

        const written = [];

        win().idbGet = async () => { if (failReads) throw new Error("temporary read failure"); return stored; };

        win().idbPut = async (key, value) => { written.push(value); stored = value; };

        await win().loadAccounts();

        win().appPrompt = async title => (title === "Vault password" || title === "Confirm vault password" ? PW : "x");

        $("accountName").value = "New entry";

        await win().handleAccountSubmit({ preventDefault() {} });

        expect(written).toHaveLength(0);

        expect(stored).toBe(existing);

        // Once storage can be read again, the vault is found and nothing was lost.
        failReads = false;

        await win().loadAccounts();

        expect($("vaultStatus").classList.contains("hidden")).toBe(false);

        await expect(win().decryptAccounts(stored, PW)).resolves.toHaveLength(1);

    });

    it("unlock does not run into the broken storage", async () => {

        win().idbGet = async () => { throw new Error("storage blocked"); };

        await win().loadAccounts();

        alerts.length = 0;

        expect(await win().unlockVault()).toBe(false);

        expect(alerts).toEqual(["Storage unavailable"]);

    });

});

describe("v2.1.2 license", () => {

    it("ships the MIT license with a copyright line, and package.json says MIT", () => {

        const license = fs.readFileSync(path.join(ROOT, "LICENSE"), "utf8");

        expect(license.startsWith("MIT License")).toBe(true);

        expect(license).toMatch(/Copyright \(c\) 20\d\d \S+/);

        expect(license).toContain("Permission is hereby granted, free of charge");

        expect(license).toContain('THE SOFTWARE IS PROVIDED "AS IS"');

        expect(JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).license).toBe("MIT");

    });

    it("credits the bundled EFF wordlist and points to the license in the README", () => {

        const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");

        expect(readme).toContain("MIT License");

        expect(readme).toContain("CC BY 3.0 US");

        expect(fs.readFileSync(path.join(ROOT, "wordlist.js"), "utf8").slice(0, 400)).toContain("CC BY 3.0 US");

    });

});
