import toast from "react-hot-toast";

export const redirectNotice = "aipq-admin-notice";

function activeToaster(parent = false) {
  const dialog = document.querySelectorAll<HTMLDialogElement>("dialog[open][data-notification-id]");
  return { toasterId: dialog[dialog.length - (parent ? 2 : 1)]?.dataset.notificationId };
}

export function notifyError(setError: (message: string) => void, message: string) {
  setError(message);
  toast.error(message, activeToaster());
}

export function notifyResult(message: string, success = true, parent = false) {
  if (success) toast.success(message, activeToaster(parent));
  else toast.error(message, activeToaster());
}

export function redirectWithNotice(path: string, message: string, successful = true) {
  try {
    sessionStorage.setItem(redirectNotice, JSON.stringify({ message, successful }));
  } catch {
    // Storage can be unavailable in restricted browser contexts.
  }
  window.location.replace(path);
}
