import { eveChannel } from 'eve/channels/eve';
import { authenticate } from '../profiles';

export default eveChannel({
  async auth(request) {
    const match = /^Bearer ([\w-]{43})$/.exec(request.headers.get('authorization') ?? '');
    if (!match) return null;
    const principalId = await authenticate(match[1]);
    if (!principalId) return null;
    return { authenticator: 'eve-agent', principalId, principalType: 'service', attributes: {} };
  },
});
