import type { DataScope } from '@common/authorization/types/data-scope.types';
import { AWS_BUCKET } from '@configuration/env.config';
import { SbvRptCvtOutputS3Service } from '@modules/sbv-rpt-cvt-output/sbv-rpt-cvt-output-s3.service';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Response } from 'express';
import { pipeline } from 'stream/promises';
import { toCsvName, toDownloadName } from './ma-tool-document-path.helper';
import { MaToolDocumentService } from './ma-tool-document.service';

// The storage key always comes from the document row, never from the request
@Injectable()
export class MaToolDocumentFileService {
  private readonly logger = new Logger(MaToolDocumentFileService.name);

  constructor(
    private readonly documents: MaToolDocumentService,
    private readonly storage: SbvRptCvtOutputS3Service,
  ) {}

  async downloadOriginal(id: number, scope: DataScope | null, res: Response) {
    const document = await this.documents.getAccessible(id, scope);
    const key = document.s3_portal_destination_path || document.s3_destination_path;
    await this.send(key, document.document_name, res);
  }

  async downloadConverted(id: number, scope: DataScope | null, res: Response) {
    const document = await this.documents.getAccessible(id, scope);
    await this.send(document.converted_s3_destination_path, toCsvName(document.document_name), res);
  }

  private async send(key: string | null, name: string, res: Response) {
    if (!key) throw new NotFoundException('File not found');
    const file = await this.read(key);
    res.setHeader('Content-Type', file.ContentType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${toDownloadName(name)}"`);
    try {
      await pipeline(file.Body, res);
    } catch (error) {
      // Headers are already sent; pipeline has closed the connection, so the client sees a broken download
      this.logger.warn(`Download of ${key} stopped: ${(error as Error).message}`);
    }
  }

  private async read(key: string) {
    try {
      const file = await this.storage.readFile(AWS_BUCKET, key);
      if (file.Body) return file;
    } catch (error) {
      // Until the worker has copied the file, the key does not exist
      if (!['NoSuchKey', 'NotFound'].includes((error as Error).name)) throw error;
    }
    throw new NotFoundException('File not found');
  }
}
