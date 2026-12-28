import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { AWS_ENDPOINT, AWS_REGION } from '@configuration/env.config';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Readable } from 'stream';
import { StringDecoder } from 'string_decoder';

const CONNECT_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 60_000;
const MAX_PREVIEW_CHARS = 5_000_000;

@Injectable()
export class DataContractS3Service {
  private readonly s3Client = new S3Client({
    region: AWS_REGION,
    ...(AWS_ENDPOINT ? { endpoint: AWS_ENDPOINT, forcePathStyle: true } : {}),
    requestHandler: { connectionTimeout: CONNECT_TIMEOUT_MS, requestTimeout: REQUEST_TIMEOUT_MS },
  });

  async openFile(bucket: string, key: string): Promise<Readable> {
    try {
      const { Body } = await this.s3Client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      return Body as Readable;
    } catch (err) {
      if (err?.name === 'NoSuchKey' || err?.name === 'NoSuchBucket') throw new NotFoundException('File not found');
      throw err;
    }
  }

  /** First lines of a text file, without downloading the rest. */
  async readLines(bucket: string, key: string, count: number): Promise<string[]> {
    const decoder = new StringDecoder('utf8');
    let text = '';
    // Leaving the loop closes the stream; a broken connection makes it throw
    for await (const chunk of await this.openFile(bucket, key)) {
      text += decoder.write(chunk as Buffer);
      if (text.length > MAX_PREVIEW_CHARS || text.split('\n').length > count) break;
    }
    return text.split(/\r?\n/).filter(Boolean).slice(0, count);
  }
}
