import test from "node:test";
import assert from "node:assert/strict";

import {
  loadAppointmentPages
} from "../lib/business-appointments-pagination.mjs";

import {
  loadCatalogPages
} from "../lib/catalog-pagination.mjs";

import {
  collectStorageFiles,
  removeStorageFolder
} from "../lib/storage-pagination.mjs";

function makeRows(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: "00000000-0000-0000-0000-" +
      i.toString(16).padStart(12, "0"),
    name: `Service ${i}`,
    date: "2026-12-31",
    time: "09:00:00",
    sort_order: i
  }));
}

function mockQuery(rows, options = {}) {
  let requests = 0;

  return () => {
    let cursor = null;
    let limit = 500;

    const query = {
      order() {
        return query;
      },

      limit(value) {
        limit = value;
        return query;
      },

      gt(field, value) {
        cursor = value;
        return query;
      },

      then(resolve, reject) {
        requests++;

        let response;

        if (requests === options.failAt) {
          response = {
            data: null,
            error: new Error("Simulated database failure")
          };
        } else {
          const filtered = rows.filter(row =>
            options.repeatPage ||
            cursor === null ||
            row.id > cursor
          );

          response = {
            data: filtered.slice(
              0, Math.min(limit, options.serverLimit || 500)
            ),
            error: null
          };
        }

        return Promise.resolve(response).then(resolve, reject);
      }
    };

    return query;
  };
}

test("Retrieves 25000 records with a lower server response limit", async () => {
  const rows = makeRows(25000);

  const result = await loadAppointmentPages(
    mockQuery(rows, { serverLimit: 137 })
  );

  assert.equal(result.error, null);
  assert.equal(result.data.length, 25000);
  assert.equal(new Set(result.data.map(row => row.id)).size, 25000);
});

test("Database failure on later page does not return partial results", async () => {
  const result = await loadAppointmentPages(
    mockQuery(makeRows(2000), { failAt: 3 })
  );

  assert.ok(result.error);
  assert.equal(result.data, null);
});

test("Repeated database page is detected", async () => {
  const result = await loadAppointmentPages(
    mockQuery(makeRows(2000), { repeatPage: true })
  );

  assert.ok(result.error);
  assert.equal(result.data, null);
});

test("Catalog ordering remains correct across pages", async () => {
  const result = await loadCatalogPages(
    mockQuery(makeRows(2500)),
    [{ field: "sort_order", descending: true }]
  );

  assert.equal(result.error, null);
  assert.equal(result.data.length, 2500);
  assert.equal(result.data[0].sort_order, 2499);
  assert.equal(result.data.at(-1).sort_order, 0);
});

function mockStorage(folders, failureOffset = null) {
  const removed = [];

  return {
    removed,

    from() {
      return {
        async list(prefix, options) {
          if (options.offset === failureOffset) {
            return {
              error: new Error("Simulated storage failure"),
              data: null
            };
          }

          return {
            data: (folders[prefix] || []).slice(
              options.offset,
              options.offset + options.limit
            ),
            error: null
          };
        },

        async remove(files) {
          removed.push([...files]);
          return { error: null };
        }
      };
    }
  };
}

function makeFiles(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `file-${i}`,
    name: `photo-${String(i).padStart(6, "0")}.jpg`
  }));
}

test("Storage retrieves more than 1000 files", async () => {
  const storage = mockStorage({
    "test": makeFiles(2300)
  });

  const files = await collectStorageFiles(storage, "test-bucket", "test");

  assert.equal(files.length, 2300);
  assert.equal(new Set(files).size, 2300);
});

test("Nested storage folders are included", async () => {
  const storage = mockStorage({
    "test": [
      ...makeFiles(1200),
      { id: null, name: "nested" }
    ],
    "test/nested": makeFiles(300)
  });

  const files = await collectStorageFiles(storage, "test-bucket", "test");

  assert.equal(files.length, 1500);
});

test("Storage cleanup batches every file", async () => {
  const storage = mockStorage({
    "test": makeFiles(2305)
  });

  await removeStorageFolder(storage, "test-bucket", "test");

  assert.equal(storage.removed.flat().length, 2305);
  assert.ok(storage.removed.every(batch => batch.length <= 100));
  assert.equal(new Set(storage.removed.flat()).size, 2305);
});

test("Incomplete storage listing prevents removal", async () => {
  const storage = mockStorage({
    "test": makeFiles(1500)
  }, 100);

  await assert.rejects(
    () => removeStorageFolder(storage, "test-bucket", "test")
  );

  assert.equal(storage.removed.length, 0);
});
