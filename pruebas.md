# Pruebas de debate-ia

## Preparación

**En local**

1. `npm install`
2. Crea `.env` a partir de `.env.example` y pega `OPENAI_API_KEY` y `MISTRAL_API_KEY`.
3. Arranca Ollama y descarga el modelo: `ollama serve` y `ollama pull deepseek-r1:8b`.
4. `npm start` y abre `http://localhost:3000`. Los logs salen en esa terminal.

**En Vercel** se usa la URL del despliegue (por ejemplo `https://debate-daw-3.vercel.app`) en lugar de `http://localhost:3000`. Los logs se ven en *Vercel → proyecto → Logs*. La moderación no pasa por Vercel: **el navegador llama directamente a Ollama** en `http://localhost:11434`, así que Ollama tiene que estar en el ordenador de quien abre la web y aceptar el origen de Vercel (ver *Configurar OLLAMA_ORIGINS*).

Cada prueba con curl tiene dos versiones: **bash** (`curl`) y **PowerShell** (`curl.exe`; en PowerShell 5.1 `curl` es un alias de `Invoke-WebRequest`). En PowerShell el body se guarda en un archivo para no pelearse con las comillas. `-i` muestra el código HTTP.

Formato de los logs, una línea por llamada, con la expresión que eligió el modelo (o `texto-bruto` si no devolvió JSON válido y se usó `idle`):
```
[17:42:01] openai  turno 1 ok ponder 1.9s
[17:42:02] mistral turno 1 ok wary 1.0s
```
Las líneas de `ollama` ya no salen en la terminal ni en Vercel, sino en la **consola del navegador** (F12 → *Console*), con el mismo formato:
```
[17:42:40] ollama  moderacion ok ponder 26.6s
[17:42:40] ollama  moderacion ERROR 0.0s
```

### Configurar OLLAMA_ORIGINS

Por defecto Ollama solo acepta peticiones de `localhost`. Para que la web de Vercel pueda llamarle hay que añadir su origen (sin barra final) y **reiniciar Ollama** (cerrarlo desde la bandeja y abrirlo):
```powershell
#windows: queda guardada para el usuario
setx OLLAMA_ORIGINS "https://debate-daw-3.vercel.app"
```
```bash
#linux/mac, en la terminal donde se lanza ollama serve
OLLAMA_ORIGINS="https://debate-daw-3.vercel.app" ollama serve
```
Las URL de *preview* de Vercel cambian en cada despliegue; para aceptarlas todas: `https://debate-daw-3.vercel.app,https://*.vercel.app`.

Comprobación (simula el *preflight* CORS que hace el navegador):
```powershell
curl.exe -i -X OPTIONS http://localhost:11434/api/chat -H "Origin: https://debate-daw-3.vercel.app" -H "Access-Control-Request-Method: POST"
```
- Bien configurado: `HTTP/1.1 204 No Content` y `Access-Control-Allow-Origin: https://debate-daw-3.vercel.app`.
- Sin configurar (o sin reiniciar Ollama): `HTTP/1.1 403 Forbidden`.
- `Failed to connect`: Ollama no está abierto.

El navegador pide la url y el modelo a `GET /api/config` (`{"ollamaUrl":"http://localhost:11434","ollamaModel":"deepseek-r1:8b"}`), que salen de `OLLAMA_URL` y `OLLAMA_MODEL` o de esos valores por defecto. No son secretos.

---

## 1. Personalidades: misma pregunta, cambiando solo una

Pregunta: «¿Debería prohibirse el uso de IA en las pruebas prácticas de programación?». Primero OpenAI *Analítica* contra Mistral *Escéptica*; después solo cambia OpenAI a *Empática*.

**bash**
```bash
curl -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" \
  -d '{"pregunta":"¿Debería prohibirse el uso de IA en las pruebas prácticas de programación?","perfilOpenai":"analitica","perfilMistral":"esceptica"}'

curl -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" \
  -d '{"pregunta":"¿Debería prohibirse el uso de IA en las pruebas prácticas de programación?","perfilOpenai":"empatica","perfilMistral":"esceptica"}'
```

**PowerShell**
```powershell
'{"pregunta":"¿Debería prohibirse el uso de IA en las pruebas prácticas de programación?","perfilOpenai":"analitica","perfilMistral":"esceptica"}' | Out-File -Encoding utf8 a.json
'{"pregunta":"¿Debería prohibirse el uso de IA en las pruebas prácticas de programación?","perfilOpenai":"empatica","perfilMistral":"esceptica"}' | Out-File -Encoding utf8 b.json
curl.exe -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" --data-binary "@a.json"
curl.exe -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" --data-binary "@b.json"
```

La síntesis no tiene endpoint propio: el navegador envía la pregunta y los turnos a Ollama (`POST http://localhost:11434/api/chat` con `stream: true`).

**En el navegador**: escribe la pregunta, elige las dos personalidades (la descripción aparece debajo de cada select) y pulsa *Debatir*. Repite cambiando solo el select de OpenAI.

