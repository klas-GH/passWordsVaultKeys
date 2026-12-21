"use strict";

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

    if (APP_FRAMED) {

        const notice = document.createElement("p");

        notice.style.padding = "24px";

        notice.textContent =
            "For your safety, VaultKey does not run inside another page. Open it directly in its own browser tab.";

        document.body.replaceChildren(notice);

        return;

    }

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

    elements.importCsv.addEventListener("click", () => elements.importCsvInput.click());

    elements.importCsvInput.addEventListener(
        "change",
        event => importCsvFromFile(event.target.files[0])
    );

    initializeTheme();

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
