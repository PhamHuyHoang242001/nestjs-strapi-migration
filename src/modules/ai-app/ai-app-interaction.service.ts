import { AiApp } from '@modules/databases/ai-app.entity';
import { UserAiApp } from '@modules/databases/user-ai-app.entity';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

type Mark = { is_like: boolean } | { is_save_bookmark: boolean };

// A user's own like and bookmark, kept in one row per user and app
@Injectable()
export class AiAppInteractionService {
  constructor(private readonly dataSource: DataSource) {}

  async like(id: number, quantity: number, userId: number) {
    await this.save(id, userId, { is_like: quantity > 0 });
    return { data: { id } };
  }

  async bookmark(id: number, saved: boolean | undefined, userId: number) {
    await this.save(id, userId, { is_save_bookmark: !!saved });
    return { data: { id } };
  }

  private async save(aiAppId: number, userId: number, mark: Mark): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      // Locking the app row makes a double click wait, so it cannot insert a second row
      const app = await manager
        .createQueryBuilder(AiApp, 'app')
        .select('app.id')
        .setLock('pessimistic_write')
        .where('app.id = :aiAppId AND app.is_deleted IS NOT TRUE', { aiAppId })
        .getOne();
      if (!app) throw new NotFoundException('AI app not found');

      const updated = await manager.update(UserAiApp, { ai_app_id: aiAppId, user_id: userId }, mark);
      if (!updated.affected) {
        await manager.insert(UserAiApp, {
          ai_app_id: aiAppId,
          user_id: userId,
          is_like: false,
          is_save_bookmark: false,
          ...mark,
        });
      }
    });
  }
}
