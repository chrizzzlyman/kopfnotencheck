// Merkt sich, von wo aus man in eine Klasse gekommen ist, damit der Zurück-Pfeil wieder dorthin führt.

/**
 * null (kein besonderer Weg), 'start' (Kachel im Startmenü), 'klassen' (Klassenliste),
 * 'abgabe' (Abgabelisten aller Klassen) oder 'hausaufgaben' (Hausaufgaben aller Klassen).
 */
let origin = null;

export const getOrigin = () => origin;
export const setOrigin = (value) => { origin = value; };

/** Ziel des Zurück-Pfeils in der Unterrichtsansicht. */
export function backFromClass() {
  if (origin === 'klassen') return { href: '#/klassen', label: 'Zur Klassenliste' };
  if (origin === 'hausaufgaben') return { href: '#/hausaufgaben', label: 'Zu den Hausaufgaben aller Klassen' };
  if (origin === 'abgabe') return { href: '#/abgabe', label: 'Zu den Abgabelisten aller Klassen' };
  return { href: '#/', label: 'Zum Startmenü' };
}
