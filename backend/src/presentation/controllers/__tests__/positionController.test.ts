import request from 'supertest';
import express, { Express } from 'express';
import { PrismaClient } from '@prisma/client';
import positionRoutes from '../../../routes/positionRoutes';
import candidateRoutes from '../../../routes/candidateRoutes';

// Mock Prisma Client
jest.mock('@prisma/client', () => {
  const mockPrismaClient = {
    position: {
      findUnique: jest.fn(),
    },
    application: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    interviewStep: {
      findUnique: jest.fn(),
    },
  };
  return {
    PrismaClient: jest.fn(() => mockPrismaClient),
  };
});

describe('Position Controller - GET /positions/:id/candidates', () => {
  let app: Express;
  let prisma: any;

  beforeEach(() => {
    prisma = new PrismaClient();
    app = express();
    app.use(express.json());
    app.use('/positions', positionRoutes);
    jest.clearAllMocks();
  });

  const mockPosition = {
    id: 1,
    title: 'Software Engineer'
  };

  const mockApplications = [
    {
      id: 1,
      candidate: {
        id: 101,
        firstName: 'John',
        lastName: 'Doe'
      },
      interviewStep: {
        id: 2,
        name: 'Technical Interview',
        orderIndex: 2
      },
      interviews: [
        { score: 8 },
        { score: 9 }
      ]
    },
    {
      id: 2,
      candidate: {
        id: 102,
        firstName: 'Jane',
        lastName: 'Smith'
      },
      interviewStep: {
        id: 1,
        name: 'Phone Screening',
        orderIndex: 1
      },
      interviews: [
        { score: 7 },
        { score: null }
      ]
    }
  ];

  describe('Success Cases', () => {
    it('should return 200 with candidates list for valid position', async () => {
      prisma.position.findUnique.mockResolvedValue(mockPosition);
      prisma.application.findMany.mockResolvedValue(mockApplications);
      prisma.application.count.mockResolvedValue(2);

      const response = await request(app)
        .get('/positions/1/candidates')
        .expect(200);

      expect(response.body).toHaveProperty('positionId', 1);
      expect(response.body).toHaveProperty('positionTitle', 'Software Engineer');
      expect(response.body).toHaveProperty('pagination');
      expect(response.body).toHaveProperty('candidates');
      
      expect(response.body.pagination).toEqual({
        currentPage: 1,
        totalPages: 1,
        totalCandidates: 2,
        limit: 10
      });

      expect(response.body.candidates).toHaveLength(2);
      expect(response.body.candidates[0]).toEqual({
        applicationId: 1,
        candidateId: 101,
        fullName: 'John Doe',
        currentInterviewStep: {
          id: 2,
          name: 'Technical Interview',
          orderIndex: 2
        },
        averageScore: 8.5,
        interviewCount: 2
      });
    });

    it('should calculate average score ignoring null values', async () => {
      prisma.position.findUnique.mockResolvedValue(mockPosition);
      prisma.application.findMany.mockResolvedValue([mockApplications[1]]);
      prisma.application.count.mockResolvedValue(1);

      const response = await request(app)
        .get('/positions/1/candidates')
        .expect(200);

      // Jane has scores [7, null], so average should be 7
      expect(response.body.candidates[0].averageScore).toBe(7);
      expect(response.body.candidates[0].interviewCount).toBe(2);
    });

    it('should return null average score when all scores are null', async () => {
      const applicationWithNullScores = [{
        id: 3,
        candidate: {
          id: 103,
          firstName: 'Bob',
          lastName: 'Johnson'
        },
        interviewStep: {
          id: 1,
          name: 'Phone Screening',
          orderIndex: 1
        },
        interviews: [
          { score: null },
          { score: null }
        ]
      }];

      prisma.position.findUnique.mockResolvedValue(mockPosition);
      prisma.application.findMany.mockResolvedValue(applicationWithNullScores);
      prisma.application.count.mockResolvedValue(1);

      const response = await request(app)
        .get('/positions/1/candidates')
        .expect(200);

      expect(response.body.candidates[0].averageScore).toBeNull();
    });

    it('should handle pagination with custom page and limit', async () => {
      prisma.position.findUnique.mockResolvedValue(mockPosition);
      prisma.application.findMany.mockResolvedValue([mockApplications[0]]);
      prisma.application.count.mockResolvedValue(10);

      const response = await request(app)
        .get('/positions/1/candidates?page=2&limit=5')
        .expect(200);

      expect(response.body.pagination).toEqual({
        currentPage: 2,
        totalPages: 2,
        totalCandidates: 10,
        limit: 5
      });
    });

    it('should enforce maximum limit of 100', async () => {
      prisma.position.findUnique.mockResolvedValue(mockPosition);
      prisma.application.findMany.mockResolvedValue([]);
      prisma.application.count.mockResolvedValue(0);

      const response = await request(app)
        .get('/positions/1/candidates?limit=500')
        .expect(200);

      expect(response.body.pagination.limit).toBe(100);
    });

    it('should return empty candidates array when no candidates with interviews', async () => {
      prisma.position.findUnique.mockResolvedValue(mockPosition);
      prisma.application.findMany.mockResolvedValue([]);
      prisma.application.count.mockResolvedValue(0);

      const response = await request(app)
        .get('/positions/1/candidates')
        .expect(200);

      expect(response.body.candidates).toEqual([]);
      expect(response.body.pagination.totalCandidates).toBe(0);
    });
  });

  describe('Error Cases - 404 Not Found', () => {
    it('should return 404 when position does not exist', async () => {
      prisma.position.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .get('/positions/999/candidates')
        .expect(404);

      expect(response.body).toEqual({
        error: 'Position not found',
        message: 'Position with id 999 does not exist'
      });
    });
  });

  describe('Error Cases - 400 Bad Request', () => {
    it('should return 400 for invalid position ID (not a number)', async () => {
      const response = await request(app)
        .get('/positions/abc/candidates')
        .expect(400);

      expect(response.body).toEqual({
        error: 'Invalid parameter',
        message: 'Position ID must be a positive integer'
      });
    });

    it('should return 400 for negative position ID', async () => {
      const response = await request(app)
        .get('/positions/-1/candidates')
        .expect(400);

      expect(response.body).toEqual({
        error: 'Invalid parameter',
        message: 'Position ID must be a positive integer'
      });
    });

    it('should return 400 for zero position ID', async () => {
      const response = await request(app)
        .get('/positions/0/candidates')
        .expect(400);

      expect(response.body).toEqual({
        error: 'Invalid parameter',
        message: 'Position ID must be a positive integer'
      });
    });

    it('should return 400 for negative page number', async () => {
      const response = await request(app)
        .get('/positions/1/candidates?page=-1')
        .expect(400);

      expect(response.body).toEqual({
        error: 'Invalid parameters',
        message: 'Page and limit must be positive integers'
      });
    });

    it('should return 400 for zero page number', async () => {
      const response = await request(app)
        .get('/positions/1/candidates?page=0')
        .expect(400);

      expect(response.body).toEqual({
        error: 'Invalid parameters',
        message: 'Page and limit must be positive integers'
      });
    });

    it('should return 400 for negative limit', async () => {
      const response = await request(app)
        .get('/positions/1/candidates?limit=-5')
        .expect(400);

      expect(response.body).toEqual({
        error: 'Invalid parameters',
        message: 'Page and limit must be positive integers'
      });
    });

    it('should return 400 for zero limit', async () => {
      const response = await request(app)
        .get('/positions/1/candidates?limit=0')
        .expect(400);

      expect(response.body).toEqual({
        error: 'Invalid parameters',
        message: 'Page and limit must be positive integers'
      });
    });
  });

  describe('Error Cases - 500 Internal Server Error', () => {
    it('should return 500 when database query fails', async () => {
      prisma.position.findUnique.mockRejectedValue(new Error('Database connection error'));

      const response = await request(app)
        .get('/positions/1/candidates')
        .expect(500);

      expect(response.body).toEqual({
        error: 'Internal server error',
        message: 'An unexpected error occurred'
      });
    });
  });

  describe('Edge Cases', () => {
    it('should handle position ID at integer boundary', async () => {
      const largeId = 2147483647; // Max 32-bit integer
      prisma.position.findUnique.mockResolvedValue({
        id: largeId,
        title: 'Test Position'
      });
      prisma.application.findMany.mockResolvedValue([]);
      prisma.application.count.mockResolvedValue(0);

      const response = await request(app)
        .get(`/positions/${largeId}/candidates`)
        .expect(200);

      expect(response.body.positionId).toBe(largeId);
    });

    it('should handle single candidate correctly', async () => {
      prisma.position.findUnique.mockResolvedValue(mockPosition);
      prisma.application.findMany.mockResolvedValue([mockApplications[0]]);
      prisma.application.count.mockResolvedValue(1);

      const response = await request(app)
        .get('/positions/1/candidates')
        .expect(200);

      expect(response.body.candidates).toHaveLength(1);
      expect(response.body.pagination.totalPages).toBe(1);
    });

    it('should calculate total pages correctly', async () => {
      prisma.position.findUnique.mockResolvedValue(mockPosition);
      prisma.application.findMany.mockResolvedValue([mockApplications[0]]);
      prisma.application.count.mockResolvedValue(25);

      const response = await request(app)
        .get('/positions/1/candidates?limit=10')
        .expect(200);

      expect(response.body.pagination.totalPages).toBe(3); // ceil(25/10) = 3
    });

    it('should handle decimal values in query parameters by parsing as integers', async () => {
      prisma.position.findUnique.mockResolvedValue(mockPosition);
      prisma.application.findMany.mockResolvedValue([]);
      prisma.application.count.mockResolvedValue(0);

      const response = await request(app)
        .get('/positions/1/candidates?page=2.7&limit=5.9')
        .expect(200);

      expect(response.body.pagination.currentPage).toBe(2);
      expect(response.body.pagination.limit).toBe(5);
    });
  });
});

