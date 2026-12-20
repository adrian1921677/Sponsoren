'use client';

/** Absendeknopf, der vor dem Ausführen nachfragt. */
export function Bestaetigen({ frage, children }: { frage: string; children: string }) {
  return (
    <button type="submit" onClick={(e) => !confirm(frage) && e.preventDefault()}>
      {children}
    </button>
  );
}
