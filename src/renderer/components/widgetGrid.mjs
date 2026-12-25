// Store preferred positions, but always lay out the current window without overlaps.
export function widgetGrid(ids, sizes, width) {
  const columns = Math.min(5, Math.max(1, Math.floor((width + 12) / 200)));
  const cells = new Map(),
    layout = {};
  const order = [...ids].sort((a, b) => Number(!!sizes[b]?.cell) - Number(!!sizes[a]?.cell));
  for (const id of order) {
    const { width, cell } = sizes[id] || {};
    const span = width === 3 ? columns : width === 2 ? Math.min(2, columns) : 1;
    const fits = (i) =>
      (i % columns) + span <= columns &&
      Array.from({ length: span }, (_, j) => !cells.has(i + j)).every(Boolean);
    let start = 0;
    if (
      Number.isInteger(cell?.row) &&
      Number.isInteger(cell?.col) &&
      cell.row >= 0 &&
      cell.row < 8 &&
      cell.col >= 0 &&
      cell.col < 5
    ) {
      start = cell.row * columns + Math.min(columns - span, cell.col);
      if (!fits(start)) start = 0;
    }
    while (!fits(start)) start++;
    for (let i = 0; i < span; i++) cells.set(start + i, id);
    layout[id] = { row: Math.floor(start / columns), col: start % columns, span };
  }
  const count = Math.min(8, Math.ceil((Math.max(-1, ...cells.keys()) + 1) / columns) + 1) * columns;
  const empty = Array.from({ length: count }, (_, i) => i)
    .filter((i) => !cells.has(i))
    .map((i) => ({ row: Math.floor(i / columns), col: i % columns }));
  return { layout, empty, columns };
}
