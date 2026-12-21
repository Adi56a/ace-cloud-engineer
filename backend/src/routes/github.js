import express from 'express';
import jwt from 'jsonwebtoken';
import { protect } from '../middleware/auth.js';
import User from '../models/User.js';
import Project from '../models/Project.js';

const router = express.Router();

/**
 * Generate a JWT authenticated as the GitHub App
 */
function generateAppJwt() {
  const appId = process.env.GITHUB_APP_ID;
  if (!appId) {
    throw new Error('GITHUB_APP_ID is not configured in backend settings.');
  }

  const rawKey = process.env.GITHUB_PRIVATE_KEY;
  if (!rawKey) {
    throw new Error('GITHUB_PRIVATE_KEY is not configured in backend settings.');
  }

  // Handle environment variable formatting for PEM keys (replaces escaped newlines with actual ones)
  const privateKey = rawKey.replace(/\\n/g, '\n');

  const payload = {
    // Issued at time (iat) - backdated by 60 seconds to handle clock drift
    iat: Math.floor(Date.now() / 1000) - 60,
    // Expiration time (exp) - maximum 10 minutes for GitHub App authentication
    exp: Math.floor(Date.now() / 1000) + (10 * 60),
    // Issuer (iss) must be the GitHub App ID
    iss: appId,
  };

  return jwt.sign(payload, privateKey, { algorithm: 'RS256' });
}

/**
 * Exchange App JWT for a short-lived installation access token
 */
export async function getInstallationAccessToken(installationId) {
  const jwtToken = generateAppJwt();

  const response = await fetch(`https://api.github.com/app/installations/${installationId}/access_tokens`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${jwtToken}`,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`GitHub token exchange failed: ${response.status} ${response.statusText}. Details: ${errorBody}`);
  }

  const data = await response.json();
  return data.token;
}

/**
 * @route GET /api/github/metadata
 * @desc Get configuration metadata (e.g. App Slug)
 * @access Protected
 */
router.get('/metadata', protect, (req, res) => {
  res.json({
    success: true,
    slug: process.env.GITHUB_APP_SLUG || '',
  });
});

/**
 * @route POST /api/github/installation
 * @desc Save installation ID to the authenticated user's record
 * @access Protected
 */
router.post('/installation', protect, async (req, res, next) => {
  try {
    const { installationId } = req.body;

    if (!installationId) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid installationId.',
      });
    }

    // Save the installation ID to the user document
    const user = await User.findById(req.user._id);
    user.githubInstallationId = String(installationId);
    await user.save();

    res.json({
      success: true,
      message: 'GitHub App installation linked successfully.',
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        githubInstallationId: user.githubInstallationId,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route GET /api/github/repos
 * @desc Retrieve list of repositories accessible by the user's installation
 * @access Protected
 */
router.get('/repos', protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    const installationId = user.githubInstallationId;

    if (!installationId) {
      return res.json({
        success: true,
        installed: false,
        repositories: [],
      });
    }

    try {
      const accessToken = await getInstallationAccessToken(installationId);

      const response = await fetch('https://api.github.com/installation/repositories?per_page=100', {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Accept': 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      });

      if (!response.ok) {
        if (response.status === 401 || response.status === 403 || response.status === 404) {
          // Self-heal: If the installation has been deleted or revoked on GitHub, clear the ID
          console.warn(`[GitHub Integration] Revoking stale installation ID ${installationId} due to GitHub API error: ${response.status}`);
          user.githubInstallationId = null;
          await user.save();
          return res.json({
            success: true,
            installed: false,
            repositories: [],
          });
        }
        throw new Error(`Failed to fetch repositories: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      const repositories = (data.repositories || []).map((repo) => ({
        id: String(repo.id),
        name: repo.full_name,
        url: repo.html_url,
        defaultBranch: repo.default_branch,
      }));

      res.json({
        success: true,
        installed: true,
        repositories,
      });
    } catch (tokenError) {
      // Check if the JWT or private key is invalid or if the installation ID was deleted/revoked
      console.error('[GitHub Integration] Token retrieval or repository list error:', tokenError.message);
      
      // If error indicates installation not found/revoked, clear the installation ID
      if (tokenError.message.includes('404') || tokenError.message.includes('403')) {
        user.githubInstallationId = null;
        await user.save();
        return res.json({
          success: true,
          installed: false,
          repositories: [],
        });
      }
      throw tokenError;
    }
  } catch (error) {
    next(error);
  }
});

/**
 * @route GET /api/github/repos/:owner/:repo/branches
 * @desc Get list of branches for a connected repository
 * @access Protected
 */
router.get('/repos/:owner/:repo/branches', protect, async (req, res, next) => {
  try {
    const { owner, repo } = req.params;
    const user = await User.findById(req.user._id);
    const installationId = user.githubInstallationId;

    if (!installationId) {
      return res.status(400).json({
        success: false,
        message: 'No GitHub App installation found. Please connect your GitHub account.',
      });
    }

    const accessToken = await getInstallationAccessToken(installationId);

    const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/branches?per_page=100`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });

    if (!response.ok) {
      return res.status(response.status).json({
        success: false,
        message: `Failed to fetch branches from GitHub: ${response.statusText}`,
      });
    }

    const data = await response.json();
    const branches = (data || []).map((branch) => ({
      name: branch.name,
    }));

    res.json({
      success: true,
      branches,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route POST /api/github/projects/:projectId/link
 * @desc Link a GitHub repository to a project
 * @access Protected
 */
router.post('/projects/:projectId/link', protect, async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const { repoId, repoName, repoUrl, defaultBranch } = req.body;

    if (!repoId || !repoName || !repoUrl || !defaultBranch) {
      return res.status(400).json({
        success: false,
        message: 'Please provide all repository details: repoId, repoName, repoUrl, defaultBranch.',
      });
    }

    const project = await Project.findById(projectId);
    if (!project) {
      return res.status(404).json({
        success: false,
        message: 'Project not found.',
      });
    }

    // Verify ownership
    if (String(project.owner) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You do not own this project.',
      });
    }

    project.githubRepositoryId = String(repoId);
    project.githubRepositoryName = repoName;
    project.githubRepositoryUrl = repoUrl;
    project.githubDefaultBranch = defaultBranch;

    await project.save();

    res.json({
      success: true,
      message: 'GitHub repository linked successfully.',
      project,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route POST /api/github/projects/:projectId/unlink
 * @desc Unlink a GitHub repository from a project
 * @access Protected
 */
router.post('/projects/:projectId/unlink', protect, async (req, res, next) => {
  try {
    const { projectId } = req.params;

    const project = await Project.findById(projectId);
    if (!project) {
      return res.status(404).json({
        success: false,
        message: 'Project not found.',
      });
    }

    // Verify ownership
    if (String(project.owner) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You do not own this project.',
      });
    }

    project.githubRepositoryId = null;
    project.githubRepositoryName = null;
    project.githubRepositoryUrl = null;
    project.githubDefaultBranch = null;

    await project.save();

    res.json({
      success: true,
      message: 'GitHub repository unlinked successfully.',
      project,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
