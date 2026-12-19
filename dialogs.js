"use strict";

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

        // Screen readers announce what the box is for.
        elements.appDialogInput.setAttribute("aria-label", message || title);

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
