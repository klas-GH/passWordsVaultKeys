
'use strict';

// Character pools
const pools = {
    small: 'abcdefghijklmnopqrstuvwxyz',
    big: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    digits: '0123456789',
    symbols: '!@#$%^&*()_+-=[]{}|;:,.<>?/~`'
};

const allChars = Object.values(pools).join('');

// Application state
const state = {
    length: 16,
    counts: {
        small: 2,
        big: 2,
        digits: 2,
        symbols: 2
    }
};

// DOM elements
const passwordEl = document.getElementById('password');
const lengthInput = document.getElementById('length');
const lengthValue = document.getElementById('lengthValue');
const totalLabel = document.getElementById('totalLabel');
const requirementsInfo = document.getElementById('requirementsInfo');
const copyBtn = document.getElementById('copyBtn');

const countElements = {
    small: document.getElementById('smallCount'),
    big: document.getElementById('bigCount'),
    digits: document.getElementById('digitsCount'),
    symbols: document.getElementById('symbolsCount')
};

// Cryptographically secure random integer: 0 to max - 1
function secureRandom(max) {
    if (!Number.isInteger(max) || max < 1 || max > 0x100000000) {
        throw new RangeError('Invalid random range');
    }

    const range = 0x100000000;
    const limit = Math.floor(range / max) * max;
    const array = new Uint32Array(1);

    do {
        crypto.getRandomValues(array);
    } while (array[0] >= limit);

    return array[0] % max;
}

function randomChar(pool) {
    return pool[secureRandom(pool.length)];
}

// Total required characters
function getTotalRequired() {
    return Object.values(state.counts)
        .reduce((sum, count) => sum + count, 0);
}

// Adjust requirements when password length decreases
function normalizeCounts() {
    let excess = getTotalRequired() - state.length;

    const types = Object.keys(state.counts);

    // Remove extra characters while preserving minimum 2
    for (let i = types.length - 1; i >= 0 && excess > 0; i--) {
        const type = types[i];
        const available = state.counts[type] - 2;
        const reduction = Math.min(available, excess);

        state.counts[type] -= reduction;
        excess -= reduction;
    }
}

// Update the interface
function updateUI() {
    lengthValue.textContent = state.length;
    lengthInput.value = state.length;

    const total = getTotalRequired();

    totalLabel.textContent = `${total} / ${state.length}`;

    Object.keys(state.counts).forEach(type => {
        countElements[type].textContent = state.counts[type];
    });

    // Enable / disable +/- buttons
    document.querySelectorAll('.counter-btn').forEach(button => {
        const type = button.dataset.type;
        const delta = Number(button.dataset.delta);

        const next = state.counts[type] + delta;

        button.disabled =
            next < 2 ||
            next > 32 ||
            (delta > 0 && total >= state.length);
    });

    const remaining = state.length - total;

    requirementsInfo.textContent =
        `${total} required · ${remaining} additional random character${remaining === 1 ? '' : 's'}`;
}

// Change individual category counts
function changeCount(type, delta) {
    if (!Object.hasOwn(state.counts, type)) return;

    const next = state.counts[type] + delta;

    if (next < 2 || next > 32) return;

    if (delta > 0 && getTotalRequired() >= state.length) {
        return;
    }

    state.counts[type] = next;

    updateUI();
    generatePassword();
}

// Generate password
function generatePassword() {
    const chars = [];

    // Guarantee requested minimums
    Object.keys(state.counts).forEach(type => {
        for (let i = 0; i < state.counts[type]; i++) {
            chars.push(randomChar(pools[type]));
        }
    });

    // Fill remaining positions
    while (chars.length < state.length) {
        chars.push(randomChar(allChars));
    }

    // Secure Fisher-Yates shuffle
    for (let i = chars.length - 1; i > 0; i--) {
        const j = secureRandom(i + 1);

        [chars[i], chars[j]] = [chars[j], chars[i]];
    }

    passwordEl.textContent = chars.join('');

    copyBtn.innerHTML = '<span>▣</span> Copy';

    updateStrength();
}

