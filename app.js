
"use strict";

/* =========================================
   VAULTKEY v1.9.0
   PART 1 — CONFIGURATION AND SECURITY
========================================= */

const APP_VERSION = "1.9.0";
const MIN_LENGTH = 12;
const MAX_LENGTH = 32;
const MIN_CATEGORY = 2;
const MAX_CATEGORY = 32;
const VAULT_PBKDF2_ITERATIONS = 600000;
const LEGACY_PBKDF2_ITERATIONS = 100000;
const VAULT_AUTO_LOCK_MS = 10 * 60 * 1000;
const CLIPBOARD_AUTO_CLEAR_MS = 30 * 1000;

const STORAGE_KEY = "vaultkey_accounts_v1";

const CHARACTERS = {
    small: "abcdefghijklmnopqrstuvwxyz",
    big: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    digits: "0123456789",
    symbols: "!@#$%^&*()_+-=[]{}|;:,.<>?/~`"
};

let passwordLength = 16;

let counts = {
    small: 2,
    big: 2,
    digits: 2,
    symbols: 2
};
let currentPassword = "";

let passwordVisible = false;

let vaultPassword = null;

let vaultLocked = false;

let accounts = [];

let editingAccountId = null;

let autoLockTimer = null;
let clipboardClearTimer = null;
let clipboardClearGeneration = 0;

let lockReason = "";

let passphraseMode = false;
let currentEntropyBits = 0;
let persistRequested = false;

const MIN_WORDS = 4;
const MAX_WORDS = 10;
const MIN_VAULT_PASSWORD_LENGTH = 12;
let failedUnlockAttempts = 0;
let unlockLockoutUntil = 0;

const UNLOCK_MAX_ATTEMPTS = 3;
const UNLOCK_LOCKOUT_MS = 30 * 1000;

/* DOM ELEMENTS */

const $ = id => document.getElementById(id);

const elements = {
    password: $("password"),
    copyBtn: $("copyBtn"),
    toggleVisibilityBtn: $("toggleVisibilityBtn"),
    refreshBtn: $("refreshBtn"),
    generateBtn: $("generateBtn"),

    length: $("length"),
    lengthValue: $("lengthValue"),

    totalLabel: $("totalLabel"),
    requirementsInfo: $("requirementsInfo"),

    smallCount: $("smallCount"),
    bigCount: $("bigCount"),
    digitsCount: $("digitsCount"),
    symbolsCount: $("symbolsCount"),

    strengthText: $("strengthText"),
    strengthFill: $("strengthFill"),

    accountForm: $("accountForm"),
    accountName: $("accountName"),
    accountUsername: $("accountUsername"),
    accountPassword: $("accountPassword"),
    accountList: $("accountList"),
    accountTotal: $("accountTotal"),
    accountSubmit: $("accountSubmit"),
    cancelEdit: $("cancelEdit"),

    exportAccounts: $("exportAccounts"),
    clearAccounts: $("clearAccounts"),

    exportFormat: $("exportFormat"),
    accountSearch: $("accountSearch"),
    vaultLockBtn: $("vaultLockBtn"),
    backupVault: $("backupVault"),
    restoreVault: $("restoreVault"),
    restoreVaultInput: $("restoreVaultInput"),

    guideBtn: $("guideBtn"),
    guideModal: $("guideModal"),
    closeGuide: $("closeGuide"),
    guideDone: $("guideDone"),

    saveToList: $("saveToList"),
    saveGeneratedBtn: $("saveGeneratedBtn"),

    modeChars: $("modeChars"),
    modePassphrase: $("modePassphrase"),
    charSettings: $("charSettings"),
    passphraseSettings: $("passphraseSettings"),
    wordCount: $("wordCount"),
    wordCountValue: $("wordCountValue"),
    wordSeparator: $("wordSeparator"),
    wordCapitalize: $("wordCapitalize"),
    wordNumber: $("wordNumber"),

    accountUrl: $("accountUrl"),
    accountNotes: $("accountNotes"),
    changeVaultPassword: $("changeVaultPassword"),
    storageStatus: $("storageStatus"),

    vaultStatus: $("vaultStatus"),
    vaultStatusText: $("vaultStatusText"),
    unlockVaultBtn: $("unlockVaultBtn"),
    resetVault: $("resetVault"),

    appDialog: $("appDialog"),
    appDialogTitle: $("appDialogTitle"),
    appDialogBody: $("appDialogBody"),
    appDialogInput: $("appDialogInput"),
    appDialogPrompt: $("appDialogPrompt"),
    appDialogFooter: $("appDialogFooter"),
    appDialogClose: $("appDialogClose")

};


/* CHECK REQUIRED ELEMENTS */

function checkElements() {

    const missing = Object.entries(elements)
        .filter(([, element]) => !element)
        .map(([name]) => name);

    if (missing.length) {
        console.error("Missing HTML elements:", missing);
        return false;
    }

    return true;
}


/* CRYPTOGRAPHIC RANDOM INTEGER */

function secureRandomInt(max) {

    if (
        !Number.isSafeInteger(max) ||
        max < 1 ||
        max > 0x100000000
    ) {
        throw new Error("Invalid random range.");
    }

    const range = 0x100000000;
    const limit = Math.floor(range / max) * max;
    const buffer = new Uint32Array(1);

    let value;

    do {
        crypto.getRandomValues(buffer);
        value = buffer[0];
    } while (value >= limit);

    return value % max;
}


/* SECURE SHUFFLE */

