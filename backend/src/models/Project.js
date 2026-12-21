import mongoose from 'mongoose';

const projectSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Please provide a project name'],
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true, // indexed for owner lookup performance
    },
    environments: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Environment',
      },
    ],
    githubRepositoryId: {
      type: String,
      default: null,
    },
    githubRepositoryName: {
      type: String,
      default: null,
    },
    githubRepositoryUrl: {
      type: String,
      default: null,
    },
    githubDefaultBranch: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

const Project = mongoose.model('Project', projectSchema);

export default Project;
