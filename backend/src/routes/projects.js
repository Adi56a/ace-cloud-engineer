import express from 'express';
import Project from '../models/Project.js';
import Environment from '../models/Environment.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// All project routes require authentication
router.use(protect);

// @desc    List all projects owned by the authenticated user
// @route   GET /api/projects
// @access  Private
router.get('/', async (req, res, next) => {
  try {
    const projects = await Project.find({ owner: req.user._id })
      .populate('environments')
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: projects.length,
      projects,
    });
  } catch (error) {
    next(error);
  }
});

// @desc    Create a new project and auto-seed standard environments
// @route   POST /api/projects
// @access  Private
router.post('/', async (req, res, next) => {
  try {
    const { name, description } = req.body;

    if (!name) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a project name',
      });
    }

    // 1. Create the project instance first
    const project = new Project({
      name,
      description,
      owner: req.user._id,
      environments: [],
    });

    // 2. Auto-seed default environments (development, staging, production)
    const defaultEnvNames = ['development', 'staging', 'production'];
    const envDocs = defaultEnvNames.map(
      (envName) =>
        new Environment({
          name: envName,
          project: project._id,
          status: 'idle',
        })
    );

    // Save all environment documents
    const savedEnvs = await Environment.insertMany(envDocs);

    // Link environment IDs to project
    project.environments = savedEnvs.map((env) => env._id);
    await project.save();

    // Populate and return project payload
    const populatedProject = await Project.findById(project._id).populate('environments');

    res.status(201).json({
      success: true,
      project: populatedProject,
    });
  } catch (error) {
    next(error);
  }
});

// @desc    Get project details (including environments lookup)
// @route   GET /api/projects/:projectId
// @access  Private
router.get('/:projectId', async (req, res, next) => {
  try {
    const project = await Project.findById(req.params.projectId).populate('environments');

    if (!project) {
      return res.status(404).json({
        success: false,
        message: 'Project not found',
      });
    }

    // Object-Level Authorization Check: Verify ownership
    if (project.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You do not have permissions for this project.',
      });
    }

    res.status(200).json({
      success: true,
      project,
    });
  } catch (error) {
    next(error);
  }
});

// @desc    Delete project and recursively purge environments
// @route   DELETE /api/projects/:projectId
// @access  Private
router.delete('/:projectId', async (req, res, next) => {
  try {
    const project = await Project.findById(req.params.projectId);

    if (!project) {
      return res.status(404).json({
        success: false,
        message: 'Project not found',
      });
    }

    // Object-Level Authorization Check: Verify ownership
    if (project.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You do not have permissions to delete this project.',
      });
    }

    // 1. Purge all Mongoose environments associated with project
    await Environment.deleteMany({ project: project._id });

    // 2. Delete the Project document itself
    await Project.deleteOne({ _id: project._id });

    res.status(200).json({
      success: true,
      message: 'Project and all associated environments successfully deleted.',
    });
  } catch (error) {
    next(error);
  }
});

// @desc    Create custom environment for a project
// @route   POST /api/projects/:projectId/environments
// @access  Private
router.post('/:projectId/environments', async (req, res, next) => {
  try {
    const { name } = req.body;

    if (!name) {
      return res.status(400).json({
        success: false,
        message: 'Please provide an environment name',
      });
    }

    const project = await Project.findById(req.params.projectId).populate('environments');

    if (!project) {
      return res.status(404).json({
        success: false,
        message: 'Project not found',
      });
    }

    // Object-Level Authorization Check
    if (project.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You do not have permissions for this project.',
      });
    }

    // Check duplicate environment name in this project
    const normalizedName = name.trim().toLowerCase();
    const envExists = project.environments.some(
      (env) => env.name.toLowerCase() === normalizedName
    );

    if (envExists) {
      return res.status(400).json({
        success: false,
        message: `An environment named "${name}" already exists in this project.`,
      });
    }

    // Create and save environment
    const environment = await Environment.create({
      name: normalizedName,
      project: project._id,
      status: 'idle',
    });

    // Link environment to project
    project.environments.push(environment._id);
    await project.save();

    res.status(201).json({
      success: true,
      environment,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
