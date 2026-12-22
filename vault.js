"use strict";

/* =========================================
   VAULTKEY v1.6
   VAULT ENCRYPTION (Web Crypto API + IndexedDB)
   Direct / automatic encryption — no option buttons.
========================================= */

const IDB_NAME = "VaultKeyDB";
const IDB_VERSION = 1;
const IDB_STORE = "vault";
const BLOB_KEY = "accounts_blob_v1";

function hexToBytes(hex) {

    return new Uint8Array(hex.match(/.{1,2}/g).map(byte => parseInt(byte, 16)));
}

function bytesToHex(bytes) {

    return Array.from(bytes)
        .map(byte => byte.toString(16).padStart(2, "0"))
        .join("");
}

async function deriveKey(password, salt, iterations = VAULT_PBKDF2_ITERATIONS) {

    const keyMaterial = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(password),
        "PBKDF2",
        false,
        ["deriveKey"]
    );

    return crypto.subtle.deriveKey(
        {
            name: "PBKDF2",
            salt: salt,
            iterations,
            hash: "SHA-256"
        },
        keyMaterial,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
    );
}

async function encryptAccounts(accountsList, password) {

    const salt = crypto.getRandomValues(new Uint8Array(16));

    const key = await deriveKey(password, salt, VAULT_PBKDF2_ITERATIONS);

    const iv = crypto.getRandomValues(new Uint8Array(12));

    const encoder = new TextEncoder();

    const data = encoder.encode(JSON.stringify(accountsList));

    const ciphertext = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: iv },
        key,
        data
    );

    return JSON.stringify({
        version: 1,
        iterations: VAULT_PBKDF2_ITERATIONS,
        salt: bytesToHex(salt),
        iv: bytesToHex(iv),
        ciphertext: bytesToHex(new Uint8Array(ciphertext))
    });
}

async function decryptAccounts(encryptedJson, password) {

    const parsed = JSON.parse(encryptedJson);

    const iterations = Number.isSafeInteger(parsed.iterations)
        ? parsed.iterations
        : LEGACY_PBKDF2_ITERATIONS;

    // A crafted file must not be able to freeze the browser or request a trivially weak setting.
    if (iterations < VAULT_MIN_ITERATIONS || iterations > VAULT_MAX_ITERATIONS) {

        throw new Error("Unsupported vault parameters.");

    }

    const salt = hexToBytes(parsed.salt);

    const iv = hexToBytes(parsed.iv);

    const ciphertext = hexToBytes(parsed.ciphertext);

    const key = await deriveKey(password, salt, iterations);

    const decrypted = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: iv },
        key,
        ciphertext
    );

    return JSON.parse(new TextDecoder().decode(decrypted));
}

function normalizeAccounts(decrypted) {

    if (!Array.isArray(decrypted)) {

        throw new TypeError("Invalid vault account data.");

    }

    return decrypted

        .filter(account =>

            account &&

            typeof account.id === "string" &&

            typeof account.name === "string" &&

            typeof account.username === "string"

        )

        .map(account => ({

            id: account.id,

            name: account.name.slice(0, 60),

            username: account.username.slice(0, 120),

            password: typeof account.password === "string"

                ? account.password.slice(0, 200)

                : "",

            url: typeof account.url === "string"
                ? account.url.slice(0, 300)
                : "",

            notes: typeof account.notes === "string"
                ? account.notes.slice(0, 1000)
                : ""

        }));

}
/* Structural check for an encrypted vault blob (used before restoring a backup). */

function isValidVaultBlob(text) {

    try {

        const blob = JSON.parse(text);

        const hex = value =>
            typeof value === "string" &&
            value.length > 0 &&
            value.length % 2 === 0 &&
            /^[0-9a-f]+$/i.test(value);

        return Boolean(blob) &&
            hex(blob.salt) && blob.salt.length >= 16 &&
            hex(blob.iv) && blob.iv.length === 24 &&
            hex(blob.ciphertext) &&
            (
                blob.iterations === undefined ||
                (Number.isSafeInteger(blob.iterations) &&
                    blob.iterations >= VAULT_MIN_ITERATIONS &&
                    blob.iterations <= VAULT_MAX_ITERATIONS)
            );

    } catch {

        return false;

    }

}

/* Vaults written before v1.8.0 stored no iteration count. Only those can have been
   affected by the old first-save bug, so only those get the recovery attempt. */

function isLegacyVaultFormat(text) {

    try {

        return JSON.parse(text).iterations === undefined;

    } catch {

        return false;

    }

}

/* Vault password rules (the vault password is the only thing protecting the data). */

