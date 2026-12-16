"use strict";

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

        color = "var(--rate-weak)";

    } else if (entropyBits < 60) {

        rating = "FAIR";

        percentage = 40;

        color = "var(--rate-fair)";

    } else if (entropyBits < 80) {

        rating = "GOOD";

        percentage = 60;

        color = "var(--rate-good)";

    } else if (entropyBits < 120) {

        rating = "STRONG";

        percentage = 85;

        color = "var(--rate-strong)";

    } else {

        rating = "EXCELLENT";

        percentage = 100;

        color = "var(--rate-excellent)";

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
