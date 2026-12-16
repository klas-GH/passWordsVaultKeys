"use strict";

/* =========================================
   VAULTKEY v2.0.0
   THEME (system / dark / light)
   Only the theme choice is kept in localStorage; it is not secret.
========================================= */

const THEME_KEY = "vaultkey_theme";

// Dark unless the user picks something else in Settings → Appearance.
const DEFAULT_THEME = "dark";

function getThemePreference() {

    try {

        const stored = localStorage.getItem(THEME_KEY);

        return stored === "light" || stored === "dark" || stored === "auto"
            ? stored
            : DEFAULT_THEME;

    } catch {

        return DEFAULT_THEME;

    }

}

function resolveTheme(preference) {

    if (preference === "light" || preference === "dark") {

        return preference;

    }

    try {

        return window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches
            ? "light"
            : "dark";

    } catch {

        return "dark";

    }

}

function applyTheme(preference) {

    const theme = resolveTheme(preference);

    document.documentElement.dataset.theme = theme;

    const meta = document.querySelector('meta[name="theme-color"]');

    if (meta) {

        meta.setAttribute("content", theme === "light" ? "#e2e8f0" : "#080d18");

    }

    return theme;

}

function setThemePreference(preference) {

    const value = preference === "light" || preference === "auto" ? preference : "dark";

    try {

        localStorage.setItem(THEME_KEY, value);

    } catch {

        // Storage unavailable: the theme still applies for this session.

    }

    return applyTheme(value);

}

function initializeTheme() {

    elements.themeSelect.value = getThemePreference();

    elements.themeSelect.addEventListener("change", () => {

        setThemePreference(elements.themeSelect.value);

    });

    try {

        const query = window.matchMedia("(prefers-color-scheme: light)");

        query.addEventListener("change", () => {

            if (getThemePreference() === "auto") {

                applyTheme("auto");

            }

        });

    } catch {

        // matchMedia unavailable.

    }

}

// Apply immediately so the first paint already uses the saved theme.
applyTheme(getThemePreference());