function secureShuffle(array) {

    for (let i = array.length - 1; i > 0; i--) {

        const j = secureRandomInt(i + 1);

        [array[i], array[j]] = [
            array[j],
            array[i]
        ];
    }

    return array;
}


/* =========================================
   DIALOG UTILS — custom modal dialogs
========================================= */

let dialogResolve = null;

let dialogReject = null;

let dialogType = "alert";

function closeDialog() {

    if (elements.appDialog.open) {

        elements.appDialog.close();

    }

    dialogResolve = null;

    dialogReject = null;

    dialogType = "alert";

}

function appDialog(title, message, type = "alert", defaultValue = "", okLabel = "OK", cancelLabel = "Cancel", inputType = "text") {

    return new Promise(resolve => {

        const isPrompt = type === "prompt";

        const cancelValue = type === "confirm" ? false : null;

        let settled = false;

        // Single exit point: OK, Cancel, the X button and Escape all end here.
        const finish = result => {

            if (settled) {

                return;

            }

            settled = true;

            elements.appDialog.oncancel = null;

            elements.appDialogClose.onclick = null;

            elements.appDialogInput.onkeydown = null;

            // Do not leave typed passwords in the hidden input.
            elements.appDialogInput.value = "";

            closeDialog();

            resolve(result);

        };

        elements.appDialogTitle.textContent = title;

        elements.appDialogBody.textContent = message;

        elements.appDialogInput.value = defaultValue;

        elements.appDialogInput.placeholder = "";

        elements.appDialogInput.type = inputType;

        elements.appDialogPrompt.classList.toggle("hidden", !isPrompt);

        elements.appDialogFooter.innerHTML = "";

        dialogType = type;

        const okBtn = document.createElement("button");

        okBtn.type = "button";

        okBtn.textContent = okLabel;

        okBtn.className = "primary";

        okBtn.addEventListener("click", () => {

            finish(isPrompt ? elements.appDialogInput.value : true);

        });

        elements.appDialogFooter.appendChild(okBtn);

        if (type === "confirm") {

            const cancelBtn = document.createElement("button");

            cancelBtn.type = "button";

            cancelBtn.textContent = cancelLabel;

            cancelBtn.addEventListener("click", () => finish(false));

            elements.appDialogFooter.insertAdjacentElement("afterbegin", cancelBtn);

        }

        elements.appDialogClose.onclick = () => finish(cancelValue);

        // Escape key: fires synchronously on user action only.
        elements.appDialog.oncancel = event => {

            event.preventDefault();

            finish(cancelValue);

        };

        elements.appDialogInput.onkeydown = event => {

            if (event.key === "Enter" && isPrompt) {

                event.preventDefault();

                okBtn.click();

            }

        };

        elements.appDialog.showModal();

        if (isPrompt) {

            elements.appDialogInput.focus();

        } else {

            okBtn.focus();

        }

    });

}

function appAlert(title, message) {

    return appDialog(title, message, "alert");

}

function appConfirm(title, message, okLabel = "OK", cancelLabel = "Cancel") {

    return appDialog(title, message, "confirm", "", okLabel, cancelLabel);

}

function appPrompt(title, message, defaultValue = "", inputType = "text") {

    return appDialog(title, message, "prompt", defaultValue, "OK", "Cancel", inputType);

}

/* CATEGORY TOTAL */

function getTotalRequired() {

    return Object.values(counts).reduce(
        (total, value) => total + value,
        0
    );
}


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

function idbPut(key, value) {

    return new Promise((resolve, reject) => {

        openDb()

            .then(db => {

                const tx = db.transaction(IDB_STORE, "readwrite");

                const store = tx.objectStore(IDB_STORE);

                const req = store.put(value, key);

                req.onsuccess = () => resolve();

                req.onerror = () => reject(req.error);

                tx.oncomplete = () => db.close();

            })

            .catch(reject);

    });

}

