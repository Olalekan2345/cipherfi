import { useState } from "react";
/** The newest value there was, so a list stays on screen while a longer one is being read. Pass something stable, such as query data. */
export function useLast<T>(now: T | undefined): T | undefined {
  const [last, keep] = useState(now);
  if (now !== undefined && now !== last) keep(now);
  return now ?? last;
}
