# Pruebas de debate-ia

Antes de empezar:

1. Copia `.env.example` a `.env` (si no existe) y pega tus keys en `OPENAI_API_KEY` y `MISTRAL_API_KEY`.
2. Arranca Ollama y descarga el modelo del moderador:
   ```
   ollama serve
   ollama pull deepseek-r1:8b
   ```
3. Arranca el servidor en otra terminal: `npm start` (o `node server.js`). Al arrancar carga el modelo de Ollama en memoria y lo registra con una línea `ollama  precarga ok`. Si Ollama está parado sale `precarga ERROR ECONNREFUSED`, pero el servidor sigue funcionando.

Todas las pruebas se hacen contra `http://localhost:3000`. Cada una tiene dos versiones:

- **bash / Git Bash**: `curl`.
- **PowerShell**: `curl.exe` (en PowerShell 5.1, `curl` a secas es un alias de `Invoke-WebRequest`).
  Para no pelearse con las comillas del JSON, el body se guarda primero en un archivo y se envía con `--data-binary "@archivo"`.

Con `-i` se ve el código HTTP de la respuesta.

---

## 1. Debate completo

**bash**
```bash
curl -i -X POST http://localhost:3000/api/debate \
  -H "Content-Type: application/json" \
  -d '{"pregunta":"¿Debería la IA sustituir los exámenes escritos?","perfilOpenai":"optimista","perfilMistral":"esceptico"}'
```

**PowerShell**
```powershell
'{"pregunta":"¿Debería la IA sustituir los exámenes escritos?","perfilOpenai":"optimista","perfilMistral":"esceptico"}' | Out-File -Encoding utf8 body.json
curl.exe -i -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" --data-binary "@body.json"
```

**Qué debe verse**

- Respuesta `200` con `pregunta`, `perfiles`, un array `turnos` con 10 elementos (turnos 1 a 5, alternando `openai` y `mistral`; el 5 de cada uno es su opinión final) y un campo `moderacion` separado:
  ```json
  "moderacion": { "participante": "deepseek", "acuerdos": [...], "desacuerdos": [...], "cuestionAbierta": "..." }
  ```
  (si r1 no devuelve JSON válido, `moderacion` trae `textoBruto` con el texto tal cual).
- En la terminal del servidor, una línea por llamada de los tres proveedores:
  ```
  [17:42:01] openai  turno 1 ok 1.3s
  [17:42:03] mistral turno 1 ok 1.1s
  ...
  [17:42:14] mistral turno 5 ok 1.0s
  [17:42:50] ollama  moderacion ok 36.2s
  ```
- En el navegador (`http://localhost:3000`): turnos de OpenAI a la izquierda y de Mistral a la derecha con nombre, perfil y contador x/5, y al final el bloque verde de DeepSeek con acuerdos, desacuerdos y cuestión abierta.

---

## 2. Personalidades

Se repite la misma pregunta cambiando **solo** el perfil de OpenAI (de `optimista` a `filosofo`) y se comparan los textos de `openai` en los dos resultados.

**bash**
```bash
curl -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" \
  -d '{"pregunta":"¿Es buena idea la semana laboral de 4 días?","perfilOpenai":"optimista","perfilMistral":"pragmatico"}'

curl -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" \
  -d '{"pregunta":"¿Es buena idea la semana laboral de 4 días?","perfilOpenai":"filosofo","perfilMistral":"pragmatico"}'
```

**PowerShell**
```powershell
'{"pregunta":"¿Es buena idea la semana laboral de 4 días?","perfilOpenai":"optimista","perfilMistral":"pragmatico"}' | Out-File -Encoding utf8 a.json
'{"pregunta":"¿Es buena idea la semana laboral de 4 días?","perfilOpenai":"filosofo","perfilMistral":"pragmatico"}' | Out-File -Encoding utf8 b.json
curl.exe -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" --data-binary "@a.json"
curl.exe -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" --data-binary "@b.json"
```

Los perfiles disponibles se consultan con `curl http://localhost:3000/api/perfiles` (`curl.exe` en PowerShell): devuelve solo `id` y `nombre`.

**Qué debe verse**: con `optimista`, OpenAI defiende la idea con entusiasmo; con `filosofo`, habla de valores y hace preguntas de fondo. Mistral mantiene su tono pragmático, aunque responde a lo que dice cada versión de OpenAI.

**Cómo funciona**

1. El perfil llega en el body como un id (`perfilOpenai`, `perfilMistral`).
2. El servidor lo valida contra `perfiles.js` con `buscarPerfil(id)` antes de llamar a ningún modelo; si no existe devuelve 400.
3. En cada turno, el `system` de ese perfil (más las normas del debate y el número de intervención) se envía como primer mensaje con `role: "system"`. Después va el historial: lo que dijo ese participante como `assistant` y lo que dijo el rival como `user`. El frontend nunca ve ni envía el texto del prompt, solo el id.

