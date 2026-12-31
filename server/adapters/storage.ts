import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { ensure } from "../errors.ts";
export interface Storage {
  get(key: string): Promise<Buffer>;
  put(key: string, bytes: Buffer): Promise<void>;
  remove(key: string): Promise<void>;
}
let storage: Storage | undefined;
export function objects(): Storage {
  if (storage) return storage;
  const {
    S3_ENDPOINT: endpoint,
    S3_REGION: region,
    S3_ACCESS_KEY_ID: accessKeyId,
    S3_SECRET_ACCESS_KEY: secretAccessKey,
    S3_BUCKET: Bucket,
  } = process.env;
  ensure(
    endpoint && region && accessKeyId && secretAccessKey && Bucket,
    "Stockage non configuré.",
    503,
  );
  const client = new S3Client({
    region,
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
  });
  storage = {
    async get(Key) {
      const file = await client.send(new GetObjectCommand({ Bucket, Key }));
      ensure(file.Body);
      return Buffer.from(await file.Body.transformToByteArray());
    },
    async put(Key, Body) {
      await client.send(
        new PutObjectCommand({
          Bucket,
          Key,
          Body,
          ContentType: "image/webp",
          IfNoneMatch: "*",
        }),
      );
    },
    async remove(Key) {
      await client.send(new DeleteObjectCommand({ Bucket, Key }));
    },
  };
  return storage;
}
