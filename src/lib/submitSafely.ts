/**
 * Calls a server action and never throws: a dropped connection or a crash on the server comes back as an ordinary failure with our own
 * words, so the button that called it can leave its busy state and say something useful. The thrown error is not shown (it can carry
 * anything). Pure: safe in client components.
 */
export async function submitSafely<T>(call: () => Promise<T>, fallback: string): Promise<T | { success: false; error: string }> {
  try {
    return await call();
  } catch {
    return { success: false, error: fallback };
  }
}
