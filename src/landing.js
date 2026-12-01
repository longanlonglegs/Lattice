// Remember an intentional app entry; a direct marketing-page visit always stays here.
document.querySelectorAll('a[href^="/#"]').forEach(link => link.addEventListener("click", () => {
  try { localStorage.setItem("lattice-welcomed", "1"); } catch { /* App links work without storage. */ }
}));
