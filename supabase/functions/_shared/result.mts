/** What a function answers: an HTTP status and a JSON body. Failures carry a stable code. */
export type Result = { status: number; body: Record<string, unknown> };

export function failure(status: number, code: string, message: string): Result {
  return { status, body: { code, message } };
}
