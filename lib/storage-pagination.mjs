export async function collectStorageFiles(storage, bucket, prefix) {
  const files = [];
  const seen = new Set();
  const pageSize = 100;
  let offset = 0;

  while (true) {
    const { data, error } = await storage.from(bucket).list(prefix, {
      limit: pageSize,
      offset,
      sortBy: { column: "name", order: "asc" }
    });

    if (error) throw error;

    if (!Array.isArray(data)) {
      throw new Error("Invalid storage listing");
    }

    if (data.length === 0) break;

    for (const item of data) {
      if (!item.name || seen.has(item.name)) {
        throw new Error("Storage pagination did not advance");
      }

      seen.add(item.name);

      const fullPath = prefix + "/" + item.name;

      if (!item.id) {
        files.push(
          ...await collectStorageFiles(storage, bucket, fullPath)
        );
      } else {
        files.push(fullPath);
      }
    }

    offset += data.length;
  }

  return files;
}

export async function removeStorageFolder(storage, bucket, prefix) {
  const files = await collectStorageFiles(storage, bucket, prefix);

  for (let offset = 0; offset < files.length; offset += 100) {
    const { error } = await storage.from(bucket).remove(
      files.slice(offset, offset + 100)
    );

    if (error) throw error;
  }
}