---

## 3. Entrada inválida

**bash**
```bash
#pregunta vacía (solo espacios)
curl -i -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" \
  -d '{"pregunta":"   ","perfilOpenai":"optimista","perfilMistral":"esceptico"}'

#perfil inexistente
curl -i -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" \
  -d '{"pregunta":"¿Café o té?","perfilOpenai":"pirata","perfilMistral":"esceptico"}'
```

**PowerShell**
```powershell
'{"pregunta":"   ","perfilOpenai":"optimista","perfilMistral":"esceptico"}' | Out-File -Encoding utf8 vacia.json
curl.exe -i -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" --data-binary "@vacia.json"

'{"pregunta":"¿Café o té?","perfilOpenai":"pirata","perfilMistral":"esceptico"}' | Out-File -Encoding utf8 perfil.json
curl.exe -i -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" --data-binary "@perfil.json"
```

**Qué debe verse**

- `HTTP/1.1 400 Bad Request` con `{"error":"la pregunta no puede estar vacía"}`.
- `HTTP/1.1 400 Bad Request` con `{"error":"perfil desconocido: pirata"}`.
- En la terminal del servidor **no aparece ninguna línea nueva**: la validación ocurre antes de cualquier llamada a un modelo.

---

## 4. Ollama no disponible

1. Para Ollama: cierra la terminal de `ollama serve` o, en Windows, sal de Ollama desde el icono de la bandeja (o `taskkill /IM ollama.exe /F` y `taskkill /IM "ollama app.exe" /F`).
2. Lanza el mismo debate de la prueba 1.

**Qué debe verse**

- Los 10 turnos de OpenAI y Mistral se hacen (salen en los logs) y al llegar a la moderación:
  ```
  [17:42:40] ollama  moderacion ERROR ECONNREFUSED 0.0s
  ```
- Respuesta `HTTP/1.1 503 Service Unavailable`:
  ```json
  {"error":"ollama no disponible","detalle":"ejecuta ollama serve","fase":"moderacion"}
  ```
- En el navegador, la card muestra el error con `fase moderacion`.

3. Arranca de nuevo Ollama (`ollama serve`) y repite la petición: ahora responde `200`, el debate se completa con la síntesis de DeepSeek y el log muestra `ollama  moderacion ok`.

---

## Otros errores controlados

| Caso | Código | Body |
|---|---|---|
| Falla OpenAI o Mistral (key mal, sin saldo, sin conexión…) | 502 | `{"error":"fallo en openai","detalle":"...","fase":"debate","turno":N}` |
| OpenAI o Mistral tardan más de 30 s | 504 | mismo formato, `detalle` indica el tiempo agotado |
| Ollama tarda más de 120 s | 504 | `{"error":"fallo en ollama","detalle":"...","fase":"moderacion"}` |
| El modelo `deepseek-r1:8b` no está descargado | 502 | `detalle` sugiere `ollama pull deepseek-r1:8b` |

Las API keys nunca aparecen en las respuestas ni en los logs: solo se leen del `.env`, que está en el `.gitignore`.

---

## 5. Moderación desde el navegador (app en Vercel)

En Vercel, `/api/debate` se ejecuta en un servidor de Vercel: allí `localhost:11434` es esa máquina, no tu ordenador, así que no hay Ollama. Por eso, cuando la página **no** se abre desde `localhost`, el frontend envía `"moderacion": "navegador"`: el servidor devuelve solo los turnos (`moderacion: null` y `nombresPerfil`) y es tu navegador el que llama a `http://localhost:11434/api/chat` (código en `public/ollama.js` y `public/moderacion.js`).

**Permitir a Ollama tu dominio de Vercel (CORS)**, en PowerShell:
```powershell
setx OLLAMA_ORIGINS "https://debate-daw-3.vercel.app"
```
Cierra Ollama desde el icono de la bandeja y ábrelo de nuevo (o vuelve a lanzar `ollama serve` en una terminal nueva) para que lea la variable.

**Comprobarlo**:
```powershell
curl.exe -i -X OPTIONS http://localhost:11434/api/chat -H "Origin: https://debate-daw-3.vercel.app" -H "Access-Control-Request-Method: POST"
```
- Sin configurar: `403 Forbidden`, sin cabecera `Access-Control-Allow-Origin`.
- Configurado: `204 No Content` con `Access-Control-Allow-Origin: https://debate-daw-3.vercel.app`.

**Probar el modo navegador con curl** (el servidor no llama a Ollama):
```powershell
'{"pregunta":"¿Café o té?","perfilOpenai":"optimista","perfilMistral":"esceptico","moderacion":"navegador"}' | Out-File -Encoding utf8 nav.json
curl.exe -X POST http://localhost:3000/api/debate -H "Content-Type: application/json" --data-binary "@nav.json"
```
Debe responder `200` con `"moderacion": null` y en los logs solo aparecen las líneas de `openai` y `mistral`.
