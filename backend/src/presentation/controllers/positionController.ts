import { Request, Response } from 'express';
import { getCandidatesByPositionId, calculateAverageScore, updateApplicationStage } from '../../application/services/positionService';

/**
 * Controller to get candidates by position with pagination
 * GET /positions/:id/candidates
 */
export const getCandidatesByPosition = async (req: Request, res: Response) => {
  try {
    const positionId = parseInt(req.params.id);
    const pageParam = req.query.page as string;
    const limitParam = req.query.limit as string;
    
    // Parse pagination parameters
    const page = pageParam !== undefined ? parseInt(pageParam) : 1;
    const limit = limitParam !== undefined ? parseInt(limitParam) : 10;

    // Validate position ID parameter
    if (isNaN(positionId) || positionId <= 0) {
      return res.status(400).json({
        error: 'Invalid parameter',
        message: 'Position ID must be a positive integer'
      });
    }

    // Validate pagination parameters
    if (isNaN(page) || isNaN(limit) || page <= 0 || limit <= 0) {
      return res.status(400).json({
        error: 'Invalid parameters',
        message: 'Page and limit must be positive integers'
      });
    }

    // Get candidates from service
    const result = await getCandidatesByPositionId(positionId, page, limit);

    // Format response with calculated fields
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

    // Send successful response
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
    
    // Handle position not found error
    if (error.message === 'Position not found') {
      return res.status(404).json({
        error: 'Position not found',
        message: `Position with id ${req.params.id} does not exist`
      });
    }

    // Handle other errors
    res.status(500).json({
      error: 'Internal server error',
      message: 'An unexpected error occurred'
    });
  }
};

/**
 * Controller to update candidate stage with sequential validation
 * PUT /candidates/:id/stage
 */
export const updateCandidateStage = async (req: Request, res: Response) => {
  try {
    const applicationId = parseInt(req.params.id);
    const { interviewStepId } = req.body;

    // Validate parameters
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

    // Handle specific errors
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

    // Generic error
    res.status(500).json({
      error: 'Internal server error',
      message: 'An unexpected error occurred'
    });
  }
};
