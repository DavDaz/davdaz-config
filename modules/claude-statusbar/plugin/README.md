# statusbar

Mod de Claude Code que dibuja una barra de estado bajo el input con el modelo y su esfuerzo,
los subagentes en marcha, la carpeta y rama de git,
si Claude está trabajando, la hora y la duración de la sesión, el uso del contexto, las
ventanas de límite de 5 horas y semanal con su cuenta atrás, y el coste estimado.

Se adapta al ancho de la terminal: con espacio usa dos filas; al estrechar, compacta y luego
oculta primero lo menos importante, sin cortar nunca un elemento a la mitad.

Recuerda el color de `/color` entre sesiones y pinta con él el marco de los medidores. Sin
ninguno elegido usa `purple` (`DEFAULT_COLOR` en `hooks/register.tsx`); `/color default` lo quita.

El modelo y el esfuerzo se actualizan al terminar `/model` y `/effort`; la hora, la rama y el diff,
cada 15 segundos y en cada turno. El esfuerzo se lee del mensaje en inglés que deja `/effort`: si
Claude Code cambia ese texto, volverá a actualizarse con el siguiente mensaje.

Desarrollo, desde esta carpeta: `claude --plugin-dir .`. Pruebas: `claude plugin test .`.

Instalación: ver `../README.md`.
