# Prompt: Implementar Endpoint PUT /candidates/:id/stage

## Contexto del Proyecto

Sistema de gestión de procesos de entrevistas tipo ATS (Applicant Tracking System) con interfaz kanban. El proyecto utiliza:
- **Backend**: Node.js + Express + TypeScript
- **ORM**: Prisma
- **Base de datos**: PostgreSQL
- **Arquitectura**: Capas (routes → controllers → services)

## Modelos de Base de Datos Relevantes

```prisma
model Application {
  id                   Int            @id @default(autoincrement())
  positionId           Int
  candidateId          Int
  applicationDate      DateTime
  currentInterviewStep Int            // Campo a actualizar
  notes                String?
  position             Position       @relation(fields: [positionId], references: [id])
  candidate            Candidate      @relation(fields: [candidateId], references: [id])
  interviewStep        InterviewStep  @relation(fields: [currentInterviewStep], references: [id])
  interviews           Interview[]
}

model Candidate {
  id                Int               @id @default(autoincrement())
  firstName         String            @db.VarChar(100)
  lastName          String            @db.VarChar(100)
  email             String            @unique @db.VarChar(255)
  applications      Application[]
}

model Position {
  id                Int              @id @default(autoincrement())
  companyId         Int
  interviewFlowId   Int              // Flujo de entrevistas asociado
  title             String
  interviewFlow     InterviewFlow    @relation(fields: [interviewFlowId], references: [id])
  applications      Application[]
}

model InterviewFlow {
  id          Int       @id @default(autoincrement())
  description String?
  interviewSteps InterviewStep[]
  positions   Position[]
}

model InterviewStep {
  id              Int            @id @default(autoincrement())
  interviewFlowId Int            // Flujo al que pertenece
  interviewTypeId Int
  name            String         // Ej: "Phone Screening", "Technical Interview"
  orderIndex      Int            // Orden secuencial: 1, 2, 3, etc.
  interviewFlow   InterviewFlow  @relation(fields: [interviewFlowId], references: [id])
  applications    Application[]
  interviews      Interview[]
}
```

---

## Objetivo

Crear el endpoint **PUT /candidates/:id/stage** que permita actualizar la etapa del proceso de entrevista de un candidato, con **validación secuencial** estricta para prevenir saltos de pasos.

---

## Especificaciones del Endpoint

### Ruta
```
PUT /candidates/:id/stage
```

### Parámetros de Ruta
- `:id` - ID de la aplicación (applicationId)
  - **Nota**: Aunque la ruta dice "candidates", el ID es el `applicationId` porque un candidato puede tener múltiples aplicaciones

### Body de la Petición

```json
{
  "interviewStepId": 3
}
```

### Validaciones Requeridas

El endpoint debe realizar las siguientes validaciones en orden:

1. **Existencia de la aplicación**: Verificar que el `applicationId` existe en la base de datos
   
2. **Existencia del nuevo step**: Verificar que el `interviewStepId` existe

3. **Pertenencia al mismo flow**: El nuevo `interviewStepId` debe pertenecer al mismo `interviewFlow` que la posición de la aplicación

4. **Progresión secuencial**: El nuevo paso debe cumplir:
   - Ser el paso inmediatamente siguiente (`orderIndex` actual + 1), O
   - Ser el paso inmediatamente anterior (`orderIndex` actual - 1), O
   - Ser el mismo paso actual (sin cambios)
   - **NO permitir saltos de pasos** (diferencia absoluta de `orderIndex` > 1)

### Estructura de Respuesta Exitosa (200 OK)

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

#### 400 Bad Request - Step no pertenece al flow
```json
{
  "error": "Invalid interview step",
  "message": "The requested step does not belong to this position's interview flow"
}
```

#### 400 Bad Request - Salto de pasos (validación secuencial)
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

#### 400 Bad Request - Parámetros inválidos
```json
{
  "error": "Invalid parameters",
  "message": "interviewStepId is required and must be a positive integer"
}
```

#### 500 Internal Server Error
```json
{
  "error": "Internal server error",
  "message": "An unexpected error occurred"
}
```

---

## Implementación Sugerida

### 1. Service con Lógica de Validación

