const printStyles = `
  @page { size: A4 portrait; margin: 0; }
  body { margin: 0; color: #000; background: #fff; font: 11pt Arial, sans-serif; }
  main { padding: 12mm; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  thead { display: table-header-group; break-inside: avoid; }
  tr, .category-start { break-inside: avoid; page-break-inside: avoid; }
  th, td { border: 1px solid #000; padding: 4px 8px; text-align: left; overflow-wrap: anywhere; }
  thead th:first-child { width: 14%; }
  thead th:last-child { width: 20%; }
  tr > :last-child:not([colspan]) { text-align: right; }
  .category-start th { text-align: center; }
`;

export async function loadPrintCatalogue(api) {
  const options = { fresh: true };
  const params = { page: 1, limit: 0 };
  const [categoryData, firstPage] = await Promise.all([
    api.getCatalogueCategories(options),
    api.getCatalogueTests("All", params, options),
  ]);

  const rows = (response) => Array.isArray(response) ? response : response.tests;
  const tests = [...rows(firstPage)];
  const { pages = 1, limit = params.limit, total } = firstPage.pagination || {};
  for (let page = 2; page <= pages; page++) {
    const response = await api.getCatalogueTests("All", { page, limit }, options);
    tests.push(...rows(response));
  }
  if (total != null && tests.length !== total) {
    throw new Error("Catalogue changed while loading");
  }
  return { categories: categoryData.categories, tests };
}

export function renderPrintCatalogue(document, categories, tests) {
  document.documentElement.lang = "en";
  const style = document.createElement("style");
  style.textContent = printStyles;
  document.head.append(style);

  const table = document.createElement("table");
  table.setAttribute("aria-label", "Test availability");
  const header = table.createTHead().insertRow();
  for (const label of ["SR No.", "Test Name", "Price"]) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = label;
    header.append(cell);
  }

  const groups = new Map(categories.map(({ name }) => [name, []]));
  for (const test of tests) {
    const category = test.category || "Others";
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(test);
  }

  let serial = 0;
  for (const [category, group] of groups) {
    if (!group.length) continue;

    // Keep the heading and first test in one non-breaking row group.
    const start = table.createTBody();
    start.className = "category-start";
    const heading = document.createElement("th");
    heading.colSpan = 3;
    heading.textContent = category;
    start.insertRow().append(heading);

    let body = start;
    for (const [index, test] of group.entries()) {
      if (index === 1) body = table.createTBody();
      const row = body.insertRow();
      row.insertCell().textContent = ++serial;
      row.insertCell().textContent = test.name;
      row.insertCell().textContent = `₹${test.rate ?? 0}`;
    }
  }

  const page = document.createElement("main");
  page.append(table);
  document.body.replaceChildren(page);
}
