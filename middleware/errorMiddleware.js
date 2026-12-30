export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const notFound = (req, res) =>
  res.status(404).json({ error: "Not found" });
export function errorHandler(err, req, res, next) {
  if (err.name === "ZodError")
    return res
      .status(400)
      .json({ error: "Invalid input", details: err.issues });
  if (err.name === "CastError")
    return res.status(400).json({ error: "Invalid id" });
  const status = err.status || (err.code === 11000 ? 409 : 500);
  if (status === 500) console.error(err);
  res
    .status(status)
    .json({
      error:
        status === 500
          ? "Server error"
          : err.code === 11000
            ? "Already exists"
            : err.message,
    });
}
