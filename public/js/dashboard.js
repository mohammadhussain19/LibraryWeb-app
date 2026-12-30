import { api, el, status, money, fail, toLogin } from "./api.js";

const $ = (id) => document.getElementById(id);
const date = (d) => new Date(d).toLocaleDateString();
const fill = (id, rows) =>
  $(id).replaceChildren(
    ...(rows.length ? rows : [el("li", {}, "Nothing here yet.")]),
  );
const row = (...parts) => el("li", {}, ...parts);
const link = (href, textContent) => el("a", { href, textContent });
const read = (book, label = "Read") =>
  link(`/reader.html?id=${book._id}`, label);
const button = (label, run) => {
  const b = el("button", {
    textContent: label,
    className: "quiet",
    type: "button",
  });
  b.onclick = async () => {
    b.disabled = true;
    try {
      await run();
    } catch (err) {
      fail(err);
    }
    b.disabled = false;
  };
  return b;
};
const timeLeft = (due) => {
  const hours = Math.max(0, Math.floor((new Date(due) - Date.now()) / 36e5));
  return `${Math.floor(hours / 24)} days ${hours % 24} hours left`;
};

async function dashboard() {
  const [{ owned, wishlist, progress }, { borrows }] = await Promise.all([
    api("/auth/library"),
    api("/borrows"),
  ]);
  const active = borrows.filter(
    (b) => b.status === "active" && !b.awaitingPayment && b.book,
  );
  const unpaid = borrows.filter(
    (b) => b.status === "active" && b.awaitingPayment && b.book,
  );
  const readable = new Set(
    [...owned, ...active.map((b) => b.book)].map((b) => b._id),
  );
  fill(
    "owned",
    owned.map((b) => row(b.title, read(b))),
  );
  const giveBack = (b, label) =>
    button(label, async () => {
      await api(`/borrows/${b._id}/return`, { method: "POST" });
      await dashboard();
    });
  fill("active", [
    ...unpaid.map((b) =>
      row(
        b.book.title,
        "Waiting for payment",
        link(b.checkoutUrl, "Finish payment"),
        giveBack(b, "Cancel"),
      ),
    ),
    ...active.map((b) =>
      row(
        b.book.title,
        el("span", {}, timeLeft(b.dueDate)),
        read(b.book),
        giveBack(b, "Return"),
      ),
    ),
  ]);
  fill(
    "resume",
    progress
      .filter((p) => p.book && readable.has(p.book._id))
      .map((p) => row(p.book.title, read(p.book, "Resume"))),
  );
  fill(
    "wishlist",
    wishlist.map((b) =>
      row(
        link(`/book.html?id=${b._id}`, b.title),
        button("Remove", async () => {
          await api(`/books/${b._id}/wishlist`, { method: "DELETE" });
          await dashboard();
        }),
      ),
    ),
  );
  fill(
    "past",
    borrows
      .filter((b) => b.status !== "active")
      .map((b) =>
        row(
          b.book?.title ?? "Removed book",
          `${b.status}, borrowed ${date(b.createdAt)}`,
        ),
      ),
  );
  if (new URLSearchParams(location.search).has("paid"))
    status(
      "Payment received. A new book can take a moment to appear; reload if it is missing.",
    );
}

const form = $("bookForm");
let editing = null;
function edit(book) {
  form.reset();
  editing = book._id;
  for (const key of ["title", "author", "category", "synopsis", "totalCopies"])
    form.elements[key].value = book[key];
  form.elements.price.value = book.priceCents / 100;
  form.elements.fee.value = book.borrowFeeCents / 100;
  $("formTitle").textContent = `Edit ${book.title}`;
  form.scrollIntoView();
}
async function admin() {
  const [{ books }, { borrows }, { users }] = await Promise.all([
    api("/books"),
    api("/borrows/all"),
    api("/auth/users"),
  ]);
  fill(
    "books",
    books.map((b) =>
      row(
        b.title,
        `${b.availableCopies}/${b.totalCopies} available, ${money(b.priceCents)}`,
        b.hasEbook
          ? "EPUB uploaded"
          : el(
              "strong",
              { className: "price" },
              "EPUB missing: click Edit and add it",
            ),
        button("Edit", () => edit(b)),
        button("Delete", async () => {
          if (confirm(`Delete ${b.title}?`)) {
            await api(`/books/${b._id}`, { method: "DELETE" });
            await admin();
          }
        }),
      ),
    ),
  );
  fill(
    "loans",
    borrows.map((b) =>
      row(
        b.book?.title ?? "Removed book",
        b.user?.email ?? "Removed user",
        `${b.status}, due ${date(b.dueDate)}`,
      ),
    ),
  );
  fill(
    "users",
    users.map((u) => row(u.name, u.email, u.role)),
  );
}
if (form) {
  form.onreset = () => {
    editing = null;
    $("formTitle").textContent = "Add a book";
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    const save = event.submitter;
    save.disabled = true;
    try {
      const f = Object.fromEntries(new FormData(form));
      const body = {
        title: f.title,
        author: f.author,
        category: f.category || "General",
        synopsis: f.synopsis,
        priceCents: Math.round(f.price * 100),
        borrowFeeCents: Math.round(f.fee * 100),
        totalCopies: Number(f.totalCopies),
      };
      const { book } = await api(editing ? `/books/${editing}` : "/books", {
        method: editing ? "PATCH" : "POST",
        body,
      });
      editing = book._id; // a retry after a failed upload updates rather than duplicates
      const files = new FormData();
      for (const key of ["cover", "epub"])
        if (f[key].size) files.append(key, f[key]);
      if ([...files].length) {
        const res = await fetch(`/api/books/${book._id}/files`, {
          method: "POST",
          credentials: "include",
          body: files,
        });
        if (!res.ok)
          throw Object.assign(
            new Error(
              (await res.json().catch(() => ({}))).error || "Upload failed",
            ),
            { status: res.status },
          );
      }
      form.reset();
      await admin();
      status(`Saved ${book.title}.`);
    } catch (err) {
      fail(err);
    }
    save.disabled = false;
  };
}

try {
  const { user } = await api("/auth/me");
  if (form && user.role !== "admin") status("This page is for administrators.");
  else {
    await (form ? admin() : dashboard());
    $(form ? "admin" : "dashboard").hidden = false;
    if (location.hash === "#account") $("account")?.scrollIntoView();
  }
} catch (err) {
  err.status === 401 ? toLogin() : fail(err);
}
