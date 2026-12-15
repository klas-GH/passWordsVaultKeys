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

describe("VaultKey v1.8.1 regression", () => {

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
            ).toBe("VaultKey v1.8.1");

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

            const oldVault = await win().encryptAccounts(
                [{ id: "legacy", name: "Legacy", username: "user", password: "secret" }],
                "[object Promise]"
            );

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
                    { id: "legacy", name: "Legacy", username: "user", password: "secret" }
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
