import mongoose from 'mongoose';

const repositoryFactSchema = new mongoose.Schema(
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
    status: {
      type: String,
      required: true,
      enum: ['pending', 'completed', 'failed'],
      default: 'pending',
    },
    facts: {
      language: { type: String, default: null },
      frameworks: { type: [String], default: [] },
      packageManager: { type: String, default: null },
      docker: {
        detected: { type: Boolean, default: false },
        dockerfileExists: { type: Boolean, default: false },
        dockerComposeExists: { type: Boolean, default: false },
      },
      ports: { type: [Number], default: [] },
      databaseDependencies: { type: [String], default: [] },
      buildScript: { type: String, default: null },
      startScript: { type: String, default: null },
      environmentVariables: { type: [String], default: [] }, // Only keys, values redacted
    },
    error: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Enforce compound uniqueness for project and environment
repositoryFactSchema.index({ project: 1, environment: 1 }, { unique: true });

const RepositoryFact = mongoose.model('RepositoryFact', repositoryFactSchema);

export default RepositoryFact;
