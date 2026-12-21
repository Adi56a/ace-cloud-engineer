import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import assert from 'assert';

import { saveCredential, getCredential, deleteCredential } from '../src/secrets/keychainService.js';
import { scanRepository } from '../src/repository-analysis/staticScanner.js';
import { OllamaProvider } from '../src/ai/ollamaProvider.js';
import { BedrockProvider } from '../src/ai/bedrockProvider.js';
import { CustomEndpointProvider } from '../src/ai/customProvider.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMP_TEST_DIR = path.resolve(__dirname, '..', 'workspaces', 'temp-test-scan');

async function runTests() {
  console.log('=== STARTING PHASE 4 PIPELINE VERIFICATION ===\n');

  try {
    // ----------------------------------------------------
    // TEST 1: Secure Local Keychain Service
    // ----------------------------------------------------
    console.log('Test 1: Verifying secure local keychain store...');
    const testService = 'test-service';
    const testKey = 'test_api_key';
    const testValue = 'sk-1234567890abcdefghijklmnopqrstuvwxyz';

    saveCredential(testService, testKey, testValue);
    const retrievedValue = getCredential(testService, testKey);
    assert.strictEqual(retrievedValue, testValue, 'Retrieved value should match stored value.');

    deleteCredential(testService, testKey);
    const deletedValue = getCredential(testService, testKey);
    assert.strictEqual(deletedValue, null, 'Deleted value should return null.');
    console.log('✔ Test 1 passed successfully.\n');

    // ----------------------------------------------------
    // TEST 2: Static Deterministic Scanner & Redaction
    // ----------------------------------------------------
    console.log('Test 2: Verifying static deterministic scanner...');
    
    // Create simulated repository files
    if (fs.existsSync(TEMP_TEST_DIR)) {
      fs.rmSync(TEMP_TEST_DIR, { recursive: true, force: true });
    }
    fs.mkdirSync(TEMP_TEST_DIR, { recursive: true });

    // 2.1 Write package.json
    const mockPackageJson = {
      name: "mock-app",
      version: "1.0.0",
      scripts: {
        build: "vite build",
        start: "node index.js"
      },
      dependencies: {
        express: "^4.19.0",
        mongoose: "^8.0.0"
      }
    };
    fs.writeFileSync(path.join(TEMP_TEST_DIR, 'package.json'), JSON.stringify(mockPackageJson, null, 2));

    // 2.2 Write Dockerfile
    fs.writeFileSync(path.join(TEMP_TEST_DIR, 'Dockerfile'), 'FROM node:18\nWORKDIR /app\nCOPY . .\nCMD ["node", "index.js"]');

    // 2.3 Write .env.example
    fs.writeFileSync(path.join(TEMP_TEST_DIR, '.env.example'), 'PORT=3000\nDATABASE_URL=mongodb://localhost:27017/db\nAPI_SECRET=myplaintextsecretvalue\n');

    // 2.4 Write app.js (source code containing process.env.API_KEY and app.listen(8080))
    const mockAppCode = `
      const express = require('express');
      const app = express();
      const port = process.env.PORT || 8080;
      const apiKey = process.env.STRIPE_API_KEY;
      app.listen(port, () => console.log('Listening on port', port));
    `;
    fs.writeFileSync(path.join(TEMP_TEST_DIR, 'app.js'), mockAppCode);

    // Run scan
    const facts = scanRepository(TEMP_TEST_DIR);

    // Asserts
    assert.strictEqual(facts.language, 'JavaScript', 'Language should be detected as JavaScript.');
    assert.ok(facts.frameworks.includes('Express'), 'Framework should include Express.');
    assert.ok(facts.databaseDependencies.includes('mongodb'), 'Database dependency should include mongodb.');
    assert.strictEqual(facts.docker.detected, true, 'Docker should be detected.');
    assert.strictEqual(facts.docker.dockerfileExists, true, 'Dockerfile should exist.');
    assert.ok(facts.ports.includes(8080), 'Port 8080 should be parsed from source code.');
    
    // Secrets validation (keys should exist, values must be redacted)
    assert.ok(facts.environmentVariables.includes('DATABASE_URL'), 'Env keys should include DATABASE_URL.');
    assert.ok(facts.environmentVariables.includes('API_SECRET'), 'Env keys should include API_SECRET.');
    assert.ok(facts.environmentVariables.includes('STRIPE_API_KEY'), 'Env keys should include STRIPE_API_KEY.');
    
    // Ensure actual secrets (values) are redacted (not present anywhere in the scanner output)
    const stringifiedFacts = JSON.stringify(facts);
    assert.ok(!stringifiedFacts.includes('myplaintextsecretvalue'), 'Secret value should be completely redacted.');
    assert.ok(!stringifiedFacts.includes('supersecret'), 'Secret value should be completely redacted.');
    
    console.log('Scanner Facts Summary:', JSON.stringify(facts, null, 2));
    console.log('✔ Test 2 passed successfully.\n');

    // Clean up test directory
    fs.rmSync(TEMP_TEST_DIR, { recursive: true, force: true });

    // ----------------------------------------------------
    // TEST 3: AI Provider Heuristic Fallback & schema compliance
    // ----------------------------------------------------
    console.log('Test 3: Verifying AI Provider schema and fallback system...');
    
    // We instantiate providers and test their output formatting compliance.
    const ollama = new OllamaProvider();
    const bedrock = new BedrockProvider();
    const custom = new CustomEndpointProvider('https://example.com/api/v1/chat');

    const mockFacts = {
      language: 'JavaScript',
      frameworks: ['Express', 'React'],
      packageManager: 'npm',
      docker: { detected: true, dockerfileExists: true, dockerComposeExists: false },
      ports: [8080],
      databaseDependencies: ['mongodb'],
      buildScript: 'npm run build',
      startScript: 'npm start',
      environmentVariables: ['DATABASE_URL', 'STRIPE_API_KEY']
    };

    // Test heuristic model generators
    const ollamaModel = await ollama.analyze(mockFacts);
    const bedrockModel = await bedrock.analyze(mockFacts);
    const customModel = await custom.analyze(mockFacts);

    // Validate schema keys for one of the output models
    const requiredSchemaKeys = ['applicationType', 'frontend', 'backend', 'database', 'containerized', 'confidence', 'unknowns', 'conflicts'];
    for (const key of requiredSchemaKeys) {
      assert.ok(key in ollamaModel, `Schema key "${key}" should exist in the generated Application Model.`);
      assert.ok(key in bedrockModel, `Schema key "${key}" should exist in the generated Application Model.`);
      assert.ok(key in customModel, `Schema key "${key}" should exist in the generated Application Model.`);
    }

    assert.strictEqual(ollamaModel.backend.runtime, 'javascript', 'Backend runtime should align with language fact.');
    assert.strictEqual(ollamaModel.backend.port, 8080, 'Port in backend model should align with facts.');
    assert.strictEqual(ollamaModel.database.type, 'mongodb', 'Database type should align with facts.');
    assert.strictEqual(ollamaModel.containerized, true, 'Containerized setting should align with facts.');

    console.log('Generated Application Model Summary:', JSON.stringify(ollamaModel, null, 2));
    console.log('✔ Test 3 passed successfully.\n');

    console.log('=== ALL PHASE 4 VERIFICATION TESTS PASSED SUCCESSFULLY! ===');
    process.exit(0);
  } catch (error) {
    console.error('✖ Verification test failed:', error.stack);
    if (fs.existsSync(TEMP_TEST_DIR)) {
      fs.rmSync(TEMP_TEST_DIR, { recursive: true, force: true });
    }
    process.exit(1);
  }
}

runTests();
