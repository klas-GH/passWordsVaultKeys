"use strict";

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

    if (!(await ensureStorageAvailable())) {

        return;

    }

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

    updateBackupStatus();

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

        const meta = document.createElement("div");

        meta.className = "saved-account-meta";

        meta.append(username);

        info.append(name, meta);

        const href = safeUrl(account.url);

        if (href) {

            const link = document.createElement("a");

            link.className = "saved-account-link";
            link.href = href;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = new URL(href).hostname;

            meta.append(link);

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

async function exportAccounts() {

    if (vaultLocked) {

        await appAlert("Vault locked", "Unlock the vault before exporting accounts.");

        return;

    }


    if (accounts.length === 0) {

        appAlert("Nothing to export", "There are no accounts to export.");

        return;    }

    const format = elements.exportFormat.value;

    if (accounts.some(account => account.password)) {

        const proceed = await appConfirm(
            "Plain-text export",
            "This file will contain your passwords UNENCRYPTED. Anyone who gets it can read them. Use Backup vault for an encrypted copy. Continue?",
            "Export anyway",
            "Cancel"
        );

        if (!proceed) {

            return;

        }

    }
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
    } else if (format === "csv") {
        exportAsCsv(exportData);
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

    if (vaultLocked) {

        await appAlert("Vault locked", "Unlock the vault before clearing accounts.");

        return;

    }

    if (accounts.length === 0) {
        return;
    }

    if (!(await appConfirm(
        "Delete all accounts",
        "Delete ALL saved accounts, including usernames and saved passwords? The (empty) vault stays. This cannot be undone."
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

    // A plain-text export view must not stay on screen after locking.
    const exportView = document.getElementById("print-export");

    if (exportView) {

        exportView.remove();

    }

    document.body.classList.remove("printing");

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

/* BACKUP REMINDER (only the date of the last backup download is remembered) */

function getLastBackupTime() {

    try {

        const time = Date.parse(localStorage.getItem(BACKUP_KEY) || "");

        return Number.isFinite(time) ? time : null;

    } catch {

        return null;

    }

}

function recordBackup() {

    try {

        localStorage.setItem(BACKUP_KEY, new Date().toISOString());

    } catch {

        // Storage unavailable: the reminder simply keeps showing.

    }

    updateBackupStatus();

}

function updateBackupStatus() {

    if (!elements.backupStatus || !elements.backupBadge) {

        return;

    }

    const last = getLastBackupTime();

    const days = last === null
        ? null
        : Math.max(0, Math.floor((Date.now() - last) / 86400000));

    // A locked vault always has data in it, even though the list is hidden.
    const hasData = accounts.length > 0 || vaultLocked;

    const due = hasData && (days === null || days >= BACKUP_REMINDER_DAYS);

    const age = days === null
        ? "never"
        : days === 0
            ? "today"
            : days === 1
                ? "yesterday"
                : `${days} days ago`;

    elements.backupStatus.textContent =
        `Last backup: ${age}`;

    elements.backupStatus.classList.toggle("due", due);

    elements.backupBadge.classList.toggle("hidden", !due);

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

        recordBackup();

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

        if (!isValidVaultBlob(backup.encryptedVault)) {

            throw new Error("Invalid VaultKey backup.");

        }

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
