"use strict";

/* =========================================
   VAULTKEY v2.0.0
   CSV IMPORT / EXPORT
   Import understands Chrome, Bitwarden, 1Password and LastPass
   style headers. Export writes name,url,username,password,note.
========================================= */

const CSV_MAX_BYTES = 2 * 1024 * 1024;
const CSV_MAX_ROWS = 5000;

const CSV_COLUMN_ALIASES = {
    name: ["name", "title", "account", "site", "service", "website name"],
    username: ["username", "login_username", "user name", "user", "login", "email", "login name"],
    password: ["password", "login_password", "pass"],
    url: ["url", "login_uri", "website", "web site", "uri", "address"],
    notes: ["note", "notes", "extra", "comments", "comment"]
};


/* PARSING */

function detectCsvDelimiter(text) {

    const firstLine = text.split(/\r?\n/, 1)[0] || "";

    let best = ",";

    let bestCount = 0;

    for (const delimiter of [",", ";", "\t"]) {

        const count = firstLine.split(delimiter).length - 1;

        if (count > bestCount) {

            best = delimiter;

            bestCount = count;

        }

    }

    return best;

}

function parseCsv(text, delimiter) {

    if (text.charCodeAt(0) === 0xFEFF) {

        text = text.slice(1);

    }

    delimiter = delimiter || detectCsvDelimiter(text);

    const rows = [];

    let row = [];

    let field = "";

    let inQuotes = false;

    let i = 0;

    while (i < text.length) {

        const ch = text[i];

        if (inQuotes) {

            if (ch === '"') {

                if (text[i + 1] === '"') {

                    field += '"';

                    i += 2;

                    continue;

                }

                inQuotes = false;

                i++;

                continue;

            }

            field += ch;

            i++;

            continue;

        }

        if (ch === '"' && field === "") {

            inQuotes = true;

            i++;

            continue;

        }

        if (ch === delimiter) {

            row.push(field);

            field = "";

            i++;

            continue;

        }

        if (ch === "\r" || ch === "\n") {

            if (ch === "\r" && text[i + 1] === "\n") {

                i++;

            }

            row.push(field);

            rows.push(row);

            row = [];

            field = "";

            i++;

            continue;

        }

        field += ch;

        i++;

    }

    if (inQuotes) {

        throw new Error("Unterminated quoted field.");

    }

    if (field !== "" || row.length) {

        row.push(field);

        rows.push(row);

    }

    return rows.filter(cells => cells.some(cell => cell.trim() !== ""));

}


/* MAPPING ROWS TO ACCOUNTS */

function findCsvColumn(headers, aliases) {

    for (const alias of aliases) {

        const index = headers.indexOf(alias);

        if (index !== -1) {

            return index;

        }

    }

    return -1;

}

function accountDuplicateKey(account) {

    return [account.name, account.username, account.url || ""]
        .map(value => String(value).trim().toLowerCase())
        .join("\u0000");

}

// Export prefixes risky cells with an apostrophe; import removes it again.
function removeFormulaGuard(value) {

    return value.replace(/^'(?=[=+\-@\t\r])/, "");

}

function mapCsvAccounts(rows, existingAccounts = []) {

    if (rows.length < 2) {

        throw new Error("The CSV file has no data rows.");

    }

    if (rows.length - 1 > CSV_MAX_ROWS) {

        throw new Error(`The CSV file has more than ${CSV_MAX_ROWS} rows.`);

    }

    const headers = rows[0].map(header => header.trim().toLowerCase());

    const column = {};

    for (const [field, aliases] of Object.entries(CSV_COLUMN_ALIASES)) {

        column[field] = findCsvColumn(headers, aliases);

    }

    if (Object.values(column).every(index => index === -1)) {

        throw new Error("Unrecognized CSV header. Expected columns such as name, url, username, password, notes.");

    }

    const typeColumn = findCsvColumn(headers, ["type"]);

    const seen = new Set(existingAccounts.map(accountDuplicateKey));

    const result = { accounts: [], duplicates: 0, invalid: 0, tooLong: 0, truncated: 0 };

    const cell = (row, index) => index === -1 ? "" : String(row[index] || "").trim();

    for (const row of rows.slice(1)) {

        const type = cell(row, typeColumn).toLowerCase();

        if (type === "card" || type === "identity") {

            result.invalid++;

            continue;

        }

        let name = removeFormulaGuard(cell(row, column.name));

        const username = removeFormulaGuard(cell(row, column.username));

        const password = cell(row, column.password);

        let notes = removeFormulaGuard(cell(row, column.notes));

        let url = removeFormulaGuard(cell(row, column.url).split(/[\r\n]/)[0].trim());

        if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) {

            url = "https://" + url;

        }

        if (url && (url.length > 300 || !safeUrl(url))) {

            url = "";

        }

        if (!name) {

            name = url ? new URL(safeUrl(url)).hostname : username;

        }

        if (!name) {

            result.invalid++;

            continue;

        }

        // Never truncate credentials: a shortened password would be wrong.
        if (username.length > 120 || password.length > 200) {

            result.tooLong++;

            continue;

        }

        if (name.length > 60) {

            name = name.slice(0, 60);

            result.truncated++;

        }

        if (notes.length > 1000) {

            notes = notes.slice(0, 1000);

            result.truncated++;

        }

        const account = { id: createAccountId(), name, username, password, url, notes };

        const key = accountDuplicateKey(account);

        if (seen.has(key)) {

            result.duplicates++;

            continue;

        }

        seen.add(key);

        result.accounts.push(account);

    }

    return result;

}