```typescript
// positionService.ts (o applicationService.ts)

export const updateApplicationStage = async (
  applicationId: number,
  newInterviewStepId: number
) => {
  // 1. Obtener la aplicación con todas las relaciones necesarias
  const application = await prisma.application.findUnique({
    where: { id: applicationId },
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
    throw { code: 'NOT_FOUND', message: 'Application not found' };
  }

  // 2. Obtener el nuevo step
  const newStep = await prisma.interviewStep.findUnique({
    where: { id: newInterviewStepId }
  });

  if (!newStep) {
    throw { code: 'STEP_NOT_FOUND', message: 'Interview step not found' };
  }

  const currentStep = application.interviewStep;

  // 3. Verificar que el nuevo step pertenece al mismo flow
  if (newStep.interviewFlowId !== currentStep.interviewFlowId) {
    throw {
      code: 'INVALID_FLOW',
      message: 'The requested step does not belong to this position\'s interview flow'
    };
  }

  // 4. Validar progresión secuencial
  const orderDifference = Math.abs(newStep.orderIndex - currentStep.orderIndex);
  
  if (orderDifference > 1) {
    throw {
      code: 'INVALID_TRANSITION',
      message: `Cannot skip steps. Current step order is ${currentStep.orderIndex}, requested step order is ${newStep.orderIndex}`,
      currentStep: {
        id: currentStep.id,
        name: currentStep.name,
        orderIndex: currentStep.orderIndex
      },
      allowedSteps: application.position.interviewFlow.interviewSteps
    };
  }

  // 5. Actualizar la aplicación
  const updatedApplication = await prisma.application.update({
    where: { id: applicationId },
    data: {
      currentInterviewStep: newInterviewStepId
    },
    include: {
      interviewStep: true,
      candidate: {
        select: {
          firstName: true,
          lastName: true
        }
      }
    }
  });

  return {
    application: updatedApplication,
    previousStep: currentStep,
    newStep: newStep
  };
};
```

### 2. Controller

```typescript
// positionController.ts (o applicationController.ts)

import { Request, Response } from 'express';
import { updateApplicationStage } from '../../application/services/positionService';

export const updateCandidateStage = async (req: Request, res: Response) => {
  try {
    const applicationId = parseInt(req.params.id);
    const { interviewStepId } = req.body;

    // Validar parámetros
    if (isNaN(applicationId) || applicationId <= 0) {
      return res.status(400).json({
        error: 'Invalid parameter',
        message: 'Application ID must be a positive integer'
      });
    }

    if (!interviewStepId || isNaN(interviewStepId) || interviewStepId <= 0) {
      return res.status(400).json({
        error: 'Invalid parameters',
        message: 'interviewStepId is required and must be a positive integer'
      });
    }

    const result = await updateApplicationStage(applicationId, interviewStepId);

    res.status(200).json({
      success: true,
      applicationId: result.application.id,
      candidateFullName: `${result.application.candidate.firstName} ${result.application.candidate.lastName}`,
      previousStep: {
        id: result.previousStep.id,
        name: result.previousStep.name,
        orderIndex: result.previousStep.orderIndex
      },
      newStep: {
        id: result.newStep.id,
        name: result.newStep.name,
        orderIndex: result.newStep.orderIndex
      },
      updatedAt: new Date().toISOString()
    });

  } catch (error: any) {
    console.error('Error updating candidate stage:', error);

    // Manejo de errores específicos
    if (error.code === 'NOT_FOUND') {
      return res.status(404).json({
        error: 'Application not found',
        message: `Application with id ${req.params.id} does not exist`
      });
    }

    if (error.code === 'STEP_NOT_FOUND') {
      return res.status(404).json({
        error: 'Interview step not found',
        message: `Interview step with id ${req.body.interviewStepId} does not exist`
      });
    }

    if (error.code === 'INVALID_FLOW') {
      return res.status(400).json({
        error: 'Invalid interview step',
        message: error.message
      });
    }

    if (error.code === 'INVALID_TRANSITION') {
      return res.status(400).json({
        error: 'Invalid step transition',
        message: error.message,
        currentStep: error.currentStep,
        allowedSteps: error.allowedSteps
      });
    }

    // Error genérico
    res.status(500).json({
      error: 'Internal server error',
      message: 'An unexpected error occurred'
    });
  }
};
```

### 3. Rutas

```typescript
// applicationRoutes.ts (NUEVO) o modificar candidateRoutes.ts

import { Router } from 'express';
import { updateCandidateStage } from '../presentation/controllers/positionController';

const router = Router();

// PUT /candidates/:id/stage
router.put('/:id/stage', updateCandidateStage);

export default router;
```

### 4. Registrar Rutas en index.ts

```typescript
// index.ts

import applicationRoutes from './routes/applicationRoutes';

// ... después de las rutas existentes
app.use('/candidates', applicationRoutes);
```

---

## Estructura de Archivos a Crear

```
backend/src/
├── routes/
│   └── applicationRoutes.ts                 (NUEVO)
│       // O modificar candidateRoutes.ts existente
├── presentation/controllers/
│   └── positionController.ts                (NUEVO o MODIFICAR)
│       // Agregar función updateCandidateStage
├── application/services/
│   └── positionService.ts                   (NUEVO o MODIFICAR)
│       // Agregar función updateApplicationStage
└── index.ts                                 (MODIFICAR)
```

