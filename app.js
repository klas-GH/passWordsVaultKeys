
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