/* EXPORT */

function csvCell(value, guardFormula) {

    let text = String(value === undefined || value === null ? "" : value);

    // Stop spreadsheets from running imported text as a formula.
    if (guardFormula && /^[=+\-@\t\r]/.test(text)) {

        text = "'" + text;

    }

    return /[",\r\n]/.test(text)
        ? '"' + text.replace(/"/g, '""') + '"'
        : text;

}

function buildCsv(list) {

    const lines = ["name,url,username,password,note"];

    list.forEach(account => {

        lines.push([
            csvCell(account.name, true),
            csvCell(account.url, true),
            csvCell(account.username, true),
            csvCell(account.password, false),
            csvCell(account.notes, true)
        ].join(","));

    });

    return lines.join("\r\n") + "\r\n";

}

function exportAsCsv(data) {

    downloadBlob(
        new Blob(["\uFEFF" + buildCsv(data.accounts)], { type: "text/csv;charset=utf-8" }),
        "vaultkey-accounts.csv"
    );

}


/* IMPORT */

async function importCsvFromFile(file) {

    if (!file) {

        return;

    }

    if (!(await ensureStorageAvailable())) {

        elements.importCsvInput.value = "";

        return;

    }

    try {

        if (file.size > CSV_MAX_BYTES) {

            await appAlert("File too large", "CSV files up to 2 MB can be imported.");

            return;

        }

        let rows;

        try {

            rows = parseCsv(await file.text());

        } catch (error) {

            await appAlert("Import error", error.message || "This file is not a valid CSV file.");

            return;

        }

        if (!(await unlockVaultBeforeAccountChange())) {

            return;

        }

        let result;

        try {

            result = mapCsvAccounts(rows, accounts);

        } catch (error) {

            await appAlert("Import error", error.message);

            return;

        }

        const notes = [];

        if (result.duplicates) {

            notes.push(`${result.duplicates} duplicate${result.duplicates === 1 ? "" : "s"} skipped`);

        }

        if (result.invalid) {

            notes.push(`${result.invalid} row${result.invalid === 1 ? "" : "s"} without a usable name skipped`);

        }

        if (result.tooLong) {

            notes.push(`${result.tooLong} row${result.tooLong === 1 ? "" : "s"} with a username/password over the length limit skipped`);

        }

        if (result.truncated) {

            notes.push(`${result.truncated} long name/notes field${result.truncated === 1 ? "" : "s"} shortened`);

        }

        if (result.accounts.length === 0) {

            await appAlert("Nothing to import", notes.length ? notes.join("; ") + "." : "No new accounts were found.");

            return;

        }

        const proceed = await appConfirm(
            "Import accounts",
            `Import ${result.accounts.length} account${result.accounts.length === 1 ? "" : "s"} into the vault?` +
            (notes.length ? ` (${notes.join("; ")}.)` : "") +
            " CSV files hold passwords in plain text: delete the file once the import is done.",
            "Import",
            "Cancel"
        );

        if (!proceed) {

            return;

        }

        const previousAccounts = accounts.map(account => ({ ...account }));

        accounts.push(...result.accounts);

        if (!(await saveAccounts())) {

            accounts = previousAccounts;

            renderAccounts();

            return;

        }

        renderAccounts();

        await appAlert(
            "Import complete",
            `${result.accounts.length} account${result.accounts.length === 1 ? "" : "s"} imported into the encrypted vault.`
        );

    } catch (error) {

        console.error("CSV import error:", error);

        await appAlert("Import error", "Unable to import this file.");

    } finally {

        elements.importCsvInput.value = "";

    }

}
