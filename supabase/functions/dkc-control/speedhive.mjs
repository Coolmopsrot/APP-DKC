const CLASS_NAMES = new Map([
  ['DD2', 'Rotax DD2'],
  ['DD2 Masters', 'DD2 Master'],
]);

export function parseSpeedhiveDaily(text) {
  const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const fields = line => Array.from(
    line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^",]*))(?=,|$)/g),
    match => (match[1]?.replaceAll('""', '"') ?? match[2]).trim()
  );
  const headers = fields(lines.shift() ?? '');
  const columns = ['Pos', 'Start Number', 'Competitor', 'Class'].map(name => headers.indexOf(name));
  if (columns.includes(-1)) throw new Error('Die Datei ist kein Speedhive-Tageswertungsexport.');
  const classPlaces = new Map();
  return lines.filter(line => line.trim()).map(line => {
    const row = fields(line);
    const [position, number, name, sourceClass] = columns.map(index => row[index]);
    if (!/^[1-9]\d*$/.test(position) || !/^\d{1,4}$/.test(number) || !name || !sourceClass) {
      throw new Error('Ergebniszeile prüfen: ' + line);
    }
    const klasse = CLASS_NAMES.get(sourceClass) ?? sourceClass;
    const place = (classPlaces.get(klasse) ?? 0) + 1;
    classPlaces.set(klasse, place);
    return {place, overallPlace:Number(position), number:String(Number(number)), name, klasse};
  });
}
