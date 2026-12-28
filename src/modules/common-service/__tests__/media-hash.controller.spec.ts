import { RedisAdapter } from '@common/infrastructure/redis.adapter';
import { MediaHashController } from '../media-hash.controller';

describe('MediaHashController', () => {
  it('stores the record behind a short code that expires', async () => {
    const set = jest.spyOn(RedisAdapter, 'set').mockResolvedValue(undefined);
    const controller = new MediaHashController();
    const body = { data_id: 3, data_type: 'ai_app' };
    const user = await controller.generateForUser(body);
    const admin = await controller.generateForAdmin(body);

    expect(user.data.hash).toMatch(/^[\w-]{10}$/);
    expect(admin.data.hash).not.toBe(user.data.hash);
    expect(set.mock.calls.map(([key, value]) => [key, JSON.parse(value).client_type])).toEqual([
      [user.data.hash, 'user'],
      [admin.data.hash, 'admin'],
    ]);
    expect(set.mock.calls.every(([, , ttl]) => ttl > 0)).toBe(true);
  });
});