**Qué debe verse**

- Las dos respuestas son `200` con 10 turnos (`turno` 1 a 5, alternando `openai` y `mistral`).
- Con *Analítica*, OpenAI separa el problema en partes («hay que distinguir entre medir conocimientos y medir el uso de herramientas») y dice qué supone. Con *Empática*, habla de cómo afecta a los alumnos y a los profesores (ansiedad, desigualdad de acceso, preparación para el trabajo).
- Mistral sigue siendo escéptico en los dos casos (pide evidencias, busca contraejemplos), pero responde a argumentos distintos, así que su texto también cambia.
- Cómo llega la personalidad al modelo: el id viaja en el body (`perfilOpenai`), el servidor lo valida contra `perfiles.js` antes de llamar a nadie y añade su `system` como primer mensaje con `role: "system"` en cada turno. El navegador solo conoce el id, el nombre y la descripción (`GET /api/perfiles`).

---

## 2. Entrada inválida → 400 sin llamadas a modelos

**bash**
```bash
#pregunta vacía o solo espacios
curl -i -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" \
  -d '{"pregunta":"   ","perfilOpenai":"analitica","perfilMistral":"esceptica"}'

#personalidad que no existe
curl -i -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" \
  -d '{"pregunta":"¿Café o té?","perfilOpenai":"pirata","perfilMistral":"esceptica"}'

```

**PowerShell**
```powershell
'{"pregunta":"   ","perfilOpenai":"analitica","perfilMistral":"esceptica"}' | Out-File -Encoding utf8 vacia.json
curl.exe -i -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" --data-binary "@vacia.json"

'{"pregunta":"¿Café o té?","perfilOpenai":"pirata","perfilMistral":"esceptica"}' | Out-File -Encoding utf8 perfil.json
curl.exe -i -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" --data-binary "@perfil.json"

```

**Qué debe verse**

- `400` con `{"error":"la pregunta no puede estar vacía"}`.
- `400` con `{"error":"perfil desconocido: pirata"}`.
- En los logs **no aparece ninguna línea nueva**: la validación va antes de cualquier llamada.
- En el navegador, con la pregunta vacía o solo espacios, no se hace ninguna petición: aparece el aviso rojo debajo del campo y el foco vuelve al campo.

---

## 3. Ollama apagado → error en la fase de moderación y reintento

Cierra Ollama (icono de la bandeja → *Quit Ollama*). Vale igual en local y en Vercel, porque en los dos casos quien llama a Ollama es tu navegador. Lanza un debate.

**Qué debe verse**

- El debate se muestra con normalidad (la fase de debate no necesita Ollama).
- En la zona de síntesis aparece «Error en la fase de moderación · ollama» con un botón **Reintentar** y el mensaje:
  «no se puede conectar con ollama en http://localhost:11434: comprueba que ollama está abierto (ollama serve), que OLLAMA_ORIGINS incluye https://debate-daw-3.vercel.app y que el navegador permite el acceso a la red local».
  El navegador no distingue entre Ollama apagado, CORS rechazado o red local bloqueada, por eso se nombran las tres causas.
- En *DevTools → Network*, la petición a `localhost:11434/api/chat` sale en rojo (`failed`), y en la consola: `ollama  moderacion ERROR`.
- Otros casos: si falta el modelo sale «ollama no tiene el modelo deepseek-r1:8b: ejecuta ollama pull deepseek-r1:8b»; si pasan 120 s, «ollama tarda demasiado».
- Abre Ollama y pulsa **Reintentar**: solo se repite la moderación (en *Network* aparece una única petición nueva a `/api/chat`, ninguna a `/api/debate`) y aparece la síntesis.

Si lo que falla es el debate (por ejemplo una key mal puesta), el error sale en la zona de intervenciones con la fase, el proveedor y el turno (`502`, o `504` si se agotan los 30 s), y **Reintentar** repite el debate con la misma pregunta y las mismas personalidades.

---

## 4. Navegación con teclado de un debate completo

Sin usar el ratón:

1. `Tab` hasta **Pregunta del debate**, escribe la pregunta.
2. `Tab` hasta **Debatir** y `Tab` a los dos select: cambia la personalidad con las flechas `↑` `↓`; la descripción de debajo se actualiza.
3. Vuelve a la pregunta (`Shift+Tab`) y pulsa `Enter`. Mientras se genera, el formulario está desactivado y el estado dice «Generando el debate…».
4. Cuando llegan los turnos empieza la reproducción automática (un turno cada 3 s). `Tab` hasta **Pausar** y pulsa `Enter` o `Espacio`; el foco pasa a **Reproducir**.
5. **Anterior** / **Siguiente** con `Enter`. El contador muestra «Turno x de 10». En el primer turno *Anterior* queda desactivado (plano, con borde discontinuo) y el foco salta a otro botón activo.
6. Filtro **Mostrar**: `Tab` hasta el grupo y flechas `←` `→` para elegir Todos / OpenAI / Mistral. Con OpenAI el contador pasa a «Turno x de 5» y solo se ven sus intervenciones.
7. `Tab` hasta la zona de intervenciones: con las flechas `←` `→` también se avanza y retrocede.
8. La síntesis aparece en su zona con borde verde: acuerdos, desacuerdos y cuestión abierta.
9. Si hay error, el foco va al botón **Reintentar**.

