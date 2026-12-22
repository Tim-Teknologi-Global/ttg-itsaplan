import { eveChannel } from 'eve/channels/eve';

export default eveChannel({
  auth(request) {
    const header = request.headers.get('authorization');
    for (const [principalId, token] of [
      ['alpha', process.env.EVE_FIXTURE_ALPHA],
      ['beta', process.env.EVE_FIXTURE_BETA],
    ] as const) {
      if (token && header === `Bearer ${token}`) {
        return { authenticator: 'fixture', principalId, principalType: 'service', attributes: {} };
      }
    }
    return null;
  },
});
