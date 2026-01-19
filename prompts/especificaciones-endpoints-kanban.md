# Especificaciones para Endpoints de Kanban de Candidatos

## Contexto
Implementar dos endpoints RESTful para un sistema de seguimiento de candidatos tipo kanban en una aplicación de gestión de procesos de entrevistas.

---

## 1. GET /positions/:id/candidates

### Objetivo
Obtener todos los candidatos en proceso para una posición específica con soporte de paginación.

### Parámetros de Ruta
- `:id` - ID de la posición (positionId)

### Query Parameters
- `page` (opcional, default: 1) - Número de página
- `limit` (opcional, default: 10) - Cantidad de resultados por página

### Reglas de Negocio
1. Filtrar por `positionId` en la tabla `Application`
2. **Solo incluir candidatos que tengan al menos una entrevista realizada** (tabla `Interview`)
3. Calcular el promedio de `score` únicamente de las entrevistas que tienen un valor de score (no null)
4. Ordenar por `applicationDate` o por `orderIndex` del step actual

### Estructura de Respuesta (200 OK)

```json
{
  "positionId": 1,
  "positionTitle": "Senior Developer",
  "pagination": {
    "currentPage": 1,
    "totalPages": 3,
    "totalCandidates": 25,
    "limit": 10
  },
  "candidates": [
    {
      "applicationId": 456,
      "candidateId": 123,
      "fullName": "John Doe",
      "currentInterviewStep": {
        "id": 2,
        "name": "Technical Interview",
        "orderIndex": 2
      },
      "averageScore": 8.5,
      "interviewCount": 2
    }
  ]
}
```

### Respuestas de Error
- **404 Not Found**: La posición no existe
```json
{
  "error": "Position not found",
  "message": "Position with id 1 does not exist"
}
```

- **500 Internal Server Error**: Error en el servidor
```json
{
  "error": "Internal server error",
  "message": "An unexpected error occurred"
}
```

### Consulta Prisma Sugerida

```typescript
const applications = await prisma.application.findMany({
  where: {
    positionId: parseInt(id),
    interviews: {
      some: {} // Solo aplicaciones con al menos una entrevista
    }
  },
  include: {
    candidate: {
      select: {
        id: true,
        firstName: true,
        lastName: true
      }
    },
    interviewStep: {
      select: {
        id: true,
        name: true,
        orderIndex: true
      }
    },
    interviews: {
      select: {
        score: true
      }
    },
    position: {
      select: {
        title: true
      }
    }
  },
  skip: (page - 1) * limit,
  take: limit
});

// Contar total para paginación
const totalCandidates = await prisma.application.count({
  where: {
    positionId: parseInt(id),
    interviews: {
      some: {}
    }
  }
});
```

### Cálculo del Promedio de Score

```typescript
const averageScore = application.interviews
  .filter(interview => interview.score !== null)
  .reduce((sum, interview) => sum + interview.score!, 0) / 
  application.interviews.filter(interview => interview.score !== null).length;
```

---

## 2. PUT /candidates/:id/stage

### Objetivo
Actualizar la etapa de entrevista de una aplicación con validación secuencial de progresión.

### Parámetros de Ruta
- `:id` - ID de la aplicación (applicationId)

### Body de la Petición

```json
{
  "interviewStepId": 3
}
```

### Validaciones Requeridas

1. **Existencia de la aplicación**: Verificar que `applicationId` existe
2. **Pertenencia al mismo flow**: El nuevo `interviewStepId` debe pertenecer al mismo `interviewFlow` que la posición
3. **Progresión secuencial**: El nuevo paso debe ser:
   - El paso inmediatamente siguiente (`orderIndex` actual + 1), O
   - El paso inmediatamente anterior (`orderIndex` actual - 1), O
   - El mismo paso actual (sin cambios)
   - **NO permitir saltos de pasos** (diferencia de orderIndex > 1)

### Respuesta Exitosa (200 OK)

```json
{
  "success": true,
  "applicationId": 456,
  "candidateFullName": "John Doe",
  "previousStep": {
    "id": 2,
    "name": "Technical Interview",
    "orderIndex": 2
  },
  "newStep": {
    "id": 3,
    "name": "HR Interview",
    "orderIndex": 3
  },
  "updatedAt": "2026-01-19T10:30:00Z"
}
```

### Respuestas de Error

#### 400 Bad Request - Salto de pasos
```json
{
  "error": "Invalid step transition",
  "message": "Cannot skip steps. Current step order is 2, requested step order is 5",
  "currentStep": {
    "id": 2,
    "name": "Technical Interview",
    "orderIndex": 2
  },
  "allowedSteps": [
    { "id": 1, "name": "Phone Screening", "orderIndex": 1 },
    { "id": 2, "name": "Technical Interview", "orderIndex": 2 },
    { "id": 3, "name": "HR Interview", "orderIndex": 3 }
  ]
}
```

#### 400 Bad Request - Step no pertenece al flow
```json
{
  "error": "Invalid interview step",
  "message": "The requested step does not belong to this position's interview flow"
}
```

#### 404 Not Found - Aplicación no encontrada
```json
{
  "error": "Application not found",
  "message": "Application with id 456 does not exist"
}
```

#### 404 Not Found - Step no encontrado
```json
{
  "error": "Interview step not found",
  "message": "Interview step with id 3 does not exist"
}
```

### Lógica de Validación Secuencial