// Approximate strength indicator
function updateStrength() {
    const length = state.length;

    let score;
    let label;
    let color;

    if (length < 16) {
        score = 65;
        label = 'GOOD';
        color = '#fbbf24';
    } else if (length < 24) {
        score = 82;
        label = 'STRONG';
        color = '#34d399';
    } else {
        score = 100;
        label = 'VERY STRONG';
        color = '#22d3ee';
    }

    document.getElementById('strengthText').textContent = label;

    const fill = document.getElementById('strengthFill');
    fill.style.width = `${score}%`;
    fill.style.background = color;
}

// Password length slider
lengthInput.addEventListener('input', () => {
    state.length = Number(lengthInput.value);

    normalizeCounts();
    updateUI();
    generatePassword();
});

// Category +/- buttons
document.querySelectorAll('.counter-btn').forEach(button => {
    button.addEventListener('click', () => {
        changeCount(
            button.dataset.type,
            Number(button.dataset.delta)
        );
    });
});

// Generate button
document.getElementById('generateBtn').addEventListener(
    'click',
    generatePassword
);

// Refresh button
document.getElementById('refreshBtn').addEventListener(
    'click',
    generatePassword
);

// Copy password
copyBtn.addEventListener('click', async () => {
    const password = passwordEl.textContent;

    try {
        await navigator.clipboard.writeText(password);

        copyBtn.innerHTML = '<span>✓</span> Copied!';

        setTimeout(() => {
            copyBtn.innerHTML = '<span>▣</span> Copy';
        }, 1800);

    } catch (error) {
        copyBtn.textContent = 'Copy unavailable';
    }
});

// Initial setup
updateUI();
generatePassword();


/* =========================================
   ACCOUNT ORGANIZER
   Saves account names and usernames ONLY.
========================================= */

const ACCOUNT_STORAGE_KEY = 'vaultkey_accounts_v1';

let editingAccountId = null;

// DOM elements
const accountForm = document.getElementById('accountForm');
const accountName = document.getElementById('accountName');
const accountUsername = document.getElementById('accountUsername');
const accountList = document.getElementById('accountList');
const accountTotal = document.getElementById('accountTotal');
const accountSubmit = document.getElementById('accountSubmit');
const cancelEdit = document.getElementById('cancelEdit');

// Load and validate stored account data
function loadAccounts() {
    try {
        const data = JSON.parse(
            localStorage.getItem(ACCOUNT_STORAGE_KEY) || '[]'
        );

        if (!Array.isArray(data)) return [];

        return data.filter(item =>
            item &&
            typeof item.id === 'string' &&
            typeof item.name === 'string' &&
            typeof item.username === 'string'
        ).map(item => ({
            id: item.id,
            name: item.name.slice(0, 60),
            username: item.username.slice(0, 120)
        }));

    } catch {
        return [];
    }
}

// Save only explicitly allowed fields
function saveAccounts(accounts) {
    const safeData = accounts.map(item => ({
        id: item.id,
        name: item.name,
        username: item.username
    }));

    try {
        localStorage.setItem(
            ACCOUNT_STORAGE_KEY,
            JSON.stringify(safeData)
        );
        return true;
    } catch (error) {
        alert('Unable to save account data in this browser.');
        return false;
    }
}

// Reset form
function resetAccountForm() {
    accountForm.reset();
    editingAccountId = null;

    accountSubmit.textContent = '+ Add account';
    cancelEdit.hidden = true;
}

// Add or update account
accountForm.addEventListener('submit', event => {
    event.preventDefault();

    const name = accountName.value.trim();
    const username = accountUsername.value.trim();

    if (!name) return;

    const accounts = loadAccounts();

    if (editingAccountId) {

        const account = accounts.find(
            item => item.id === editingAccountId
        );

        if (account) {
            account.name = name;
            account.username = username;
        }

    } else {

        accounts.push({
            id: crypto.randomUUID(),
            name,
            username
        });

    }

    if (!saveAccounts(accounts)) return;

	resetAccountForm();
	renderAccounts();
});

// Edit account
function editAccount(id) {
    const account = loadAccounts().find(
        item => item.id === id
    );

    if (!account) return;

    editingAccountId = id;

    accountName.value = account.name;
    accountUsername.value = account.username;

    accountSubmit.textContent = 'Save changes';
    cancelEdit.hidden = false;

    accountName.focus();
}

