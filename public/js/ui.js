// Small shared UI pieces: toast, copy to clipboard, confirm dialog.

const $ = (id) => document.getElementById(id);

let toastTimer;
export function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.hidden = false;
  el.style.animation = "none";
  void el.offsetWidth;
  el.style.animation = "";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 2400);
}
export function hideToast() {
  clearTimeout(toastTimer);
  $("toast").hidden = true;
}

export async function copy(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    if (!ok) return toast("Copy didn't work. Select the text and copy it by hand.");
  }
  toast(okMsg);
}

/** Resolves true if the person confirms, false if they cancel (button, Escape). */
export function confirmDialog({ title, body, ok }) {
  const dlg = $("confirm");
  $("confirm-title").textContent = title;
  $("confirm-body").textContent = body;
  $("confirm-ok").textContent = ok;
  const back = document.activeElement;
  return new Promise((resolve) => {
    const done = (v) => {
      $("confirm-ok").removeEventListener("click", yes);
      $("confirm-cancel").removeEventListener("click", no);
      dlg.removeEventListener("cancel", no);
      if (dlg.open) dlg.close();
      back?.focus?.();
      resolve(v);
    };
    const yes = () => done(true);
    const no = (e) => { e?.preventDefault?.(); done(false); };
    $("confirm-ok").addEventListener("click", yes);
    $("confirm-cancel").addEventListener("click", no);
    dlg.addEventListener("cancel", no);
    dlg.showModal();
  });
}