function checkVaultPassword(password) {

    if (password.length < MIN_VAULT_PASSWORD_LENGTH) {

        return ["Password too short", `Use at least ${MIN_VAULT_PASSWORD_LENGTH} characters.`];

    }

    if (new Set(password).size < VAULT_MIN_DISTINCT_CHARS) {

        return ["Password too simple", `Use at least ${VAULT_MIN_DISTINCT_CHARS} different characters. Tip: 5 or more random words (Generator → Passphrase) are strong and easy to remember.`];

    }

    return null;

}

/* INDEXEDDB HELPERS */

function openDb() {

    return new Promise((resolve, reject) => {

        const request = indexedDB.open(IDB_NAME, IDB_VERSION);

        request.onerror = () => reject(request.error);

        request.onsuccess = () => resolve(request.result);

        request.onupgradeneeded = () => {

            const db = request.result;

            if (!db.objectStoreNames.contains(IDB_STORE)) {

                db.createObjectStore(IDB_STORE);

            }

        };

    });

}

function idbGet(key) {

    return new Promise((resolve, reject) => {

        openDb()

            .then(db => {

                const tx = db.transaction(IDB_STORE, "readonly");

                const store = tx.objectStore(IDB_STORE);

                const req = store.get(key);

                req.onsuccess = () => resolve(req.result);

                req.onerror = () => reject(req.error);

                tx.oncomplete = () => db.close();

            })

            .catch(reject);

    });

}

/* Writes resolve only once the transaction has COMMITTED (not when the
   request is queued), so a quota or disk error is reported, not hidden. */

function idbWrite(operation) {

    return new Promise((resolve, reject) => {

        openDb()

            .then(db => {

                const tx = db.transaction(IDB_STORE, "readwrite");

                tx.oncomplete = () => {

                    db.close();

                    resolve();

                };

                tx.onerror = () => {

                    db.close();

                    reject(tx.error);

                };

                tx.onabort = () => {

                    db.close();

                    reject(tx.error || new Error("IndexedDB transaction aborted."));

                };

                operation(tx.objectStore(IDB_STORE));

            })

            .catch(reject);

    });

}

function idbPut(key, value) {

    return idbWrite(store => store.put(value, key));

}

function idbDelete(key) {

    return idbWrite(store => store.delete(key));

}

/* VAULT PASSWORD PROMPT (direct, no buttons) */

async function promptVault(message) {

    return appPrompt("Vault password", message, "", "password");

}

async function ensureVaultPassword() {

    if (vaultPassword) {

        return vaultPassword;

    }

    while (true) {

        const password = await promptVault(

            "No vault password set. Create a vault password (12 characters minimum). Tip: 5 or more random words (Generator → Passphrase) are strong and easy to remember:"

        );

        if (!password) {

            throw new Error("Vault password required.");

        }

        const problem = checkVaultPassword(password);

        if (problem) {

            await appAlert(problem[0], problem[1]);

            continue;

        }

        const confirmation = await appPrompt(

            "Confirm vault password",

            "Enter the vault password again:",

            "",

            "password"

        );

        if (password !== confirmation) {

            await appAlert("Password mismatch", "The two vault passwords did not match.");

            continue;

        }

        vaultPassword = password;

        vaultLocked = false;

        resetVaultAutoLock();

        return password;

    }

}

/* UNLOCK VAULT (on demand only — never forced at app start) */

function completeUnlock(password) {

    vaultPassword = password;

    vaultLocked = false;

    lockReason = "";

    failedUnlockAttempts = 0;

    unlockLockoutUntil = 0;

    resetVaultAutoLock();

    renderAccounts();

}

