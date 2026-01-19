# Tests para el Endpoint GET /positions/:id/candidates

Este directorio contiene las pruebas para el endpoint `getCandidatesByPosition` que retorna los candidatos de una posición específica.

## Estructura de Pruebas

### 1. Pruebas Unitarias (`positionService.test.ts`)

Ubicación: `backend/src/application/services/__tests__/positionService.test.ts`

**Función: `calculateAverageScore`**
- ✅ Calcula el promedio correctamente con scores válidos
- ✅ Ignora valores null al calcular el promedio
- ✅ Retorna null cuando todos los scores son null
- ✅ Retorna null cuando el array está vacío
- ✅ Redondea a 2 decimales
- ✅ Maneja una sola entrevista

**Función: `getCandidatesByPositionId`**
- ✅ Retorna candidatos con paginación para una posición válida
- ✅ Lanza error cuando la posición no existe
- ✅ Aplica paginación correctamente
- ✅ Limita el tamaño máximo de página a 100
- ✅ Usa valores de paginación por defecto
- ✅ Retorna lista vacía cuando no hay aplicaciones con entrevistas
- ✅ Solo consulta aplicaciones con al menos una entrevista

### 2. Pruebas de Integración (`positionController.test.ts`)

Ubicación: `backend/src/presentation/controllers/__tests__/positionController.test.ts`

**Casos de Éxito (200)**
- ✅ Retorna lista de candidatos para posición válida
- ✅ Calcula promedio ignorando valores null
- ✅ Retorna null como promedio cuando todos los scores son null
- ✅ Maneja paginación con page y limit personalizados
- ✅ Aplica límite máximo de 100
- ✅ Retorna array vacío cuando no hay candidatos con entrevistas

**Casos de Error 404**
- ✅ Retorna 404 cuando la posición no existe

**Casos de Error 400**
- ✅ Retorna 400 para ID de posición inválido (no numérico)
- ✅ Retorna 400 para ID de posición negativo
- ✅ Retorna 400 para ID de posición cero
- ✅ Retorna 400 para número de página negativo
- ✅ Retorna 400 para número de página cero
- ✅ Retorna 400 para limit negativo
- ✅ Retorna 400 para limit cero

**Casos de Error 500**
- ✅ Retorna 500 cuando falla la consulta a la base de datos

**Casos Edge**
- ✅ Maneja IDs en el límite de enteros (32-bit)
- ✅ Maneja un solo candidato correctamente
- ✅ Calcula el total de páginas correctamente
- ✅ Maneja valores decimales en parámetros de query parseándolos como enteros

## Ejecutar las Pruebas

### Ejecutar todas las pruebas
```bash
npm test
```

### Ejecutar solo pruebas del servicio
```bash
npm test -- positionService.test.ts
```

### Ejecutar solo pruebas del controller
```bash
npm test -- positionController.test.ts
```

### Ejecutar pruebas con cobertura
```bash
npm test -- --coverage
```

### Ejecutar pruebas en modo watch
```bash
npm test -- --watch
```

## Cobertura de Pruebas

Las pruebas cubren:
- ✅ Validación de parámetros de entrada
- ✅ Manejo de errores (404, 400, 500)
- ✅ Lógica de negocio (cálculo de promedios, filtrado)
- ✅ Paginación y límites
- ✅ Casos edge y valores extremos
- ✅ Integración completa del endpoint

## Dependencias de Testing

- **Jest**: Framework de testing
- **ts-jest**: Soporte de TypeScript para Jest
- **Supertest**: Testing de endpoints HTTP
- **@types/jest**: Tipos de TypeScript para Jest
- **@types/supertest**: Tipos de TypeScript para Supertest

## Notas Importantes

1. **Mocks de Prisma**: Las pruebas utilizan mocks de PrismaClient para no depender de la base de datos real.

2. **Aislamiento**: Cada test es independiente y se ejecuta con un mock limpio.

3. **Console.error**: Los mensajes de error en consola durante los tests son esperados y forman parte de las pruebas de manejo de errores.

4. **Configuración de Jest**: El archivo `jest.config.js` está configurado para:
   - Ignorar la carpeta `dist/` para evitar ejecutar tests compilados
   - Usar `ts-jest` para compilar TypeScript on-the-fly
   - Ejecutar en entorno Node.js

## Mejoras Futuras

- Agregar pruebas de rendimiento para grandes volúmenes de datos
- Agregar pruebas de carga para verificar límites de la API
- Implementar tests E2E con base de datos real
- Agregar snapshot testing para respuestas complejas