---

## Diagrama de Flujo de Validación

```
1. ¿Existe applicationId?
   └─ NO → 404 Application not found
   └─ SÍ → Continuar

2. ¿Existe interviewStepId?
   └─ NO → 404 Interview step not found
   └─ SÍ → Continuar

3. ¿Pertenece al mismo interviewFlow?
   └─ NO → 400 Invalid interview step
   └─ SÍ → Continuar

4. ¿Es transición secuencial válida?
   └─ NO → 400 Invalid step transition (con detalles)
   └─ SÍ → Actualizar y retornar 200
```

---

## Consideraciones Técnicas

### Validación Secuencial
- **Movimiento hacia adelante**: `newOrderIndex = currentOrderIndex + 1` ✅
- **Movimiento hacia atrás**: `newOrderIndex = currentOrderIndex - 1` ✅
- **Sin cambio**: `newOrderIndex = currentOrderIndex` ✅
- **Salto de pasos**: `|newOrderIndex - currentOrderIndex| > 1` ❌

### Manejo de Errores
- Usar códigos de error personalizados para facilitar el manejo
- Loguear todos los errores para debugging
- Proveer información útil en errores de validación
- No exponer stack traces en producción

### Transacciones
- Considerar usar transacciones de Prisma si se agregan operaciones adicionales
- Por ahora solo hay un `update`, no es crítico

### Testing
- **Caso exitoso**: Mover al siguiente paso
- **Caso exitoso**: Mover al paso anterior
- **Caso exitoso**: Mantener en el mismo paso
- **Caso fallido**: Intentar saltar 2 o más pasos
- **Caso fallido**: Usar step de otro flow
- **Caso fallido**: Application inexistente
- **Caso fallido**: Step inexistente

### Seguridad
- Validar tipos de datos
- Usar Prisma para prevenir SQL injection
- Considerar autenticación/autorización (¿puede cualquiera mover candidatos?)

---

## Ejemplo de Uso

### Request exitoso - Mover al siguiente paso

```bash
PUT http://localhost:3010/candidates/456/stage
Content-Type: application/json

{
  "interviewStepId": 3
}
```

**Response (200 OK)**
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

### Request fallido - Salto de pasos

```bash
PUT http://localhost:3010/candidates/456/stage
Content-Type: application/json

{
  "interviewStepId": 5
}
```

**Response (400 Bad Request)**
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
    { "id": 3, "name": "HR Interview", "orderIndex": 3 },
    { "id": 4, "name": "Final Interview", "orderIndex": 4 },
    { "id": 5, "name": "Offer", "orderIndex": 5 }
  ]
}
```

---

## Checklist de Implementación

- [ ] Crear o modificar service con función `updateApplicationStage`
- [ ] Implementar validación de existencia de application
- [ ] Implementar validación de existencia de interview step
- [ ] Implementar validación de pertenencia al mismo flow
- [ ] Implementar validación de progresión secuencial (orderIndex)
- [ ] Crear o modificar controller con función `updateCandidateStage`
- [ ] Crear o modificar routes con la ruta PUT
- [ ] Registrar las rutas en `index.ts`
- [ ] Implementar manejo de errores con códigos específicos
- [ ] Validar parámetros de entrada (applicationId, interviewStepId)
- [ ] Probar caso exitoso: mover al siguiente paso
- [ ] Probar caso exitoso: mover al paso anterior
- [ ] Probar caso fallido: salto de pasos
- [ ] Probar caso fallido: step de otro flow
- [ ] Probar casos 404 (application y step)
- [ ] Verificar que la respuesta incluye toda la información requerida
- [ ] Documentar el endpoint en README o API docs

---

## Notas Adicionales

### Extensiones Futuras
- Agregar logs de auditoría (quién movió al candidato y cuándo)
- Agregar campo `notes` opcional en el body para documentar el cambio
- Enviar notificaciones cuando un candidato avanza de etapa
- Permitir "saltar" pasos solo con permisos especiales (rol admin)

### Consideraciones de UX
- El frontend debe mostrar solo los pasos válidos (anterior, actual, siguiente)
- Considerar agregar un campo `canMoveForward` y `canMoveBackward` en la respuesta del GET

### Alternativa de Diseño
Si prefieres que el endpoint esté bajo `/applications` en vez de `/candidates`:
```
PUT /applications/:id/stage
```
Esto sería más semánticamente correcto ya que estás actualizando una Application, no un Candidate.
