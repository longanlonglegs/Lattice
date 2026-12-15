import { serverFetch } from "./server-api.js";
import { cleanMeta, compareCitation, sourceDoi } from "./records.js";
import { escapeHtml, plural } from "./util.js";
import { currentProject, persist } from "./state.js";

const lookups = new WeakMap();

export async function lookupCitation(doi) {
  if (!/^10\.\d{4,9}\/\S+$/.test(doi)) throw new Error("Enter a DOI such as 10.1000/example in the source details.");
  const response = await serverFetch("/api/lookup-doi", { method: "POST", body: JSON.stringify({ doi }) });
  if (response.status === 404) throw new Error("No Crossref record found. Check the DOI or try the publisher’s website.");
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.meta?.doi) throw new Error(payload.error || "Crossref is unavailable. Try again later.");
  return cleanMeta(payload.meta);
}

// The record is a separate snapshot. Only an explicit edit can change a citation.
function resultHtml(source, check) {
  const fields = compareCitation(source, check.meta);
  const differences = fields.filter(field => field.status === "different");
  const matched = fields.filter(field => field.status === "match");
  const headline = differences.length ? `${plural(differences.length, "detail")} to review`
    : matched.length === 1 ? "DOI found · More details needed"
    : `${matched.length} of ${fields.length} details match`;
  const rows = fields.filter(field => field.local || field.published).map(field => `
    <tr data-status="${field.status}"><th scope="row">${field.label}</th>
    <td>${escapeHtml(field.local || "Missing")}</td><td>${escapeHtml(field.published || "Missing")}</td></tr>`).join("");
  return `<details class="citation-result" ${differences.length || matched.length === 1 ? "open" : ""}>
    <summary>${headline} <span>Crossref · ${escapeHtml(new Date(check.checkedAt).toLocaleDateString())}</span></summary>
    <table><thead><tr><th>Field</th><th>Saved</th><th>Crossref</th></tr></thead><tbody>${rows}</tbody></table>
    <p>This checks the citation details. Read the paper to see whether it supports your claim.</p>
  </details>`;
}

export function bindCitationCheck(slot, source) {
  const button = slot.querySelector("[data-check-citation]");
  if (!button) return;
  const result = slot.querySelector("[data-citation-result]");
  const doi = sourceDoi(source);
  const refresh = () => {
    const state = lookups.get(source);
    const snapshot = source.citationCheck?.doi === doi ? source.citationCheck : null;
    button.disabled = Boolean(state?.pending);
    button.textContent = state?.pending ? "Checking…" : snapshot ? "Check again" : "Check citation";
    if (state?.error) result.innerHTML = `<p class="citation-error"><strong>Unable to verify.</strong> ${escapeHtml(state.error)}</p>`;
    else result.innerHTML = snapshot ? resultHtml(source, snapshot) : "";
  };
  button.addEventListener("click", async () => {
    const project = currentProject();
    const lookup = { pending: true, refresh };
    lookups.set(source, lookup);
    refresh();
    try {
      const meta = await lookupCitation(doi);
      if (lookups.get(source) !== lookup || !project.sources.includes(source) || sourceDoi(source) !== doi) return;
      source.citationCheck = { checkedAt: new Date().toISOString(), doi, meta };
      project.updatedAt = source.citationCheck.checkedAt;
      persist();
    } catch (error) {
      lookup.error = error.status === 401 ? "Sign in with Google to check citations against Crossref." : error.message;
    } finally {
      lookup.pending = false;
      if (lookups.get(source) === lookup) lookup.refresh();
    }
  });
  // A background map update can redraw the Evidence list during a lookup.
  const active = lookups.get(source);
  if (active) active.refresh = refresh;
  refresh();
}

export function clearCitationCheck(source) {
  lookups.delete(source);
  delete source.citationCheck;
}
