export async function api(path, { body, ...options } = {}) {
  const res = await fetch(`/api${path}`, {
    credentials: "include",
    ...options,
    ...(body && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw Object.assign(new Error(data.error || "Request failed"), {
      status: res.status,
    });
  return data;
}
// Strings become text nodes, so user and database text is never parsed as HTML
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}
export const status = (text = "") => {
  document.getElementById("status").textContent = text;
};
export const money = (cents) => `US$${(cents / 100).toFixed(2)}`;
export const toLogin = () =>
  location.assign(
    `/login.html?next=${encodeURIComponent(location.pathname + location.search)}`,
  );
export function fail(err) {
  if (err.status === 401) return toLogin();
  status(
    err.status
      ? err.message
      : "Could not reach the library. Check your connection and reload.",
  );
}
