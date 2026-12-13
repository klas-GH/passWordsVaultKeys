import { describe, it, expect, beforeEach, afterEach } from "vitest";

const win = () => globalThis.window;

describe("VaultKey v1.5 regression", () => {

    beforeEach(() => {

        win().localStorage.clear();

    });

    afterEach(() => {

        win().localStorage.clear();

    });

    describe("category totals", () => {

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

                { id: "1", name: "GitHub", username: "octocat" },

                { id: "2", name: "Example", username: "user@example.com" }

            ];

            const encrypted = await win().encryptAccounts(accounts, "vault-pass-123");

            expect(encrypted).not.toBe(JSON.stringify(accounts));

            const parsed = JSON.parse(encrypted);

            expect(parsed).toHaveProperty("salt");

            expect(parsed).toHaveProperty("iv");

            expect(parsed).toHaveProperty("ciphertext");

            const decrypted = await win().decryptAccounts(encrypted, "vault-pass-123");

            expect(decrypted).toEqual(accounts);

        });

        it("fails to decrypt with a wrong vault password", async () => {

            const encrypted = await win().encryptAccounts(

                [{ id: "1", name: "GitHub", username: "octocat" }],

                "correct-pass"

            );

            await expect(

                win().decryptAccounts(encrypted, "wrong-pass")

            ).rejects.toThrow();

        });

        it("locking the vault updates the vault status UI", () => {

            win().lockVault();

            expect(

                win().document.getElementById("vaultStatus").textContent

            ).toBe("Vault: locked");

        });

    });

});
