export const CHAMPIONSHIP_POINTS = Object.freeze([25, 20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);

export function pointsForPlace(place) {
  if (!Number.isSafeInteger(place) || place < 1) {
    throw new RangeError('Eine Platzierung muss eine positive ganze Zahl sein.');
  }
  return CHAMPIONSHIP_POINTS[place - 1] ?? 0;
}

// Rows are matched to DKC registrations before scoring. The daily result keeps its original places.
export function scoreChampionshipRound(rows) {
  const classes = new Map();
  for (const row of rows) {
    if (row.kind !== 'season') continue;
    pointsForPlace(row.place);
    const group = classes.get(row.klasse) ?? [];
    group.push(row);
    classes.set(row.klasse, group);
  }

  return [...classes.values()].flatMap(group =>
    group.sort((a, b) => a.place - b.place).map((row, index) => ({
      ...row,
      championshipPlace: index + 1,
      points: pointsForPlace(index + 1),
    }))
  );
}
