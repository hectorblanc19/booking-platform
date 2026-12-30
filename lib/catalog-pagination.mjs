import { loadAppointmentPages } from "./business-appointments-pagination.mjs";

export async function loadCatalogPages(buildQuery, orders = []) {
  const result = await loadAppointmentPages(buildQuery);

  if (result.error) return result;

  result.data.sort((a, b) => {
    for (const { field, descending } of orders) {
      const left = a[field];
      const right = b[field];

      let comparison = 0;

      if (left === right) continue;

      if (left == null) comparison = 1;
      else if (right == null) comparison = -1;
      else if (typeof left === "number" && typeof right === "number") {
        comparison = left - right;
      } else {
        comparison = String(left).localeCompare(String(right));
      }

      if (comparison) return descending ? -comparison : comparison;
    }

    return a.id.localeCompare(b.id);
  });

  return result;
}
