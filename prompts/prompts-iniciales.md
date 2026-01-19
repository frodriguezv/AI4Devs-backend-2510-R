Hagamos un cambio en el proycto ya que mi Docker esta corriendo en 192.168.1.129 en vez de localhost. 

--------------

Modo ASK:

Actua como arquietecto en backend , Ayudame a generar un promp basandote en estas instrucciones

Tu misión es crear dos nuevos endpoints que nos permitirán manipular la lista de candidatos de una aplicación en una interfaz tipo kanban.

GET /positions/:id/candidates
Este endpoint recogerá todos los candidatos en proceso para una determinada posición, es decir, todas las aplicaciones para un determinado positionID. Debe proporcionar la siguiente información básica:

-Nombre completo del candidato (de la tabla candidate).
-current_interview_step: en qué fase del proceso está el candidato (de la tabla application).
-La puntuación media del candidato. Recuerda que cada entrevist (interview) realizada por el candidato tiene un score

PUT /candidates/:id/stage
Este endpoint actualizará la etapa del candidato movido. Permite modificar la fase actual del proceso de entrevista en la que se encuentra un candidato específico.


Genera el resultado en un archivo .md dentro del folder @prompts

---------------------


Toma el archivo @prompts/especificaciones-endpoints-kanban.md  y dividamoslo en dos nuevos archivos .md para tener prompts idependientes, uno para GET /positions/:id/candidates y el otro para PUT /candidates/:id/stage , ambos deben in en el folder @prompts/ 


--------------

Implementa @prompts/prompt-get-candidates-by-position.md 


--------------

Genera unas pruebas para testear el endpoint getCandidatesByPosition

----------------

Genera un curl para que pruebe el endpoint manualmente

Respuesta: # Caso exitoso
echo "=== Test 1: Request exitoso ==="
curl -s http://10.211.55.5:3010/positions/1/candidates | jq

echo "\n=== Test 2: Con paginación ==="
curl -s "http://10.211.55.5:3010/positions/1/candidates?page=1&limit=1" | jq

echo "\n=== Test 3: Posición inexistente (404) ==="
curl -s http://10.211.55.5:3010/positions/999/candidates | jq

echo "\n=== Test 4: ID inválido (400) ==="
curl -s http://10.211.55.5:3010/positions/abc/candidates | jq

echo "\n=== Test 5: Parámetros inválidos (400) ==="
curl -s "http://10.211.55.5:3010/positions/1/candidates?page=-1" | jq

---------------

Implementa @prompts/prompt-update-candidate-stage.md 

--------------

Genera un curl para probar manualmente 

Resultado: 
curl -X PUT http://10.211.55.5:3010/candidates/3/stage \
  -H "Content-Type: application/json" \
  -d '{"interviewStepId": 3}'