async function unlockVault() {

    if (!(await ensureStorageAvailable())) {

        return false;

    }

    const stored = await idbGet(BLOB_KEY);

    if (!stored) {

        vaultLocked = false;

        accounts = [];

        renderAccounts();

        return true;

    }

    vaultLocked = true;

    accounts = [];

    const waitMs = unlockLockoutUntil - Date.now();

    if (waitMs > 0) {

        await appAlert(

            "Too many attempts",

            `Wait ${Math.ceil(waitMs / 1000)} seconds before trying to unlock again.`

        );

        return false;

    }

    while (failedUnlockAttempts < UNLOCK_MAX_ATTEMPTS) {

        const password = await appPrompt(

            "Unlock vault",

            `Enter your vault password to unlock accounts. (Attempt ${failedUnlockAttempts + 1} of ${UNLOCK_MAX_ATTEMPTS})`,
            "",
            "password"

        );

        if (!password) {

            // Cancelled: the vault stays locked and untouched.
            renderAccounts();

            return false;

        }

        try {

            const decrypted = await decryptAccounts(stored, password);

            accounts = normalizeAccounts(decrypted);

            completeUnlock(password);

            return true;

        } catch (error) {

            let legacyAccounts = null;

            if (isLegacyVaultFormat(stored)) {

                try {

                    legacyAccounts = await decryptAccounts(stored, "[object Promise]");

                } catch {

                    // This was not encrypted by the legacy first-save bug.

                }

            }

            if (Array.isArray(legacyAccounts)) {

                accounts = normalizeAccounts(legacyAccounts);

                const migrated = await encryptAccounts(accounts, password);

                await idbPut(BLOB_KEY, migrated);

                completeUnlock(password);

                await appAlert(

                    "Vault recovered",

                    "This vault used an earlier first-save bug. Its accounts were recovered and re-encrypted with the password you just entered."

                );

                return true;

            }

            console.error("Vault unlock error:", error);

            failedUnlockAttempts++;

            if (failedUnlockAttempts < UNLOCK_MAX_ATTEMPTS) {

                await appAlert(

                    "Wrong password",

                    "Incorrect vault password. Please try again."

                );

            }

        }

    }

    failedUnlockAttempts = 0;

    unlockLockoutUntil = Date.now() + UNLOCK_LOCKOUT_MS;

    renderAccounts();

    await appAlert(

        "Vault still locked",

        `Incorrect password ${UNLOCK_MAX_ATTEMPTS} times. Your vault was NOT deleted. Try again in ${UNLOCK_LOCKOUT_MS / 1000} seconds, or restore a backup. If the password is lost for good, use "Delete vault" in the Accounts tab (Danger zone).`

    );

    return false;

}

/* CLEAR VAULT */

async function clearVault() {

    vaultPassword = null;

    vaultLocked = false;

    accounts = [];

    await idbDelete(BLOB_KEY);

    renderAccounts();

}

/* PERSISTENT STORAGE */

async function updateStorageStatus() {

    if (!elements.storageStatus) {

        return;

    }

    if (!navigator.storage || typeof navigator.storage.persisted !== "function") {

        elements.storageStatus.textContent =
            "Storage: not supported by this browser - keep a vault backup.";

        return;

    }

    try {

        const persisted = await navigator.storage.persisted();

        elements.storageStatus.textContent = persisted
            ? "Storage: persistent - the browser will not clear the vault by itself."
            : "Storage: not guaranteed - the browser may clear data, keep a backup.";

    } catch (error) {

        console.info("Storage status unavailable:", error);

    }

}

async function requestPersistentStorage() {

    if (persistRequested) {

        return;

    }

    persistRequested = true;

    try {

        if (
            navigator.storage &&
            typeof navigator.storage.persist === "function" &&
            !(await navigator.storage.persisted())
        ) {

            await navigator.storage.persist();

        }

    } catch (error) {

        console.info("Persistent storage request failed:", error);

    }

    await updateStorageStatus();

}

/* CHANGE VAULT PASSWORD (re-encrypts the vault) */

async function changeVaultPassword() {

    if (vaultLocked && !(await unlockVault())) {

        return;

    }

    let stored;

    try {

        stored = await idbGet(BLOB_KEY);

    } catch (error) {

        console.error("Change password error:", error);

        await appAlert("Storage error", "Unable to read the vault.");

        return;

    }

    if (!stored || !vaultPassword) {

        await appAlert("No vault yet", "Save an account first to create the vault, then you can change its password.");

        return;

    }

    const current = await appPrompt(
        "Change vault password",
        "Enter your current vault password:",
        "",
        "password"
    );

    if (!current) {

        return;

    }

    let decrypted;

    try {

        decrypted = normalizeAccounts(await decryptAccounts(stored, current));

    } catch {

        await appAlert("Wrong password", "The current vault password is incorrect. Nothing was changed.");

        return;

    }

    let newPassword = null;

    while (!newPassword) {

        const candidate = await appPrompt(
            "New vault password",
            `Enter a new vault password (${MIN_VAULT_PASSWORD_LENGTH} characters minimum):`,
            "",
            "password"
        );

        if (!candidate) {

            return;

        }

        const problem = checkVaultPassword(candidate);

        if (problem) {

            await appAlert(problem[0], problem[1]);

            continue;

        }

        if (candidate === current) {

            await appAlert("Same password", "The new password must be different from the current one.");

            continue;

        }

        const confirmation = await appPrompt(
            "Confirm new vault password",
            "Enter the new vault password again:",
            "",
            "password"
        );

        if (confirmation === null || confirmation === "") {

            return;

        }

        if (confirmation !== candidate) {

            await appAlert("Password mismatch", "The two passwords did not match.");

            continue;

        }

        newPassword = candidate;

    }

    try {

        const encrypted = await encryptAccounts(decrypted, newPassword);

        await idbPut(BLOB_KEY, encrypted);

        accounts = decrypted;

        vaultPassword = newPassword;

        vaultLocked = false;

        lockReason = "";

        resetVaultAutoLock();

        renderAccounts();

        await appAlert(
            "Vault password changed",
            "The vault was re-encrypted with the new password. Older backup files still need the OLD password, so create a fresh backup now."
        );

    } catch (error) {

        console.error("Change password error:", error);

        await appAlert("Change failed", "Unable to re-encrypt the vault. The old password still works.");

    }

}

