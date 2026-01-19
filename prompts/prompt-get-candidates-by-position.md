# Prompt: Implementar Endpoint GET /positions/:id/candidates

## Contexto del Proyecto

Sistema de gestión de procesos de entrevistas tipo ATS (Applicant Tracking System) con interfaz kanban. El proyecto utiliza:
- **Backend**: Node.js + Express + TypeScript
- **ORM**: Prisma
- **Base de datos**: PostgreSQL
- **Arquitectura**: Capas (routes → controllers → services)

## Modelos de Base de Datos Relevantes

```prisma
model Position {
  id                Int              @id @default(autoincrement())
  companyId         Int
  interviewFlowId   Int
  title             String
  description       String
  status            String           @default("Draft")
  applications      Application[]
  // ... otros campos
}

model Application {
  id                   Int            @id @default(autoincrement())
  positionId           Int
  candidateId          Int
  applicationDate      DateTime
  currentInterviewStep Int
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

model Interview {
  id               Int            @id @default(autoincrement())
  applicationId    Int
  interviewStepId  Int
  employeeId       Int
  interviewDate    DateTime
  result           String?
  score            Int?           // Puede ser null
  notes            String?
  application      Application    @relation(fields: [applicationId], references: [id])
}

model InterviewStep {
  id              Int            @id @default(autoincrement())
  interviewFlowId Int
  interviewTypeId Int
  name            String
  orderIndex      Int           // Orden del paso en el flujo
  applications    Application[]
  interviews      Interview[]
}
```

---

## Objetivo

Crear el endpoint **GET /positions/:id/candidates** que permita visualizar todos los candidatos en proceso para una posición específica en una interfaz tipo kanban.

---

## Especificaciones del Endpoint

### Ruta
```
GET /positions/:id/candidates
```

### Parámetros de Ruta
- `:id` - ID de la posición (positionId)

### Query Parameters (Paginación)
- `page` (opcional, default: 1) - Número de página
- `limit` (opcional, default: 10) - Cantidad de resultados por página
- **Limitar el máximo de limit a 100** para prevenir sobrecarga

### Reglas de Negocio

1. **Filtrado por posición**: Obtener todas las aplicaciones donde `positionId` coincida con el parámetro
2. **Solo candidatos entrevistados**: Incluir únicamente candidatos que tengan al menos una entrevista realizada (tabla `Interview`)
3. **Cálculo de score promedio**: 
   - Calcular el promedio de `score` de todas las entrevistas del candidato
   - **Solo considerar entrevistas donde score NO sea null**
   - Si no hay entrevistas con score, retornar `null` o `0`
4. **Información a retornar por candidato**:
   - `applicationId`: ID de la aplicación
   - `candidateId`: ID del candidato
   - `fullName`: Concatenación de `firstName` + `lastName`
   - `currentInterviewStep`: Objeto con `id`, `name` y `orderIndex` del paso actual
   - `averageScore`: Promedio calculado
   - `interviewCount`: Cantidad total de entrevistas realizadas

