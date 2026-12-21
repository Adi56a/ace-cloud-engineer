import assert from 'assert';
import { plannerService } from '../src/infrastructure/plannerService.js';

async function runInfrastructurePlanTests() {
  console.log('=== STARTING PHASE 6 INFRASTRUCTURE PLANNER VERIFICATION ===\n');

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Fullstack MERN Application Model (React + Express + MongoDB)
    // -------------------------------------------------------------------------
    console.log('Test 1: Testing Fullstack MERN Application (Development)...');
    const mockMernApp = {
      applicationType: 'web-api',
      frontend: {
        framework: 'React',
        buildCommand: 'npm run build',
      },
      backend: {
        runtime: 'javascript',
        framework: 'Express',
        port: 8080,
      },
      database: {
        required: true,
        type: 'mongodb',
        evidence: ['mongoose dependency in manifest'],
      },
      containerized: true,
      confidence: 0.9,
      unknowns: [],
      conflicts: [],
    };

    const devEnv = { name: 'development' };
    const project = { name: 'ecommerce-platform' };

    const devPlan = plannerService.generatePlan(mockMernApp, project, devEnv);

    assert.strictEqual(devPlan.architectureTopology.type, 'hybrid', 'Should identify hybrid multi-tier topology.');
    assert.strictEqual(devPlan.targetCloud, 'aws', 'Target cloud should be AWS.');
    assert.strictEqual(devPlan.status, 'pending_approval', 'Initial status must be pending_approval.');

    // Resource checks
    const resourceServices = devPlan.resources.map(r => r.service);
    assert.ok(resourceServices.includes('vpc'), 'Plan must include VPC networking.');
    assert.ok(resourceServices.includes('s3'), 'Plan must include S3 for static frontend.');
    assert.ok(resourceServices.includes('cloudfront'), 'Plan must include CloudFront CDN for frontend.');
    assert.ok(resourceServices.includes('ecr'), 'Plan must include ECR for container images.');
    assert.ok(resourceServices.includes('alb'), 'Plan must include Application Load Balancer.');
    assert.ok(resourceServices.includes('ecs-fargate'), 'Plan must include ECS Fargate compute.');
    assert.ok(resourceServices.includes('documentdb'), 'Plan must include DocumentDB cluster for MongoDB.');
    assert.ok(resourceServices.includes('cloudwatch'), 'Plan must include CloudWatch monitoring.');
    assert.ok(resourceServices.includes('iam'), 'Plan must include IAM least-privilege roles.');

    // Contract checks for each resource
    for (const res of devPlan.resources) {
      assert.ok(res.id, `Resource ${res.name} must have an id.`);
      assert.ok(res.name, 'Resource must have a name.');
      assert.ok(res.category, `Resource ${res.name} must have a category.`);
      assert.ok(res.service, `Resource ${res.name} must have a service.`);
      assert.ok(res.applicationComponent, `Resource ${res.name} must specify applicationComponent.`);
      assert.strictEqual(res.action, 'create', 'Default action must be create.');
      assert.ok(res.rationale && res.rationale.length > 20, `Resource ${res.name} must have a detailed rationale.`);
      assert.ok(res.estimatedMonthlyCost, `Resource ${res.name} must have estimatedMonthlyCost.`);
      assert.ok(Array.isArray(res.risks), `Resource ${res.name} must have risks array.`);
    }

    // Cost calculation checks
    assert.ok(devPlan.estimatedMonthlyCost.min > 0, 'Min cost must be greater than zero.');
    assert.ok(devPlan.estimatedMonthlyCost.max >= devPlan.estimatedMonthlyCost.min, 'Max cost must be >= Min cost.');
    console.log(`✔ Dev Plan Cost: $${devPlan.estimatedMonthlyCost.min} - $${devPlan.estimatedMonthlyCost.max} USD/month`);
    console.log('✔ Test 1 passed successfully.\n');

    // -------------------------------------------------------------------------
    // TEST 2: Production vs Development Environment Scaling
    // -------------------------------------------------------------------------
    console.log('Test 2: Verifying Production environment scaling differences...');
    const prodEnv = { name: 'production' };
    const prodPlan = plannerService.generatePlan(mockMernApp, project, prodEnv);

    // Production cost should reflect multi-AZ redundancy
    assert.ok(prodPlan.estimatedMonthlyCost.min > devPlan.estimatedMonthlyCost.min, 'Production minimum cost must be higher than dev.');
    
    // Check production specific configs
    const prodEcs = prodPlan.resources.find(r => r.service === 'ecs-fargate');
    assert.strictEqual(prodEcs.configuration.desiredCount, 2, 'Production ECS should have desiredCount >= 2 for HA.');

    const prodDocDb = prodPlan.resources.find(r => r.service === 'documentdb');
    assert.strictEqual(prodDocDb.configuration.clusterInstances, 2, 'Production DocumentDB should have 2 instances for failover.');
    console.log(`✔ Prod Plan Cost: $${prodPlan.estimatedMonthlyCost.min} - $${prodPlan.estimatedMonthlyCost.max} USD/month`);
    console.log('✔ Test 2 passed successfully.\n');

    // -------------------------------------------------------------------------
    // TEST 3: Static-Only Frontend SPA (e.g. Pure React)
    // -------------------------------------------------------------------------
    console.log('Test 3: Testing Static Frontend-only application...');
    const staticApp = {
      applicationType: 'static-frontend',
      frontend: {
        framework: 'React',
        buildCommand: 'vite build',
      },
      backend: {
        runtime: null,
        framework: null,
        port: null,
      },
      database: {
        required: false,
        type: null,
        evidence: [],
      },
      containerized: false,
      confidence: 0.95,
      unknowns: [],
      conflicts: [],
    };

    const staticPlan = plannerService.generatePlan(staticApp, { name: 'landing-page' }, devEnv);
    assert.strictEqual(staticPlan.architectureTopology.type, 'static-cdn', 'Topology must be static-cdn.');
    const staticServices = staticPlan.resources.map(r => r.service);
    assert.ok(staticServices.includes('s3'), 'Should include S3.');
    assert.ok(staticServices.includes('cloudfront'), 'Should include CloudFront.');
    assert.ok(!staticServices.includes('ecs-fargate'), 'Should NOT include ECS Fargate.');
    assert.ok(!staticServices.includes('documentdb'), 'Should NOT include DocumentDB.');
    assert.ok(!staticServices.includes('alb'), 'Should NOT include ALB.');
    console.log(`✔ Static SPA Plan Cost: $${staticPlan.estimatedMonthlyCost.min} - $${staticPlan.estimatedMonthlyCost.max} USD/month`);
    console.log('✔ Test 3 passed successfully.\n');

    // -------------------------------------------------------------------------
    // TEST 4: Python FastAPI + PostgreSQL Database
    // -------------------------------------------------------------------------
    console.log('Test 4: Testing Python FastAPI + PostgreSQL application...');
    const pythonApp = {
      applicationType: 'web-api',
      frontend: {
        framework: null,
        buildCommand: null,
      },
      backend: {
        runtime: 'python',
        framework: 'FastAPI',
        port: 8000,
      },
      database: {
        required: true,
        type: 'postgresql',
        evidence: ['psycopg2 dependency in requirements.txt'],
      },
      containerized: true,
      confidence: 0.88,
      unknowns: [],
      conflicts: [],
    };

    const pythonPlan = plannerService.generatePlan(pythonApp, { name: 'analytics-api' }, devEnv);
    assert.strictEqual(pythonPlan.architectureTopology.type, 'containerized', 'Topology must be containerized.');
    const pythonServices = pythonPlan.resources.map(r => r.service);
    assert.ok(pythonServices.includes('rds-postgres'), 'Must include Amazon RDS for PostgreSQL.');
    assert.ok(!pythonServices.includes('documentdb'), 'Must NOT include DocumentDB.');
    assert.ok(!pythonServices.includes('s3'), 'Must NOT include S3 for pure API.');
    
    const pythonEcs = pythonPlan.resources.find(r => r.service === 'ecs-fargate');
    assert.strictEqual(pythonEcs.configuration.containerPort, 8000, 'ECS containerPort must map to FastAPI port 8000.');
    console.log(`✔ Python + RDS Postgres Plan Cost: $${pythonPlan.estimatedMonthlyCost.min} - $${pythonPlan.estimatedMonthlyCost.max} USD/month`);
    console.log('✔ Test 4 passed successfully.\n');

    console.log('=== ALL PHASE 6 INFRASTRUCTURE PLANNER TESTS PASSED! ===');
    process.exit(0);
  } catch (err) {
    console.error('✖ Phase 6 test failed:', err);
    process.exit(1);
  }
}

runInfrastructurePlanTests();
