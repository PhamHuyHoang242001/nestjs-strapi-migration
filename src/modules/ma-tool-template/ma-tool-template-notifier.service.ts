import { TopicName } from '@common/consumer';
import { EventData, EventDataInput, EventObjectType } from '@common/event-source';
import { KafkaAdapter } from '@common/infrastructure/kafka.adapter';
import { PersonRef } from '@modules/ma-tool-workspace/ma-tool-people.service';
import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import * as dayjs from 'dayjs';
import { TemplateView } from './ma-tool-template-loader.service';

// Event names the notification consumer knows
export enum MaToolTemplateEvent {
  SUBMIT = 'submit_template_ma_tool_successfully',
  DELETE = 'delete_template_ma_tool_successfully',
  APPROVE = 'approve_template_ma_tool_successfully',
  REJECT = 'reject_template_ma_tool_successfully',
  ACTIVATE = 'activate_template_ma_tool_successfully',
  INACTIVATE = 'inactivate_template_ma_tool_successfully',
}

export interface TemplateNotice {
  view: TemplateView;
  activatedAt?: Date | string | null;
  reason?: string;
  changedGroups?: string[];
}

const TEMPLATE_OBJECT = 'ma_tool_template' as EventObjectType;

// The consumer reads the sender from `subject`, which the shared event does not carry
class TemplateEventData extends EventData {
  constructor(
    data: EventDataInput,
    private readonly subject: { id: string; type: EventObjectType; name?: string },
  ) {
    super(data);
  }

  transform() {
    return { ...super.transform(), subject: this.subject };
  }
}

const uniqueByEmail = (users: Array<PersonRef | null>) => [
  ...new Map(users.filter((user): user is PersonRef => !!user).map((user) => [user.email, user])).values(),
];

@Injectable()
export class MaToolTemplateNotifierService {
  private readonly logger = new Logger(MaToolTemplateNotifierService.name);

  // Call after commit. It never throws and callers do not wait for it: a slow broker must not slow the request.
  send(event: MaToolTemplateEvent, sender: { id: number; email: string }, notices: TemplateNotice[]): void {
    if (!notices.length) return;
    KafkaAdapter.publish(this.buildEvent(event, sender, notices)).catch((error: Error) =>
      this.logger.error(`Cannot send ${event}: ${error.message}`),
    );
  }

  private buildEvent(event: MaToolTemplateEvent, sender: { id: number; email: string }, notices: TemplateNotice[]) {
    const date = dayjs().format('HH:mm DD/MM/YYYY');
    const user = { id: sender.id, email: sender.email };
    return new TemplateEventData(
      {
        id: randomUUID(),
        topic: TopicName.NOTIFICATION,
        event,
        key: `${sender.id}`,
        pr_obj: {
          id: `${sender.id}`,
          type: EventObjectType.USER,
          data: notices.map(({ view, activatedAt, reason, changedGroups }) => ({
            user,
            activatedAt: activatedAt ? dayjs(activatedAt).format('DD/MM/YYYY') : null,
            reason: reason ?? '',
            approvers: view.workspace.approvers,
            uploaders: view.uploaders,
            listOwnerUser: uniqueByEmail([
              view.template_created_by,
              ...view.workspace.admins.map((link) => link.admin),
              ...view.owners,
            ]),
            templateId: view.id,
            templateName: view.name,
            version: view.version,
            changedGroups,
          })),
        },
        di_obj: {
          id: randomUUID(),
          type: TEMPLATE_OBJECT,
          data: notices.map(({ view, changedGroups }) => ({
            id: view.id,
            name: view.name,
            version: view.version,
            changedGroups,
            date,
          })),
        },
      },
      { id: `${sender.id}`, type: EventObjectType.USER, name: sender.email?.split('@')[0] },
    );
  }
}
