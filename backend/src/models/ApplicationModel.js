import mongoose from 'mongoose';

const applicationModelSchema = new mongoose.Schema(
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
    model: {
      applicationType: { type: String, default: null },
      frontend: {
        framework: { type: String, default: null },
        buildCommand: { type: String, default: null },
      },
      backend: {
        runtime: { type: String, default: null },
        framework: { type: String, default: null },
        port: { type: Number, default: null },
      },
      database: {
        required: { type: Boolean, default: false },
        type: { type: String, default: null },
        evidence: { type: [String], default: [] },
      },
      containerized: { type: Boolean, default: false },
      confidence: { type: Number, default: 0 },
      unknowns: { type: [String], default: [] },
      conflicts: { type: [String], default: [] },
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
applicationModelSchema.index({ project: 1, environment: 1 }, { unique: true });

const ApplicationModel = mongoose.model('ApplicationModel', applicationModelSchema);

export default ApplicationModel;
