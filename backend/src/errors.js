export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const notFound = (what) => new HttpError(404, `${what} não encontrado`);
export const conflict = (msg) => new HttpError(409, msg);
export const badGateway = (msg) => new HttpError(502, msg);
export const badRequest = (msg, details) => new HttpError(400, msg, details);
