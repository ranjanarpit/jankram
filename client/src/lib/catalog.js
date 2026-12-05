/**
 * Filter a list of departments (categories) by a search text. A department is kept when its own name matches
 * (all its services stay) or when at least one service name / token prefix matches (only those services stay).
 */
export function filterDepartments(departments, query) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return departments;
  const hit = (text) => words.every((w) => text.includes(w));
  return departments
    .map((d) => {
      if (hit(d.name.toLowerCase())) return d;
      const services = d.services.filter((s) => hit(`${s.name} ${s.prefix}`.toLowerCase()));
      return services.length ? { ...d, services } : null;
    })
    .filter(Boolean);
}

export const countWaiting = (services) => services.reduce((n, s) => n + (s.waiting || 0), 0);