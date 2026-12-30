import { api, el, status, fail } from "./api.js";

const $ = (id) => document.getElementById(id);
const nav = $("nav");
const link = (href, textContent) =>
  el("a", {
    href,
    textContent,
    ...(location.pathname === href && { ariaCurrent: "page" }),
  });
addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
api("/auth/me")
  .then(({ user }) => {
    nav.replaceChildren(
      link("/", "Catalog"),
      link("/dashboard.html", "My shelf"),
      ...(user.role === "admin" ? [link("/admin.html", "Inventory")] : []),
      link("/dashboard.html#account", "Account"),
    );
  })
  .catch(() =>
    nav.replaceChildren(
      link("/", "Catalog"),
      link("/dashboard.html", "My shelf"),
      link("/login.html", "Account"),
    ),
  );

const form = $("auth");
if (form) {
  let registering = false;
  const error = new URLSearchParams(location.search).get("error");
  if (error)
    status(
      error === "google_off"
        ? "Google sign-in is not set up yet."
        : "Google sign-in did not work. Try email and password.",
    );
  $("switch").onclick = () => {
    registering = !registering;
    $("nameRow").hidden = !registering;
    form.elements.name.required = registering;
    $("heading").textContent = $("submit").textContent = registering
      ? "Create account"
      : "Log in";
    $("switch").textContent = registering
      ? "I already have an account"
      : "Create an account";
    status();
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    if (!registering) delete body.name;
    $("submit").disabled = true;
    try {
      await api(`/auth/${registering ? "register" : "login"}`, {
        method: "POST",
        body,
      });
      const next = new URL(
        new URLSearchParams(location.search).get("next") || "/",
        location.origin,
      );
      location.assign(next.origin === location.origin ? next.href : "/");
    } catch (err) {
      status(err.message);
      $("submit").disabled = false;
    }
  };
}

const passwordForm = $("passwordForm");
if (passwordForm) {
  const showCurrent = (hasPassword) => {
    $("currentRow").hidden = !hasPassword;
    passwordForm.elements.currentPassword.required = hasPassword;
  };
  api("/auth/account")
    .then(({ user, hasPassword }) => {
      $("who").textContent = `${user.name} (${user.email})`;
      showCurrent(hasPassword);
    })
    .catch(fail);
  $("logout").onclick = () =>
    api("/auth/logout", { method: "POST" }).then(
      () => location.assign("/"),
      fail,
    );
  passwordForm.onsubmit = async (event) => {
    event.preventDefault();
    try {
      await api("/auth/change-password", {
        method: "POST",
        body: Object.fromEntries(new FormData(passwordForm)),
      });
      passwordForm.reset();
      showCurrent(true);
      status("Password saved.");
    } catch (err) {
      fail(err);
    }
  };
}
