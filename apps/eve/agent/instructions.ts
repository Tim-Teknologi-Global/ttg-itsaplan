import { defineDynamic, defineInstructions } from 'eve/instructions';
import { profile } from './profiles';

export default defineDynamic(async (ctx) => {
  const { instructions } = await profile(ctx.session.auth.current?.principalId);
  return defineInstructions({ content: instructions });
});
