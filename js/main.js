// Page start-up: load the text and the data, fill the page, draw the charts.

(async function main() {
  const err = document.getElementById("load-error");
  try {
    await Promise.all([Content.load("content/content.md"), Data.load()]);
  } catch (e) {
    err.hidden = false;
    err.innerHTML = location.protocol === "file:"
      ? "This page has to be served, not opened as a file. In the <code>site</code> folder run " +
        "<code>python -m http.server</code> and open <a href='http://localhost:8000'>http://localhost:8000</a>."
      : `Could not load the page's text or data: ${e.message}`;
    console.error(e);
    return;
  }

  Content.setVars(Data.placeholders());
  document.title = Content.text("page-title");
  Content.render();
  Sections.init(Data.get());

  // Links to "#something" inside a closed <details> (the "how we got this" notes): open it, then scroll.
  function reveal(id, smooth = true) {
    const target = document.getElementById(id);
    if (!target) return false;
    for (let p = target; p; p = p.parentElement) if (p.tagName === "DETAILS") p.open = true;
    target.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    target.classList.add("flash");
    setTimeout(() => target.classList.remove("flash"), 1600);
    return true;
  }
  document.addEventListener("click", (ev) => {
    const a = ev.target.closest('a[href^="#"]');
    if (!a) return;
    const id = decodeURIComponent(a.getAttribute("href").slice(1));
    if (!id) return;
    if (reveal(id)) { ev.preventDefault(); history.pushState(null, "", `#${id}`); }
  });
  if (location.hash.length > 1) setTimeout(() => reveal(decodeURIComponent(location.hash.slice(1)), false), 300);
})();