// Delete account
function deleteAccount(id) {
    if (!confirm('Delete this account label?')) return;

    const accounts = loadAccounts().filter(
        item => item.id !== id
    );

    saveAccounts(accounts);
    if (!saveAccounts(accounts)) return;

    if (editingAccountId === id) {
        resetAccountForm();
    }

    
    renderAccounts();
}

// Render accounts safely
function renderAccounts() {
    const accounts = loadAccounts();

    accountList.replaceChildren();

    accountTotal.textContent =
        `${accounts.length} account${accounts.length === 1 ? '' : 's'}`;

    if (!accounts.length) {
        const empty = document.createElement('div');

        empty.className = 'empty-accounts';
        empty.textContent = 'No accounts added yet.';

        accountList.appendChild(empty);
        return;
    }

    accounts.forEach(account => {

        const row = document.createElement('div');
        row.className = 'saved-account';

        const info = document.createElement('div');
        info.className = 'saved-account-info';

        const name = document.createElement('strong');
        name.textContent = account.name;

        const username = document.createElement('small');
        username.textContent =
            account.username || 'No username added';

        info.append(name, username);

        const buttons = document.createElement('div');
        buttons.className = 'account-buttons';

        const edit = document.createElement('button');
        edit.type = 'button';
        edit.textContent = 'Edit';
        edit.addEventListener('click', () => {
            editAccount(account.id);
        });

        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = '×';
        remove.className = 'delete-account';
        remove.setAttribute('aria-label', 'Delete ' + account.name);

        remove.addEventListener('click', () => {
            deleteAccount(account.id);
        });

        buttons.append(edit, remove);
        row.append(info, buttons);

        accountList.appendChild(row);
    });
}

// Cancel editing
cancelEdit.addEventListener('click', resetAccountForm);

// Export account list (no passwords)
document.getElementById('exportAccounts')
    .addEventListener('click', () => {

        const accounts = loadAccounts();

        const blob = new Blob(
            [JSON.stringify(accounts, null, 2)],
            { type: 'application/json' }
        );

        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');

        link.href = url;
        link.download = 'vaultkey-accounts.json';
        link.click();

        setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

// Clear all accounts
document.getElementById('clearAccounts')
    .addEventListener('click', () => {

        if (!loadAccounts().length) return;

        if (!confirm('Delete ALL saved account labels?')) return;

        localStorage.removeItem(ACCOUNT_STORAGE_KEY);

        resetAccountForm();
        renderAccounts();
    });

// Initial account list
renderAccounts();



/* =========================================
   VAULTKEY v1.3 — NAVIGATION
========================================= */

const tabButtons = document.querySelectorAll('.tab-btn');

const panels = document.querySelectorAll('.tab-panel');

function activateTab(panelId) {
    panels.forEach(panel => {
        const active = panel.id === panelId;

        panel.hidden = !active;
        panel.classList.toggle('active', active);
    });

    tabButtons.forEach(button => {
        const active = button.dataset.tab === panelId;

        button.classList.toggle('active', active);
        button.setAttribute('aria-selected', String(active));
    });
}

tabButtons.forEach(button => {
    button.addEventListener('click', () => {
        activateTab(button.dataset.tab);
    });
});

// Default tab
activateTab('generatorPanel');


/* =========================================
   QUICK GUIDE MODAL
========================================= */

const guideModal = document.getElementById('guideModal');

const guideBtn = document.getElementById('guideBtn');
const closeGuide = document.getElementById('closeGuide');
const guideDone = document.getElementById('guideDone');

function openGuide() {
    if (!guideModal.open) {
        guideModal.showModal();
    }
}

function hideGuide() {
    if (guideModal.open) {
        guideModal.close();
    }
}

guideBtn.addEventListener('click', openGuide);
closeGuide.addEventListener('click', hideGuide);
guideDone.addEventListener('click', hideGuide);

// Native dialog handles Escape automatically
// Clicking outside the dialog closes it
guideModal.addEventListener('click', event => {
    if (event.target === guideModal) {
        hideGuide();
    }
});