function idbDelete(key) {

    return new Promise((resolve, reject) => {

        openDb()

            .then(db => {

                const tx = db.transaction(IDB_STORE, "readwrite");

                const store = tx.objectStore(IDB_STORE);

                const req = store.delete(key);

                req.onsuccess = () => resolve();

                req.onerror = () => reject(req.error);

                tx.oncomplete = () => db.close();

            })

            .catch(reject);

    });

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

            "No vault password set. Create a vault password (12 characters minimum):"

        );

        if (!password) {

            throw new Error("Vault password required.");

        }

        if (password.length < 12) {

            await appAlert("Password too short", "Use at least 12 characters for the vault password.");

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

            try {

                legacyAccounts = await decryptAccounts(stored, "[object Promise]");

            } catch {

                // This was not encrypted by the legacy first-save bug.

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

        `Incorrect password ${UNLOCK_MAX_ATTEMPTS} times. Your vault was NOT deleted. Try again in ${UNLOCK_LOCKOUT_MS / 1000} seconds, or restore a backup. If the password is lost for good, use "Reset vault" in the Accounts tab.`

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
            "Storage protection: not supported by this browser. Keep a vault backup.";

        return;

    }

    try {

        const persisted = await navigator.storage.persisted();

        elements.storageStatus.textContent = persisted
            ? "Storage protection: persistent. The browser will not clear the vault automatically."
            : "Storage protection: not guaranteed. The browser may clear data when space is low. Keep a vault backup.";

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

        if (candidate.length < MIN_VAULT_PASSWORD_LENGTH) {

            await appAlert("Password too short", `Use at least ${MIN_VAULT_PASSWORD_LENGTH} characters.`);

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

        "Reset vault",

        "This permanently deletes the encrypted vault and everything in it. If you might still remember the password, cancel and use Backup vault first.",

        "Continue",

        "Cancel"

    );

    if (!proceed) {

        return;

    }

    const typed = await appPrompt(

        "Confirm reset",

        "Type DELETE (capital letters) to permanently delete the vault."

    );

    if (typed !== "DELETE") {

        await appAlert("Reset cancelled", "Nothing was deleted.");

        return;

    }

    try {

        await clearVault();

        resetAccountForm();

        failedUnlockAttempts = 0;

        unlockLockoutUntil = 0;

        lockReason = "";

        renderAccounts();

        await appAlert("Vault reset", "The vault was deleted. You can create a new one by saving an account.");

    } catch (error) {

        console.error("Vault reset error:", error);

        await appAlert("Reset error", "Unable to delete the vault.");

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

        accounts = [];

        vaultLocked = false;

        renderAccounts();

        await appAlert("Load error", "Unable to read saved account data.");

    }

}

/* SAVE ACCOUNTS (direct encrypted — unlocks vault on demand when saving) */

async function saveAccounts() {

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


/* =========================================
   VAULTKEY v1.4
   PART 2 — PASSWORD GENERATOR
========================================= */

/* PASSWORD GENERATION */

function generatePassword() {

    if (passphraseMode) {

        generatePassphrase();

        return;

    }


    if (
        !window.crypto ||
        !crypto.getRandomValues
    ) {
        appAlert(
            "Secure context required",
            "Secure generation requires HTTPS or localhost."
        );
        return;
    }

    if (getTotalRequired() > passwordLength) {
        appAlert("Length error", "Character requirements exceed password length.");
        return;
    }

    try {

        const passwordCharacters = [];

        // Guarantee minimum characters per category.

        for (const [type, amount] of Object.entries(counts)) {

            const pool = CHARACTERS[type];

            for (let i = 0; i < amount; i++) {

                passwordCharacters.push(
                    pool[secureRandomInt(pool.length)]
                );
            }
        }

        // Fill remaining positions.

        const allCharacters =
            Object.values(CHARACTERS).join("");

        while (passwordCharacters.length < passwordLength) {

            passwordCharacters.push(
                allCharacters[
                    secureRandomInt(allCharacters.length)
                ]
            );
        }

        // Secure shuffle.

        secureShuffle(passwordCharacters);

        currentPassword = passwordCharacters.join("");

        if (passwordVisible) {

            elements.password.textContent = currentPassword;

        } else {

            elements.password.textContent = "•".repeat(currentPassword.length);

        }
        updateStrengthRating();

        elements.copyBtn.textContent = "▣ Copy";

        } catch (error) {

        console.error("Generation error:", error);

        appAlert("Generation error", "Password generation failed.");

    }
}

/* PASSPHRASE MODE */

function getWordlist() {

    const list = window.VAULTKEY_WORDLIST;

    return Array.isArray(list) && list.length >= 1024 ? list : null;

}

function generatePassphrase() {

    if (!window.crypto || !crypto.getRandomValues) {

        appAlert("Secure context required", "Secure generation requires HTTPS or localhost.");

        return;

    }

    const list = getWordlist();

    if (!list) {

        appAlert("Wordlist missing", "The passphrase wordlist (wordlist.js) could not be loaded.");

        return;

    }

    try {

        const count = Math.min(
            MAX_WORDS,
            Math.max(MIN_WORDS, Number(elements.wordCount.value) || 6)
        );

        const separator = elements.wordSeparator.value;

        const words = [];

        for (let i = 0; i < count; i++) {

            let word = list[secureRandomInt(list.length)];

            if (elements.wordCapitalize.checked) {

                word = word.charAt(0).toUpperCase() + word.slice(1);

            }

            words.push(word);

        }

        let phrase = words.join(separator);

        let bits = count * Math.log2(list.length);

        if (elements.wordNumber.checked) {

            phrase += separator + secureRandomInt(100);

            bits += Math.log2(100);

        }

        currentPassword = phrase;

        currentEntropyBits = bits;

        elements.password.textContent = passwordVisible
            ? currentPassword
            : "•".repeat(currentPassword.length);

        updateStrengthRating();

        elements.copyBtn.textContent = "▣ Copy";

    } catch (error) {

        console.error("Passphrase error:", error);

        appAlert("Generation error", "Passphrase generation failed.");

    }

}

function setGeneratorMode(mode) {

    passphraseMode = mode === "passphrase";

    elements.modeChars.classList.toggle("active", !passphraseMode);

    elements.modePassphrase.classList.toggle("active", passphraseMode);

    elements.modeChars.setAttribute("aria-pressed", String(!passphraseMode));

    elements.modePassphrase.setAttribute("aria-pressed", String(passphraseMode));

    elements.charSettings.classList.toggle("hidden", passphraseMode);

    elements.passphraseSettings.classList.toggle("hidden", !passphraseMode);

    generatePassword();

}

function updateWordCount() {

    const count = Math.min(
        MAX_WORDS,
        Math.max(MIN_WORDS, Number(elements.wordCount.value) || 6)
    );

    elements.wordCount.value = count;

    elements.wordCountValue.textContent = count;

    generatePassword();

}

/* SAVE GENERATED ACCOUNT (checkbox-driven) */

async function saveGeneratedAccount() {

    if (!currentPassword) {

        return;

    }

    const generatedPassword = currentPassword;

    const savePasswordToList = elements.saveToList.checked;

    const name = await appPrompt(
        "Save account",
        "App / Service name:"
    );

    if (!name) {

        return;

    }

    const username = (await appPrompt(
        "Username / email",
        "(optional)"
    )) || "";

    if (!(await unlockVaultBeforeAccountChange())) {

        return;

    }

    const account = {

        id: createAccountId(),

        name: name.slice(0, 60),

        username: username.slice(0, 120),

        // Password is listed/exported only when "Save to account list" is checked.

        password: savePasswordToList ? generatedPassword : "",

        url: "",

        notes: ""

    };

    const previousAccounts = accounts.map(account => ({ ...account }));

    accounts.push(account);

    if (!(await saveAccounts())) {

        accounts = previousAccounts;

        renderAccounts();

        return;

    }

    renderAccounts();

    await appAlert(
        "Saved",
        savePasswordToList
            ? "Account saved to the encrypted vault and included in account exports."
            : "Account saved to the encrypted vault without an export password."
    );

}


/* PASSWORD LENGTH */

function updatePasswordLength() {

    passwordLength = Math.min(
        MAX_LENGTH,
        Math.max(
            MIN_LENGTH,
            Number(elements.length.value)
        )
    );

    elements.length.value = passwordLength;

    elements.lengthValue.textContent = passwordLength;

    let total = getTotalRequired();

    const types = [
        "symbols",
        "digits",
        "big",
        "small"
    ];

    // Preserve minimum 2 in each category.

    for (const type of types) {

        while (
            total > passwordLength &&
            counts[type] > MIN_CATEGORY
        ) {
            counts[type]--;
            total--;
        }
    }

    updateCategoryUI();

    generatePassword();
}


/* CATEGORY COUNTERS */

function updateCategoryUI() {

    elements.smallCount.textContent = counts.small;
    elements.bigCount.textContent = counts.big;
    elements.digitsCount.textContent = counts.digits;
    elements.symbolsCount.textContent = counts.symbols;

    const total = getTotalRequired();

    elements.totalLabel.textContent =
        `${total} / ${passwordLength}`;

    elements.requirementsInfo.textContent =
        `Minimum 2 per category · ${passwordLength - total} remaining`;

    document.querySelectorAll(".counter-btn").forEach(button => {

        const type = button.dataset.type;
        const delta = Number(button.dataset.delta);

        const nextValue = counts[type] + delta;

        button.disabled =
            nextValue < MIN_CATEGORY ||
            nextValue > MAX_CATEGORY ||
            (delta > 0 && total >= passwordLength);
    });
}


/* CHANGE CATEGORY */

function changeCategory(type, delta) {

    if (!Object.hasOwn(counts, type)) {
        return;
    }

    const nextValue = counts[type] + delta;

    if (
        nextValue < MIN_CATEGORY ||
        nextValue > MAX_CATEGORY
    ) {
        return;
    }

    if (
        delta > 0 &&
        getTotalRequired() >= passwordLength
    ) {
        return;
    }

    counts[type] = nextValue;

    updateCategoryUI();

    generatePassword();
}


/* PASSWORD ENTROPY RATING */

function getPoolSize() {

    let size = 0;

    for (const [type, amount] of Object.entries(counts)) {

        if (amount > 0) {

            size += CHARACTERS[type].length;

        }

    }

    return size;

}

function updateStrengthRating() {

    if (!currentPassword) {

        elements.strengthText.textContent = "—";

        elements.strengthText.style.color = "var(--muted)";

        elements.strengthFill.style.width = "0%";

        elements.strengthFill.style.background = "transparent";

        return;

    }

    

    const entropyBits = passphraseMode
        ? currentEntropyBits
        : currentPassword.length * Math.log2(getPoolSize());

    let rating;

    let percentage;

    let color;

    if (entropyBits < 40) {

        rating = "WEAK";

        percentage = 20;

        color = "#f87171";

    } else if (entropyBits < 60) {

        rating = "FAIR";

        percentage = 40;

        color = "#fbbf24";

    } else if (entropyBits < 80) {

        rating = "GOOD";

        percentage = 60;

        color = "#34d399";

    } else if (entropyBits < 120) {

        rating = "STRONG";

        percentage = 85;

        color = "#22d3ee";

    } else {

        rating = "EXCELLENT";

        percentage = 100;

        color = "#a855f7";

    }

    elements.strengthText.textContent = `${rating} · ${Math.round(entropyBits)} bits`;

    elements.strengthText.style.color = color;

    elements.strengthFill.style.width = percentage + "%";

    elements.strengthFill.style.background = color;

}


/* SHOW / HIDE PASSWORD */

function togglePasswordVisibility() {

    passwordVisible = !passwordVisible;

    const btn = elements.toggleVisibilityBtn;

    const display = elements.password;

    if (passwordVisible) {

        display.textContent = currentPassword;

        btn.textContent = "🙈";

        btn.setAttribute("aria-pressed", "true");

        btn.title = "Hide password";

    } else {

        display.textContent = "•".repeat(currentPassword.length);

        btn.textContent = "👁";

        btn.setAttribute("aria-pressed", "false");

        btn.title = "Show password";

    }

}


/* COPY PASSWORD */

function scheduleClipboardClear(password) {

    clipboardClearGeneration += 1;

    const generation = clipboardClearGeneration;

    if (clipboardClearTimer !== null) {

        clearTimeout(clipboardClearTimer);

    }

    clipboardClearTimer = setTimeout(async () => {

        clipboardClearTimer = null;

        if (
            !navigator.clipboard ||
            typeof navigator.clipboard.readText !== "function" ||
            typeof navigator.clipboard.writeText !== "function" ||
            !window.isSecureContext
        ) {

            return;

        }

        try {

            const clipboardText = await navigator.clipboard.readText();

            if (
                generation === clipboardClearGeneration &&
                clipboardText === password
            ) {

                await navigator.clipboard.writeText("");

            }

        } catch (error) {

            console.info("Clipboard auto-clear unavailable:", error);

        }

    }, CLIPBOARD_AUTO_CLEAR_MS);

}

async function copyPassword() {

    if (!currentPassword) return;

    try {

        if (
            navigator.clipboard &&
            window.isSecureContext
        ) {

            await navigator.clipboard.writeText(currentPassword);

        } else {

            const temporaryInput =
                document.createElement("textarea");

            temporaryInput.value = currentPassword;
            temporaryInput.style.position = "fixed";
            temporaryInput.style.opacity = "0";

            document.body.appendChild(temporaryInput);

            temporaryInput.select();

            const copied = document.execCommand("copy");

            temporaryInput.remove();

            if (!copied) {
                throw new Error("Clipboard unavailable.");
            }
        }

        scheduleClipboardClear(currentPassword);

        elements.copyBtn.textContent = "✓ Copied!";

    } catch (error) {

        console.error("Clipboard error:", error);

        appAlert("Copy error", "Unable to copy password. Please copy manually.");

    } finally {

        setTimeout(() => {
            elements.copyBtn.textContent = "▣ Copy";
        }, 2000);
    }
}


/* =========================================
   VAULTKEY v1.4
   PART 3 — ACCOUNT ORGANIZER
========================================= */

/* SAFE URL (http/https only) */

function safeUrl(value) {

    if (!value) {

        return "";

    }

    try {

        const parsed = new URL(value);

        return (parsed.protocol === "https:" || parsed.protocol === "http:")
            ? parsed.href
            : "";

    } catch {

        return "";

    }

}

/* CREATE ACCOUNT ID */

function createAccountId() {

    if (crypto.randomUUID) {
        return crypto.randomUUID();
    }

    const bytes = new Uint8Array(16);

    crypto.getRandomValues(bytes);

    return Array.from(bytes)
        .map(byte => byte.toString(16).padStart(2, "0"))
        .join("");
}


/* RESET ACCOUNT FORM */

function resetAccountForm() {

    editingAccountId = null;

    elements.accountForm.reset();

    elements.accountSubmit.textContent = "+ Add account";

    elements.cancelEdit.hidden = true;
}


/* ADD / UPDATE ACCOUNT */

async function handleAccountSubmit(event) {

    event.preventDefault();

    const name = elements.accountName.value.trim();

    const username = elements.accountUsername.value.trim();

    const password = elements.accountPassword.value.trim();

    const notes = elements.accountNotes.value.trim();

    let url = elements.accountUrl.value.trim();

    if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) {

        url = "https://" + url;

    }

    if (url && !safeUrl(url)) {

        await appAlert("Invalid URL", "Only http:// and https:// website addresses are allowed.");

        return;

    }

    if (!name) {
        await appAlert("Missing name", "Please enter an app or service name.");
        return;
    }

    if (
        name.length > 60 ||
        username.length > 120 ||
        password.length > 200 ||
        url.length > 300 ||
        notes.length > 1000
    ) {
        await appAlert("Length error", "Please check the maximum field lengths.");
        return;
    }

    if (!(await unlockVaultBeforeAccountChange())) {

        return;

    }

    const previousAccounts = accounts.map(account => ({
        ...account
    }));

    if (editingAccountId) {

        const account = accounts.find(
            item => item.id === editingAccountId
        );

        if (!account) {
            resetAccountForm();
            return;
        }
        account.name = name;

        account.username = username;

        account.password = password;

        account.url = url;

        account.notes = notes;

    } else {

        accounts.push({

            id: createAccountId(),

            name,

            username,

            password,

            url,

            notes

        });
    }

    if (!(await saveAccounts())) {

        accounts = previousAccounts;

        renderAccounts();

        return;
    }

    renderAccounts();

    resetAccountForm();
}


/* RENDER ACCOUNTS */

function renderAccounts() {

    elements.accountList.replaceChildren();

    updateVaultUI();

    elements.accountTotal.textContent =
        `${accounts.length} account${accounts.length === 1 ? "" : "s"}`;

    const search = elements.accountSearch
        ? elements.accountSearch.value.trim().toLowerCase()
        : "";

    const visibleAccounts = accounts.filter(account =>
        account.name.toLowerCase().includes(search) ||
        account.username.toLowerCase().includes(search) ||
        (account.url || "").toLowerCase().includes(search)
    );

    if (accounts.length === 0) {

        const empty = document.createElement("div");

        empty.className = "empty-accounts";

        empty.textContent = vaultLocked
            ? 'Vault is locked. Press "Unlock vault" above to view your accounts.'
            : "No accounts saved yet. Add your first account above.";

        elements.accountList.appendChild(empty);

        return;
    }

    if (visibleAccounts.length === 0) {

        const empty = document.createElement("div");

        empty.className = "empty-accounts";

        empty.textContent = "No accounts match your search.";

        elements.accountList.appendChild(empty);

        return;

    }

    visibleAccounts.forEach(account => {

        const item = document.createElement("div");

        item.className = "saved-account";

        const info = document.createElement("div");

        info.className = "saved-account-info";

        const name = document.createElement("strong");

        name.textContent = account.name;

        const username = document.createElement("small");

        username.textContent =
            account.username || "No username saved";

        info.append(name, username);

        const href = safeUrl(account.url);

        if (href) {

            const link = document.createElement("a");

            link.className = "saved-account-link";
            link.href = href;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = new URL(href).hostname;

            info.append(link);

        }

        if (account.notes) {

            const noteLine = document.createElement("small");

            noteLine.className = "saved-account-notes";
            noteLine.textContent = account.notes;

            info.append(noteLine);

        }

        const buttons = document.createElement("div");

        buttons.className = "account-buttons";

        const editButton = document.createElement("button");

        editButton.type = "button";
        editButton.textContent = "Edit";
        editButton.dataset.action = "edit";
        editButton.dataset.id = account.id;

        const deleteButton = document.createElement("button");

        deleteButton.type = "button";
        deleteButton.textContent = "Delete";
        deleteButton.className = "delete-account";
        deleteButton.dataset.action = "delete";
        deleteButton.dataset.id = account.id;

        buttons.append(editButton);

        if (account.password) {

            const copyButton = document.createElement("button");

            copyButton.type = "button";
            copyButton.textContent = "Copy";
            copyButton.dataset.action = "copy";
            copyButton.dataset.id = account.id;
            buttons.append(copyButton);

        }

        buttons.append(deleteButton);

        item.append(info, buttons);

        elements.accountList.appendChild(item);
    });
}


/* EDIT ACCOUNT */

function editAccount(id) {

    const account = accounts.find(
        item => item.id === id
    );

    if (!account) {
        return;
    }

    editingAccountId = id;

    elements.accountName.value = account.name;

    elements.accountUsername.value = account.username;

    elements.accountPassword.value = account.password || "";

    elements.accountUrl.value = account.url || "";

    elements.accountNotes.value = account.notes || "";

    elements.accountSubmit.textContent = "Save changes";

    elements.cancelEdit.hidden = false;

    elements.accountName.focus();
}


/* DELETE ACCOUNT */

async function deleteAccount(id) {

    const account = accounts.find(
        item => item.id === id
    );

    if (!account) {
        return;
    }

    if (!(await appConfirm("Delete account", `Delete "${account.name}"?`))) {
        return;
    }

    const previousAccounts = accounts;

    accounts = accounts.filter(
        item => item.id !== id
    );

    if (!(await saveAccounts())) {

        accounts = previousAccounts;

        renderAccounts();

        return;
    }

    if (editingAccountId === id) {
        resetAccountForm();
    }

    renderAccounts();
}


/* ACCOUNT BUTTON EVENTS */

function initializeAccountEvents() {

    elements.accountList.addEventListener("click", event => {

        const button = event.target.closest("button[data-action]");

        if (!button) {
            return;
        }

        const id = button.dataset.id;

        if (button.dataset.action === "edit") {
            editAccount(id);
        }

        if (button.dataset.action === "delete") {
            deleteAccount(id);
        }

        if (button.dataset.action === "copy") {
            copyAccountPassword(id);
        }
    });
}

async function copyAccountPassword(id) {

    const account = accounts.find(item => item.id === id);

    if (!account || !account.password) {

        await appAlert("No password", "This account does not have a saved password.");

        return;

    }

    try {

        if (navigator.clipboard && window.isSecureContext) {

            await navigator.clipboard.writeText(account.password);

        } else {

            throw new Error("Clipboard unavailable.");

        }

        scheduleClipboardClear(account.password);

        await appAlert("Copied", `Password for "${account.name}" copied to the clipboard.`);

    } catch (error) {

        console.error("Account password copy error:", error);

        await appAlert("Copy error", "Unable to copy the account password.");

    }

}


/* EXPORT ACCOUNTS (TXT / PDF) */

function exportAccounts() {

    if (accounts.length === 0) {

        appAlert("Nothing to export", "There are no accounts to export.");

        return;    }

    const format = elements.exportFormat.value;
    const exportedAt = new Date().toISOString();

    const exportData = {

        application: "VaultKey",

        version: APP_VERSION,

        exportedAt,

        notice:

            "Passwords are shown only for accounts saved with 'Save to account list'. " +

            "Vault-only entries keep the password blank.",

        accounts: accounts.map(account => ({

            name: account.name,

            username: account.username,

            password: account.password || "",

            url: account.url || "",

            notes: account.notes || ""

        }))

    };

    if (format === "pdf") {
        exportAsPdf(exportData);
    } else {
        exportAsTxt(exportData);
    }
}

/* EXPORT AS PLAIN TEXT */

function exportAsTxt(data) {

    const lines = [];

    lines.push("VaultKey - Account Export");
    lines.push(`Application: ${data.application}`);
    lines.push(`Version: ${data.version}`);
    lines.push(`Exported: ${data.exportedAt}`);
    lines.push(`Notice: ${data.notice}`);
    lines.push("");

    data.accounts.forEach((account, index) => {

        lines.push(`Account ${index + 1}:`);
        lines.push(`  Name: ${account.name}`);
        lines.push(`  Username: ${account.username}`);
        lines.push(`  URL: ${account.url || "-"}`);
        lines.push(`  Notes: ${(account.notes || "-").replace(/\s*\n\s*/g, " / ")}`);
        lines.push(`  Password: ${account.password || "(not saved)"}`);
        lines.push("");
    });

    downloadBlob(
        new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" }),
        "vaultkey-accounts.txt"
    );
}

/* EXPORT AS PDF (native browser print + @media print stylesheet) */

function exportAsPdf(data) {

    const previous = document.getElementById("print-export");

    if (previous) {

        previous.remove();

    }

    const printContainer = document.createElement("div");

    printContainer.id = "print-export";

    const toolbar = document.createElement("div");

    toolbar.className = "print-toolbar";

    const printBtn = document.createElement("button");

    printBtn.type = "button";

    printBtn.textContent = "Print / Save as PDF";

    const closeBtn = document.createElement("button");

    closeBtn.type = "button";

    closeBtn.textContent = "Close";

    toolbar.append(printBtn, closeBtn);

    printContainer.appendChild(toolbar);

    const title = document.createElement("h1");

    title.textContent = "VaultKey - Account Export";

    printContainer.appendChild(title);

    [
        `Application: ${data.application}`,
        `Version: ${data.version}`,
        `Exported: ${data.exportedAt}`,
        `Notice: ${data.notice}`
    ].forEach(text => {

        const line = document.createElement("p");

        line.textContent = text;

        printContainer.appendChild(line);

    });

    printContainer.appendChild(document.createElement("hr"));

    data.accounts.forEach((account, index) => {

        const block = document.createElement("div");

        block.className = "print-account";

        const head = document.createElement("strong");

        head.textContent = `Account ${index + 1}:`;

        block.appendChild(head);

        [
            `Name: ${account.name}`,
            `Username: ${account.username}`,
            `URL: ${account.url || "-"}`,
            `Notes: ${(account.notes || "-").replace(/\s*\n\s*/g, " / ")}`,
            `Password: ${account.password || "(not saved)"}`
        ].forEach(text => {

            const line = document.createElement("p");

            line.textContent = text;

            block.appendChild(line);

        });

        printContainer.appendChild(block);

    });

    document.body.appendChild(printContainer);

    document.body.classList.add("printing");

    // Cleanup runs when printing really finishes (afterprint) or via Close.
    const cleanup = () => {

        window.removeEventListener("afterprint", cleanup);

        document.body.classList.remove("printing");

        printContainer.remove();

    };

    window.addEventListener("afterprint", cleanup);

    closeBtn.addEventListener("click", cleanup);

    printBtn.addEventListener("click", () => window.print());

    window.print();

}

/* DOWNLOAD BLOB HELPER */

function downloadBlob(blob, filename) {

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download = filename;

    document.body.appendChild(link);

    link.click();

    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
}


/* CLEAR ALL ACCOUNTS */

async function clearAccounts() {

    if (accounts.length === 0) {
        return;
    }

    if (!(await appConfirm(
        "Clear all accounts",
        "Delete ALL saved accounts, including usernames and saved passwords? This cannot be undone."
    ))) {
        return;
    }

    const previousAccounts = accounts;

    accounts = [];

    if (!(await saveAccounts())) {

        accounts = previousAccounts;

        renderAccounts();

        return;
    }

    resetAccountForm();

    renderAccounts();
}

function lockVaultNow(reason) {

    if (autoLockTimer) {

        clearTimeout(autoLockTimer);

        autoLockTimer = null;

    }

    vaultPassword = null;

    vaultLocked = true;

    accounts = [];

    lockReason = reason;

    // Clear anything sensitive still sitting in the UI.
    resetAccountForm();

    if (elements.accountSearch) {

        elements.accountSearch.value = "";

    }

    renderAccounts();

}

async function lockVault() {

    if (vaultLocked || !vaultPassword) {

        return;

    }

    lockVaultNow("Vault locked. Your accounts are hidden until you unlock it.");

}

function resetVaultAutoLock() {

    if (!vaultPassword || vaultLocked) {

        return;

    }

    if (autoLockTimer) {

        clearTimeout(autoLockTimer);

    }

    autoLockTimer = setTimeout(() => {

        autoLockTimer = null;

        lockVaultNow("Vault locked automatically after 10 minutes of inactivity.");

    }, VAULT_AUTO_LOCK_MS);

}

async function backupVault() {

    try {

        const stored = await idbGet(BLOB_KEY);

        if (!stored) {

            await appAlert("Nothing to back up", "The vault is empty or has not been created.");

            return;

        }

        const backup = JSON.stringify({
            application: "VaultKey",
            version: APP_VERSION,
            exportedAt: new Date().toISOString(),
            encryptedVault: stored
        }, null, 2);

        downloadBlob(
            new Blob([backup], { type: "application/json;charset=utf-8" }),
            `vaultkey-vault-${new Date().toISOString().slice(0, 10)}.vaultkey.json`
        );

        await appAlert("Backup created", "The encrypted vault backup was downloaded.");

    } catch (error) {

        console.error("Vault backup error:", error);

        await appAlert("Backup error", "Unable to create the vault backup.");

    }

}

async function restoreVaultFromFile(file) {

    if (!file) {

        return;

    }

    try {

        const text = await file.text();

        const backup = JSON.parse(text);

        if (
            backup.application !== "VaultKey" ||
            typeof backup.encryptedVault !== "string"
        ) {

            throw new Error("Invalid VaultKey backup.");

        }

        JSON.parse(backup.encryptedVault);

        if (!(await appConfirm(
            "Restore backup",
            "Replace the current encrypted vault with this backup? A current vault backup is recommended first."
        ))) {

            return;

        }

        await idbPut(BLOB_KEY, backup.encryptedVault);

        vaultPassword = null;

        vaultLocked = true;

        accounts = [];

        renderAccounts();

        await appAlert("Backup restored", "The vault backup was restored and remains locked.");

    } catch (error) {

        console.error("Vault restore error:", error);

        await appAlert("Restore error", "This file is not a valid VaultKey encrypted vault backup.");

    } finally {

        elements.restoreVaultInput.value = "";

    }

}



/* =========================================
   VAULTKEY v1.4
   PART 4 — NAVIGATION AND INITIALIZATION
========================================= */


/* NAVIGATION TABS */

function initializeTabs() {

    const tabButtons = document.querySelectorAll(".tab-btn");

    const panels = document.querySelectorAll(".tab-panel");

    tabButtons.forEach(button => {

        button.addEventListener("click", () => {

            const targetId = button.dataset.tab;

            tabButtons.forEach(tab => {

                const active = tab === button;

                tab.classList.toggle("active", active);

                tab.setAttribute(
                    "aria-selected",
                    String(active)
                );
            });

            panels.forEach(panel => {

                const active = panel.id === targetId;

                panel.classList.toggle("active", active);

                panel.hidden = !active;
            });
        });
    });
}


/* QUICK GUIDE MODAL */

function openGuide() {

    if (!elements.guideModal.open) {

        elements.guideModal.showModal();
    }
}


function closeGuide() {

    if (elements.guideModal.open) {

        elements.guideModal.close();
    }
}


/* INITIALIZE APPLICATION */
async function initializeVaultKey() {

    // Check required HTML elements.
    if (!checkElements()) {

        return;

    }

    // Load saved account labels (async: may unlock vault).
    await loadAccounts();

    renderAccounts();

    // Initialize password length.

    elements.length.value = passwordLength;

    elements.lengthValue.textContent = passwordLength;

    updateCategoryUI();

    // Initialize navigation.

    initializeTabs();

    // Initialize account interactions.

    initializeAccountEvents();

    // Generator is the default screen.

    document.querySelectorAll(".tab-panel").forEach(panel => {

        const active = panel.id === "generatorPanel";

        panel.hidden = !active;

        panel.classList.toggle("active", active);

    });

    // Password generation.

    elements.generateBtn.addEventListener(
        "click",
        generatePassword
    );

    elements.refreshBtn.addEventListener(
        "click",
        generatePassword
    );

    elements.copyBtn.addEventListener(
        "click",
        copyPassword
    );

    elements.toggleVisibilityBtn.addEventListener(
        "click",
        togglePasswordVisibility
    );

    elements.length.addEventListener(
        "input",
        updatePasswordLength
    );

    // Category counters.

    document.querySelectorAll(".counter-btn").forEach(button => {

        button.addEventListener("click", () => {

            changeCategory(
                button.dataset.type,
                Number(button.dataset.delta)
            );

        });
    });

    // Account organizer.

    elements.accountForm.addEventListener(
        "submit",
        handleAccountSubmit
    );

    elements.cancelEdit.addEventListener(
        "click",
        resetAccountForm
    );

    elements.exportAccounts.addEventListener(
        "click",
        exportAccounts
    );

    elements.clearAccounts.addEventListener(
        "click",
        clearAccounts
    );

    if (elements.accountSearch) {

        elements.accountSearch.addEventListener(
            "input",
            renderAccounts
        );

    }

    elements.vaultLockBtn.addEventListener(
        "click",
        lockVault
    );

    elements.backupVault.addEventListener(
        "click",
        backupVault
    );

    elements.restoreVault.addEventListener(
        "click",
        () => elements.restoreVaultInput.click()
    );

    elements.restoreVaultInput.addEventListener(
        "change",
        event => restoreVaultFromFile(event.target.files[0])
    );

    elements.modeChars.addEventListener("click", () => setGeneratorMode("chars"));

    elements.modePassphrase.addEventListener("click", () => setGeneratorMode("passphrase"));

    elements.wordCount.addEventListener("input", updateWordCount);

    [elements.wordSeparator, elements.wordCapitalize, elements.wordNumber].forEach(control => {

        control.addEventListener("change", generatePassword);

    });

    elements.changeVaultPassword.addEventListener("click", changeVaultPassword);

    updateStorageStatus();

    elements.unlockVaultBtn.addEventListener(
        "click",
        () => { unlockVault(); }
    );

    elements.resetVault.addEventListener(
        "click",
        resetVault
    );

    elements.saveGeneratedBtn.addEventListener(
        "click",
        saveGeneratedAccount
    );

    ["pointerdown", "keydown"].forEach(eventName => {

        document.addEventListener(eventName, resetVaultAutoLock, { passive: true });

    });

    // Quick guide.

    elements.guideBtn.addEventListener(
        "click",
        openGuide
    );

    elements.closeGuide.addEventListener(
        "click",
        closeGuide
    );

    elements.guideDone.addEventListener(
        "click",
        closeGuide
    );

    // Generate initial password.

    generatePassword();

    // Register service worker for offline PWA support.

    if ("serviceWorker" in navigator) {

        try {

            await navigator.serviceWorker.register("./service-worker.js");

            console.info("Service worker registered.");

        } catch (error) {

            console.error("Service worker registration failed:", error);

        }

    }

    console.info(`VaultKey v${APP_VERSION} initialized successfully.`);

}
/* START APPLICATION */

if (document.readyState === "loading") {

    document.addEventListener(
        "DOMContentLoaded",
        () => {

            initializeVaultKey();

        }

    );

} else {

    initializeVaultKey();

}

