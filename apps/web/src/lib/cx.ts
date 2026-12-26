/** Joins class names. Kept outside the client components so server components can call it too. */
export const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");
