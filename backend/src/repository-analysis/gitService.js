import { exec } from 'child_process';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Define default workspace root outside of the backend project tree to ensure nodemon/file-watchers never restart mid-scan
const WORKSPACES_ROOT = process.env.WORKSPACES_DIR || path.join(os.tmpdir(), 'ai-cloud-engineer-workspaces');

// Ensure workspaces folder exists
if (!fs.existsSync(WORKSPACES_ROOT)) {
  fs.mkdirSync(WORKSPACES_ROOT, { recursive: true });
}

/**
 * Execute a shell command wrapped in a Promise with non-interactive terminal settings.
 */
const execPromise = (command) => {
  return new Promise((resolve, reject) => {
    exec(
      command,
      {
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: '0', // Do not hang on git credentials prompt
        },
        maxBuffer: 20 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(stderr || error.message));
        } else {
          resolve(stdout);
        }
      }
    );
  });
};

/**
 * Clone a GitHub repository into an isolated local workspace directory.
 * @param {string} repositoryName - Full name of the repository (e.g. 'octocat/hello-world')
 * @param {string} branch - The branch to clone (e.g. 'main')
 * @param {string} token - Short-lived installation access token
 * @returns {Promise<string>} - Absolute path to the cloned repository workspace
 */
export const cloneRepository = async (repositoryName, branch, token) => {
  const jobId = crypto.randomBytes(16).toString('hex');
  const workspacePath = path.join(WORKSPACES_ROOT, `analysis-${jobId}`);

  // Create isolated directory
  fs.mkdirSync(workspacePath, { recursive: true });

  try {
    // Construct authenticated clone URL using x-access-token for GitHub App installations
    const authenticatedUrl = `https://x-access-token:${token}@github.com/${repositoryName}.git`;
    
    // Run shallow clone for maximum performance
    const command = `git clone --depth 1 --branch ${branch} ${authenticatedUrl} "${workspacePath}"`;
    
    console.log(`[GitService] Cloning branch "${branch}" of repository "${repositoryName}" to workspace: ${workspacePath}`);
    await execPromise(command);
    console.log('[GitService] Clone completed successfully.');

    return workspacePath;
  } catch (error) {
    // Attempt cleanup if clone fails
    cleanupWorkspace(workspacePath);
    throw new Error(`Git clone failed: ${error.message}`);
  }
};

/**
 * Recursively delete a temporary workspace directory.
 * @param {string} workspacePath - Absolute path to the workspace directory
 */
export const cleanupWorkspace = (workspacePath) => {
  if (!workspacePath || !workspacePath.startsWith(WORKSPACES_ROOT)) {
    console.warn(`[GitService] Warning: Safe boundary rejection for workspace deletion path: ${workspacePath}`);
    return;
  }

  if (fs.existsSync(workspacePath)) {
    try {
      console.log(`[GitService] Cleaning up workspace: ${workspacePath}`);
      fs.rmSync(workspacePath, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
      console.log('[GitService] Cleanup completed.');
    } catch (error) {
      console.error(`[GitService] Failed to clean up workspace "${workspacePath}":`, error.message);
    }
  }
};
