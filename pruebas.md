# Pruebas de debate-ia

## Preparación

**En local**

1. `npm install`
2. Crea `.env` a partir de `.env.example` y pega `OPENAI_API_KEY` y `MISTRAL_API_KEY`.
3. Arranca Ollama y descarga el modelo: `ollama serve` y `ollama pull deepseek-r1:8b`.
4. `npm start` y abre `http://localhost:3000`. Los logs salen en esa terminal.

**En Vercel** se usa la URL del despliegue (por ejemplo `https://debate-daw-3.vercel.app`) en lugar de `http://localhost:3000`. Los logs se ven en *Vercel → proyecto → Logs*. Para la moderación, tu Ollama tiene que estar accesible por un túnel y su URL en la variable `OLLAMA_URL` (ver la prueba 3).

Cada prueba con curl tiene dos versiones: **bash** (`curl`) y **PowerShell** (`curl.exe`; en PowerShell 5.1 `curl` es un alias de `Invoke-WebRequest`). En PowerShell el body se guarda en un archivo para no pelearse con las comillas. `-i` muestra el código HTTP.

Formato de los logs, una línea por llamada, con la expresión que eligió el modelo (o `texto-bruto` si no devolvió JSON válido y se usó `idle`):
```
[17:42:01] openai  turno 1 ok ponder 1.9s
[17:42:02] mistral turno 1 ok wary 1.0s
[17:42:40] ollama  moderacion ok ponder 26.6s
[17:42:40] ollama  moderacion ERROR ECONNREFUSED 0.0s
```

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

Para la síntesis, se envían a `/api/moderacion` la pregunta y los `turnos` recibidos:
```bash
curl -X POST http://localhost:3000/api/moderacion -H "Content-Type: application/json" \
  -d '{"pregunta":"...","turnos":[ ...los 10 turnos de la respuesta anterior... ]}'
```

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

#moderación sin turnos
curl -i -X POST http://localhost:3000/api/moderacion -H "Content-Type: application/json" \
  -d '{"pregunta":"¿Café o té?","turnos":[]}'
```

**PowerShell**
```powershell
'{"pregunta":"   ","perfilOpenai":"analitica","perfilMistral":"esceptica"}' | Out-File -Encoding utf8 vacia.json
curl.exe -i -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" --data-binary "@vacia.json"

'{"pregunta":"¿Café o té?","perfilOpenai":"pirata","perfilMistral":"esceptica"}' | Out-File -Encoding utf8 perfil.json
curl.exe -i -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" --data-binary "@perfil.json"

'{"pregunta":"¿Café o té?","turnos":[]}' | Out-File -Encoding utf8 sinturnos.json
curl.exe -i -X POST http://localhost:3000/api/moderacion -H "Content-Type: application/json" --data-binary "@sinturnos.json"
```

**Qué debe verse**

- `400` con `{"error":"la pregunta no puede estar vacía"}`.
- `400` con `{"error":"perfil desconocido: pirata"}`.
- `400` con `{"error":"no hay turnos que moderar"}`.
- En los logs **no aparece ninguna línea nueva**: la validación va antes de cualquier llamada.
- En el navegador, con la pregunta vacía o solo espacios, no se hace ninguna petición: aparece el aviso rojo debajo del campo y el foco vuelve al campo.

---

## 3. Ollama apagado → error en la fase de moderación y reintento

**En local**: cierra Ollama (icono de la bandeja → *Quit Ollama*).

**En Vercel**: Ollama corre en tu ordenador y Vercel llega a él por un túnel. Arráncalo así y pon la URL que te dé en `OLLAMA_URL` (Vercel → *Settings → Environment Variables*, y *Redeploy*):
```powershell
ngrok http 11434 --host-header="localhost:11434"
#o con cloudflare:
cloudflared tunnel --url http://localhost:11434 --http-host-header localhost:11434
```
Para la prueba, cierra Ollama **o** el túnel.

Lanza un debate en el navegador (o llama a `/api/moderacion` como en la prueba 1).

**Qué debe verse**

- El debate se muestra con normalidad (la fase de debate no necesita Ollama).
- En la zona de síntesis aparece «Error en la fase de moderación · ollama» con el mensaje y un botón **Reintentar**.
- La respuesta de `/api/moderacion` es `503`:
  ```json
  {"error":"ollama no disponible","detalle":"ejecuta ollama serve","fase":"moderacion","proveedor":"ollama"}
  ```
  Con túnel, `detalle` cambia: «el túnel no llega a ollama…» si el túnel responde pero Ollama no, o «comprueba que el túnel de OLLAMA_URL está abierto…» si el túnel ya no existe. Si en Vercel no has puesto `OLLAMA_URL`, dice «configura OLLAMA_URL en Vercel…».
- Log: `ollama  moderacion ERROR ECONNREFUSED` (local), `ERROR TUNEL` (túnel sin Ollama) o `ERROR ENOTFOUND` (túnel caducado).
- Enciende Ollama (y el túnel) y pulsa **Reintentar**: solo se repite la moderación (en los logs sale una única línea `ollama  moderacion ok`, ninguna de `openai` ni `mistral`) y aparece la síntesis.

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
2. Mientras se genera, los avatares de OpenAI y Mistral están en espera; mientras DeepSeek prepara la conclusión, el suyo.
3. Abre la petición `debate` → *Response*. Cada turno tiene esta forma:
   ```json
   { "turno": 2, "modelo": "mistral", "personalidad": "esceptica", "texto": "...", "expresion": "wary" }
   ```
   `modelo` y `personalidad` los pone el servidor; `expresion` la elige el modelo (en los logs: `mistral turno 2 ok wary 1.0s`). Si el modelo no devuelve JSON, el log dice `ok texto-bruto` y la expresión es `idle`.
4. Abre la petición `moderacion` → *Response*: `{"moderacion": {"modelo": "deepseek", "acuerdos": [...], "desacuerdos": [...], "cuestionAbierta": "...", "expresion": "ponder"}}`.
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