describe('Position Controller - PUT /candidates/:id/stage', () => {
  let app: Express;
  let prisma: any;

  beforeEach(() => {
    prisma = new PrismaClient();
    app = express();
    app.use(express.json());
    app.use('/candidates', candidateRoutes);
    jest.clearAllMocks();
  });

  const mockInterviewSteps = [
    { id: 1, name: 'Phone Screening', orderIndex: 1, interviewFlowId: 1 },
    { id: 2, name: 'Technical Interview', orderIndex: 2, interviewFlowId: 1 },
    { id: 3, name: 'HR Interview', orderIndex: 3, interviewFlowId: 1 },
    { id: 4, name: 'Final Interview', orderIndex: 4, interviewFlowId: 1 },
    { id: 5, name: 'Offer', orderIndex: 5, interviewFlowId: 1 }
  ];

  const mockApplication = {
    id: 456,
    positionId: 1,
    candidateId: 101,
    currentInterviewStep: 2,
    interviewStep: mockInterviewSteps[1],
    position: {
      id: 1,
      interviewFlowId: 1,
      interviewFlow: {
        id: 1,
        interviewSteps: mockInterviewSteps
      }
    },
    candidate: {
      firstName: 'John',
      lastName: 'Doe'
    }
  };

  describe('Success Cases', () => {
    it('should successfully move to the next step (order + 1)', async () => {
      const newStep = mockInterviewSteps[2]; // HR Interview, orderIndex: 3
      
      prisma.application.findUnique.mockResolvedValue(mockApplication);
      prisma.interviewStep.findUnique.mockResolvedValue(newStep);
      prisma.application.update.mockResolvedValue({
        ...mockApplication,
        currentInterviewStep: newStep.id,
        interviewStep: newStep
      });

      const response = await request(app)
        .put('/candidates/456/stage')
        .send({ interviewStepId: 3 })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        applicationId: 456,
        candidateFullName: 'John Doe',
        previousStep: {
          id: 2,
          name: 'Technical Interview',
          orderIndex: 2
        },
        newStep: {
          id: 3,
          name: 'HR Interview',
          orderIndex: 3
        }
      });
      expect(response.body).toHaveProperty('updatedAt');
    });

    it('should successfully move to the previous step (order - 1)', async () => {
      const newStep = mockInterviewSteps[0]; // Phone Screening, orderIndex: 1
      
      prisma.application.findUnique.mockResolvedValue(mockApplication);
      prisma.interviewStep.findUnique.mockResolvedValue(newStep);
      prisma.application.update.mockResolvedValue({
        ...mockApplication,
        currentInterviewStep: newStep.id,
        interviewStep: newStep
      });

      const response = await request(app)
        .put('/candidates/456/stage')
        .send({ interviewStepId: 1 })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        applicationId: 456,
        candidateFullName: 'John Doe',
        previousStep: {
          id: 2,
          name: 'Technical Interview',
          orderIndex: 2
        },
        newStep: {
          id: 1,
          name: 'Phone Screening',
          orderIndex: 1
        }
      });
    });

    it('should successfully stay in the same step (no change)', async () => {
      const sameStep = mockInterviewSteps[1]; // Technical Interview, orderIndex: 2
      
      prisma.application.findUnique.mockResolvedValue(mockApplication);
      prisma.interviewStep.findUnique.mockResolvedValue(sameStep);
      prisma.application.update.mockResolvedValue({
        ...mockApplication,
        currentInterviewStep: sameStep.id,
        interviewStep: sameStep
      });

      const response = await request(app)
        .put('/candidates/456/stage')
        .send({ interviewStepId: 2 })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        applicationId: 456,
        previousStep: {
          id: 2,
          name: 'Technical Interview',
          orderIndex: 2
        },
        newStep: {
          id: 2,
          name: 'Technical Interview',
          orderIndex: 2
        }
      });
    });
  });

  describe('Error Cases - 404 Not Found', () => {
    it('should return 404 when application does not exist', async () => {
      prisma.application.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .put('/candidates/999/stage')
        .send({ interviewStepId: 3 })
        .expect(404);

      expect(response.body).toEqual({
        error: 'Application not found',
        message: 'Application with id 999 does not exist'
      });
    });

    it('should return 404 when interview step does not exist', async () => {
      prisma.application.findUnique.mockResolvedValue(mockApplication);
      prisma.interviewStep.findUnique.mockResolvedValue(null);

      const response = await request(app)
        .put('/candidates/456/stage')
        .send({ interviewStepId: 999 })
        .expect(404);

      expect(response.body).toEqual({
        error: 'Interview step not found',
        message: 'Interview step with id 999 does not exist'
      });
    });
  });

  describe('Error Cases - 400 Bad Request', () => {
    it('should return 400 for invalid application ID (not a number)', async () => {
      const response = await request(app)
        .put('/candidates/abc/stage')
        .send({ interviewStepId: 3 })
        .expect(400);

      expect(response.body).toEqual({
        error: 'Invalid parameter',
        message: 'Application ID must be a positive integer'
      });
    });

    it('should return 400 for negative application ID', async () => {
      const response = await request(app)
        .put('/candidates/-1/stage')
        .send({ interviewStepId: 3 })
        .expect(400);

      expect(response.body).toEqual({
        error: 'Invalid parameter',
        message: 'Application ID must be a positive integer'
      });
    });

    it('should return 400 for zero application ID', async () => {
      const response = await request(app)
        .put('/candidates/0/stage')
        .send({ interviewStepId: 3 })
        .expect(400);

      expect(response.body).toEqual({
        error: 'Invalid parameter',
        message: 'Application ID must be a positive integer'
      });
    });

    it('should return 400 when interviewStepId is missing', async () => {
      const response = await request(app)
        .put('/candidates/456/stage')
        .send({})
        .expect(400);

      expect(response.body).toEqual({
        error: 'Invalid parameters',
        message: 'interviewStepId is required and must be a positive integer'
      });
    });

    it('should return 400 when interviewStepId is not a number', async () => {
      const response = await request(app)
        .put('/candidates/456/stage')
        .send({ interviewStepId: 'abc' })
        .expect(400);

      expect(response.body).toEqual({
        error: 'Invalid parameters',
        message: 'interviewStepId is required and must be a positive integer'
      });
    });

    it('should return 400 when interviewStepId is negative', async () => {
      const response = await request(app)
        .put('/candidates/456/stage')
        .send({ interviewStepId: -1 })
        .expect(400);

      expect(response.body).toEqual({
        error: 'Invalid parameters',
        message: 'interviewStepId is required and must be a positive integer'
      });
    });

    it('should return 400 when interviewStepId is zero', async () => {
      const response = await request(app)
        .put('/candidates/456/stage')
        .send({ interviewStepId: 0 })
        .expect(400);

      expect(response.body).toEqual({
        error: 'Invalid parameters',
        message: 'interviewStepId is required and must be a positive integer'
      });
    });

    it('should return 400 when step does not belong to the same interview flow', async () => {
      const stepFromDifferentFlow = {
        id: 10,
        name: 'Other Step',
        orderIndex: 1,
        interviewFlowId: 2 // Different flow
      };

      prisma.application.findUnique.mockResolvedValue(mockApplication);
      prisma.interviewStep.findUnique.mockResolvedValue(stepFromDifferentFlow);

      const response = await request(app)
        .put('/candidates/456/stage')
        .send({ interviewStepId: 10 })
        .expect(400);

      expect(response.body).toEqual({
        error: 'Invalid interview step',
        message: 'The requested step does not belong to this position\'s interview flow'
      });
    });

    it('should return 400 when trying to skip forward 2 steps (order 2 to 4)', async () => {
      const targetStep = mockInterviewSteps[3]; // Final Interview, orderIndex: 4
      
      prisma.application.findUnique.mockResolvedValue(mockApplication);
      prisma.interviewStep.findUnique.mockResolvedValue(targetStep);

      const response = await request(app)
        .put('/candidates/456/stage')
        .send({ interviewStepId: 4 })
        .expect(400);

      expect(response.body).toMatchObject({
        error: 'Invalid step transition',
        message: 'Cannot skip steps. Current step order is 2, requested step order is 4',
        currentStep: {
          id: 2,
          name: 'Technical Interview',
          orderIndex: 2
        }
      });
      expect(response.body).toHaveProperty('allowedSteps');
      expect(response.body.allowedSteps).toHaveLength(5);
    });

    it('should return 400 when trying to skip forward 3 steps (order 2 to 5)', async () => {
      const targetStep = mockInterviewSteps[4]; // Offer, orderIndex: 5
      
      prisma.application.findUnique.mockResolvedValue(mockApplication);
      prisma.interviewStep.findUnique.mockResolvedValue(targetStep);

      const response = await request(app)
        .put('/candidates/456/stage')
        .send({ interviewStepId: 5 })
        .expect(400);

      expect(response.body).toMatchObject({
        error: 'Invalid step transition',
        message: 'Cannot skip steps. Current step order is 2, requested step order is 5'
      });
    });

    it('should return 400 when trying to skip backward 2 steps', async () => {
      // Application is at step 3, trying to go to step 1
      const applicationAtStep3 = {
        ...mockApplication,
        currentInterviewStep: 3,
        interviewStep: mockInterviewSteps[2] // HR Interview, orderIndex: 3
      };

      const targetStep = mockInterviewSteps[0]; // Phone Screening, orderIndex: 1
      
      prisma.application.findUnique.mockResolvedValue(applicationAtStep3);
      prisma.interviewStep.findUnique.mockResolvedValue(targetStep);

      const response = await request(app)
        .put('/candidates/456/stage')
        .send({ interviewStepId: 1 })
        .expect(400);

      expect(response.body).toMatchObject({
        error: 'Invalid step transition',
        message: 'Cannot skip steps. Current step order is 3, requested step order is 1',
        currentStep: {
          id: 3,
          name: 'HR Interview',
          orderIndex: 3
        }
      });
    });
  });

  describe('Error Cases - 500 Internal Server Error', () => {
    it('should return 500 when database query fails unexpectedly', async () => {
      prisma.application.findUnique.mockRejectedValue(new Error('Database connection error'));

      const response = await request(app)
        .put('/candidates/456/stage')
        .send({ interviewStepId: 3 })
        .expect(500);

      expect(response.body).toEqual({
        error: 'Internal server error',
        message: 'An unexpected error occurred'
      });
    });

    it('should return 500 when update operation fails', async () => {
      const newStep = mockInterviewSteps[2];
      
      prisma.application.findUnique.mockResolvedValue(mockApplication);
      prisma.interviewStep.findUnique.mockResolvedValue(newStep);
      prisma.application.update.mockRejectedValue(new Error('Update failed'));

      const response = await request(app)
        .put('/candidates/456/stage')
        .send({ interviewStepId: 3 })
        .expect(500);

      expect(response.body).toEqual({
        error: 'Internal server error',
        message: 'An unexpected error occurred'
      });
    });
  });

  describe('Edge Cases', () => {
    it('should handle application ID at integer boundary', async () => {
      const largeId = 2147483647; // Max 32-bit integer
      const appWithLargeId = { ...mockApplication, id: largeId };
      const newStep = mockInterviewSteps[2];
      
      prisma.application.findUnique.mockResolvedValue(appWithLargeId);
      prisma.interviewStep.findUnique.mockResolvedValue(newStep);
      prisma.application.update.mockResolvedValue({
        ...appWithLargeId,
        currentInterviewStep: newStep.id,
        interviewStep: newStep
      });

      const response = await request(app)
        .put(`/candidates/${largeId}/stage`)
        .send({ interviewStepId: 3 })
        .expect(200);

      expect(response.body.applicationId).toBe(largeId);
    });

    it('should handle candidate with special characters in name', async () => {
      const appWithSpecialName = {
        ...mockApplication,
        candidate: {
          firstName: "Jean-François",
          lastName: "O'Brien"
        }
      };
      const newStep = mockInterviewSteps[2];
      
      prisma.application.findUnique.mockResolvedValue(appWithSpecialName);
      prisma.interviewStep.findUnique.mockResolvedValue(newStep);
      prisma.application.update.mockResolvedValue({
        ...appWithSpecialName,
        currentInterviewStep: newStep.id,
        interviewStep: newStep
      });

      const response = await request(app)
        .put('/candidates/456/stage')
        .send({ interviewStepId: 3 })
        .expect(200);

      expect(response.body.candidateFullName).toBe("Jean-François O'Brien");
    });

    it('should handle moving from first step to second step', async () => {
      const appAtFirstStep = {
        ...mockApplication,
        currentInterviewStep: 1,
        interviewStep: mockInterviewSteps[0] // Phone Screening
      };
      const newStep = mockInterviewSteps[1]; // Technical Interview
      
      prisma.application.findUnique.mockResolvedValue(appAtFirstStep);
      prisma.interviewStep.findUnique.mockResolvedValue(newStep);
      prisma.application.update.mockResolvedValue({
        ...appAtFirstStep,
        currentInterviewStep: newStep.id,
        interviewStep: newStep
      });

      const response = await request(app)
        .put('/candidates/456/stage')
        .send({ interviewStepId: 2 })
        .expect(200);

      expect(response.body).toMatchObject({
        previousStep: { orderIndex: 1 },
        newStep: { orderIndex: 2 }
      });
    });

    it('should handle moving from second-to-last to last step', async () => {
      const appAtStep4 = {
        ...mockApplication,
        currentInterviewStep: 4,
        interviewStep: mockInterviewSteps[3] // Final Interview
      };
      const newStep = mockInterviewSteps[4]; // Offer
      
      prisma.application.findUnique.mockResolvedValue(appAtStep4);
      prisma.interviewStep.findUnique.mockResolvedValue(newStep);
      prisma.application.update.mockResolvedValue({
        ...appAtStep4,
        currentInterviewStep: newStep.id,
        interviewStep: newStep
      });

      const response = await request(app)
        .put('/candidates/456/stage')
        .send({ interviewStepId: 5 })
        .expect(200);

      expect(response.body).toMatchObject({
        previousStep: { orderIndex: 4 },
        newStep: { orderIndex: 5 }
      });
    });
  });
});
