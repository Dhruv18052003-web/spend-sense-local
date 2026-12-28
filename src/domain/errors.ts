/** Every way a rule can say no. The UI maps `code` to a friendly message. */
export type DomainErrorCode =
  | "invalid_amount"
  | "invalid_label"
  | "invalid_date"
  | "future_date"
  | "invalid_category"
  | "unknown_category"
  | "invalid_name"
  | "invalid_currency"
  | "invalid_time_zone"
  | "invalid_range"
  | "no_profile"
  | "profile_exists"
  | "not_found";

export class DomainError extends Error {
  constructor(
    public readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "DomainError";
  }
}
