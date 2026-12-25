type Page<T> = { data: T[] | null; error: unknown; count: number | null };

// A server cap can be smaller than the requested range. Advance by actual rows.
export async function allRows<T extends { id: string }>(
  read: (from: number, to: number) => PromiseLike<Page<T>>,
) {
  const data: T[] = [];
  const ids = new Set<string>();
  let total: number | undefined;
  try {
    do {
      const page = await read(data.length, data.length + 499);
      if (page.error || !page.data || page.count === null) throw new Error("Query failed");
      total ??= page.count;
      if (total !== page.count || (!page.data.length && data.length < total))
        throw new Error("Result set changed");
      for (const row of page.data) {
        if (ids.has(row.id)) throw new Error("Overlapping pages");
        ids.add(row.id);
        data.push(row);
      }
    } while (data.length < total);
    return { data, error: false };
  } catch {
    return { data: [] as T[], error: true };
  }
}
