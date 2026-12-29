import { DomainError } from "../domain/errors";

/** A plain sentence for any failure from the data layer. */
export function friendlyError(e: unknown, fallback = "Something went wrong. Please try again."): string {
  return e instanceof DomainError ? e.message : fallback;
}