```typescript
// 1. Obtener la aplicación actual con sus relaciones
const application = await prisma.application.findUnique({
  where: { id: parseInt(applicationId) },
  include: {
    interviewStep: true,
    position: {
      include: {
        interviewFlow: {
          include: {
            interviewSteps: {
              orderBy: {
                orderIndex: 'asc'
              }
            }
          }
        }
      }
    },
    candidate: {
      select: {
        firstName: true,
        lastName: true
      }
    }
  }
});

if (!application) {
  return res.status(404).json({
    error: "Application not found",
    message: `Application with id ${applicationId} does not exist`
  });
}

// 2. Obtener el nuevo step
const newStep = await prisma.interviewStep.findUnique({
  where: { id: interviewStepId }
});

if (!newStep) {
  return res.status(404).json({
    error: "Interview step not found",
    message: `Interview step with id ${interviewStepId} does not exist`
  });
}

// 3. Verificar que pertenece al mismo flow
const currentStep = application.interviewStep;
if (newStep.interviewFlowId !== currentStep.interviewFlowId) {
  return res.status(400).json({
    error: "Invalid interview step",
    message: "The requested step does not belong to this position's interview flow"
  });
}

// 4. Validar progresión secuencial
const orderDifference = Math.abs(newStep.orderIndex - currentStep.orderIndex);
if (orderDifference > 1) {
  return res.status(400).json({
    error: "Invalid step transition",
    message: `Cannot skip steps. Current step order is ${currentStep.orderIndex}, requested step order is ${newStep.orderIndex}`,
    currentStep: {
      id: currentStep.id,
      name: currentStep.name,
      orderIndex: currentStep.orderIndex
    },
    allowedSteps: application.position.interviewFlow.interviewSteps
  });
}

// 5. Actualizar el step
const updatedApplication = await prisma.application.update({
  where: { id: parseInt(applicationId) },
  data: {
    currentInterviewStep: interviewStepId
  },
  include: {
    interviewStep: true,
    candidate: true
  }
});
```

---

## Estructura de Archivos a Crear/Modificar

```
backend/src/
├── routes/
│   └── positionRoutes.ts         (NUEVO)
├── presentation/controllers/
│   └── positionController.ts     (NUEVO)
├── application/services/
│   └── positionService.ts        (NUEVO)
└── index.ts                      (MODIFICAR)
```

### positionRoutes.ts (NUEVO)

```typescript
import { Router } from 'express';
import { getCandidatesByPosition, updateCandidateStage } from '../presentation/controllers/positionController';

const router = Router();

// GET /positions/:id/candidates
router.get('/:id/candidates', getCandidatesByPosition);

// PUT /candidates/:id/stage (se incluye aquí aunque la ruta base sea /positions)
export default router;
```

### Ruta adicional en index.ts para el PUT

```typescript
// En candidateRoutes.ts o crear applicationRoutes.ts
import { Router } from 'express';
import { updateCandidateStage } from '../presentation/controllers/positionController';

const router = Router();

// PUT /candidates/:id/stage
router.put('/:id/stage', updateCandidateStage);

export default router;
```

### Integración en index.ts

```typescript
import positionRoutes from './routes/positionRoutes';
import applicationRoutes from './routes/applicationRoutes'; // Si decides crear este archivo

// Agregar después de las rutas existentes
app.use('/positions', positionRoutes);
app.use('/candidates', applicationRoutes); // Para el PUT /candidates/:id/stage
```

---

## Códigos de Estado HTTP

### GET /positions/:id/candidates
- **200 OK**: Solicitud exitosa con datos
- **404 Not Found**: Posición no encontrada
- **500 Internal Server Error**: Error del servidor

### PUT /candidates/:id/stage
- **200 OK**: Actualización exitosa
- **400 Bad Request**: Validación fallida (salto de pasos, step inválido)
- **404 Not Found**: Aplicación o step no encontrado
- **500 Internal Server Error**: Error del servidor

---

## Consideraciones Técnicas

### Manejo de Errores
- Usar try-catch en todos los controllers
- Loguear errores para debugging
- No exponer detalles internos en producción

### Performance
- Usar índices en las tablas para `positionId` y `applicationId`
- Considerar caché para posiciones con muchos candidatos
- Limitar el tamaño máximo de `limit` en paginación (ej: max 100)

### Testing
- Probar casos de borde: sin entrevistas, scores null, pasos inválidos
- Validar paginación con diferentes límites
- Probar transiciones válidas e inválidas de steps

### Seguridad
- Validar tipos de datos de entrada (usar validator.ts existente)
- Sanitizar parámetros para prevenir SQL injection (Prisma ya lo hace)
- Considerar rate limiting para prevenir abuso

---

## Ejemplo de Uso

### Obtener candidatos de una posición

```bash
# Sin paginación
GET http://localhost:3010/positions/1/candidates

# Con paginación
GET http://localhost:3010/positions/1/candidates?page=2&limit=20
```

### Actualizar stage de un candidato

```bash
PUT http://localhost:3010/candidates/456/stage
Content-Type: application/json

{
  "interviewStepId": 3
}
```

---

## Checklist de Implementación

- [ ] Crear `positionService.ts` con lógica de negocio
- [ ] Crear `positionController.ts` con manejo de requests
- [ ] Crear `positionRoutes.ts` para GET endpoint
- [ ] Crear `applicationRoutes.ts` (o modificar candidateRoutes.ts) para PUT endpoint
- [ ] Modificar `index.ts` para registrar las nuevas rutas
- [ ] Implementar cálculo de promedio de scores
- [ ] Implementar lógica de validación secuencial
- [ ] Implementar paginación
- [ ] Agregar manejo de errores consistente
- [ ] Probar todos los casos de uso
- [ ] Documentar en README o crear documentación API
