
"use strict";

/* =========================================
   VAULTKEY v1.3
   PART 1 — CONFIGURATION AND SECURITY
========================================= */

const MIN_LENGTH = 12;
const MAX_LENGTH = 32;
const MIN_CATEGORY = 2;
const MAX_CATEGORY = 32;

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

let accounts = [];

let editingAccountId = null;

let deferredPrompt = null;

let installBannerShown = false;

/* DOM ELEMENTS */

const $ = id => document.getElementById(id);

const elements = {
    password: $("password"),
    copyBtn: $("copyBtn"),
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
    accountList: $("accountList"),
    accountTotal: $("accountTotal"),
    accountSubmit: $("accountSubmit"),
    cancelEdit: $("cancelEdit"),

    exportAccounts: $("exportAccounts"),
    clearAccounts: $("clearAccounts"),

    exportFormat: $("exportFormat"),

    guideBtn: $("guideBtn"),
    guideModal: $("guideModal"),
    closeGuide: $("closeGuide"),
    guideDone: $("guideDone"),

    installBanner: $("installBanner"),
    installBtn: $("installBtn"),
    installLaterBtn: $("installLaterBtn"),
    installCloseBtn: $("installCloseBtn")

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


/* CATEGORY TOTAL */

function getTotalRequired() {

    return Object.values(counts).reduce(
        (total, value) => total + value,
        0
    );
}


/* =========================================
   VAULTKEY v1.3
   PART 2 — PASSWORD GENERATOR
========================================= */

/* PASSWORD GENERATION */

function generatePassword() {

    if (
        !window.crypto ||
        !crypto.getRandomValues
    ) {
        alert(
            "Secure generation requires HTTPS or localhost."
        );
        return;
    }

    if (getTotalRequired() > passwordLength) {
        alert("Character requirements exceed password length.");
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

        elements.password.textContent = currentPassword;

        updateLengthRating();

        elements.copyBtn.textContent = "▣ Copy";

    } catch (error) {

        console.error("Generation error:", error);

        alert("Password generation failed.");
    }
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


/* PASSWORD LENGTH RATING */

function updateLengthRating() {

    let rating;
    let percentage;
    let color;

    if (currentPassword.length < 16) {

        rating = "GOOD";
        percentage = 35;
        color = "#fbbf24";

    } else if (currentPassword.length < 24) {

        rating = "STRONG";
        percentage = 70;
        color = "#34d399";

    } else {

        rating = "VERY STRONG";
        percentage = 100;
        color = "#22d3ee";
    }

    elements.strengthText.textContent = rating;

    elements.strengthText.style.color = color;

    elements.strengthFill.style.width =
        percentage + "%";

    elements.strengthFill.style.background = color;
}


/* COPY PASSWORD */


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

        elements.copyBtn.textContent = "✓ Copied!";

    } catch (error) {

        console.error("Clipboard error:", error);

        alert("Unable to copy password. Please copy manually.");

    } finally {

        setTimeout(() => {
            elements.copyBtn.textContent = "▣ Copy";
        }, 2000);
    }
}


/* =========================================
   VAULTKEY v1.3
   PART 3 — ACCOUNT ORGANIZER
========================================= */

/* LOAD ACCOUNTS */

function loadAccounts() {

    try {

        const stored = localStorage.getItem(STORAGE_KEY);

        if (!stored) {
            accounts = [];
            return;
        }

        const parsed = JSON.parse(stored);

        if (!Array.isArray(parsed)) {
            throw new Error("Invalid account data.");
        }

        accounts = parsed
            .filter(account =>
                account &&
                typeof account.id === "string" &&
                typeof account.name === "string" &&
                typeof account.username === "string"
            )
            .map(account => ({
                id: account.id,
                name: account.name.slice(0, 60),
                username: account.username.slice(0, 120)
            }));

    } catch (error) {

        console.error("Account loading error:", error);

        accounts = [];

        alert("Unable to read saved account data.");
    }
}


/* SAVE ACCOUNTS */

