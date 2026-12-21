/**
 * Infrastructure Planning Engine
 * Converts validated ApplicationModel topology metadata into structured AWS cloud infrastructure recommendations.
 * Follows least-privilege, isolation, and security principles defined in ARCHITECTURE.md and SECURITY.md.
 */

export class InfrastructurePlannerService {
  /**
   * Generate a structured Infrastructure Plan from an Application Model.
   * @param {object} appModel - ApplicationModel data
   * @param {object} project - Project metadata
   * @param {object} environment - Environment metadata (e.g. { name: 'production' })
   * @returns {object} - Structured plan conforming to InfrastructurePlan schema
   */
  generatePlan(appModel, project, environment) {
    if (!appModel) {
      throw new Error('Application Model is required to generate an infrastructure plan.');
    }

    const envName = (environment?.name || 'development').toLowerCase();
    const isProd = envName === 'production';
    const resources = [];
    const warnings = [];

    // 1. Determine Architectural Topology
    const hasFrontend = Boolean(
      appModel.frontend?.framework ||
      appModel.applicationType === 'static-frontend' ||
      appModel.applicationType === 'web-mvc' ||
      appModel.applicationType === 'monolith'
    );
    const hasBackend = Boolean(
      appModel.backend?.runtime ||
      appModel.containerized ||
      appModel.applicationType === 'web-api' ||
      appModel.applicationType === 'web-mvc' ||
      appModel.applicationType === 'monolith' ||
      appModel.applicationType === 'worker'
    );

    let topologyType = 'containerized';
    let topologySummary = '';

    if (hasFrontend && hasBackend) {
      topologyType = 'hybrid';
      topologySummary = `Hybrid multi-tier architecture: Static client bundle hosted on Amazon S3 with CloudFront CDN edge distribution, paired with containerized ${appModel.backend?.runtime || 'Node.js'} API compute running on Amazon ECS Fargate.`;
    } else if (hasFrontend && !hasBackend) {
      topologyType = 'static-cdn';
      topologySummary = `Static single-page application (SPA) architecture: Distributed globally via Amazon CloudFront CDN with origin storage in Amazon S3.`;
    } else if (appModel.applicationType === 'worker') {
      topologyType = 'containerized';
      topologySummary = `Background worker architecture: Non-ingress Amazon ECS Fargate service consuming queue jobs and processing asynchronous events.`;
    } else {
      topologyType = 'containerized';
      topologySummary = `Containerized Web API architecture: Ingress traffic routed through AWS Application Load Balancer to scalable Amazon ECS Fargate service.`;
    }

    // 2. Foundation Networking & Security Tier (Always required for AWS environments)
    resources.push({
      id: 'res-vpc-network',
      name: 'Amazon VPC & Dual-AZ Network Isolation',
      category: 'networking',
      cloudProvider: 'aws',
      service: 'vpc',
      applicationComponent: 'platform-core',
      action: 'create',
      rationale: 'Establishes a hardened network boundary across 2 Availability Zones with isolated Public and Private subnets. Compute and database services remain strictly shielded from direct public internet exposure.',
      configuration: {
        cidrBlock: '10.0.0.0/16',
        availabilityZones: 2,
        publicSubnets: ['10.0.1.0/24', '10.0.2.0/24'],
        privateSubnets: ['10.0.10.0/24', '10.0.20.0/24'],
        natGateway: isProd ? 'Multi-AZ High Availability' : 'Single NAT Gateway (Cost-optimized)',
      },
      estimatedMonthlyCost: {
        min: isProd ? 32 : 12,
        max: isProd ? 65 : 20,
        currency: 'USD',
        description: isProd ? '2x NAT Gateways + data processing' : '1x NAT Gateway + VPC base routing',
      },
      risks: [
        'NAT Gateways incur hourly fees and per-GB transfer costs; keep heavy internal transfers within VPC endpoints.',
      ],
    });

    resources.push({
      id: 'res-iam-roles',
      name: 'IAM Execution & Task Least-Privilege Roles',
      category: 'security',
      cloudProvider: 'aws',
      service: 'iam',
      applicationComponent: 'security',
      action: 'create',
      rationale: 'Enforces least-privilege security by creating specialized IAM Task and Execution roles for container bootstrapping, CloudWatch log streaming, and secure parameter retrieval without hardcoded credentials.',
      configuration: {
        trustEntity: 'ecs-tasks.amazonaws.com',
        policies: [
          'AmazonECSTaskExecutionRolePolicy',
          'CloudWatchLogsFullAccess-Scoped',
        ],
      },
      estimatedMonthlyCost: {
        min: 0,
        max: 0,
        currency: 'USD',
        description: 'AWS IAM service incurs no additional cost',
      },
      risks: [],
    });

    // 3. Centralized Observability & Logging
    resources.push({
      id: 'res-cloudwatch-obs',
      name: 'Amazon CloudWatch Container Logging & Metrics',
      category: 'monitoring',
      cloudProvider: 'aws',
      service: 'cloudwatch',
      applicationComponent: 'observability',
      action: 'create',
      rationale: 'Streams and indexes container stdout/stderr log output, monitors CPU/Memory utilization in real-time, and triggers alerts upon elevated 5xx error rates.',
      configuration: {
        logRetentionDays: isProd ? 30 : 7,
        metricAlarms: [
          { metric: 'CPUUtilization', threshold: '80%', duration: '5m' },
          { metric: 'MemoryUtilization', threshold: '85%', duration: '5m' },
        ],
      },
      estimatedMonthlyCost: {
        min: 2,
        max: 6,
        currency: 'USD',
        description: 'Estimated log ingestion (up to 5GB/mo) + CloudWatch metric alarms',
      },
      risks: [
        'Excessive logging in high-throughput environments can escalate CloudWatch ingestion costs.',
      ],
    });

    // 4. Frontend Static Hosting & CDN (if frontend detected)
    if (hasFrontend) {
      resources.push({
        id: 'res-s3-frontend',
        name: `Amazon S3 Bucket (${appModel.frontend?.framework || 'Frontend'} Assets)`,
        category: 'storage',
        cloudProvider: 'aws',
        service: 's3',
        applicationComponent: 'frontend',
        action: 'create',
        rationale: `Houses compiled static build artifacts (HTML, JS, CSS, images) output by "${appModel.frontend?.buildCommand || 'build'}". Direct public bucket access is blocked for zero-trust compliance.`,
        configuration: {
          bucketName: `${project?.name ? project.name.toLowerCase().replace(/[^a-z0-9-]/g, '-') : 'app'}-${envName}-frontend`,
          blockPublicAccess: true,
          versioning: true,
          originAccessControl: true,
        },
        estimatedMonthlyCost: {
          min: 0.5,
          max: 2.0,
          currency: 'USD',
          description: 'S3 Standard storage ($0.023/GB) for compiled assets',
        },
        risks: [
          'Direct HTTP requests to the S3 bucket will be rejected; all client traffic must route via CloudFront.',
        ],
      });

      resources.push({
        id: 'res-cloudfront-cdn',
        name: 'Amazon CloudFront Edge CDN Distribution',
        category: 'cdn',
        cloudProvider: 'aws',
        service: 'cloudfront',
        applicationComponent: 'frontend',
        action: 'create',
        rationale: 'Terminates TLS 1.3 at global edge locations, caches static assets, and automatically rewrites single-page application (SPA) routes to index.html for client-side routing.',
        configuration: {
          priceClass: 'PriceClass_100',
          httpVersion: 'http2and3',
          customErrorResponses: [
            { errorCode: 404, responseCode: 200, responsePagePath: '/index.html' },
            { errorCode: 403, responseCode: 200, responsePagePath: '/index.html' },
          ],
          sslCertificate: 'CloudFront Default Certificate (Custom domain via ACM in Phase 17)',
        },
        estimatedMonthlyCost: {
          min: 1.0,
          max: 5.0,
          currency: 'USD',
          description: 'CloudFront data transfer out & HTTPS request counts',
        },
        risks: [
          'Cache invalidations should be triggered after every frontend deployment to ensure users receive updated bundles.',
        ],
      });
    }

    // 5. Backend Compute Tier (if backend / containerized detected)
    if (hasBackend) {
      // ECR Repository
      resources.push({
        id: 'res-ecr-repo',
        name: 'Amazon Elastic Container Registry (ECR)',
        category: 'storage',
        cloudProvider: 'aws',
        service: 'ecr',
        applicationComponent: 'backend',
        action: 'create',
        rationale: 'Provides a secure, private OCI-compliant container registry to store and scan versioned Docker images built from your repository.',
        configuration: {
          imageTagMutability: 'MUTABLE',
          scanOnPush: true,
          lifecyclePolicy: 'Expire untagged images older than 14 days, keep last 10 versions',
        },
        estimatedMonthlyCost: {
          min: 0.5,
          max: 1.5,
          currency: 'USD',
          description: 'ECR storage ($0.10/GB-month) for container images',
        },
        risks: [],
      });

      // Application Load Balancer (for web APIs / MVC)
      if (appModel.applicationType !== 'worker') {
        const targetPort = appModel.backend?.port || 8080;
        resources.push({
          id: 'res-alb-ingress',
          name: 'AWS Application Load Balancer (ALB)',
          category: 'networking',
          cloudProvider: 'aws',
          service: 'alb',
          applicationComponent: 'backend',
          action: 'create',
          rationale: `Routes incoming public HTTPS traffic, performs active health checks against backend port ${targetPort}, and provides SSL termination.`,
          configuration: {
            scheme: 'internet-facing',
            ipAddressType: 'ipv4',
            healthCheck: {
              path: '/api/health',
              port: String(targetPort),
              protocol: 'HTTP',
              intervalSeconds: 30,
              healthyThresholdCount: 2,
              unhealthyThresholdCount: 3,
            },
          },
          estimatedMonthlyCost: {
            min: 16.0,
            max: 24.0,
            currency: 'USD',
            description: 'ALB hourly charge (~$0.0225/hr) + Load Balancer Capacity Units (LCUs)',
          },
          risks: [
            `The application must respond with HTTP 200 on port ${targetPort} at the configured health check endpoint.`,
          ],
        });
      }

      // ECS Fargate Service
      const targetPort = appModel.backend?.port || 8080;
      resources.push({
        id: 'res-ecs-fargate',
        name: `Amazon ECS Fargate (${appModel.backend?.framework || appModel.backend?.runtime || 'API'} Service)`,
        category: 'compute',
        cloudProvider: 'aws',
        service: 'ecs-fargate',
        applicationComponent: 'backend',
        action: 'create',
        rationale: `Deploys the containerized ${appModel.backend?.runtime || 'Node.js'} service on AWS serverless compute with isolated kernel boundaries, zero EC2 host patching, and automated task recovery.`,
        configuration: {
          launchType: 'FARGATE',
          cpu: isProd ? '512 (0.5 vCPU)' : '256 (0.25 vCPU)',
          memory: isProd ? '1024 MB' : '512 MB',
          containerPort: targetPort,
          desiredCount: isProd ? 2 : 1,
          autoScaling: isProd ? 'Scale up at 70% CPU, min: 2, max: 6' : 'Disabled (Single task)',
        },
        estimatedMonthlyCost: {
          min: isProd ? 24.0 : 12.0,
          max: isProd ? 54.0 : 18.0,
          currency: 'USD',
          description: isProd ? '2x tasks continuous compute' : '1x task continuous compute',
        },
        risks: [
          `Application listening port is mapped to ${targetPort}. Ensure process.env.PORT or container bind matches this configuration.`,
          'Fargate task cold start time is typically 30-45 seconds during scaling events.',
        ],
      });
    }

    // 6. Database Tier (if required)
    if (appModel.database?.required) {
      const dbType = (appModel.database.type || 'mongodb').toLowerCase();

      if (dbType === 'mongodb') {
        resources.push({
          id: 'res-db-documentdb',
          name: 'Amazon DocumentDB (MongoDB-Compatible) Cluster',
          category: 'database',
          cloudProvider: 'aws',
          service: 'documentdb',
          applicationComponent: 'database',
          action: 'create',
          rationale: `Provides a fully managed, MongoDB-compatible JSON document database with automated patching, snapshot backups, and high-performance NVMe-backed storage.`,
          configuration: {
            engineVersion: '5.0.0',
            instanceClass: isProd ? 'db.r6g.large' : 'db.t3.medium',
            clusterInstances: isProd ? 2 : 1,
            storageType: 'Standard',
            backupRetentionPeriod: isProd ? 14 : 7,
            encryptionAtRest: true,
          },
          estimatedMonthlyCost: {
            min: isProd ? 95.0 : 48.0,
            max: isProd ? 190.0 : 65.0,
            currency: 'USD',
            description: isProd ? '2-node DocumentDB cluster + backups' : 'Single instance DocumentDB dev cluster',
          },
          risks: [
            'DocumentDB clusters reside exclusively in private subnets and require TLS validation for client connections.',
            'DocumentDB charges instance-hours regardless of traffic; verify if MongoDB Atlas serverless is preferred for ultra-low traffic dev.',
          ],
        });
      } else if (dbType === 'postgresql') {
        resources.push({
          id: 'res-db-rds-postgres',
          name: 'Amazon RDS for PostgreSQL',
          category: 'database',
          cloudProvider: 'aws',
          service: 'rds-postgres',
          applicationComponent: 'database',
          action: 'create',
          rationale: 'Managed relational PostgreSQL database engine with automated daily snapshots, storage auto-scaling, and optional Multi-AZ failover.',
          configuration: {
            engine: 'postgres',
            engineVersion: '16.1',
            instanceClass: isProd ? 'db.t4g.small' : 'db.t4g.micro',
            allocatedStorageGb: 20,
            storageType: 'gp3',
            multiAZ: isProd,
            backupRetentionPeriod: isProd ? 14 : 7,
          },
          estimatedMonthlyCost: {
            min: isProd ? 32.0 : 15.0,
            max: isProd ? 65.0 : 22.0,
            currency: 'USD',
            description: isProd ? 'Multi-AZ db.t4g.small + 20GB gp3' : 'Single db.t4g.micro + 20GB gp3',
          },
          risks: [
            'Connection pool limits on micro instances; recommend configuring connection pool sizes carefully.',
          ],
        });
      } else if (dbType === 'mysql') {
        resources.push({
          id: 'res-db-rds-mysql',
          name: 'Amazon RDS for MySQL',
          category: 'database',
          cloudProvider: 'aws',
          service: 'rds-mysql',
          applicationComponent: 'database',
          action: 'create',
          rationale: 'Managed relational MySQL database service with automated failover and storage scaling.',
          configuration: {
            engine: 'mysql',
            engineVersion: '8.0',
            instanceClass: isProd ? 'db.t4g.small' : 'db.t4g.micro',
            allocatedStorageGb: 20,
            storageType: 'gp3',
            multiAZ: isProd,
            backupRetentionPeriod: 7,
          },
          estimatedMonthlyCost: {
            min: isProd ? 32.0 : 15.0,
            max: isProd ? 65.0 : 22.0,
            currency: 'USD',
          },
          risks: [],
        });
      } else if (dbType === 'redis') {
        resources.push({
          id: 'res-db-elasticache-redis',
          name: 'Amazon ElastiCache for Redis',
          category: 'database',
          cloudProvider: 'aws',
          service: 'elasticache-redis',
          applicationComponent: 'database',
          action: 'create',
          rationale: 'In-memory caching and session state management to accelerate database query throughput.',
          configuration: {
            nodeType: 'cache.t4g.micro',
            numNodes: 1,
            engineVersion: '7.1',
          },
          estimatedMonthlyCost: {
            min: 13.0,
            max: 20.0,
            currency: 'USD',
            description: '1x cache.t4g.micro instance',
          },
          risks: [
            'Single node cache does not guarantee persistent durable storage across engine maintenance events.',
          ],
        });
      }
    }

    // 7. Calculate Aggregated Cost Summary
    const totalMinCost = resources.reduce((acc, r) => acc + (r.estimatedMonthlyCost?.min || 0), 0);
    const totalMaxCost = resources.reduce((acc, r) => acc + (r.estimatedMonthlyCost?.max || 0), 0);

    // 8. Generate Warnings
    if (appModel.confidence && appModel.confidence < 0.75) {
      warnings.push(`AI confidence score is ${(appModel.confidence * 100).toFixed(0)}%. Review inferred ports and database settings before proceeding.`);
    }

    if (appModel.unknowns && appModel.unknowns.length > 0) {
      warnings.push(`Unresolved topology attributes: ${appModel.unknowns.join(', ')}.`);
    }

    if (appModel.conflicts && appModel.conflicts.length > 0) {
      warnings.push(`Potential architecture conflicts detected: ${appModel.conflicts.join(', ')}.`);
    }

    return {
      version: 1,
      status: 'pending_approval',
      targetCloud: 'aws',
      architectureTopology: {
        type: topologyType,
        summary: topologySummary,
      },
      estimatedMonthlyCost: {
        min: Math.round(totalMinCost),
        max: Math.round(totalMaxCost),
        currency: 'USD',
      },
      resources,
      warnings,
      sourceApplicationModelSnapshot: {
        applicationType: appModel.applicationType,
        frontend: appModel.frontend,
        backend: appModel.backend,
        database: appModel.database,
        containerized: appModel.containerized,
        confidence: appModel.confidence,
      },
    };
  }
}

export const plannerService = new InfrastructurePlannerService();
