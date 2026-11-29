export const CLASSES=['Rotax Mini','Rotax Junior','Rotax Senior','Rotax DD2','DD2 Master','DD2 Trophy','FUN'];
export const CHECKS=['Fahrer / Startnummer','Persönliche Schutzausrüstung','Chassis / Sicherheit','Motor / Plombe','Reifen / Felgen','Transponder'];

export const NUMBER_RANGES: Partial<Record<string, readonly [number, number]>> = {
  'Rotax Mini': [101,199], 'Rotax Junior': [201,299], 'Rotax Senior': [301,399],
  'Rotax DD2': [401,499], 'DD2 Master': [501,599], 'DD2 Trophy': [501,599],
};
