import { PrismaClient } from '@prisma/client';
import { getCandidatesByPositionId, calculateAverageScore } from '../positionService';

// Mock Prisma Client
jest.mock('@prisma/client', () => {
  const mockPrismaClient = {
    position: {
      findUnique: jest.fn(),
    },
    application: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
  };
  return {
    PrismaClient: jest.fn(() => mockPrismaClient),
  };
});

describe('Position Service', () => {
  let prisma: any;

  beforeEach(() => {
    prisma = new PrismaClient();
    jest.clearAllMocks();
  });

  describe('calculateAverageScore', () => {
    it('should calculate average score correctly with valid scores', () => {
      const interviews = [
        { score: 8 },
        { score: 9 },
        { score: 7 }
      ];
      
      const result = calculateAverageScore(interviews);
      expect(result).toBe(8.00);
    });

    it('should ignore null scores when calculating average', () => {
      const interviews = [
        { score: 8 },
        { score: null },
        { score: 10 },
        { score: null }
      ];
      
      const result = calculateAverageScore(interviews);
      expect(result).toBe(9.00);
    });

    it('should return null when all scores are null', () => {
      const interviews = [
        { score: null },
        { score: null },
        { score: null }
      ];
      
      const result = calculateAverageScore(interviews);
      expect(result).toBeNull();
    });

    it('should return null when interviews array is empty', () => {
      const interviews: Array<{ score: number | null }> = [];
      
      const result = calculateAverageScore(interviews);
      expect(result).toBeNull();
    });

    it('should round to 2 decimal places', () => {
      const interviews = [
        { score: 7 },
        { score: 8 },
        { score: 9 }
      ];
      
      const result = calculateAverageScore(interviews);
      expect(result).toBe(8.00);
    });

    it('should handle single interview score', () => {
      const interviews = [{ score: 7.5 }];
      
      const result = calculateAverageScore(interviews);
      expect(result).toBe(7.50);
    });
  });

  describe('getCandidatesByPositionId', () => {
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
          { score: 7 }
        ]
      }
    ];

    it('should return candidates with pagination for valid position', async () => {
      prisma.position.findUnique.mockResolvedValue(mockPosition);
      prisma.application.findMany.mockResolvedValue(mockApplications);
      prisma.application.count.mockResolvedValue(2);

      const result = await getCandidatesByPositionId(1, 1, 10);

      expect(result).toEqual({
        position: mockPosition,
        applications: mockApplications,
        totalCandidates: 2,
        currentPage: 1,
        limit: 10
      });

      expect(prisma.position.findUnique).toHaveBeenCalledWith({
        where: { id: 1 },
        select: { id: true, title: true }
      });

      expect(prisma.application.findMany).toHaveBeenCalledWith({
        where: {
          positionId: 1,
          interviews: {
            some: {}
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
        skip: 0,
        take: 10,
        orderBy: {
          applicationDate: 'desc'
        }
      });
    });

    it('should throw error when position does not exist', async () => {
      prisma.position.findUnique.mockResolvedValue(null);

      await expect(getCandidatesByPositionId(999, 1, 10))
        .rejects
        .toThrow('Position not found');

      expect(prisma.application.findMany).not.toHaveBeenCalled();
    });

    it('should apply pagination correctly', async () => {
      prisma.position.findUnique.mockResolvedValue(mockPosition);
      prisma.application.findMany.mockResolvedValue([mockApplications[0]]);
      prisma.application.count.mockResolvedValue(10);

      await getCandidatesByPositionId(1, 2, 5);

      expect(prisma.application.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 5,  // (page - 1) * limit = (2 - 1) * 5 = 5
          take: 5
        })
      );
    });

    it('should limit maximum page size to 100', async () => {
      prisma.position.findUnique.mockResolvedValue(mockPosition);
      prisma.application.findMany.mockResolvedValue([]);
      prisma.application.count.mockResolvedValue(0);

      const result = await getCandidatesByPositionId(1, 1, 150);

      expect(result.limit).toBe(100);
      expect(prisma.application.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 100
        })
      );
    });

    it('should use default pagination values', async () => {
      prisma.position.findUnique.mockResolvedValue(mockPosition);
      prisma.application.findMany.mockResolvedValue(mockApplications);
      prisma.application.count.mockResolvedValue(2);

      const result = await getCandidatesByPositionId(1);

      expect(result.currentPage).toBe(1);
      expect(result.limit).toBe(10);
    });

    it('should return empty candidates list when no applications with interviews exist', async () => {
      prisma.position.findUnique.mockResolvedValue(mockPosition);
      prisma.application.findMany.mockResolvedValue([]);
      prisma.application.count.mockResolvedValue(0);

      const result = await getCandidatesByPositionId(1, 1, 10);

      expect(result.applications).toEqual([]);
      expect(result.totalCandidates).toBe(0);
    });

    it('should only query applications with at least one interview', async () => {
      prisma.position.findUnique.mockResolvedValue(mockPosition);
      prisma.application.findMany.mockResolvedValue(mockApplications);
      prisma.application.count.mockResolvedValue(2);

      await getCandidatesByPositionId(1, 1, 10);

      expect(prisma.application.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            interviews: {
              some: {}
            }
          })
        })
      );

      expect(prisma.application.count).toHaveBeenCalledWith({
        where: {
          positionId: 1,
          interviews: {
            some: {}
          }
        }
      });
    });
  });
});
