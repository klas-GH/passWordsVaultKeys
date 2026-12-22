
"use strict";

/* =========================================
   VAULTKEY v2.1.2
   PART 1 — CONFIGURATION AND SECURITY
========================================= */

const APP_VERSION = "2.1.2";

// True when VaultKey is loaded inside another page (iframe). GitHub Pages cannot send
// frame-ancestors headers, so the app refuses to run framed (clickjacking protection).
const APP_FRAMED = (() => {

    try {

        return window.top !== window.self;

    } catch {

        return true;

    }

})();
const MIN_LENGTH = 12;
const MAX_LENGTH = 32;
const MIN_CATEGORY = 2;
const MAX_CATEGORY = 32;
const VAULT_PBKDF2_ITERATIONS = 600000;
const LEGACY_PBKDF2_ITERATIONS = 100000;

// Accepted range for the iteration count stored in a vault file (protects against crafted files).
const VAULT_MIN_ITERATIONS = 100000;
const VAULT_MAX_ITERATIONS = 10000000;
const VAULT_MIN_DISTINCT_CHARS = 6;
const VAULT_AUTO_LOCK_MS = 10 * 60 * 1000;
const CLIPBOARD_AUTO_CLEAR_MS = 30 * 1000;

// Date of the last backup download (not secret) and when to nag.
const BACKUP_KEY = "vaultkey_last_backup";
const BACKUP_REMINDER_DAYS = 30;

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

// True when the browser's storage could not be read (for example some private-browsing modes).
// While true, nothing is saved, so an unreadable vault can never be overwritten.
let storageProblem = false;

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
    backupStatus: $("backupStatus"),
    backupBadge: $("backupBadge"),

    importCsv: $("importCsv"),
    importCsvInput: $("importCsvInput"),
    themeSelect: $("themeSelect"),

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
