import fs from 'fs';
import path from 'path';

/**
 * Scan the cloned repository directory and deterministically extract facts.
 * @param {string} workspacePath - Absolute path to the repository directory
 * @returns {object} - Structured repository facts object
 */
export const scanRepository = (workspacePath) => {
  if (!fs.existsSync(workspacePath)) {
    throw new Error(`Workspace path does not exist: ${workspacePath}`);
  }

  const facts = {
    language: null,
    frameworks: [],
    packageManager: null,
    docker: {
      detected: false,
      dockerfileExists: false,
      dockerComposeExists: false,
    },
    ports: [],
    databaseDependencies: [],
    buildScript: null,
    startScript: null,
    environmentVariables: [],
  };

  // 1. Check common root config files
  const fileList = fs.readdirSync(workspacePath);
  
  const packageJsonExists = fileList.includes('package.json');
  const requirementsTxtExists = fileList.includes('requirements.txt');
  const dockerfileExists = fileList.includes('Dockerfile');
  const dockerComposeExists = fileList.includes('docker-compose.yml') || fileList.includes('docker-compose.yaml');

  // Docker detection
  if (dockerfileExists || dockerComposeExists) {
    facts.docker.detected = true;
    facts.docker.dockerfileExists = dockerfileExists;
    facts.docker.dockerComposeExists = dockerComposeExists;
  }

  // 2. JavaScript / Node.js Repository Scanning
  if (packageJsonExists) {
    facts.language = 'JavaScript';
    facts.packageManager = 'npm'; // Default

    // Detect other lockfiles
    if (fileList.includes('yarn.lock')) {
      facts.packageManager = 'yarn';
    } else if (fileList.includes('pnpm-lock.yaml')) {
      facts.packageManager = 'pnpm';
    }

    try {
      const packageJsonContent = fs.readFileSync(path.join(workspacePath, 'package.json'), 'utf8');
      const pkg = JSON.parse(packageJsonContent);

      // TypeScript detection
      const hasTsConfig = fileList.includes('tsconfig.json');
      const hasTsDep = (pkg.dependencies && pkg.dependencies.typescript) || (pkg.devDependencies && pkg.devDependencies.typescript);
      if (hasTsConfig || hasTsDep) {
        facts.language = 'TypeScript';
      }

      // Dependencies extraction
      const dependencies = {
        ...(pkg.dependencies || {}),
        ...(pkg.devDependencies || {}),
      };

      // Framework detection
      const frameworkRules = {
        'react': 'React',
        'next': 'Next.js',
        'express': 'Express',
        'koa': 'Koa',
        'fastify': 'Fastify',
        'vue': 'Vue',
        'angular': 'Angular',
      };

      for (const [depName, frameworkName] of Object.entries(frameworkRules)) {
        if (dependencies[depName]) {
          facts.frameworks.push(frameworkName);
        }
      }

      // Database drivers extraction
      const databaseRules = {
        'mongoose': 'mongodb',
        'mongodb': 'mongodb',
        'pg': 'postgresql',
        'mysql2': 'mysql',
        'mysql': 'mysql',
        'redis': 'redis',
        'sequelize': 'sql-orm',
        'prisma': 'sql-orm',
      };

      for (const [depName, dbName] of Object.entries(databaseRules)) {
        if (dependencies[depName]) {
          if (!facts.databaseDependencies.includes(dbName)) {
            facts.databaseDependencies.push(dbName);
          }
        }
      }

      // Scripts extraction
      if (pkg.scripts) {
        if (pkg.scripts.build) {
          facts.buildScript = `${facts.packageManager} run build`;
        }
        if (pkg.scripts.start) {
          facts.startScript = `${facts.packageManager} start`;
        } else if (pkg.scripts.dev) {
          facts.startScript = `${facts.packageManager} run dev`;
        }
      }
    } catch (err) {
      console.error('[StaticScanner] Error parsing package.json:', err.message);
    }
  }

  // 3. Python Repository Scanning
  if (requirementsTxtExists) {
    facts.language = 'Python';
    facts.packageManager = 'pip';
    
    try {
      const requirementsContent = fs.readFileSync(path.join(workspacePath, 'requirements.txt'), 'utf8');
      
      // Framework detection in Python
      if (requirementsContent.includes('flask')) {
        facts.frameworks.push('Flask');
        facts.startScript = 'python -m flask run';
      }
      if (requirementsContent.includes('django')) {
        facts.frameworks.push('Django');
        facts.startScript = 'python manage.py runserver';
      }
      if (requirementsContent.includes('fastapi')) {
        facts.frameworks.push('FastAPI');
        facts.startScript = 'uvicorn main:app --host 0.0.0.0 --port 8000';
      }

      // Database drivers in Python
      if (requirementsContent.includes('psycopg2') || requirementsContent.includes('postgresql')) {
        facts.databaseDependencies.push('postgresql');
      }
      if (requirementsContent.includes('pymongo') || requirementsContent.includes('motor')) {
        facts.databaseDependencies.push('mongodb');
      }
      if (requirementsContent.includes('redis')) {
        facts.databaseDependencies.push('redis');
      }
    } catch (err) {
      console.error('[StaticScanner] Error reading requirements.txt:', err.message);
    }
  }

  // 4. Scanning for environment keys and ports in config/files
  scanSourceFilesForMetadata(workspacePath, facts);

  return facts;
};

