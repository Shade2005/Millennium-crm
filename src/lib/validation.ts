"use client";

import { useEffect, type RefObject } from "react";

/**
 * Light-dismiss fallback for browsers without native <dialog closedby="any"> (e.g. Safari).
 */
export function useDialogLightDismiss(
  dialogRef: RefObject<HTMLDialogElement | null>,
  open: boolean,
  onClose: () => void
) {
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [dialogRef, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => onClose();
    dialog.addEventListener("close", handleClose);

    // Fallback for browsers without closedby support
    const handleBackdropClick = (event: MouseEvent) => {
      if ("closedBy" in HTMLDialogElement.prototype) return;
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) {
        dialog.close();
      }
    };

    dialog.addEventListener("click", handleBackdropClick);
    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("click", handleBackdropClick);
    };
  }, [dialogRef, onClose]);
}

/**
 * Synchronizes aria-invalid and aria-describedby with :user-invalid on a form element,
 * plus one polite live region for screen-reader error announcements.
 */
export function useAriaValidationSync(
  formRef: RefObject<HTMLFormElement | null>,
  active: boolean = true
) {
  useEffect(() => {
    const form = formRef.current;
    if (!form || !active) return;

    const supportsUserInvalid =
      typeof CSS !== "undefined" && CSS.supports("selector(:user-invalid)");

    const announcer = document.createElement("div");
    announcer.setAttribute("aria-live", "polite");
    announcer.className = "visually-hidden";
    document.body.append(announcer);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const flagged = new WeakSet<Element>();
    const announced = new WeakSet<Element>();

    const linkError = (el: HTMLElement, shown: boolean) => {
      const errorId = el.dataset.error;
      if (!errorId) return;
      const ids = (el.getAttribute("aria-describedby") || "")
        .split(/\s+/)
        .filter((id) => id && id !== errorId);
      if (shown) ids.push(errorId);
      if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
      else el.removeAttribute("aria-describedby");
    };

    const syncField = (el: EventTarget | null, announce = false) => {
      if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) {
        return;
      }
      const isInvalid = supportsUserInvalid
        ? el.matches(":user-invalid")
        : !el.validity.valid && flagged.has(el);

      if (!supportsUserInvalid && flagged.has(el)) {
        el.classList.toggle("user-invalid-fallback", !el.validity.valid);
      }

      if (isInvalid) {
        if (announce && !announced.has(el)) {
          const errEl = el.dataset.error
            ? document.getElementById(el.dataset.error)
            : null;
          if (errEl) {
            clearTimeout(timer);
            timer = setTimeout(() => {
              announcer.textContent = errEl.textContent?.trim() || "";
            }, 400);
          }
          announced.add(el);
        }
        el.setAttribute("aria-invalid", "true");
        linkError(el, true);
        flagged.add(el);
      } else {
        el.setAttribute("aria-invalid", "false");
        linkError(el, false);
        announced.delete(el);
      }
    };

    form.querySelectorAll("input, select, textarea").forEach((el) => {
      el.setAttribute("aria-invalid", "false");
    });

    const onBlur = (e: Event) => {
      if (e.target instanceof HTMLElement) flagged.add(e.target);
      syncField(e.target, true);
    };
    const onInput = (e: Event) => syncField(e.target, false);
    const onInvalid = (e: Event) => {
      if (e.target instanceof HTMLElement) {
        flagged.add(e.target);
        announced.add(e.target);
      }
      syncField(e.target, false);
    };

    form.addEventListener("blur", onBlur, true);
    form.addEventListener("input", onInput, true);
    form.addEventListener("change", onBlur, true);
    form.addEventListener("invalid", onInvalid, true);

    return () => {
      clearTimeout(timer);
      announcer.remove();
      form.removeEventListener("blur", onBlur, true);
      form.removeEventListener("input", onInput, true);
      form.removeEventListener("change", onBlur, true);
      form.removeEventListener("invalid", onInvalid, true);
    };
  }, [formRef, active]);
}