### Estructura de Respuesta Exitosa (200 OK)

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
    },
    {
      "applicationId": 457,
      "candidateId": 124,
      "fullName": "Jane Smith",
      "currentInterviewStep": {
        "id": 1,
        "name": "Phone Screening",
        "orderIndex": 1
      },
      "averageScore": 9.0,
      "interviewCount": 1
    }
  ]
}
```

### Respuestas de Error

#### 404 Not Found - Posición no existe
```json
{
  "error": "Position not found",
  "message": "Position with id 1 does not exist"
}
```

#### 400 Bad Request - Parámetros inválidos
```json
{
  "error": "Invalid parameters",
  "message": "Page and limit must be positive integers"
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

### 1. Consulta Prisma para Obtener Candidatos

```typescript
// positionService.ts

export const getCandidatesByPositionId = async (
  positionId: number,
  page: number = 1,
  limit: number = 10
) => {
  // Validar límite máximo
  const validLimit = Math.min(limit, 100);
  
  // Verificar que la posición existe
  const position = await prisma.position.findUnique({
    where: { id: positionId },
    select: { id: true, title: true }
  });

  if (!position) {
    throw new Error('Position not found');
  }

  // Obtener aplicaciones con candidatos que tienen entrevistas
  const applications = await prisma.application.findMany({
    where: {
      positionId: positionId,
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
      }
    },
    skip: (page - 1) * validLimit,
    take: validLimit,
    orderBy: {
      applicationDate: 'desc' // O por interviewStep.orderIndex
    }
  });

  // Contar total de candidatos para paginación
  const totalCandidates = await prisma.application.count({
    where: {
      positionId: positionId,
      interviews: {
        some: {}
      }
    }
  });

  return {
    position,
    applications,
    totalCandidates,
    currentPage: page,
    limit: validLimit
  };
};
```

### 2. Cálculo del Promedio de Score

```typescript
// Función helper para calcular el promedio
const calculateAverageScore = (interviews: Array<{ score: number | null }>): number | null => {
  const validScores = interviews
    .map(interview => interview.score)
    .filter((score): score is number => score !== null);
  
  if (validScores.length === 0) {
    return null;
  }
  
  const sum = validScores.reduce((acc, score) => acc + score, 0);
  return Number((sum / validScores.length).toFixed(2));
};
```

### 3. Controller

```typescript
// positionController.ts

import { Request, Response } from 'express';
import { getCandidatesByPositionId } from '../../application/services/positionService';

export const getCandidatesByPosition = async (req: Request, res: Response) => {
  try {
    const positionId = parseInt(req.params.id);
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 10;

    // Validar parámetros
    if (isNaN(positionId) || positionId <= 0) {
      return res.status(400).json({
        error: 'Invalid parameter',
        message: 'Position ID must be a positive integer'
      });
    }

    if (page <= 0 || limit <= 0) {
      return res.status(400).json({
        error: 'Invalid parameters',
        message: 'Page and limit must be positive integers'
      });
    }

    const result = await getCandidatesByPositionId(positionId, page, limit);

    // Formatear respuesta
    const candidates = result.applications.map(app => ({
      applicationId: app.id,
      candidateId: app.candidate.id,
      fullName: `${app.candidate.firstName} ${app.candidate.lastName}`,
      currentInterviewStep: {
        id: app.interviewStep.id,
        name: app.interviewStep.name,
        orderIndex: app.interviewStep.orderIndex
      },
      averageScore: calculateAverageScore(app.interviews),
      interviewCount: app.interviews.length
    }));

    const totalPages = Math.ceil(result.totalCandidates / result.limit);

    res.status(200).json({
      positionId: result.position.id,
      positionTitle: result.position.title,
      pagination: {
        currentPage: result.currentPage,
        totalPages,
        totalCandidates: result.totalCandidates,
        limit: result.limit
      },
      candidates
    });

  } catch (error: any) {
    console.error('Error getting candidates by position:', error);
    
    if (error.message === 'Position not found') {
      return res.status(404).json({
        error: 'Position not found',
        message: `Position with id ${req.params.id} does not exist`
      });
    }

    res.status(500).json({
      error: 'Internal server error',
      message: 'An unexpected error occurred'
    });
  }
};
```

### 4. Rutas

```typescript
// positionRoutes.ts

import { Router } from 'express';
import { getCandidatesByPosition } from '../presentation/controllers/positionController';

const router = Router();

// GET /positions/:id/candidates
router.get('/:id/candidates', getCandidatesByPosition);

export default router;
```

### 5. Registrar Rutas en index.ts

```typescript
// index.ts

import positionRoutes from './routes/positionRoutes';

// ... después de las rutas existentes
app.use('/positions', positionRoutes);
```

---

## Estructura de Archivos a Crear

```
backend/src/
├── routes/
│   └── positionRoutes.ts                    (NUEVO)
├── presentation/controllers/
│   └── positionController.ts                (NUEVO)
├── application/services/
│   └── positionService.ts                   (NUEVO)
└── index.ts                                 (MODIFICAR)
```

---

## Consideraciones Técnicas

### Performance
- **Índices de base de datos**: Asegúrate de tener índices en `positionId` y `applicationId`
- **Lazy loading vs Eager loading**: Usa `include` de Prisma para evitar N+1 queries
- **Límite de paginación**: Máximo 100 resultados por página

### Manejo de Errores
- Validar todos los parámetros de entrada
- Usar try-catch en el controller
- Loguear errores para debugging (console.error)
- No exponer detalles internos del servidor en producción

### Testing
- Caso con candidatos sin entrevistas (no deben aparecer)
- Caso con entrevistas sin score (score debe ser null o 0)
- Caso con paginación (múltiples páginas)
- Caso con posición inexistente (404)
- Caso con parámetros inválidos (400)

### Seguridad
- Sanitización de parámetros (Prisma lo hace automáticamente)
- Validación de tipos (parseInt, isNaN)
- Rate limiting (considerar implementar middleware)

---

## Ejemplo de Uso

### Request sin paginación (usa defaults)
```bash
GET http://localhost:3010/positions/1/candidates
```

### Request con paginación
```bash
GET http://localhost:3010/positions/1/candidates?page=2&limit=20
```

### Response esperada
```json
{
  "positionId": 1,
  "positionTitle": "Senior Developer",
  "pagination": {
    "currentPage": 2,
    "totalPages": 3,
    "totalCandidates": 45,
    "limit": 20
  },
  "candidates": [...]
}
```

---

## Checklist de Implementación

- [ ] Crear `positionService.ts` con la función `getCandidatesByPositionId`
- [ ] Implementar función helper `calculateAverageScore`
- [ ] Crear `positionController.ts` con el handler `getCandidatesByPosition`
- [ ] Crear `positionRoutes.ts` con la ruta GET
- [ ] Registrar las rutas en `index.ts`
- [ ] Validar parámetros de entrada (ID, page, limit)
- [ ] Implementar filtro para solo incluir candidatos con entrevistas
- [ ] Implementar cálculo de promedio de scores (ignorando nulls)
- [ ] Implementar paginación correctamente
- [ ] Agregar manejo de errores (404, 400, 500)
- [ ] Probar con diferentes escenarios (con/sin entrevistas, con/sin scores)
- [ ] Verificar performance con muchos candidatos
- [ ] Documentar el endpoint en README o API docs

---

## Notas Adicionales

- El campo `orderIndex` en `InterviewStep` puede ser útil para ordenar candidatos por fase
- Considera agregar un campo `status` a la respuesta para indicar el estado de la aplicación
- Podrías agregar filtros adicionales en el futuro (por step, por rango de score, etc.)
