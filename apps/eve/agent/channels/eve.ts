import { timingSafeEqual } from 'node:crypto';
import { eveChannel } from 'eve/channels/eve';

export default eveChannel({
  auth(request) {
    const token = process.env.EVE_LOCAL_TOKEN;
    const header = request.headers.get('authorization');
    if (!token || !header) return null;

    const expected = Buffer.from(`Bearer ${token}`);
    const actual = Buffer.from(header);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

    return { authenticator: 'local-token', principalId: 'local', principalType: 'service' };
  },
});
