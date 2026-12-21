import express from 'express';
import { protect } from '../middleware/auth.js';
import Project from '../models/Project.js';
import Environment from '../models/Environment.js';
import RepositoryFact from '../models/RepositoryFact.js';
import ApplicationModel from '../models/ApplicationModel.js';
import { getInstallationAccessToken } from './github.js';
import { cloneRepository, cleanupWorkspace } from '../repository-analysis/gitService.js';
import { scanRepository } from '../repository-analysis/staticScanner.js';
import { OllamaProvider } from '../ai/ollamaProvider.js';
import { CustomEndpointProvider } from '../ai/customProvider.js';
import { BedrockProvider } from '../ai/bedrockProvider.js';
import { saveCredential, deleteCredential } from '../secrets/keychainService.js';

const router = express.Router();

/**
 * @route POST /api/projects/:projectId/environments/:environmentId/analyze
 * @desc Trigger repository acquisition and analysis
 * @access Protected
 */
router.post('/:projectId/environments/:environmentId/analyze', protect, async (req, res, next) => {
  let workspacePath = null;
  const { projectId, environmentId } = req.params;
  const { aiProvider = 'ollama', modelName, endpointUrl, region } = req.body;

  try {
    // 1. Fetch Project & Environment, verify ownership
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

    if (!project.githubRepositoryName) {
      return res.status(400).json({
        success: false,
        message: 'No repository linked to this project. Please link a repository first.',
      });
    }

    // 2. Fetch or initialize status documents in database
    let factDoc = await RepositoryFact.findOne({ project: projectId, environment: environmentId });
    if (!factDoc) {
      factDoc = new RepositoryFact({ project: projectId, environment: environmentId });
    }
    factDoc.status = 'pending';
    factDoc.error = null;
    await factDoc.save();

    let modelDoc = await ApplicationModel.findOne({ project: projectId, environment: environmentId });
    if (!modelDoc) {
      modelDoc = new ApplicationModel({ project: projectId, environment: environmentId });
    }
    modelDoc.status = 'pending';
    modelDoc.error = null;
    await modelDoc.save();

    // 3. Get installation token from GitHub App
    const installationId = req.user.githubInstallationId;
    if (!installationId) {
      const errorMsg = 'No GitHub App installation found for the user.';
      factDoc.status = 'failed';
      factDoc.error = errorMsg;
      await factDoc.save();
      return res.status(400).json({ success: false, message: errorMsg });
    }

    let token;
    try {
      token = await getInstallationAccessToken(installationId);
    } catch (tokenErr) {
      factDoc.status = 'failed';
      factDoc.error = `Token exchange failed: ${tokenErr.message}`;
      await factDoc.save();
      return res.status(500).json({ success: false, message: factDoc.error });
    }

    // 4. Clone repository locally (Isolated local workspace)
    try {
      const branch = project.githubDefaultBranch || 'main';
      workspacePath = await cloneRepository(project.githubRepositoryName, branch, token);
    } catch (cloneErr) {
      factDoc.status = 'failed';
      factDoc.error = `Clone failed: ${cloneErr.message}`;
      await factDoc.save();
      return res.status(500).json({ success: false, message: factDoc.error });
    }

    // 5. Run static deterministic scanner
    let facts;
    try {
      facts = scanRepository(workspacePath);
      
      // Save facts successfully
      factDoc.status = 'completed';
      factDoc.facts = facts;
      await factDoc.save();
    } catch (scanErr) {
      factDoc.status = 'failed';
      factDoc.error = `Scanner failed: ${scanErr.message}`;
      await factDoc.save();
      cleanupWorkspace(workspacePath);
      return res.status(500).json({ success: false, message: factDoc.error });
    }

    // 6. Clean up the cloned workspace immediately after scanning
    cleanupWorkspace(workspacePath);
    workspacePath = null; // Prevent duplicate cleanup in catch block

    // 7. Select and execute AI Provider
    let provider;
    if (aiProvider === 'openrouter') {
      provider = new CustomEndpointProvider(
        endpointUrl || 'https://openrouter.ai/api/v1/chat/completions',
        modelName || 'meta-llama/llama-3.3-70b-instruct'
      );
    } else if (aiProvider === 'custom') {
      provider = new CustomEndpointProvider(endpointUrl, modelName || 'gpt-4o');
    } else if (aiProvider === 'bedrock') {
      provider = new BedrockProvider(modelName || 'meta.llama3-70b-instruct-v1:0', region || 'us-east-1');
    } else {
      // Default Ollama
      provider = new OllamaProvider(endpointUrl || 'http://localhost:11434', modelName || 'llama3');
    }

    let appModel;
    try {
      appModel = await provider.analyze(facts);
      
      modelDoc.status = 'completed';
      modelDoc.model = appModel;
      await modelDoc.save();
    } catch (aiErr) {
      modelDoc.status = 'failed';
      modelDoc.error = `AI analysis failed: ${aiErr.message}`;
      await modelDoc.save();
      return res.status(500).json({
        success: false,
        message: 'Static analysis succeeded but AI modeling failed.',
        facts,
        error: modelDoc.error,
      });
    }

    res.json({
      success: true,
      message: 'Analysis completed successfully.',
      facts,
      model: appModel,
    });
  } catch (error) {
    if (workspacePath) cleanupWorkspace(workspacePath);
    next(error);
  }
});

/**
 * @route GET /api/projects/:projectId/environments/:environmentId/analysis
 * @desc Get analysis results (facts & application model)
 * @access Protected
 */
router.get('/:projectId/environments/:environmentId/analysis', protect, async (req, res, next) => {
  const { projectId, environmentId } = req.params;

  try {
    const project = await Project.findById(projectId);
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found.' });
    }

    if (String(project.owner) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const facts = await RepositoryFact.findOne({ project: projectId, environment: environmentId });
    const model = await ApplicationModel.findOne({ project: projectId, environment: environmentId });

    res.json({
      success: true,
      facts: facts || null,
      model: model || null,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route POST /api/projects/secrets
 * @desc Configure custom AI endpoint / AWS Bedrock credentials locally
 * @access Protected
 */
router.post('/secrets', protect, (req, res) => {
  const { service, key, value } = req.body;

  if (!service || !key || value === undefined) {
    return res.status(400).json({
      success: false,
      message: 'Please provide service name, key, and secret value.',
    });
  }

  // Validate allowed services for security scoping
  if (!['bedrock', 'custom-ai', 'openrouter'].includes(service)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid service. Credentials can only be saved for bedrock, custom-ai, or openrouter.',
    });
  }

  try {
    saveCredential(service, key, value);
    res.json({
      success: true,
      message: `Credential for "${service}" saved securely on local machine.`,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: `Failed to store credential: ${err.message}`,
    });
  }
});

/**
 * @route DELETE /api/projects/secrets/:service/:key
 * @desc Remove custom credentials locally
 * @access Protected
 */
router.delete('/secrets/:service/:key', protect, (req, res) => {
  const { service, key } = req.params;

  if (!['bedrock', 'custom-ai', 'openrouter'].includes(service)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid service.',
    });
  }

  try {
    deleteCredential(service, key);
    res.json({
      success: true,
      message: `Credential key "${key}" for service "${service}" deleted locally.`,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: `Failed to delete credential: ${err.message}`,
    });
  }
});

export default router;
