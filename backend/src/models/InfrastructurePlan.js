import mongoose from 'mongoose';

const resourceSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    category: {
      type: String,
      enum: ['compute', 'storage', 'database', 'networking', 'security', 'monitoring', 'cdn'],
      required: true,
    },
    cloudProvider: {
      type: String,
      default: 'aws',
    },
    service: {
      type: String,
      required: true,
    },
    applicationComponent: {
      type: String,
      enum: ['frontend', 'backend', 'database', 'platform-core', 'security', 'observability'],
      required: true,
    },
    action: {
      type: String,
      enum: ['create', 'modify', 'destroy'],
      default: 'create',
    },
    rationale: {
      type: String,
      required: true,
    },
    configuration: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    estimatedMonthlyCost: {
      min: { type: Number, default: 0 },
      max: { type: Number, default: 0 },
      currency: { type: String, default: 'USD' },
      description: { type: String, default: '' },
    },
    risks: {
      type: [String],
      default: [],
    },
  },
  { _id: false }
);

const infrastructurePlanSchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      index: true,
    },
    environment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Environment',
      required: true,
      index: true,
    },
    version: {
      type: Number,
      required: true,
      default: 1,
    },
    status: {
      type: String,
      required: true,
      enum: ['draft', 'pending_approval', 'approved', 'rejected', 'superseded'],
      default: 'pending_approval',
      index: true,
    },
    targetCloud: {
      type: String,
      default: 'aws',
    },
    architectureTopology: {
      type: {
        type: String,
        enum: ['serverless', 'containerized', 'static-cdn', 'hybrid'],
        default: 'containerized',
      },
      summary: {
        type: String,
        default: '',
      },
    },
    estimatedMonthlyCost: {
      min: { type: Number, default: 0 },
      max: { type: Number, default: 0 },
      currency: { type: String, default: 'USD' },
    },
    resources: {
      type: [resourceSchema],
      default: [],
    },
    warnings: {
      type: [String],
      default: [],
    },
    sourceApplicationModelSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Index to efficiently query active plan for a project and environment
infrastructurePlanSchema.index({ project: 1, environment: 1, status: 1 });
infrastructurePlanSchema.index({ project: 1, environment: 1, version: -1 });

const InfrastructurePlan = mongoose.model('InfrastructurePlan', infrastructurePlanSchema);

export default InfrastructurePlan;
