// One accessible confirmation surface for actions that can remove research.
export function confirmAction({ title, description, label, typed = false, run }) {
  const dialog = document.querySelector("#privacy-confirm");
  document.querySelector("#privacy-confirm-title").textContent = title;
  document.querySelector("#privacy-confirm-description").textContent = description;
  const field = document.querySelector("#privacy-confirm-word");
  field.value = "";
  field.closest("label").hidden = !typed;
  const submit = document.querySelector("#privacy-confirm-submit");
  const cancel = document.querySelector("#privacy-confirm-cancel");
  const error = document.querySelector("#privacy-confirm-error");
  error.textContent = "";
  submit.textContent = label;
  submit.disabled = typed;
  cancel.disabled = false;
  let busy = false;
  field.oninput = () => { submit.disabled = typed && field.value !== "DELETE"; };
  cancel.onclick = () => dialog.close();
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  submit.onclick = async () => {
    if (busy || submit.disabled) return;
    busy = true; submit.disabled = true; cancel.disabled = true; submit.textContent = "Working…"; error.textContent = "";
    try { await run(); dialog.close(); }
    catch (failure) { error.textContent = failure.message || "Could not complete this action. Please try again."; }
    finally { busy = false; cancel.disabled = false; submit.disabled = typed && field.value !== "DELETE"; submit.textContent = label; }
  };
  dialog.showModal();
  cancel.focus();
}
