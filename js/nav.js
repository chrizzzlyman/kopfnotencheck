// Merkt sich, von welchem Bereich des Startmenüs aus man in eine Klasse gekommen ist,
// damit der Zurück-Pfeil wieder dorthin führt (und nicht immer zur Klassenliste).

/** null (Klassenliste), 'abgabe' (Abgabelisten) oder 'hausaufgaben' (Hausaufgaben). */
let origin = null;

export const getOrigin = () => origin;
export const setOrigin = (value) => { origin = value; };

/** Ziel des Zurück-Pfeils in der Unterrichtsansicht. */
export function backFromClass() {
  if (origin === 'hausaufgaben') return { href: '#/hausaufgaben', label: 'Zu den Hausaufgaben' };
  if (origin === 'abgabe') return { href: '#/abgabe', label: 'Zu den Abgabelisten' };
  return { href: '#/klassen', label: 'Zur Klassenliste' };
}
