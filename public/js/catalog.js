import { api, el, status, money, fail, toLogin } from "./api.js";

const $ = (id) => document.getElementById(id);
const cover = (b) =>
  el(
    "div",
    {
      className: `cover c${[...b.title].reduce((n, c) => n + c.charCodeAt(0), 0) % 4}`,
    },
    b.coverPath
      ? el("img", { src: b.coverPath, alt: `Cover of ${b.title}` })
      : el("span", {}, b.title),
  );
const copies = (b) =>
  `${b.availableCopies} of ${b.totalCopies} copies available`;

let latest = 0;
async function loadList() {
  const request = ++latest;
  const q = new URLSearchParams();
  if ($("search").value.trim()) q.set("search", $("search").value.trim());
  if ($("category").value) q.set("category", $("category").value);
  if ($("available").value) q.set("available", "true");
  status("Loading books…");
  try {
    const { books } = await api(`/books?${q}`);
    if (request !== latest) return;
    $("books").replaceChildren(
      ...books.map((b) =>
        el(
          "a",
          { href: `/book.html?id=${b._id}` },
          cover(b),
          el("h2", {}, b.title),
          el("div", {}, b.author),
          el("div", { className: "price" }, money(b.priceCents)),
          el("small", {}, b.hasEbook ? copies(b) : "Ebook coming soon"),
        ),
      ),
    );
    status(
      books.length
        ? ""
        : "No books match. Try another search or clear the filters.",
    );
    if ($("category").options.length === 1) {
      for (const c of [...new Set(books.map((b) => b.category))].sort())
        $("category").add(new Option(c, c));
    }
  } catch (err) {
    fail(err);
  }
}

async function loadBook() {
  const id = encodeURIComponent(
    new URLSearchParams(location.search).get("id") || "",
  );
  status("Loading…");
  try {
    const { book } = await api(`/books/${id}`);
    const canRead = await api(`/reader/${id}/progress`).then(
      () => true,
      () => false,
    );
    const action = (label, run, className = "") => {
      const button = el("button", { textContent: label, className });
      button.onclick = async () => {
        button.disabled = true;
        try {
          await run();
        } catch (err) {
          if (err.status === 401) return toLogin();
          status(err.message);
        }
        button.disabled = false;
      };
      return button;
    };
    const fee = book.borrowFeeCents ? money(book.borrowFeeCents) : "free";
    const borrow = action(`Borrow for 14 days (${fee})`, async () => {
      const { url } = await api(`/borrows/${id}`, { method: "POST" });
      if (url) return location.assign(url);
      await loadBook();
      status("Borrowed. You can read it now.");
    });
    borrow.disabled = !book.availableCopies;
    const ready = book.hasEbook;
    $("book").replaceChildren(
      el(
        "div",
        { className: "detail-card" },
        cover(book),
        el(
          "div",
          { className: "detail-content" },
          el("h1", {}, book.title),
          el("p", {}, `${book.author}, ${book.category}`),
          el("p", {}, book.synopsis),
          el("p", { className: "price" }, `Buy for ${money(book.priceCents)}`),
          el("p", {}, copies(book)),
          el(
            "div",
            { className: "filters" },
            !ready &&
              el(
                "p",
                { className: "muted" },
                "This book has no ebook file yet, so it cannot be borrowed or bought.",
              ),
            ready &&
              (canRead
                ? el("a", {
                    href: `/reader.html?id=${id}`,
                    textContent: "Read now",
                    className: "button",
                  })
                : borrow),
            ready &&
              action("Buy", async () => {
                const { url } = await api("/checkout", {
                  method: "POST",
                  body: { bookIds: [book._id] },
                });
                location.assign(url);
              }),
            action(
              "Add to wishlist",
              async () => {
                await api(`/books/${id}/wishlist`, { method: "POST" });
                status("Added to your wishlist.");
              },
              "quiet",
            ),
          ),
        ),
      ),
    );
    status();
  } catch (err) {
    fail(err);
  }
}

if ($("books")) {
  let timer;
  $("search").oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(loadList, 300);
  };
  $("category").onchange = $("available").onchange = loadList;
  loadList();
} else loadBook();
