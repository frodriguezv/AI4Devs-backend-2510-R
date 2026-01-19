import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Helper function to calculate average score from interviews
 * Only considers interviews with non-null scores
 */
export const calculateAverageScore = (interviews: Array<{ score: number | null }>): number | null => {
  const validScores = interviews
    .map(interview => interview.score)
    .filter((score): score is number => score !== null);
  
  if (validScores.length === 0) {
    return null;
  }
  
  const sum = validScores.reduce((acc, score) => acc + score, 0);
  return Number((sum / validScores.length).toFixed(2));
};

/**
 * Get candidates by position ID with pagination
 * Only includes candidates that have at least one interview
 */
export const getCandidatesByPositionId = async (
  positionId: number,
  page: number = 1,
  limit: number = 10
) => {
  // Validate and limit maximum page size
  const validLimit = Math.min(limit, 100);
  
  // Check if position exists
  const position = await prisma.position.findUnique({
    where: { id: positionId },
    select: { id: true, title: true }
  });

  if (!position) {
    throw new Error('Position not found');
  }

  // Get applications with candidates that have interviews
  const applications = await prisma.application.findMany({
    where: {
      positionId: positionId,
      interviews: {
        some: {} // Only applications with at least one interview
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
      applicationDate: 'desc'
    }
  });

  // Count total candidates for pagination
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

/**
 * Update application stage with sequential validation
 * @param applicationId - The application ID to update
 * @param newInterviewStepId - The new interview step ID
 */
export const updateApplicationStage = async (
  applicationId: number,
  newInterviewStepId: number
) => {
  // 1. Obtain the application with all necessary relations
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

  // 2. Get the new step
  const newStep = await prisma.interviewStep.findUnique({
    where: { id: newInterviewStepId }
  });

  if (!newStep) {
    throw { code: 'STEP_NOT_FOUND', message: 'Interview step not found' };
  }

  const currentStep = application.interviewStep;

  // 3. Verify that the new step belongs to the same flow
  if (newStep.interviewFlowId !== currentStep.interviewFlowId) {
    throw {
      code: 'INVALID_FLOW',
      message: 'The requested step does not belong to this position\'s interview flow'
    };
  }

  // 4. Validate sequential progression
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

  // 5. Update the application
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