En todo momento el elemento con foco tiene un contorno azul visible. Con un lector de pantalla se anuncian el estado, los errores y cada cambio de turno («Turno 3 de 10: OpenAI, Analítica»).

Al lanzar otro debate se reinician el turno, el filtro (vuelve a Todos) y la reproducción.

Para comprobar la vista estrecha: herramientas de desarrollo → modo dispositivo → 360 px de ancho. Todo se apila en una columna y no hay scroll horizontal.

---

## 5. Los 28 estados de BoopFace (modo prueba)

En la zona de configuración pulsa **Probar los 28 estados**. No hace ninguna petición: en *DevTools → Network* no aparece ninguna llamada a `/api`.

**Qué debe verse**

- El contador marca «Turno 1 de 28» y empieza la reproducción automática.
- Cada turno dice en el texto el nombre de su expresión («Expresión «wary»: dudas de una afirmación del rival.») y la cabecera de la burbuja la repite (`turno 10/28 · wary`).
- Los turnos se reparten entre los tres avatares (OpenAI 10, Mistral 9, DeepSeek 9); los de DeepSeek salen centrados con borde verde.
- En cada turno el avatar que habla se resalta (más grande, con borde y la etiqueta «Hablando») y hace la expresión del texto. Los de espera (`waiting-spin`, `waiting-wrap`, `waiting-wave`) se lanzan con `play()` una sola vez.
- La consola no muestra errores: los 28 nombres existen en BoopFace 0.9.2.
- Usa la misma navegación que el debate real (Anterior, Siguiente, filtro, Reproducir/Pausar).

## 6. Debate real y expresión decidida por el modelo

Pregunta: «¿Debería prohibirse el uso de IA en las pruebas prácticas de programación?».

1. Abre *DevTools → Network* y lanza el debate.
2. Mientras se genera, los avatares de OpenAI y Mistral están en espera; mientras DeepSeek prepara la conclusión, el suyo, y el aviso cuenta los caracteres que van llegando por streaming.
3. Abre la petición `debate` → *Response*. Cada turno tiene esta forma:
   ```json
   { "turno": 2, "modelo": "mistral", "personalidad": "esceptica", "texto": "...", "expresion": "wary" }
   ```
   `modelo` y `personalidad` los pone el servidor; `expresion` la elige el modelo (en los logs: `mistral turno 2 ok wary 1.0s`). Si el modelo no devuelve JSON, el log dice `ok texto-bruto` y la expresión es `idle`.
4. Abre la petición `chat` (a `localhost:11434`) → *Response*: llega en NDJSON, una línea por trozo (`{"message":{"content":"..."},"done":false}`). Al terminar, el navegador junta el texto y lo convierte en `{acuerdos, desacuerdos, cuestionAbierta, expresion}`; la consola muestra `ollama  moderacion ok ponder`.
5. Al terminar, la página baja con scroll suave hasta la síntesis y el avatar de DeepSeek hace su `expresion`.

Con curl se ve lo mismo:
```bash
curl -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" \
  -d '{"pregunta":"¿Debería prohibirse el uso de IA en las pruebas prácticas de programación?","perfilOpenai":"analitica","perfilMistral":"esceptica"}'
```

## 7. Avanzar y retroceder

- Pulsa **Pausar** y luego **Siguiente** varias veces: en cada turno el avatar de ese turno hace la expresión que aparece en su burbuja.
- Pulsa **Anterior**: la expresión que se reproduce es la del turno que queda a la vista, no la del que se acaba de dejar.
- Cambia el filtro a OpenAI o Mistral: se reproduce la expresión del turno que se muestra con el filtro.
- Si un avatar está en espera y cambias a un turno suyo, deja de esperar y hace la expresión del turno. Al lanzar otro debate todos vuelven al reposo.

## 8. Movimiento reducido

Actívalo en el sistema (Windows: *Configuración → Accesibilidad → Efectos visuales → Efectos de animación* desactivado) o en *DevTools → Rendering → Emulate CSS prefers-reduced-motion: reduce*, y recarga.

**Qué debe verse**

- El fondo queda estático (sin formas que se muevan).
- Los avatares usan `motion="reduce"` y no hay transición al cambiar de turno, pero el resaltado se mantiene: el avatar activo sigue más grande, con borde, el nombre subrayado y la etiqueta «Hablando».
- El nombre y la personalidad del turno activo siguen visibles bajo el avatar y en la burbuja.
- Al terminar la moderación la página salta a la síntesis sin animación.
