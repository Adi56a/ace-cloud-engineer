import mongoose from 'mongoose';

const environmentSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Please provide an environment name'],
      trim: true,
    },
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      index: true,
    },
    status: {
      type: String,
      default: 'idle',
      enum: ['idle', 'deploying', 'success', 'failed'],
    },
    variables: [
      {
        key: {
          type: String,
          required: [true, 'Variable key is required'],
        },
        value: {
          type: String,
          default: '',
        },
      },
    ],
    secrets: [
      {
        key: {
          type: String,
          required: [true, 'Secret key is required'],
        },
        value: {
          type: String,
          default: '',
        },
      },
    ],
  },
  {
    timestamps: true,
  }
);

const Environment = mongoose.model('Environment', environmentSchema);

export default Environment;
