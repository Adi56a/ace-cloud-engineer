import express from 'express';
import { protect } from '../middleware/auth.js';
import Project from '../models/Project.js';
import Environment from '../models/Environment.js';
import ApplicationModel from '../models/ApplicationModel.js';
import InfrastructurePlan from '../models/InfrastructurePlan.js';
import { plannerService } from '../infrastructure/plannerService.js';

const router = express.Router();

/**
 * @route POST /api/projects/:projectId/environments/:environmentId/plan
 * @desc Generate an AWS Infrastructure Plan from the analyzed Application Model
 * @access Protected
 */
router.post('/:projectId/environments/:environmentId/plan', protect, async (req, res, next) => {
  const { projectId, environmentId } = req.params;

  try {
    // 1. Ownership & existence check
    const project = await Project.findById(projectId);
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found.' });
    }

    if (String(project.owner) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Access denied. You do not own this project.' });
    }

    const environment = await Environment.findById(environmentId);
    if (!environment) {
      return res.status(404).json({ success: false, message: 'Environment not found.' });
    }

    // 2. Fetch completed Application Model
    const appModelDoc = await ApplicationModel.findOne({ project: projectId, environment: environmentId });
    if (!appModelDoc || appModelDoc.status !== 'completed' || !appModelDoc.model) {
      return res.status(400).json({
        success: false,
        message: 'No completed AI Application Model found for this environment. Please run repository analysis first.',
      });
    }

    // 3. Generate Infrastructure Recommendation
    const generatedPlanData = plannerService.generatePlan(appModelDoc.model, project, environment);

    // 4. Mark existing pending plans as superseded
    await InfrastructurePlan.updateMany(
      { project: projectId, environment: environmentId, status: 'pending_approval' },
      { status: 'superseded' }
    );

    // 5. Determine version number
    const latestExistingPlan = await InfrastructurePlan.findOne({ project: projectId, environment: environmentId }).sort({ version: -1 });
    const nextVersion = latestExistingPlan ? latestExistingPlan.version + 1 : 1;

    // 6. Save new plan
    const newPlan = new InfrastructurePlan({
      project: projectId,
      environment: environmentId,
      version: nextVersion,
      ...generatedPlanData,
    });

    await newPlan.save();

    res.status(201).json({
      success: true,
      message: `Infrastructure Plan v${nextVersion} generated successfully.`,
      plan: newPlan,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route GET /api/projects/:projectId/environments/:environmentId/plan
 * @desc Retrieve the active or most recent Infrastructure Plan
 * @access Protected
 */
router.get('/:projectId/environments/:environmentId/plan', protect, async (req, res, next) => {
  const { projectId, environmentId } = req.params;

  try {
    const project = await Project.findById(projectId);
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found.' });
    }

    if (String(project.owner) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    // Find active pending/approved plan, or most recent plan
    const plan = await InfrastructurePlan.findOne({
      project: projectId,
      environment: environmentId,
      status: { $in: ['pending_approval', 'approved', 'draft'] },
    }).sort({ version: -1 });

    const fallbackPlan = plan || (await InfrastructurePlan.findOne({ project: projectId, environment: environmentId }).sort({ version: -1 }));

    res.json({
      success: true,
      plan: fallbackPlan || null,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
