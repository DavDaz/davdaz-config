# statusbar

Mod de Claude Code que dibuja una barra de estado bajo el input con el modelo y su esfuerzo,
el agente activo (main o personalizado) y los subagentes en marcha, la carpeta y rama de git,
si Claude está trabajando, la hora y la duración de la sesión, el uso del contexto, las
ventanas de límite de 5 horas y semanal con su cuenta atrás, y el coste estimado.

Se adapta al ancho de la terminal: con espacio usa dos filas; al estrechar, compacta y luego
oculta primero lo menos importante, sin cortar nunca un elemento a la mitad.

Recuerda el color de `/color` entre sesiones y pinta con él el marco de los medidores. Sin
ninguno elegido usa `purple` (`DEFAULT_COLOR` en `hooks/register.tsx`); `/color default` lo quita.

Desarrollo, desde esta carpeta: `claude --plugin-dir .`. Pruebas: `claude plugin test .`.

Instalación: ver `../README.md`.
