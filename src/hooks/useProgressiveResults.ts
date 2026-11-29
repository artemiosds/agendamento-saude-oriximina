import { useEffect, useState } from "react";

export const SEARCH_RESULT_BATCH = 15;

/** Expand only the local render window, without another catalog request.
 * A new query/result source immediately starts at the first batch. */
export function useProgressiveResults(source: unknown, query: string) {
  const [page, setPage] = useState({ source, query, limit: SEARCH_RESULT_BATCH });
  const limit = page.source === source && page.query === query ? page.limit : SEARCH_RESULT_BATCH;
  useEffect(() => {
    setPage({ source, query, limit: SEARCH_RESULT_BATCH });
  }, [source, query]);
  return {
    limit,
    showMore: () => setPage({ source, query, limit: limit + SEARCH_RESULT_BATCH }),
  };
}