/* RESET VAULT (explicit, typed confirmation) */

async function resetVault() {

    let stored;

    try {

        stored = await idbGet(BLOB_KEY);

    } catch (error) {

        console.error("Vault reset error:", error);

        await appAlert("Reset error", "Unable to read vault storage.");

        return;

    }

    if (!stored) {

        await appAlert("No vault", "There is no saved vault to reset.");

        return;

    }

    const proceed = await appConfirm(

        "Delete vault",

        "This permanently deletes the encrypted vault and everything in it. If you might still remember the password, cancel and use Backup vault first.",

        "Continue",

        "Cancel"

    );

    if (!proceed) {

        return;

    }

    const typed = await appPrompt(

        "Confirm deletion",

        "Type DELETE (capital letters) to permanently delete the vault."

    );

    if (typed !== "DELETE") {

        await appAlert("Deletion cancelled", "Nothing was deleted.");

        return;

    }

    try {

        await clearVault();

        resetAccountForm();

        failedUnlockAttempts = 0;

        unlockLockoutUntil = 0;

        lockReason = "";

        renderAccounts();

        await appAlert("Vault deleted", "The vault was deleted. You can create a new one by saving an account.");

    } catch (error) {

        console.error("Vault reset error:", error);

        await appAlert("Delete error", "Unable to delete the vault.");

    }

}

/* VAULT STATUS BANNER */

function updateVaultUI() {

    elements.vaultStatus.classList.toggle("hidden", !vaultLocked);

    elements.vaultStatusText.textContent =
        lockReason || "Vault is locked. Your accounts are hidden.";

    elements.vaultLockBtn.disabled = vaultLocked || !vaultPassword;

}

/* LOAD ACCOUNTS (direct encrypted — never prompts at startup) */

async function loadAccounts() {

    try {

        const stored = await idbGet(BLOB_KEY);

        storageProblem = false;

        if (stored) {

            // Vault exists but stays locked until user explicitly unlocks on save.

            vaultLocked = true;

            accounts = [];

        } else {

            vaultLocked = false;

            accounts = [];

        }

        renderAccounts();

    } catch (error) {

        console.error("Account loading error:", error);

        // Do not pretend the vault is empty: refuse to save until storage can be read again.
        storageProblem = true;

        accounts = [];

        vaultLocked = false;

        renderAccounts();

        await appAlert("Load error", "VaultKey cannot read its storage (some private-browsing modes block it, or the browser denied access). You can still generate and copy passwords, but accounts cannot be saved or opened until this is fixed. Reload the page after changing the browser setting.");

    }

}

/* SAVE ACCOUNTS (direct encrypted — unlocks vault on demand when saving) */

/* STORAGE GUARD */

async function ensureStorageAvailable() {

    if (!storageProblem) {

        return true;

    }

    await appAlert(
        "Storage unavailable",
        "Accounts cannot be saved or opened because the browser is blocking VaultKey's storage. You can still generate and copy passwords. Reload the page after changing the setting."
    );

    return false;

}

async function saveAccounts() {

    if (storageProblem) {

        await ensureStorageAvailable();

        return false;

    }

    try {

        // If an encrypted vault exists but is locked, unlock before saving.

        if (vaultLocked) {

            const unlocked = await unlockVault();

            if (!unlocked) {

                return false;

            }

        }

        if (!vaultPassword) {

            await ensureVaultPassword();

        }

        const encrypted = await encryptAccounts(accounts, vaultPassword);

        await idbPut(BLOB_KEY, encrypted);

        requestPersistentStorage();

        resetVaultAutoLock();

        return true;

    } catch (error) {

        console.error("Account saving error:", error);

        await appAlert("Save error", "Unable to save accounts. Check browser storage.");

        return false;

    }

}

async function unlockVaultBeforeAccountChange() {

    if (!vaultLocked) {

        return true;

    }

    return unlockVault();

}
