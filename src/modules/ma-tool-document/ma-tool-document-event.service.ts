import { EventData } from '@common/event-source';
import { KafkaAdapter } from '@common/infrastructure/kafka.adapter';
import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class MaToolDocumentEventService {
  private readonly logger = new Logger(MaToolDocumentEventService.name);

  // Not awaited by callers: connecting to Kafka can take seconds and must not hold the response
  publish(eventData: EventData): void {
    KafkaAdapter.publish(eventData).catch((error: Error) => {
      this.logger.error(`Cannot publish ${eventData.event}: ${error.message}`);
    });
  }
}
