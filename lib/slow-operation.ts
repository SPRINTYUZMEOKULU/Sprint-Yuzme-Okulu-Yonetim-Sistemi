import "server-only";

// Keep telemetry free of URLs, identifiers, query parameters and request data.
export async function timed<T>(screen: string, run: () => Promise<T>): Promise<T> {
  const start=performance.now();
  try {
    return await run();
  } finally {
    const elapsed=Math.round(performance.now()-start);
    if(elapsed>=1000)console.warn("[SprintOS slow]",screen,elapsed,"ms");
  }
}