function saveAccounts() {

    try {

        const safeAccounts = accounts.map(account => ({
            id: account.id,
            name: account.name,
            username: account.username
        }));

        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(safeAccounts)
        );

        return true;

    } catch (error) {

        console.error("Account saving error:", error);

        alert("Unable to save accounts. Check browser storage.");

        return false;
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

function handleAccountSubmit(event) {

    event.preventDefault();

    const name = elements.accountName.value.trim();

    const username = elements.accountUsername.value.trim();

    if (!name) {
        alert("Please enter an app or service name.");
        return;
    }

    if (
        name.length > 60 ||
        username.length > 120
    ) {
        alert("Please check the maximum field lengths.");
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

    } else {

        accounts.push({
            id: createAccountId(),
            name,
            username
        });
    }

    if (!saveAccounts()) {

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

    elements.accountTotal.textContent =
        `${accounts.length} account${accounts.length === 1 ? "" : "s"}`;

    if (accounts.length === 0) {

        const empty = document.createElement("div");

        empty.className = "empty-accounts";

        empty.textContent =
            "No accounts saved yet. Add your first account above.";

        elements.accountList.appendChild(empty);

        return;
    }

    accounts.forEach(account => {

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

        buttons.append(editButton, deleteButton);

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

    elements.accountSubmit.textContent = "Save changes";

    elements.cancelEdit.hidden = false;

    elements.accountName.focus();
}


/* DELETE ACCOUNT */

function deleteAccount(id) {

    const account = accounts.find(
        item => item.id === id
    );

    if (!account) {
        return;
    }

    if (!confirm(`Delete "${account.name}"?`)) {
        return;
    }

    const previousAccounts = accounts;

    accounts = accounts.filter(
        item => item.id !== id
    );

    if (!saveAccounts()) {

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
    });
}


/* EXPORT ACCOUNTS (TXT / PDF) */

function exportAccounts() {

    if (accounts.length === 0) {

        alert("There are no accounts to export.");

        return;
    }

    const format = elements.exportFormat.value;
    const exportedAt = new Date().toISOString();

    const exportData = {
        application: "VaultKey",
        version: "1.3",
        exportedAt,

        notice:
            "Account names and usernames only. No passwords stored.",

        accounts: accounts.map(account => ({
            name: account.name,
            username: account.username,
            password: ""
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
        lines.push(`  Password: ${"_".repeat(23)}`);
        lines.push("");
    });

    downloadBlob(
        new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" }),
        "vaultkey-accounts.txt"
    );
}

/* EXPORT AS PDF (native browser print) */

function exportAsPdf(data) {

    const printContainer = document.createElement("div");

    printContainer.id = "print-export";
    printContainer.style.position = "fixed";
    printContainer.style.top = "0";
    printContainer.style.left = "0";
    printContainer.style.width = "100%";
    printContainer.style.height = "100%";
    printContainer.style.background = "#fff";
    printContainer.style.color = "#000";
    printContainer.style.zIndex = "9999";
    printContainer.style.padding = "20px";
    printContainer.style.boxSizing = "border-box";

    const content = document.createElement("div");

    content.style.fontFamily = "sans-serif";
    content.style.lineHeight = "1.5";

    const title = document.createElement("h1");

    title.textContent = "VaultKey - Account Export";
    title.style.marginBottom = "12px";
    content.appendChild(title);

    const meta = [
        `Application: ${data.application}`,
        `Version: ${data.version}`,
        `Exported: ${data.exportedAt}`,
        `Notice: ${data.notice}`
    ];

    meta.forEach(text => {

        const line = document.createElement("p");

        line.textContent = text;
        line.style.margin = "4px 0";
        content.appendChild(line);
    });

    const separator = document.createElement("hr");

    separator.style.margin = "16px 0";
    content.appendChild(separator);

    data.accounts.forEach((account, index) => {

        const block = document.createElement("div");

        block.style.marginBottom = "14px";
        block.style.borderBottom = "1px solid #ccc";
        block.style.paddingBottom = "8px";

        const head = document.createElement("strong");

        head.textContent = `Account ${index + 1}:`;
        block.appendChild(head);

        [
            `Name: ${account.name}`,
            `Username: ${account.username}`,
            `Password: ${"_".repeat(23)}`
        ].forEach(text => {

            const line = document.createElement("p");

            line.textContent = text;
            line.style.margin = "4px 0";
            block.appendChild(line);
        });

        content.appendChild(block);
    });

    printContainer.appendChild(content);

    document.body.appendChild(printContainer);

    const beforePrint = () => {

        document.body.style.overflow = "hidden";

        document.querySelectorAll("body > *").forEach(el => {

            if (el !== printContainer) {

                el.style.display = "none";
            }
        });
    };

    const afterPrint = () => {

        document.body.removeChild(printContainer);

        document.body.style.overflow = "";

        document.querySelectorAll("body > *").forEach(el => {

            el.style.display = "";
        });
    };

    window.addEventListener("beforeprint", beforePrint);

    window.addEventListener("afterprint", afterPrint);

    window.print();

    window.removeEventListener("beforeprint", beforePrint);

    window.removeEventListener("afterprint", afterPrint);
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

function clearAccounts() {

    if (accounts.length === 0) {
        return;
    }

    if (!confirm(
        "Delete ALL saved account names and usernames? This cannot be undone."
    )) {
        return;
    }

    const previousAccounts = accounts;

    accounts = [];

    if (!saveAccounts()) {

        accounts = previousAccounts;

        renderAccounts();

        return;
    }

    resetAccountForm();

    renderAccounts();
}



/* =========================================
   VAULTKEY v1.3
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


/* INSTALL BANNER (PWA) */

function isPWAInstalled() {

    return window.matchMedia("(display-mode: standalone)").matches;

}

function hideInstallBanner() {

    if (elements.installBanner) {

        elements.installBanner.hidden = true;

    }

    installBannerShown = true;

}

function showInstallBanner() {

    if (installBannerShown) {

        return;

    }

    if (sessionStorage.getItem("vaultkey_install_dismissed")) {

        return;

    }

    if (isPWAInstalled()) {

        return;

    }

    if (!deferredPrompt) {

        return;

    }

    installBannerShown = true;

    elements.installBanner.hidden = false;

}

function installPWA() {

    if (!deferredPrompt) {

        return;

    }

    deferredPrompt.prompt();

    deferredPrompt.userChoice.then(choice => {

        if (choice.outcome === "accepted") {

            console.info("PWA installed.");

        }

        deferredPrompt = null;

        hideInstallBanner();

    });

}

function dismissInstallLater() {

    sessionStorage.setItem("vaultkey_install_dismissed", "true");

    hideInstallBanner();

}


/* INITIALIZE APPLICATION */

function initializeVaultKey() {

    // Check required HTML elements.
    if (!checkElements()) {

        return;

    }

    // Capture install prompt event (PWA).

    window.addEventListener("beforeinstallprompt", event => {

        event.preventDefault();

        deferredPrompt = event;

    });

    // Hide banner if app was already installed via address bar.

    window.addEventListener("appinstalled", () => {

        deferredPrompt = null;

        hideInstallBanner();

    });

    // Load saved account labels.
    loadAccounts();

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

    // Install banner actions.

    elements.installBtn.addEventListener("click", installPWA);

    elements.installLaterBtn.addEventListener("click", dismissInstallLater);

    elements.installCloseBtn.addEventListener("click", dismissInstallLater);

    // Show install banner once per session after 5 seconds.

    setTimeout(() => {

        showInstallBanner();

    }, 5000);

    // Generate initial password.

    generatePassword();

    console.info("VaultKey v1.3 initialized successfully.");
}


/* START APPLICATION */

if (document.readyState === "loading") {

    document.addEventListener(
        "DOMContentLoaded",
        initializeVaultKey
    );

} else {

    initializeVaultKey();
}