/**
 * Scan source files recursively for environment variables process.env.* / os.environ[*]
 * and common ports definitions, while fully redacting values.
 */
const scanSourceFilesForMetadata = (dir, facts, depth = 0) => {
  // Max depth safeguard
  if (depth > 5) return;

  let files;
  try {
    files = fs.readdirSync(dir);
  } catch (err) {
    return;
  }

  const envVarKeys = new Set(facts.environmentVariables);
  const detectedPorts = new Set(facts.ports);

  // Scan common files first
  const filesToScan = files.filter(file => {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) {
      // Exclude build/cache folders
      return !['node_modules', '.git', 'build', 'dist', 'coverage', '.next', 'venv', '__pycache__'].includes(file);
    }
    // Scan manifests, configs, and source files
    return /\.(js|ts|py|json|env|example|template|yml|yaml|md)$/i.test(file);
  });

  for (const file of filesToScan) {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);

    if (stat.isDirectory()) {
      scanSourceFilesForMetadata(filePath, facts, depth + 1);
    } else {
      try {
        const content = fs.readFileSync(filePath, 'utf8');

        // Regex for .env.example / .env variable key detection
        if (file.includes('env') || file.includes('config')) {
          const envMatches = content.matchAll(/^([A-Z_][A-Z0-9_]*)\s*=/gm);
          for (const match of envMatches) {
            if (match[1] && !['PATH', 'HOME'].includes(match[1])) {
              envVarKeys.add(match[1]);
            }
          }
        }

        // JS process.env.KEY detection
        const jsEnvMatches = content.matchAll(/process\.env\.([A-Z_][A-Z0-9_]*)/g);
        for (const match of jsEnvMatches) {
          if (match[1]) envVarKeys.add(match[1]);
        }

        // Python os.environ.get('KEY') or os.environ['KEY']
        const pyEnvMatches = content.matchAll(/os\.environ(?:\.get)?\(\s*['"]([A-Z_][A-Z0-9_]*)['"]\s*\)/g);
        for (const match of pyEnvMatches) {
          if (match[1]) envVarKeys.add(match[1]);
        }

                // Common Port patterns detection (e.g. PORT = 5000, listen(3000), process.env.PORT || 8080)
        const portAssignmentMatches = content.matchAll(/\b(?:port|PORT|listen|addr)\b.*?\b(\d{3,5})\b/gi);
        for (const match of portAssignmentMatches) {
          if (match[1]) {
            const portNum = parseInt(match[1], 10);
            if (portNum >= 80 && portNum <= 65535) detectedPorts.add(portNum);
          }
        }
      } catch (err) {
        // Ignore read errors
      }
    }
  }

  // Remove common false positives
  envVarKeys.delete('PORT');
  envVarKeys.delete('NODE_ENV');

  facts.environmentVariables = Array.from(envVarKeys);
  facts.ports = Array.from(detectedPorts);
};
