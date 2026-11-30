// Guardado en el navegador (localStorage; en el APK de prueba también funciona). Si el navegador
// no deja guardar (modo privado, almacenamiento lleno), el juego sigue en memoria.
const KEY = 'area-idle:partida';

export function loadRaw(): unknown {
  try {
    const text = localStorage.getItem(KEY);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

export function saveRaw(data: unknown): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function clearRaw(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nada que borrar.
  }
}

// El diario de pruebas va aparte de la partida (solo en la versión de prueba).
const KEY_DIARIO = 'area-idle:diario';

export function loadDiarioRaw(): unknown {
  try {
    const text = localStorage.getItem(KEY_DIARIO);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

export function saveDiarioRaw(data: unknown): void {
  try {
    localStorage.setItem(KEY_DIARIO, JSON.stringify(data));
  } catch {
    // Sin lugar: el diario sigue en memoria.
  }
}
