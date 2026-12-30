import { api, status, fail } from "./api.js";

const $ = (id) => document.getElementById(id);
const id = encodeURIComponent(
  new URLSearchParams(location.search).get("id") || "",
);
const store = (key, value) => {
  try {
    return value === undefined
      ? localStorage.getItem(key)
      : localStorage.setItem(key, value);
  } catch {
    return null;
  }
};

async function open() {
  status("Opening book…");
  const { locationCfi } = await api(`/reader/${id}/progress`);
  const res = await fetch(`/api/reader/${id}`, { credentials: "include" });
  if (!res.ok)
    throw Object.assign(
      new Error(
        (await res.json().catch(() => ({}))).error ||
          "Could not open this book",
      ),
      { status: res.status },
    );
  const rendition = ePub(await res.arrayBuffer()).renderTo("viewer", {
    width: "100%",
    height: "100%",
  });

  let size = Number(store("fontSize")) || 100;
  let dark = store("theme") === "dark";
  rendition.themes.register("light", {
    body: { color: "#17271f", background: "#ffffff" },
  });
  rendition.themes.register("dark", {
    body: { color: "#dce5de", background: "#1a2720" },
  });
  const style = () => {
    rendition.themes.select(dark ? "dark" : "light");
    rendition.themes.fontSize(`${size}%`);
    document.body.classList.toggle("dark", dark);
    $("theme").textContent = dark ? "Light mode" : "Dark mode";
    $("theme").setAttribute("aria-pressed", String(dark));
    store("fontSize", size);
    store("theme", dark ? "dark" : "light");
  };
  await rendition.display(locationCfi || undefined);
  style();
  status();

  let timer, pending;
  const save = () => {
    clearTimeout(timer);
    if (!pending) return;
    api(`/reader/${id}/progress`, {
      method: "PUT",
      body: { locationCfi: pending },
      keepalive: true,
    }).catch(fail);
    pending = null;
  };
  rendition.on("relocated", (loc) => {
    pending = loc.start.cfi;
    clearTimeout(timer);
    timer = setTimeout(save, 1000);
  });
  addEventListener("pagehide", save);
  const keys = (e) => {
    if (e.key === "ArrowLeft") rendition.prev();
    if (e.key === "ArrowRight") rendition.next();
  };
  addEventListener("keyup", keys);
  rendition.on("keyup", keys);
  $("prev").onclick = () => rendition.prev();
  $("next").onclick = () => rendition.next();
  $("smaller").onclick = () => {
    size = Math.max(70, size - 10);
    style();
  };
  $("larger").onclick = () => {
    size = Math.min(180, size + 10);
    style();
  };
  $("theme").onclick = () => {
    dark = !dark;
    style();
  };
}
open().catch(fail);
