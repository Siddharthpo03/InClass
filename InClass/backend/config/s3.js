const { S3Client } = require("@aws-sdk/client-s3");
const logger = require("../utils/logger");

const bucketName = process.env.AWS_S3_BUCKET || process.env.S3_BUCKET_NAME;
const region = process.env.AWS_REGION || "ap-southeast-2";

let s3Client = null;
const isS3Configured = Boolean(bucketName);

if (isS3Configured) {
  const clientConfig = { region };

  // If explicit credentials are provided, use them.
  // Otherwise, the AWS SDK will automatically detect EC2 IAM roles or environment credentials.
  if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
    clientConfig.credentials = {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    };
  }

  try {
    s3Client = new S3Client(clientConfig);
    logger.info(`✅ AWS S3 client initialized for bucket: ${bucketName} in region: ${region}`);
  } catch (error) {
    logger.error("❌ Failed to initialize AWS S3 client:", error);
    s3Client = null;
  }
} else {
  logger.info("ℹ️ AWS_S3_BUCKET is not set. File uploads will default to local storage.");
}

module.exports = {
  s3Client,
  bucketName,
  region,
  isS3Configured: Boolean(s3Client && bucketName),
};
